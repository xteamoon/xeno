// 对象按键处理，文本处理常见请求头和赋值形式。业务仍应主动精简返回值。
const secretKey = /^(?:api[-_]?key|password|passwd|secret|access[-_]?token|refresh[-_]?token|token|authorization|cookie|set-cookie|jwtsecrekey|s_sign)$/i;

export function cleanText(value: string): string {
	return value
		.replace(/\b(?:authorization|cookie|set-cookie)\s*[:=]\s*[^\r\n]+/gi, '[redacted]')
		.replace(/(["']?\b(?:api[-_]?key|password|passwd|secret|(?:access[-_]?|refresh[-_]?)?token|s_sign)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}]+)/gi, '$1[redacted]')
		.replace(/\b(?:Bearer\s+[^\s,;]+|sk-[a-z0-9_-]{6,})/gi, '[redacted]');
}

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
