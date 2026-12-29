import type {
	AgentCatalog, AgentDefinition, AgentRunner, HumanBlock, LlmMessage, LlmToolCall, LlmToolSpec, RunHooks,
	RunResult, SkillCatalog, Step, ToolCatalog, TraceStatus
} from '../../../types/ai.d.ts';
import type { TraceService } from '../trace/trace.service.ts';
import type { Execution, Executor } from './executor.ts';
import { toToolSpec } from '../skill/skill.scanner.ts';
import { AiError } from '../errors.ts';
import type { Checkpoint } from '../memory/checkpoint.ts';
import { appendTurn, ensureThread, toLlmMessages } from '../memory/thread.ts';
import { cleanText, sanitize } from '../sanitize.ts';
import { createDeltaRedactor } from '../text-redactor.ts';
import { RunBlocks } from '../blocks/run-blocks.ts';
import type { Continuation, Cursor, InteractionWriter, Pause, Position } from '../interaction/continuation.ts';
import { changed, checkedCursor, resolveCard } from '../interaction/continuation.ts';
import { sessionExecutor } from '../interaction/session-executor.ts';
export { summary } from '../sanitize.ts';

export interface RuntimeDeps {
	memory?: Checkpoint;
	agents: AgentCatalog;
	skills: SkillCatalog;
	tools: ToolCatalog;
	trace: TraceService;
	executor: Executor;
	interaction?: InteractionWriter;
	guard?: (input: string) => { rule: string; output: string } | undefined;
}

export interface Session {
	runId: string;
	agent: AgentDefinition;
	messages: LlmMessage[];
	tools: LlmToolSpec[];
	hooks: RunHooks;
	blocks?: RunBlocks;
	cursor?: Cursor;
	record(step: Omit<Step, 'at' | 'agent'>, callId?: string): Promise<Step>;
	execute(call: LlmToolCall, position?: Position): Promise<Execution>;
}

export type Answer = { output: string; status: 'completed' | 'limited' }
	| { status: 'waiting'; pending: HumanBlock; cursor: Cursor };

// 两种规划器共用公开输出边界。先交付本轮剩余正文，再公布完整块或下一步。
function publicHooks(hooks: RunHooks): RunHooks {
	const { onDelta, onStep, onBlock, signal } = hooks;
	if (!onDelta) return hooks;
	const text = createDeltaRedactor();
	const send = async (part: string) => {
		if (!part) return;
		signal?.throwIfAborted();
		await onDelta(part);
		signal?.throwIfAborted();
	};
	return {
		...hooks,
		onDelta: part => send(text.write(part)),
		onStep: async step => { await send(text.finish()); await onStep?.(step); },
		onBlock: onBlock && (async block => { await send(text.finish()); await onBlock(block); })
	};
}

// 一次运行的生命周期不依赖具体的循环实现。上下文全部在 run 的局部作用域里。
export abstract class AgentLifecycle implements AgentRunner {
	protected readonly deps: RuntimeDeps;
	protected readonly structured: boolean = false;

	constructor(deps: RuntimeDeps) {
		this.deps = deps;
	}

	protected abstract iterate(session: Session): Promise<Answer>;

	protected declarations(agent: AgentDefinition): LlmToolSpec[] {
		const { skills, tools } = this.deps;
		const specs = skills.toToolsPayload(agent.skills);
		for (const name of agent.tools) {
			const tool = tools.get(name);
			if (tool) specs.push(toToolSpec(tool));
		}
		return specs;
	}

