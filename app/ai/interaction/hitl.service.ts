import { isDeepStrictEqual } from 'node:util';
import type {
	AgentCatalog, HumanBlock, HumanDecision, HumanInteractions, HumanReply, MemoryScope, ResponseHooks, RunHooks, RunResult, TraceRecord
} from '../../../types/ai.d.ts';
import type { ThreadQueue } from '../memory/thread-queue.ts';
import type { InteractionStore } from '../store/file-interaction.store.ts';
import type { TraceService } from '../trace/trace.service.ts';
import type { HumanPolicy } from './policy.ts';
import { changed, checkedCursor, type Continuation, type InteractionWriter, type Pause } from './continuation.ts';
import { assertId } from '../store/internal/files.ts';
import { cleanText } from '../sanitize.ts';
import { AiError } from '../errors.ts';

interface Dependencies {
	policy: HumanPolicy;
	queue: ThreadQueue;
	trace: TraceService;
	agents: AgentCatalog;
	guard(input: string): unknown;
	resolve(): InteractionStore;
	resume(continuation: Continuation, hooks: RunHooks): Promise<RunResult>;
}

function validateReply(card: HumanBlock, reply: HumanReply, guard: Dependencies['guard']): HumanDecision | undefined {
	const invalid = () => new AiError('请按当前卡片的要求作答', 442);
	const { action } = reply;
	const keys = ['threadId', 'requestId', 'action'];
	if (action === 'answer') keys.push('answer');
	if (Object.keys(reply).some(key => !keys.includes(key))) throw invalid();
	if (action === 'cancel') return;
	if (card.type === 'approval' && (action === 'approve' || action === 'reject')) return { action };
	if (card.type !== 'question' || action !== 'answer' || typeof reply.answer !== 'string') throw invalid();
	const answer = card.choices ? reply.answer : reply.answer.trim();
	if (!answer.trim() || answer.length > 2000 || cleanText(answer) !== answer || guard(answer)
		|| (card.choices && !card.choices.includes(answer))) throw invalid();
	return { action, answer };
}

export class HitlService implements HumanInteractions, InteractionWriter {
	private readonly deps: Dependencies;
	private store?: InteractionStore;

	constructor(deps: Dependencies) { this.deps = deps; }

	get ttlMs() { return this.deps.policy.ttlMs; }

	requiresApproval(name: string) { return this.deps.policy.requirement(name) === 'approval'; }

	private storage() { return this.store ??= this.deps.resolve(); }

	private check(scope: MemoryScope, threadId: string) {
		if (typeof scope.userId !== 'string' || !scope.userId.trim()) throw new AiError('请重新登录');
		if (!this.deps.agents.get(scope.agent)) throw new AiError('未找到助手', 40402);
		assertId(threadId);
	}

	async save(scope: MemoryScope, pause: Pause) {
		try {
			await this.storage().save(scope, pause);
		} catch (error) {
			const trace = this.deps.trace;
			const record = await trace.load(scope.userId, pause.runId);
			if (record?.pending?.requestId === pause.requestId) await trace.closeWaiting(scope.userId, record, 'error');
			throw error;
		}
	}

	/** 仅在队首调用，不能递归排队。 */
	private async find(scope: MemoryScope, threadId: string, signal?: AbortSignal, responding = false) {
		if (!this.deps.policy.enabled) return;
		const pause = await this.storage().load(scope, threadId, signal);
		if (!pause) return;
		if (pause.agent !== scope.agent || pause.threadId !== threadId) changed();
		const previous = await this.deps.trace.load(scope.userId, pause.runId);
		signal?.throwIfAborted();
		const card = previous?.pending;
		if (previous?.status !== 'waiting' || previous.runId !== pause.runId || previous.parentRunId
			|| previous.agent !== scope.agent || previous.threadId !== threadId || !card || card.state !== 'waiting'
			|| card.requestId !== pause.requestId || !isDeepStrictEqual(previous.blocks?.at(-1), card)
			|| !Number.isSafeInteger(card.expiresAt)) changed();
		if (Date.now() >= card.expiresAt) {
			await this.close(scope, previous, 'expired');
			if (responding) throw new AiError('请求已过期，请重新发起', 41001);
			return;
		}
		return { pause, previous, card };
	}

	private async close(scope: MemoryScope, previous: TraceRecord, status: 'cancelled' | 'expired') {
		await this.storage().claim(scope, previous.threadId!);
		return this.deps.trace.closeWaiting(scope.userId, previous, status);
	}

	async checkPending(scope: MemoryScope, threadId: string, signal?: AbortSignal) {
		if (await this.find(scope, threadId, signal)) throw new AiError('请先完成或取消本次人工交互', 40902);
	}

	async pending({ userId, agent }: MemoryScope, threadId: string, signal?: AbortSignal) {
		const scope = { userId, agent };
		this.check(scope, threadId);
		return this.deps.queue.run(scope, threadId, async () => (await this.find(scope, threadId, signal))?.previous, signal);
	}

	async respond(agent: string, reply: HumanReply, { signal, userId, onStep, onDelta, onBlock }: ResponseHooks) {
		const scope = { userId, agent };
		const body = { ...reply };
		const { threadId, requestId } = body;
		this.check(scope, threadId);
		assertId(requestId);
		return this.deps.queue.run(scope, threadId, async () => {
			const waiting = await this.find(scope, threadId, signal, true);
			if (!waiting || waiting.card.requestId !== requestId) throw new AiError('请求已处理或不存在', 40903);
			const { card, previous, pause } = waiting;
			const decision = validateReply(card, body, this.deps.guard);
			if (!decision) {
				const closed = await this.close(scope, previous, 'cancelled');
				await onBlock?.(closed.blocks!.at(-1)!);
				return closed;
			}
			pause.cursor = checkedCursor(pause.cursor);
			const call = pause.cursor.messages.at(-1)?.tool_calls?.[pause.cursor.receipts.length];
			if (pause.cursor.iteration !== card.round || call?.id !== card.callId || call.function.name !== card.name) changed();
			signal?.throwIfAborted();
			// 先在同一个会话队列内领取，再恢复图。进程退出或模型失败后绝不重新发放决定。
			await this.storage().claim(scope, threadId);
			return this.deps.resume({ previous, pause, decision }, { userId, signal, threadId, onStep, onDelta, onBlock });
		}, signal);
	}
}
