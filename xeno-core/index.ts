import path from 'node:path';
import Koa from 'koa';

import env from './utils/env.ts';
import loadModule, { resolveModuleFile } from './utils/load-module.ts';
import middlewareLoader from './loader/middleware.ts';
import routerSchemaLoader from './loader/router-schema.ts';
import routerLoader from './loader/router.ts';
import controllerLoader from './loader/controller.ts';
import serviceLoader from './loader/service.ts';
import configLoader from './loader/config.ts';
import extendLoader from './loader/extend.ts';
import xenoMiddleware from '../app/middleware.ts';
import type { XenoApp, XenoOptions, AppFactory } from '../types/app.ts';

export default {
	/**
	 * 启动项目
	 * @params options 项目配置
	   options = {
	     name // 项目名称
	     homePath // 项目首页
	   }
	 */
	start(options: XenoOptions = {}): XenoApp {
		// koa 实例（各 loader 依次挂载属性）
		const app = new Koa() as unknown as XenoApp;

		// 应用配置
		app.options = options;

		// 基础路径
		app.baseDir = process.cwd();

		// 业务文件路径
		app.businessPath = path.resolve(app.baseDir, './app');

		// 初始化环境配置
		app.env = env();
		console.log(`-- [start] env: ${app.env.get()} --`);

		// 加载 middleware
		middlewareLoader(app);
		console.log(`-- [start] load middleware done --`);

		// 加载 routerSchema
		routerSchemaLoader(app);
		console.log(`-- [start] load routerSchema done --`);

		// 加载 controller
		controllerLoader(app);
		console.log(`-- [start] load controller done --`);

		// 加载 service
		serviceLoader(app);
		console.log(`-- [start] load service done --`);

		// 加载 config
		configLoader(app);
		console.log(`-- [start] load config done --`);

		// 加载 extend
		extendLoader(app);
		console.log(`-- [start] load extend done --`);

		// 注册 xeno 全局中间件
		xenoMiddleware(app);
		console.log(`-- [start] load global xeno middleware done --`);

		// 注册业务全局中间件（cwd 就是 xeno 本身时与上面是同一个文件，跳过避免重复注册）
		const xenoAppPath = path.resolve(import.meta.dirname, '../app');
		try {
			if (path.resolve(app.businessPath) !== xenoAppPath) {
				const businessMiddleware = resolveModuleFile(path.resolve(app.businessPath, './middleware'));
				if (!businessMiddleware) {
					throw new Error('business middleware not found');
				}
				loadModule<AppFactory<void>>(businessMiddleware)(app);
				console.log(`-- [start] load global business middleware done --`);
			}
		} catch {
			console.log('[exception] there is no global business middleware file.');
		}

		// 注册路由
		routerLoader(app);
		console.log(`-- [start] load router done --`);

		// 启动服务
		try {
			const port = process.env.PORT || 8090;
			const host = process.env.IP || '0.0.0.0';
			app.listen(Number(port), host);
			console.log(`Server runnin on port: ${port}`);
		} catch (e) {
			console.error(e);
		}

		return app;
	}
};
