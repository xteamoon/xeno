import type { RouterContext } from '@koa/router';
import type { XenoApp } from '../../types/app.ts';

export default (app: XenoApp) => {
	return class ViewController {
		/**
		 * 渲染页面
		 * @param {object} ctx 上下文
		 */
		async renderPage(ctx: RouterContext): Promise<void> {
			const { query } = ctx.request;
			app.logger.info(`[ViewController] query: ${JSON.stringify(query)}`);
			app.logger.info(`[ViewController] params: ${JSON.stringify(ctx.params)}`);
			await ctx.render(`dist/entry.${ctx.params.page}`, {
				projKey: ctx.query?.proj_key,
				name: app.options?.name,
				env: app.env.get(),
				options: JSON.stringify(app.options)
			});
		}
	};
};
