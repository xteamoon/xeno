import type { MemoryScope, MemoryStore, ThreadCheckpoint } from '../../../types/ai.d.ts';
import { truncate } from './thread.ts';

export class Checkpoint {
	private readonly resolve: () => MemoryStore;
	private readonly limit: number;
	private store?: MemoryStore;
	constructor(resolve: () => MemoryStore, limit: number) {
		this.resolve = resolve;
		this.limit = limit;
	}

	async load(scope: MemoryScope, threadId: string): Promise<ThreadCheckpoint> {
		const store = this.store ??= this.resolve();
		const saved = await store.load(scope, threadId);
		return { threadId, updatedAt: saved?.updatedAt ?? 0, messages: truncate(saved?.messages ?? [], this.limit) };
	}

	async save(scope: MemoryScope, checkpoint: ThreadCheckpoint) {
		const store = this.store ??= this.resolve();
		await store.save(scope, { ...checkpoint, messages: truncate(checkpoint.messages, this.limit) });
	}
}
