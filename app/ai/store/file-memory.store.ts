import path from 'node:path';
import type { MemoryScope, MemoryStore, ThreadCheckpoint } from '../../../types/ai.d.ts';
import { assertId, partition, readJson, replaceJson } from './internal/files.ts';

export class FileMemoryStore implements MemoryStore {
	private readonly root: string;
	constructor(root: string) { this.root = root; }

	private file({ userId, agent }: MemoryScope, threadId: string) {
		assertId(threadId);
		return path.join(this.root, partition(userId, agent), threadId + '.json');
	}
	async load(scope: MemoryScope, threadId: string) {
		return readJson<ThreadCheckpoint>(this.file(scope, threadId));
	}
	async save(scope: MemoryScope, checkpoint: ThreadCheckpoint) {
		await replaceJson(this.file(scope, checkpoint.threadId), checkpoint);
	}
}
