import type { Context } from 'koa';
import { AiError } from '../ai/errors.ts';
import type { AgentInfo, HumanReply, ResponseHooks, RunHooks, RunResult, ThreadQuery, ToolInfo } from '../../types/ai.d.ts';
import type { RouterContext } from '@koa/router';
import { validateInput } from '../ai/skill/validate-input.ts';
import { publicSkillError, sanitize } from '../ai/sanitize.ts';
import { cleanText, createDeltaRedactor } from '../ai/text-redactor.ts';
import type { XenoApp } from '../../types/app.ts';
import type { LlmMessage, LlmStreamChunk } from '../../types/ai.d.ts';
import baseControllerFactory from './base.ts';
import { openSse, responseSignal } from '../ai/http/sse.ts';
import { LlmConfigError, resolveLlmConfig } from '../ai/llm/internal/load-llm-config.ts';
import { LlmResponseError } from '../ai/llm/providers/openai-compatible.ts';

function safeMessage(error: unknown, fallback = '模型服务暂时不可用，请稍后重试'): string {
	if (error instanceof AiError) return error.message;
	if (error instanceof LlmConfigError || error instanceof LlmResponseError) return error.message;
	return fallback;
}

async function writeChat(stream: ReturnType<typeof openSse>, chunks: AsyncIterable<LlmStreamChunk>, model: string) {
	let output = '';
	const redactor = createDeltaRedactor();
	async function send(text: string) {
		if (!text) return;
		output += text;
		await stream.send('delta', { text });
	}
	try {
		for await (const { delta } of chunks) {
			if (stream.signal.aborted) return;
			if (!delta) continue;
			await send(redactor.write(delta));
		}
		await send(redactor.finish());
		await stream.send('done', { success: true, data: { output, model }, metadata: {} });
	} catch (error) {
		await stream.send('error', { success: false, code: 50000, message: safeMessage(error) });
	} finally {
		stream.close();
	}
}

