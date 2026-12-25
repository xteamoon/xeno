import type { MemoryScope } from '../../../types/ai.d.ts';
import { AiError } from '../errors.ts';

export interface ThreadQueueOptions {
	maxPendingPerThread: number;
	threadQueueTimeoutMs: number;
}

type Waiters = Set<() => void>;

/** 存在键即表示有运行者。Set 保留到达顺序，也允许取消时直接移除某位等待者。 */
export class ThreadQueue {
	private readonly active = new Map<string, Waiters>();
	private readonly options: ThreadQueueOptions;

	constructor(options: ThreadQueueOptions) {
		this.options = options;
	}

	get size() { return this.active.size; }

	async run<T>(scope: MemoryScope, threadId: string, work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
		signal?.throwIfAborted();
		const key = JSON.stringify([scope.userId, scope.agent, threadId]);
		let waiting = this.active.get(key);
		if (!waiting) {
			waiting = new Set();
			this.active.set(key, waiting);
		} else {
			// 尚未取得执行权的请求退出时不能释放当前运行者的位置。
			await this.wait(waiting, signal);
		}
		try {
			signal?.throwIfAborted();
			return await work();
		} finally {
			const next = waiting.values().next().value;
			if (next) next();
			else this.active.delete(key);
		}
	}

	private wait(waiting: Waiters, signal?: AbortSignal): Promise<void> {
		if (waiting.size >= this.options.maxPendingPerThread) throw new AiError('会话等待队列已满，请稍后重试', 42901);
		return new Promise((resolve, reject) => {
			function cleanup() {
				waiting.delete(enter);
				clearTimeout(timer);
				signal?.removeEventListener('abort', cancel);
			}
			function enter() {
				cleanup();
				resolve();
			}
			function cancel() {
				cleanup();
				reject(signal?.reason);
			}
			const timer = setTimeout(() => {
				cleanup();
				reject(new AiError('会话等待超时，请稍后重试', 42901));
			}, this.options.threadQueueTimeoutMs);
			waiting.add(enter);
			signal?.addEventListener('abort', cancel, { once: true });
		});
	}
}
