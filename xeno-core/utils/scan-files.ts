import fs from 'node:fs';
import path from 'node:path';

export interface GlobFilesOptions {
	excludeDts?: boolean;
}

const alphasort = (a: string, b: string): number => a.localeCompare(b, 'en');

function isMatchedFile(entry: fs.Dirent, fullPath: string): boolean {
	if (entry.isFile()) {
		return true;
	}
	if (!entry.isSymbolicLink()) {
		return false;
	}
	try {
		return fs.statSync(fullPath).isFile();
	} catch {
		return false;
	}
}

/**
 * 扫描目录下匹配 pattern 的文件（支持单个或批量 pattern，底层由 fs.globSync 处理递归）
 * 保留 glob 7 的英文 localeCompare 排序、缺失/空目录返回 []，并安全忽略断链软链
 */
export function globFiles(
	dir: string,
	pattern: string | readonly string[],
	options: GlobFilesOptions = {}
): string[] {
	const root = path.resolve(dir);
	if (!fs.existsSync(root)) {
		return [];
	}

	const { excludeDts = false } = options;
	const seen = new Set<string>();
	for (const entry of fs.globSync(pattern, { cwd: root, withFileTypes: true })) {
		if (excludeDts && entry.name.endsWith('.d.ts')) {
			continue;
		}
		const fullPath = path.join(entry.parentPath, entry.name);
		if (!seen.has(fullPath) && isMatchedFile(entry, fullPath)) {
			seen.add(fullPath);
		}
	}

	return Array.from(seen).sort(alphasort);
}

/**
 * 扫描目录下所有 .js / .ts 文件（不含 .d.ts）
 * 同一路径同时存在 .js 与 .ts 时直接报错，不静默二选一
 */
export default function scanFiles(dir: string, pattern: string | readonly string[] = '**/*.{js,ts}'): string[] {
	const files = globFiles(dir, pattern, { excludeDts: true });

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
