import path from 'node:path';
import type { VectorRecord, VectorStore } from '../../../types/ai.d.ts';
import { readJson, replaceJson } from './internal/files.ts';
import { AiError } from '../errors.ts';

function cosine(a: number[], b: number[]) {
	if (a.length !== b.length) throw new AiError('向量维度不同，请重新灌库');
	const norm = Math.hypot(...a) * Math.hypot(...b);
	return norm ? a.reduce((sum, x, i) => sum + x * b[i], 0) / norm : 0;
}

export class FileVectorStore implements VectorStore {
	private readonly file: string;
	private records?: VectorRecord[];
	constructor(root: string) { this.file = path.join(root, 'index.json'); }

	async replaceAll(records: VectorRecord[]) {
		if (!records.length) throw new AiError('不能写入空索引');
		await replaceJson(this.file, records);
		this.records = records;
	}

	async query(embedding: number[], topK: number) {
		if (!this.records) {
			const initial = await readJson<VectorRecord[]>(this.file);
			this.records ??= initial ?? [];
		}
		return this.records.map(({ embedding: vector, ...record }) => ({ ...record, score: cosine(embedding, vector) }))
			.sort((a, b) => b.score - a.score).slice(0, topK);
	}
}
