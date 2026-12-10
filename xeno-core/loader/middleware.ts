import path from 'node:path';
import loadModule from '../utils/load-module.ts';
import scanFiles, { toModuleNames, mountByNames } from '../utils/scan-files.ts';
import type { XenoApp, AppFactory } from '../../types/app.ts';

/**
 * middleware loader
 * @param {object} app Koa 实例
 *
 * 加载所有 middleware，可通过 'app.middlewares.${目录}.${文件}' 访问
 *
   例子：
   app/middleware
     |
     | -- custom-module
              |
              |  -- custom-middleware.js

   => app.middlewares.customModule.customMiddleware
 *
 */
export default (app: XenoApp): void => {
	const middlewares: Record<string, unknown> = {};

	// 读取 xeno/app/middleware 与 业务/app/middleware 下所有的 .js / .ts 文件
	const dirs = [
		path.resolve(import.meta.dirname, '../../app/middleware'),
		path.resolve(app.businessPath, './middleware')
	];
	dirs.forEach(dir => {
		scanFiles(dir).forEach(file => {
			const middleware = loadModule<AppFactory<unknown>>(path.resolve(file))(app);
			mountByNames(middlewares, toModuleNames(file, 'middleware'), middleware);
		});
	});

	app.middlewares = middlewares;
};
