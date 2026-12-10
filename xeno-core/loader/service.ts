import path from 'node:path';
import loadModule from '../utils/load-module.ts';
import scanFiles, { toModuleNames, mountByNames } from '../utils/scan-files.ts';
import type { XenoApp, AppFactory } from '../../types/app.ts';

type ServiceClass = new () => unknown;

/**
 * service loader
 * @param {object} app Koa 实例
 *
 * 加载所有 service，可通过 'app.service.${目录}.${文件}' 访问
 *
   例子：
   app/service
     |
     | -- custom-module
              |
              |  -- custom-service.js

   => app.service.customModule.customService
 *
 */
export default (app: XenoApp): void => {
	const tree: Record<string, unknown> = {};

	// 读取 xeno/app/service 与 业务/app/service 下所有的 .js / .ts 文件
	const dirs = [
		path.resolve(import.meta.dirname, '../../app/service'),
		path.resolve(app.businessPath, './service')
	];
	dirs.forEach(dir => {
		scanFiles(dir).forEach(file => {
			const ServiceModule = loadModule<AppFactory<ServiceClass>>(path.resolve(file))(app);
			mountByNames(tree, toModuleNames(file, 'service'), new ServiceModule());
		});
	});

	app.service = tree;
};
