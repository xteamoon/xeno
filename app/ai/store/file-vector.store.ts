import path from 'node:path';
import type { VectorRecord, VectorStore } from '../../../types/ai.d.ts';
import { readJson, replaceJson } from './internal/files.ts';
import { SharedLoad } from './internal/shared-load.ts';
import { copyRecords, VectorIndex } from './internal/vector-index.ts';
import { AiError } from '../errors.ts';

export class FileVectorStore implements VectorStore {
	private readonly file: string;
	private readonly loading = new SharedLoad<VectorIndex>();
	private current?: VectorIndex;
	private writing = Promise.resolve();
	constructor(root: string) { this.file = path.join(root, 'index.json'); }

	async replaceAll(records: VectorRecord[]) {
		if (!records?.length) throw new AiError('不能写入空索引');
		// 等待前一次写入之前就要取得独立快照，否则调用者仍能修改待写数据。
		const snapshot = copyRecords(records);
		const write = this.writing.then(async () => {
			const next = await VectorIndex.prepare(snapshot);
			await replaceJson(this.file, next.records);
			this.loading.forget(this.file);
			this.current = next;
		});
		// 将失败交给本次调用者，后续写入仍可执行。
		this.writing = write.catch(() => {});
		return write;
	}

	async query(embedding: number[], topK: number, signal?: AbortSignal) {
		signal?.throwIfAborted();
		if (!Number.isSafeInteger(topK) || topK < 1) throw new AiError('topK 必须为正整数');
		if (!Array.isArray(embedding)) throw new AiError('查询向量格式错误');
		const question = embedding.slice();
		const index = this.current ?? await this.loading.run(this.file, async shared => {
			const rows = await readJson<VectorRecord[]>(this.file, undefined, shared);
			return VectorIndex.prepare(rows === undefined ? [] : rows, shared);
		}, value => { this.current = value; }, signal);
		signal?.throwIfAborted();
		return index.query(question, topK, signal);
	}
}
