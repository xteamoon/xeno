function isPlainObject(value: unknown): value is Record<string, unknown> {
	if (!value || typeof value !== 'object') return false;
	const prototype = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
}

// 只有普通对象才按键合并。数组、正则、实例和显式的 null 都是完整的配置值。
export function deepMerge(...sources: unknown[]): unknown {
	let merged: unknown = {};
	for (const source of sources) {
		if (!isPlainObject(source)) {
			merged = source;
			continue;
		}
		const previous = isPlainObject(merged) ? merged : {};
		const entries = Object.entries(source).map(([key, value]) => {
			const current = Object.hasOwn(previous, key) ? previous[key] : undefined;
			return [key, isPlainObject(value) ? deepMerge(current, value) : value];
		});
		merged = { ...previous, ...Object.fromEntries(entries) };
	}
	return merged;
}
