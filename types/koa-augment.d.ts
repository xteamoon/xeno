/**
 * 扩展 koa 的 ctx 类型（本文件是模块，declare module 是「增强」而不是「覆盖」）
 * - 模板中间件（xeno-core/utils/template.ts）挂载 ctx.render
 * - project-handler 挂载 ctx.projKey
 */
import 'koa';

declare module 'koa' {
	interface ExtendableContext {
		render(view: string, data?: Record<string, unknown>): Promise<void>;
		projKey?: string;
	}
}
