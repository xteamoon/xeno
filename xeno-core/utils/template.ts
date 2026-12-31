import path from 'node:path';
import type { Middleware } from 'koa';
import _ from 'lodash';
import nunjucks from 'nunjucks';

export default function createTemplateMiddleware(templateRoot: string): Middleware {
	const searchPath = path.resolve(process.cwd(), templateRoot);
	// 每实例独立 FileSystemLoader + Environment，不调用 nunjucks.configure() 避免污染全局状态
	const loader = new nunjucks.FileSystemLoader(searchPath, { noCache: true });
	const env = new nunjucks.Environment(loader, { trimBlocks: true });

	return async (ctx, next) => {
		if ((ctx as { render?: unknown }).render) {
			throw new Error('ctx.render is already defined');
		}

		ctx.render = async (view: string, context?: Record<string, unknown>): Promise<void> => {
			const mergedContext = _.merge({}, ctx.state, context);
			const html = env.render(`${view}.tpl`, mergedContext);
			ctx.type = 'html';
			ctx.body = html;
		};

		return next();
	};
}
