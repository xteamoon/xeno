type Waiter<T> = {
	resolve(value: T): void;
	reject(error: unknown): void;
	cleanup(): void;
};
type Flight<T> = { controller: AbortController; waiting: Set<Waiter<T>> };

/** 只共享进行中的读取。缓存是否驻留、如何淘汰和何时失效由各个存储决定。 */
export class SharedLoad<T> {
	private readonly active = new Map<string, Flight<T>>();

	get size() { return this.active.size; }

	/** 成功写入后，新查询不再等待旧读取。已在等待的人仍能接收该次读取的结果。 */
	forget(key: string) {
		this.active.delete(key);
	}

	run(key: string, load: (signal: AbortSignal) => Promise<T>, publish: (value: T) => void, signal?: AbortSignal): Promise<T> {
		if (signal?.aborted) return Promise.reject(signal.reason);
		let flight = this.active.get(key);
		if (!flight) {
			flight = { controller: new AbortController(), waiting: new Set() };
			this.active.set(key, flight);
			void this.start(key, flight, load, publish);
		}
		return new Promise<T>((resolve, reject) => {
			const waiter = { resolve, reject, cleanup: () => signal?.removeEventListener('abort', cancel) };
			const cancel = () => {
				flight.waiting.delete(waiter);
				if (!flight.waiting.size) {
					if (this.active.get(key) === flight) this.forget(key);
					flight.controller.abort();
				}
				reject(signal?.reason);
			};
			flight.waiting.add(waiter);
			signal?.addEventListener('abort', cancel, { once: true });
		});
	}

	private async start(key: string, flight: Flight<T>, load: (signal: AbortSignal) => Promise<T>, publish: (value: T) => void) {
		// 先登记所有同步到达的等待者，读取函数即使同步抛错也只执行一次。
		await Promise.resolve();
		const { signal } = flight.controller;
		try {
			signal.throwIfAborted();
			const result = await load(signal);
			signal.throwIfAborted();
			if (this.active.get(key) === flight) publish(result);
			for (const waiter of flight.waiting) waiter.resolve(result);
		} catch (error) {
			for (const waiter of flight.waiting) waiter.reject(error);
		} finally {
			if (this.active.get(key) === flight) this.forget(key);
			for (const waiter of flight.waiting) waiter.cleanup();
			flight.waiting.clear();
		}
	}
}
