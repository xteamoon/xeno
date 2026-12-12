import path from 'node:path';
import type { TraceRecord, TraceStore } from '../../../types/ai.d.ts';
import { assertId, partition, readJson, replaceJson } from './internal/files.ts';

export class FileTraceStore implements TraceStore {
	private readonly root: string;
	constructor(rootDir: string) {
		this.root = rootDir;
	}
	private file(userId: string, runId: string) {
		assertId(runId);
		return path.join(this.root, partition(userId), runId + '.json');
	}
	save(userId: string, record: TraceRecord) {
		return replaceJson(this.file(userId, record.runId), record);
	}
	load(userId: string, runId: string) {
		return readJson<TraceRecord>(this.file(userId, runId));
	}
}
