import type { VectorHit, VectorRecord } from '../../../../types/ai.d.ts';
import { AiError } from '../../errors.ts';
import { TopK } from './top-k.ts';

function lengthOf(vector: number[]) {
	if (!Array.isArray(vector) || !vector.length) throw new AiError('向量不能为空');
	for (let i = 0; i < vector.length; i++) {
		if (!Number.isFinite(vector[i])) throw new AiError('向量坐标必须是有限数值');
	}
	// 避免超长数组直接展开超过 JS 函数参数个数限制。
	const block = 32768;
	let length = 0;
	if (vector.length <= block) length = Math.hypot(...vector);
	else {
		for (let start = 0; start < vector.length; start += block) {
			length = Math.hypot(length, ...vector.slice(start, start + block));
		}
	}
	if (!Number.isFinite(length)) throw new AiError('向量长度超出范围');
	return length;
}

function cosine(a: number[], b: number[], aLength: number, bLength: number) {
	if (!aLength || !bLength) return 0;
	const scale = aLength * bLength;
	let dot = 0;
	for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
	if (scale && Number.isFinite(scale) && Number.isFinite(dot)) return dot / scale;
	// 极端数值的长度相乘可能溢出或下溢。常规数据保持原有乘加和最后除法的次序。
	let normalized = 0;
	for (let i = 0; i < a.length; i++) normalized += (a[i] / aLength) * (b[i] / bLength);
	return normalized;
}

function copyRecord({ id, docId, text, embedding, meta }: VectorRecord): VectorRecord {
	const copy: VectorRecord = { id, docId, text, embedding: embedding.slice() };
	// 文件驱动的元数据以 JSON 为准，避免内存版和重启后读到不同的日期、可选字段。
	if (meta !== undefined) {
		try {
			copy.meta = JSON.parse(JSON.stringify(meta));
		} catch {
			throw new AiError('向量索引元数据不能写入 JSON');
		}
		if (!copy.meta || typeof copy.meta !== 'object' || Array.isArray(copy.meta)) {
			throw new AiError('向量索引元数据必须是对象');
		}
	}
	return copy;
}

/** 记录与向量长度始终属于同一个索引版本。不改变磁盘上的 VectorRecord[] 格式。 */
export class VectorIndex {
	readonly records: VectorRecord[];
	private readonly lengths: Float64Array;

	constructor(records: VectorRecord[], source: 'file' | 'input') {
		if (!Array.isArray(records)) throw new AiError('向量索引格式错误');
		this.lengths = new Float64Array(records.length);
		this.records = source === 'file' ? records : [];
		for (let i = 0; i < records.length; i++) {
			const row = records[i];
			if (typeof row?.id !== 'string' || typeof row.docId !== 'string' || typeof row.text !== 'string'
				|| (row.meta !== undefined && (!row.meta || typeof row.meta !== 'object' || Array.isArray(row.meta)))) {
				throw new AiError('向量索引记录异常');
			}
			if (!Array.isArray(row.embedding)) throw new AiError('向量索引记录异常');
			const owned = source === 'input' ? copyRecord(row) : row;
			if (i && owned.embedding.length !== this.records[0].embedding.length) throw new AiError('向量维度不同，请重新灌库');
			this.lengths[i] = lengthOf(owned.embedding);
			if (source === 'input') this.records.push(owned);
		}
	}

	query(vector: number[], topK: number): VectorHit[] {
		const length = lengthOf(vector);
		if (!this.records.length) return [];
		if (this.records[0].embedding.length !== vector.length) throw new AiError('向量维度不同，请重新灌库');
		const best = new TopK(topK);
		for (let i = 0; i < this.records.length; i++) {
			best.offer(i, cosine(vector, this.records[i].embedding, length, this.lengths[i]));
		}
		return best.finish().map(({ position, score }) => {
			const { id, docId, text, meta } = this.records[position];
			const hit: VectorHit = { id, docId, text, score };
			if (meta !== undefined) hit.meta = structuredClone(meta);
			return hit;
		});
	}
}