	async run(agentName: string, input: string, client: RunHooks, continuation?: Continuation): Promise<RunResult> {
		const hooks = publicHooks(client);
		const { agents, trace, executor, guard } = this.deps;
		const agent = agents.get(agentName);
		if (!agent) throw new AiError('agent not found: ' + agentName, 40402);
		if (!hooks.userId?.trim()) throw new AiError('请重新登录');
		const scope = { userId: hooks.userId, agent: agentName };
		const threadId = ensureThread(hooks.threadId);
		const root = !hooks.parentRunId && !hooks.depth;
		const memory = root ? this.deps.memory : undefined;
		const interaction = root && this.structured ? this.deps.interaction : undefined;
		const previous = continuation?.previous;
		const runId = previous ? trace.resume(hooks.userId, previous)
			: trace.start(hooks.userId, agentName, input, threadId, hooks.parentRunId);
		const steps: Step[] = [...(previous?.steps ?? [])];
		const blocks = this.structured ? new RunBlocks(runId, hooks.onBlock, previous?.blocks) : undefined;
		let pending: HumanBlock | undefined;
		let pause: Pause | undefined;
		let status: TraceStatus = 'error';
		let output = '';
		const result = (): RunResult => blocks
			? { runId, threadId, output, steps, status, blocks: blocks.items, ...(pending && { pending }) }
			: { runId, threadId, output, steps };
		const record: Session['record'] = async (data, callId) => {
			hooks.signal?.throwIfAborted();
			const step = sanitize({ ...data, at: Date.now(), agent: agentName });
			steps.push(step);
			trace.addStep(runId, step);
			await hooks.onStep?.(step);
			await blocks?.step(step, callId);
			return step;
		};
		try {
			if (continuation) {
				if (!blocks || !interaction || !previous?.pending) changed();
				await blocks.human(resolveCard(previous.pending, continuation.decision));
			}
			hooks.signal?.throwIfAborted();
			const blocked = guard?.(input);
			if (blocked) {
				await record({ type: 'guardrail', name: blocked.rule, status: 'blocked', round: 1 });
				status = 'blocked';
				output = cleanText(blocked.output);
				await blocks?.text(1, output);
				return result();
			}
			const messages: LlmMessage[] = [];
			if (agent.prompt) messages.push({ role: 'system', content: agent.prompt });
			const checkpoint = await memory?.load(scope, threadId);
			if (continuation && checkpoint?.revision !== continuation.pause.revision) changed();
			hooks.signal?.throwIfAborted();
			if (checkpoint) messages.push(...toLlmMessages(checkpoint));
			const user = cleanText(input);
			messages.push({ role: 'user', content: user });
			const tools = this.declarations(agent);
			const allowed = new Set(tools.map(tool => tool.function.name));
			const answer = await this.iterate({
				agent, messages, tools, hooks, runId, record, blocks, cursor: continuation?.pause.cursor,
				execute: sessionExecutor(executor, {
					allowed, userId: hooks.userId, runId, agent: agentName, signal: hooks.signal,
					depth: hooks.depth ?? 0, onStep: hooks.onStep
				}, blocks, interaction, continuation)
			});
			hooks.signal?.throwIfAborted();
			if (answer.status === 'waiting') {
				if (!interaction) changed();
				pause = {
					runId, agent: agentName, threadId, revision: checkpoint?.revision,
					requestId: answer.pending.requestId, cursor: checkedCursor(answer.cursor)
				};
				pending = answer.pending;
				status = 'waiting';
				return result();
			}
			output = cleanText(answer.output);
			if (answer.status === 'limited') await blocks?.text((steps.at(-1)?.round ?? 0) + 1, output);
			if (checkpoint) await memory?.save(scope, appendTurn(checkpoint, user, output));
			status = answer.status;
			return result();
		} catch (error) {
			if (hooks.signal?.aborted) status = 'aborted';
			const last = blocks?.items.at(-1);
			if ((last?.type === 'approval' || last?.type === 'question') && last.state === 'waiting') last.state = 'cancelled';
			throw error;
		} finally {
			if (blocks) trace.attach(runId, blocks.items, pending);
			await trace.finish(runId, output, status);
			// 先持久化可回放记录，再发布领取凭据。队列在两次写入完成后才交给下一位。
			if (pause && interaction) await interaction.save(scope, pause);
		}
	}
}
