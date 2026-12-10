import path from 'node:path';
import loadModule from '../utils/load-module.ts';
import scanFiles, { toModuleNames, mountByNames } from '../utils/scan-files.ts';
import type { XenoApp, AppFactory } from '../../types/app.ts';

type ControllerClass = new () => unknown;

/**
 * controller loader
 * @param {object} app Koa 实例
 *
 * 加载所有 controller，可通过 'app.controller.${目录}.${文件}' 访问
 *
   例子：
   app/controller
     |
     | -- custom-module
              |
              |  -- custom-controller.js

   => app.controller.customModule.customController
 *
 */
export default (app: XenoApp): void => {
	const tree: Record<string, unknown> = {};

	// 读取 xeno/app/controller 与 业务/app/controller 下所有的 .js / .ts 文件
	const dirs = [
		path.resolve(import.meta.dirname, '../../app/controller'),
		path.resolve(app.businessPath, './controller')
	];
	dirs.forEach(dir => {
		scanFiles(dir).forEach(file => {
			const ControllerModule = loadModule<AppFactory<ControllerClass>>(path.resolve(file))(app);
			mountByNames(tree, toModuleNames(file, 'controller'), new ControllerModule());
		});
	});

	app.controller = tree;
};
