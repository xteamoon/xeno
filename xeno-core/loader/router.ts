import path from 'node:path';
import KoaRouter from '@koa/router';
import type { Layer, LayerOptions, RouterMiddleware, RouterOptions } from '@koa/router';
import loadModule from '../utils/load-module.ts';
import scanFiles from '../utils/scan-files.ts';
import { adaptLegacyRoute, isLegacyRouteError } from './legacy-route.ts';
import type { XenoApp } from '../../types/app.ts';

type RouterModule = (app: XenoApp, router: KoaRouter) => void;
type RoutePath = Parameters<KoaRouter['register']>[0];

function isLayer(result: Layer | KoaRouter): result is Layer {
	return 'paramNames' in result;
}

/**
 * 轻量子类：原生路径零开销直通 @koa/router@16，仅在抛出旧语法 PathError 时按需兼容
 */
class CompatRouter extends KoaRouter {
	override register(
		routePath: RoutePath,
		methods: string[],
		middleware: RouterMiddleware | RouterMiddleware[],
		opts?: LayerOptions
	): Layer | KoaRouter {
		if (typeof routePath !== 'string') {
			return super.register(routePath, methods, middleware, opts);
		}
		try {
			return super.register(routePath, methods, middleware, opts);
		} catch (err) {
			if (!isLegacyRouteError(err, routePath)) throw err;
			const adapted = adaptLegacyRoute(routePath, { ...this.opts, ...opts });
			const stack = adapted.adaptParams
				? [adapted.adaptParams, ...(Array.isArray(middleware) ? middleware : [middleware])]
				: middleware;
			const layer = super.register(adapted.path, methods, stack, opts);
			if (adapted.configureLayer && isLayer(layer)) {
				adapted.configureLayer(layer, this.params);
			}
			return layer;
		}
	}
}

export function createCompatibleRouter(opts?: RouterOptions): KoaRouter {
	return new CompatRouter(opts);
}

/**
 * router loader
 * @param {object} app koa 实例
 *
 * 解析所有 app/router/ 下所有 .js / .ts 文件，加载到 KoaRouter 下
 */
export default (app: XenoApp): void => {
	// 实例化兼容旧业务路由写法的 KoaRouter
	const router = createCompatibleRouter();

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
	router.get('/{*wildcard}', async (ctx) => {
		ctx.status = 302; // 临时重定向
		ctx.redirect(`${app?.options?.homePage ?? '/'}`);
	});

	// 路由注册到 app 上
	app.use(router.routes());
	app.use(router.allowedMethods());
};
