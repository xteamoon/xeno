import path from 'node:path';
import scanFiles from '../../xeno-core/utils/scan-files.ts';
import loadModule from '../../xeno-core/utils/load-module.ts';

export function validName(name: unknown): name is string {
	return typeof name === 'string' && /^[a-zA-Z0-9_-]+$/.test(name);
}

// 只加载约定的后缀。保留文件来源，避免重名时悄悄覆盖先注册的定义。
export function scanDefinitions<T extends { name: string }>(
	dir: string, kind: string, prepare: (value: T) => T | undefined
): Map<string, T> {
	const definitions = new Map<string, T>();
	const paths = new Map<string, string>();
	for (const file of scanFiles(path.resolve(dir), `**/*.${kind}.{js,ts}`)) {
		const raw = loadModule<T>(file);
		const value = validName(raw?.name) ? prepare(raw) : undefined;
		if (!value) {
			throw new Error(`[ai] invalid ${kind}: ${file}`);
		}
		const previous = paths.get(value.name);
		if (previous) throw new Error(`[ai] duplicate ${kind} ${value.name}: ${previous} and ${file}`);
		paths.set(value.name, file);
		definitions.set(value.name, value);
	}
	return definitions;
}