export default (app: XenoApp) => class AiController extends baseControllerFactory(app) {
	private async authorized(ctx: Context, handle: () => Promise<void>, options: { manage?: boolean; fallback?: string } = {}): Promise<void> {
		const { aiUserId, aiCanManage } = ctx.state;
		if (typeof aiUserId !== 'string' || !aiUserId.trim()) return this.fail(ctx, '请重新登录', 50000);
		if (options.manage && aiCanManage !== true) return this.fail(ctx, '没有操作权限', 40301);
		try {
			await app.ai.ready;
			await handle();
		} catch (error) {
			this.fail(ctx, safeMessage(error, options.fallback), error instanceof AiError ? error.code : 50000);
		}
	}

	private async runResponse(
		ctx: Context, streaming: boolean, blocks: boolean | undefined, run: (hooks: ResponseHooks) => Promise<RunResult>
	) {
		const userId = ctx.state.aiUserId;
		const signal = responseSignal(ctx);
		if (signal.aborted) return;
		if (!streaming) {
			ctx.set('Cache-Control', 'no-store');
			return this.success(ctx, await run({ userId, signal }));
		}
		const stream = openSse(ctx, signal);
		void run({
			userId, signal,
			onStep: step => stream.send('step', step),
			onBlock: blocks ? block => stream.send('block', block) : undefined,
			onDelta: text => stream.send('delta', { text })
		}).then(data => stream.send('done', { success: true, data, metadata: {} }))
			.catch(error => stream.send('error', {
				success: false, code: error instanceof AiError ? error.code : 50000, message: safeMessage(error)
			}))
			.finally(stream.close);
	}

	run(ctx: Context, streaming = false): Promise<void> {
		return this.authorized(ctx, async () => {
			const { agent, input, threadId, resume, blocks } = (ctx.request.body ?? {}) as
				{ agent: string; input: string; blocks?: boolean } & Pick<RunHooks, 'threadId' | 'resume'>;
			if (typeof agent !== 'string' || !agent.trim() || typeof input !== 'string' || !input.trim()) {
				throw new AiError('请填写 agent 和 input', 442);
			}
			if (!app.ai.agents.get(agent)) throw new AiError('agent not found: ' + agent, 40402);
			return this.runResponse(ctx, streaming, blocks, hooks =>
				app.ai.orchestrator.run(agent, input, { ...hooks, threadId, resume }));
		});
	}

	pending(ctx: Context) {
		ctx.set('Cache-Control', 'no-store');
		return this.authorized(ctx, async () => {
			const { agent, threadId } = ctx.request.body as { agent: string; threadId: string };
			const record = await app.ai.hitl.pending({ userId: ctx.state.aiUserId, agent }, threadId, responseSignal(ctx));
			this.success(ctx, record ?? null);
		}, { fallback: '暂时无法读取待处理请求' });
	}

	respond(ctx: Context, streaming = false) {
		return this.authorized(ctx, async () => {
			const { agent, blocks, ...reply } = ctx.request.body as HumanReply & { agent: string; blocks?: boolean };
			return this.runResponse(ctx, streaming, blocks, hooks => app.ai.hitl.respond(agent, reply, hooks));
		});
	}

	thread(ctx: Context, action: 'list' | 'get' | 'delete'): Promise<void> {
		ctx.set('Cache-Control', 'no-store');
		return this.authorized(ctx, async () => {
			const { agent, threadId, revision, limit, before } = (ctx.request.body ?? {}) as
				{ agent: string; threadId?: string; revision?: string } & Partial<ThreadQuery>;
			const scope = { userId: ctx.state.aiUserId, agent };
			const signal = responseSignal(ctx);
			const { threads } = app.ai;
			if (action === 'list') return this.success(ctx, await threads.list(scope, { limit, before }, signal));
			if (!threadId) throw new AiError('请填写 threadId', 442);
			if (action === 'get') return this.success(ctx, await threads.get(scope, threadId, signal));
			if (!revision) throw new AiError('请填写 revision', 442);
			await threads.delete(scope, threadId, revision, signal);
			this.success(ctx, { threadId, deleted: true });
		}, { fallback: '暂时无法操作会话，请稍后重试' });
	}

	ingest(ctx: Context): Promise<void> {
		return this.authorized(ctx, async () => {
			const { path } = (ctx.request.body ?? {}) as { path?: string };
			this.success(ctx, await app.ai.rag.ingestFromDirectory(path));
		}, { manage: true });
	}

	trace(ctx: RouterContext): Promise<void> {
		ctx.set('Cache-Control', 'no-store');
		return this.authorized(ctx, async () => {
			const userId = ctx.state.aiUserId;
			let record = await app.ai.trace.load(userId, ctx.params.runId);
			if (record?.threadId && record.pending && record.pending.expiresAt <= Date.now()) {
				await app.ai.hitl.pending({ userId, agent: record.agent }, record.threadId, responseSignal(ctx));
				record = await app.ai.trace.load(userId, ctx.params.runId);
			}
			if (!record) return this.fail(ctx, 'trace not found', 40403);
			this.success(ctx, record);
		});
	}

	listTools(ctx: Context): Promise<void> {
		return this.authorized(ctx, async () => {
			const tools = app.ai.tools.list().map(({ name, description, inputSchema, source }): ToolInfo =>
				({ name, description, inputSchema, source }));
			this.success(ctx, tools);
		});
	}

	graph(ctx: Context): Promise<void> {
		return this.authorized(ctx, async () => this.success(ctx, app.ai.orchestrator.describe()));
	}

	listAgents(ctx: Context): Promise<void> {
		return this.authorized(ctx, async () => {
			const agents = app.ai.agents.list().map(({ name, description, prompt, skills, tools, model, agents }): AgentInfo =>
				({ name, description, prompt: prompt && [...prompt].slice(0, 80).join(''), skills, tools, model, agents }));
			this.success(ctx, agents);
		});
	}

	invoke(ctx: RouterContext): Promise<void> {
		return this.authorized(ctx, async () => {
			const { name } = ctx.params;
			const skill = app.ai.skills.get(name);
			if (!skill) return this.fail(ctx, 'skill not found: ' + name, 40401);
			if (app.ai.hitl.requiresApproval(name)) return this.fail(ctx, '此技能需要在 Agent 会话中确认', 40302);
			const input = ctx.request.body;
			const { ok, errors } = validateInput(skill.inputSchema, input);
			if (!ok) return this.fail(ctx, 'skill input invalid: ' + errors, 442);
			try {
				const result = await skill.execute(input, { app, userId: ctx.state.aiUserId, runId: 'invoke-' + Date.now() });
				this.success(ctx, sanitize(result));
			} catch (error) {
				this.fail(ctx, publicSkillError(error), 50000);
			}
		}, { manage: true });
	}

	chat(ctx: Context, stream = false): Promise<void> {
		return this.authorized(ctx, async () => {
			const { message } = (ctx.request.body ?? {}) as { message?: unknown };
			if (typeof message !== 'string' || !message.trim()) return this.fail(ctx, 'message 不能为空', 442);
			const messages: LlmMessage[] = [{ role: 'user', content: message }];
			const model = resolveLlmConfig(app).default;
			const signal = responseSignal(ctx);
			if (signal.aborted) return;
			if (stream) {
				const chunks = app.ai.llm.stream(messages, { signal });
				// 必须让 Koa 先拿到响应流，不能等待整段模型输出。
				void writeChat(openSse(ctx, signal), chunks, model);
				return;
			}
			const result = await app.ai.llm.chat(messages, { signal });
			this.success(ctx, { output: cleanText(result.message.content ?? ''), model });
		});
	}
};
