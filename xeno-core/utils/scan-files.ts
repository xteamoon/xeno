import path from 'node:path';
import glob from 'glob';

/**
 * 扫描目录下所有 .js / .ts 文件（不含 .d.ts）
 * 同一路径同时存在 .js 与 .ts 时直接报错，不静默二选一
 */
export default function scanFiles(dir: string, pattern = '**/*.{js,ts}'): string[] {
	const files = glob.sync(path.resolve(dir, pattern)).filter(file => !file.endsWith('.d.ts'));

	const seen = new Map<string, string>();
	files.forEach(file => {
		const base = file.replace(/\.(js|ts)$/, '');
		const exist = seen.get(base);
		if (exist) {
			throw new Error(`[xeno] duplicate module: ${exist} and ${file}`);
		}
		seen.set(base, file);
	});

	return files;
}

/**
 * 文件路径 → 挂载名：custom-module/custom-file.js => [ 'customModule', 'customFile' ]
 */
export function toModuleNames(file: string, dirName: string): string[] {
	const full = path.resolve(file);
	const marker = `${dirName}${path.sep}`;
	const name = full.substring(full.lastIndexOf(marker) + marker.length, full.lastIndexOf('.'));
	return name
		.replace(/[_-][a-z]/ig, s => s.substring(1).toUpperCase())
		.split(path.sep);
}

/**
 * 按路径层级挂载到对象树上
 */
export function mountByNames(tree: Record<string, unknown>, names: string[], value: unknown): void {
	let node = tree;
	names.forEach((key, index) => {
		if (index === names.length - 1) {
			node[key] = value;
			return;
		}
		if (!node[key]) {
			node[key] = {};
		}
		node = node[key] as Record<string, unknown>;
	});
}
