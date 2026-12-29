import { cleanText, secretKey } from './text-redactor.ts';
import type { RetrievalSummary } from '../../types/ai.d.ts';
export { cleanText } from './text-redactor.ts';

export function sanitize<T>(value: T): T {
	if (value === undefined) return value;
	return JSON.parse(JSON.stringify(value, (key, item: unknown) => {
		if (secretKey.test(key)) return '[redacted]';
		return typeof item === 'string' ? cleanText(item) : item;
	})) as T;
}

export function publicSkillError(error: unknown): string {
	if (error instanceof Error && 'publicMessage' in error && typeof error.publicMessage === 'string') {
		return cleanText(error.publicMessage).slice(0, 200);
	}
	return '技能执行失败';
}

export const SUMMARY_BYTES = 2048;

const jsonBytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

// 按码点截取。JSON 字符串内的换行、引号和反斜杠还要计入转义开销。
function shorten(value: string, bytes: number, json = false) {
	const cost = (s: string) => json ? jsonBytes(s) - 2 : Buffer.byteLength(s);
	if (value.length <= bytes && cost(value) <= bytes) return value;
	let end = 0;
	let left = bytes - Buffer.byteLength('…');
	for (const char of value) {
		left -= cost(char);
		if (left < 0) break;
		end += char.length;
	}
	return value.slice(0, end) + '…';
}

function isRetrieval(value: unknown): value is RetrievalSummary {
	if (!value || typeof value !== 'object' || !('hits' in value) || Object.keys(value).length !== 1) return false;
	return Array.isArray(value.hits) && value.hits.every(hit =>
		typeof hit?.docId === 'string' && typeof hit.text === 'string' && Number.isFinite(hit.score) && Object.keys(hit).length === 3);
}

function summarizeHits({ hits }: RetrievalSummary): RetrievalSummary {
	// 超长结果为每个来源预留约 128 字节。短条目未用完的预算留给后续来源。
	const count = Math.min(hits.length, Math.floor(SUMMARY_BYTES / 128));
	const result: RetrievalSummary = { hits: [], truncated: true };
	if (count < hits.length) result.omitted = hits.length - count;
	let remaining = SUMMARY_BYTES - jsonBytes(result) - (count - 1); // 数组分隔逗号
	for (let i = 0; i < count; i++) {
		const { docId, score, text } = hits[i];
		const hit = { docId: '', score, text: '' };
		const budget = Math.floor(remaining / (count - i)) - jsonBytes(hit);
		hit.docId = shorten(docId, budget - 3, true);
		hit.text = shorten(text, budget - (jsonBytes(hit.docId) - 2), true);
		remaining -= jsonBytes(hit);
		result.hits.push(hit);
	}
	return result;
}

export function summary(value: unknown): unknown {
	if (value === undefined) return;
	const safe = sanitize(value);
	const text = JSON.stringify(safe);
	if (Buffer.byteLength(text) <= SUMMARY_BYTES) return safe;
	return isRetrieval(safe) ? summarizeHits(safe) : shorten(text, SUMMARY_BYTES);
}
