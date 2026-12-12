import path from 'node:path';
import loadModule from '../utils/load-module.ts';
import scanFiles, { toModuleNames } from '../utils/scan-files.ts';
import type { XenoApp, AppFactory } from '../../types/app.ts';

/**
 * extend loader
 * @param {object} app Koa 实例
 *
 * 加载所有 extend，可通过 'app.${文件}' 访问
 *
   例子：
   app/extend
      |
      |  -- custom-extend.js

   => app.customExtend 访问
 *
 */
export default (app: XenoApp): void => {
	// 读取 xeno/app/extend 与 业务/app/extend 下所有的 .js / .ts 文件
	const dirs = [
		path.resolve(import.meta.dirname, '../../app/extend'),
		path.resolve(app.businessPath, './extend')
	];
	// 在框架根目录运行测试时，业务扩展目录就是框架扩展目录。
	new Set(dirs).forEach(dir => {
		scanFiles(dir).forEach(file => {
			const name = toModuleNames(file, 'extend').join(path.sep);

			// 过滤 app 已经存在的 key
			for (const key in app) {
				if (key === name) {
					console.log(`[extend load error] name:${name} is already in app`);
					return;
				}
			}

			// 挂载 extend 到 app 上
			(app as unknown as Record<string, unknown>)[name] = loadModule<AppFactory<unknown>>(path.resolve(file))(app);
		});
	});
};
