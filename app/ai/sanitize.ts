import { cleanText, secretKey } from './text-redactor.ts';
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

export function summary(value: unknown): unknown {
	if (value === undefined) return;
	const safe = sanitize(value);
	const text = JSON.stringify(safe);
	return Buffer.byteLength(text) > SUMMARY_BYTES ? Buffer.from(text).subarray(0, SUMMARY_BYTES - 3).toString('utf8') + '…' : safe;
}
