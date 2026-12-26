import path from 'node:path';
import type { VectorRecord, VectorStore } from '../../../types/ai.d.ts';
import { readJson, replaceJson } from './internal/files.ts';
import { SharedLoad } from './internal/shared-load.ts';
import { AiError } from '../errors.ts';

function cosine(a: number[], b: number[]) {
	if (a.length !== b.length) throw new AiError('向量维度不同，请重新灌库');
	const norm = Math.hypot(...a) * Math.hypot(...b);
	return norm ? a.reduce((sum, x, i) => sum + x * b[i], 0) / norm : 0;
}

export class FileVectorStore implements VectorStore {
	private readonly file: string;
	private readonly loading = new SharedLoad<VectorRecord[]>();
	private records?: VectorRecord[];
	constructor(root: string) { this.file = path.join(root, 'index.json'); }

	async replaceAll(records: VectorRecord[]) {
		if (!records.length) throw new AiError('不能写入空索引');
		await replaceJson(this.file, records);
		this.loading.forget(this.file);
		this.records = records;
	}

	async query(embedding: number[], topK: number, signal?: AbortSignal) {
		signal?.throwIfAborted();
		const records = this.records ?? await this.loading.run(this.file,
			async shared => (await readJson<VectorRecord[]>(this.file, undefined, shared)) ?? [],
			value => { this.records = value; }, signal);
		signal?.throwIfAborted();
		return records.map(({ embedding: vector, ...record }) => ({ ...record, score: cosine(embedding, vector) }))
			.sort((a, b) => b.score - a.score).slice(0, topK);
	}
}
