import path from 'node:path';
import KoaRouter from 'koa-router';
import loadModule from '../utils/load-module.ts';
import scanFiles from '../utils/scan-files.ts';
import type { XenoApp } from '../../types/app.ts';

type RouterModule = (app: XenoApp, router: KoaRouter) => void;

/**
 * router loader
 * @param {object} app koa 实例
 *
 * 解析所有 app/router/ 下所有 .js / .ts 文件，加载到 KoaRouter 下
 */
export default (app: XenoApp): void => {
	// 实例化 KoaRouter
	const router = new KoaRouter();

	// 注册所有 xeno 路由与业务路由
	const dirs = [
		path.resolve(import.meta.dirname, '../../app/router'),
		path.resolve(app.businessPath, './router')
	];
	dirs.forEach(dir => {
		scanFiles(dir).forEach(file => {
			loadModule<RouterModule>(path.resolve(file))(app, router);
		});
	});

	// 路由兜底（健壮性）
	router.get('*', async (ctx) => {
		ctx.status = 302; // 临时重定向
		ctx.redirect(`${app?.options?.homePage ?? '/'}`);
	});

	// 路由注册到 app 上
	app.use(router.routes());
	app.use(router.allowedMethods());
};
