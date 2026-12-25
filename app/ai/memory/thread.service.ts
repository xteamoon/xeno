import type { AgentCatalog, AgentRunner, MemoryScope } from '../../../types/ai.d.ts';
import { AiError } from '../errors.ts';
import { ensureThread } from './thread.ts';
import type { ThreadQueue } from './thread-queue.ts';

export class ThreadService {
	private readonly agents: AgentCatalog;
	private readonly queue: ThreadQueue;

	constructor(agents: AgentCatalog, queue: ThreadQueue) {
		this.agents = agents;
		this.queue = queue;
	}

	private scope(userId: string, agent: string): MemoryScope {
		if (!userId?.trim()) throw new AiError('请重新登录');
		if (!this.agents.get(agent)) throw new AiError('agent not found: ' + agent, 40402);
		return { userId, agent };
	}

	/** 同时包住读取、推理、保存和 Trace 收尾。委派不访问根会话。 */
	schedule(runner: AgentRunner): AgentRunner['run'] {
		return async (agent, input, hooks) => {
			if (hooks.parentRunId || hooks.depth) return runner.run(agent, input, hooks);
			const scope = this.scope(hooks.userId, agent);
			const options = { ...hooks, threadId: ensureThread(hooks.threadId) };
			return this.queue.run(scope, options.threadId, () => runner.run(agent, input, options), options.signal);
		};
	}
}
