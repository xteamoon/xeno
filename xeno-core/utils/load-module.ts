import { createRequire } from 'node:module';

const cjsRequire = createRequire(import.meta.url);

/**
 * 统一加载框架 / 业务文件
 * - 支持 .js / .ts，CommonJS（module.exports）与 ESM（export default）
 * - ESM 被 require 时得到命名空间对象，取其 default
 */
export default function loadModule<T = unknown>(file: string): T {
	const mod = cjsRequire(file) as { default?: unknown } | null;
	const isEsmNamespace = !!mod && Object.prototype.toString.call(mod) === '[object Module]';
	if (isEsmNamespace) {
		return (mod.default ?? mod) as T;
	}
	return mod as T;
}

/**
 * 不带扩展名的路径 → 实际存在的 .js 或 .ts 文件；都不存在返回 undefined
 */
export function resolveModuleFile(base: string): string | undefined {
	for (const ext of [ '.js', '.ts' ]) {
		try {
			return cjsRequire.resolve(base + ext);
		} catch {
			// 继续尝试下一个扩展名
		}
	}
	return undefined;
}
