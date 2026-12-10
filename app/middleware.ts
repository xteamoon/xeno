import path from 'node:path';
import type { Middleware } from 'koa';
import koaStatic from 'koa-static';
import koaNunjucks from 'koa-nunjucks-2';
import bodyParser from 'koa-bodyparser';
import { PKG_ROOT } from '../xeno-core/utils/pkg-root.ts';
import type { XenoApp } from '../types/app.ts';

export default (app: XenoApp): void => {
	// 配置静态根目录：xeno 自带静态资源（非代码资源，经包根定位）+ 业务静态资源
	app.use(koaStatic(path.resolve(PKG_ROOT, './app/public')));
	app.use(koaStatic(path.resolve(process.cwd(), './app/public')));

	// 模板渲染引擎
	app.use(koaNunjucks({
		ext: 'tpl',
		path: path.resolve(process.cwd(), './app/public'),
		nunjucksConfig: {
			noCache: true,
			trimBlocks: true
		}
	}));

	// 引入 ctx.body 解析中间件
	// 原 JS 写的是 formList: '1000mb'（拼写错误，koa-bodyparser 不识别，实际一直是默认上限）
	// 迁移保持现有行为；如需放开表单大小应改为 formLimit，属于行为变更，另行决定
	app.use(bodyParser({
		enableTypes: [ 'form', 'json', 'text' ]
	}));

	const middlewares = app.middlewares as Record<string, Middleware>;

	// 引入异常捕获中间件
	app.use(middlewares.errorHandler);

	// 引入签名合法性校验
	app.use(middlewares.apiSignVerify);

	// 引入 API 参数校验
	app.use(middlewares.apiParamsVerify);

	// 引入 项目处理中间件
	app.use(middlewares.projectHandler);
};
