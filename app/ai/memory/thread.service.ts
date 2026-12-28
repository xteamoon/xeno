import type { AgentCatalog, AgentRunner, MemoryScope, ThreadDirectory, ThreadQuery } from '../../../types/ai.d.ts';
import { AiError } from '../errors.ts';
import { assertId } from '../store/internal/files.ts';
import type { Checkpoint } from './checkpoint.ts';
import { ensureThread } from './thread.ts';
import type { ThreadQueue } from './thread-queue.ts';

type CheckPending = (scope: MemoryScope, threadId: string, signal?: AbortSignal) => Promise<void>;

export class ThreadService implements ThreadDirectory {
	private readonly agents: AgentCatalog;
	private readonly queue: ThreadQueue;
	private readonly memory: Checkpoint;
	private readonly checkPending?: CheckPending;

	constructor(agents: AgentCatalog, queue: ThreadQueue, memory: Checkpoint, checkPending?: CheckPending) {
		this.agents = agents;
		this.queue = queue;
		this.memory = memory;
		this.checkPending = checkPending;
	}

	private scope(userId: string, agent: string): MemoryScope {
		if (typeof userId !== 'string' || !userId.trim()) throw new AiError('请重新登录');
		if (typeof agent !== 'string' || !agent.trim()) throw new AiError('请填写 agent', 442);
		if (!this.agents.get(agent)) throw new AiError('agent not found: ' + agent, 40402);
		return { userId, agent };
	}

	async list({ userId, agent }: MemoryScope, { limit = 10, before }: Partial<ThreadQuery> = {}, signal?: AbortSignal) {
		const scope = this.scope(userId, agent);
		if (!Number.isSafeInteger(limit) || limit < 1 || limit > 20) throw new AiError('每页会话数应为 1 到 20', 442);
		if (before !== undefined) {
			if (!Number.isSafeInteger(before?.updatedAt) || before.updatedAt < 0) throw new AiError('会话游标无效', 442);
			assertId(before.threadId);
		}
		signal?.throwIfAborted();
		return this.memory.list(scope, { limit, before }, signal);
	}

	async get({ userId, agent }: MemoryScope, threadId: string, signal?: AbortSignal) {
		const scope = this.scope(userId, agent);
		assertId(threadId);
		return this.queue.run(scope, threadId, () => this.memory.requireExisting(scope, threadId), signal);
	}

	async delete({ userId, agent }: MemoryScope, threadId: string, revision: string, signal?: AbortSignal) {
		const scope = this.scope(userId, agent);
		assertId(threadId);
		assertId(revision);
		return this.queue.run(scope, threadId, async () => {
			if (this.checkPending) await this.checkPending(scope, threadId, signal);
			return this.memory.delete(scope, threadId, revision, signal);
		}, signal);
	}

	/** 同时包住读取、推理、保存和 Trace 收尾。委派不访问根会话。 */
	schedule(runner: AgentRunner): AgentRunner['run'] {
		return async (agent, input, hooks) => {
			if (hooks.resume && (!hooks.threadId || hooks.parentRunId || hooks.depth)) {
				throw new AiError('续问需要根会话的 threadId', 442);
			}
			if (hooks.parentRunId || hooks.depth) return runner.run(agent, input, hooks);
			const scope = this.scope(hooks.userId, agent);
			const options = { ...hooks, threadId: ensureThread(hooks.threadId) };
			const start = () => {
				options.signal?.throwIfAborted();
				return runner.run(agent, input, options);
			};
			// 排队时前一位可能已删除会话。只在队首预读，不再调用会排队的 get。
			const work = options.resume ? () => this.memory.withExisting(scope, options.threadId, start) : start;
			// 随机新建的线程不需要读文件。指定 ID 时必须在队首检查，避免排队期间产生新待办。
			const guarded = this.checkPending && hooks.threadId ? async () => {
				await this.checkPending!(scope, options.threadId, options.signal);
				return work();
			} : work;
			return this.queue.run(scope, options.threadId, guarded, options.signal);
		};
	}
}
