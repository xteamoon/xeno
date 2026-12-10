/**
 * 无类型的第三方包（本文件是全局脚本，不要加顶层 import / export）
 */
declare module 'koa-nunjucks-2' {
	import type { Middleware } from 'koa';
	interface KoaNunjucksOptions {
		ext?: string;
		path?: string;
		nunjucksConfig?: Record<string, unknown>;
	}
	export default function koaNunjucks(options?: KoaNunjucksOptions): Middleware;
}
