import type KoaRouter from '@koa/router';
import type viewControllerFactory from '../controller/view.ts';
import type { XenoApp } from '../../types/app.ts';

type ViewController = InstanceType<ReturnType<typeof viewControllerFactory>>;

export default (app: XenoApp, router: KoaRouter): void => {
	const viewController = app.controller.view as ViewController;

	// 用户输入 http://ip:port/view/xxx 能渲染出对应的页面
	router.get('/view/:page', viewController.renderPage.bind(viewController));
	// 用户输入 http://ip:port/view/xxx/xx/xx/* 能渲染出对应的页面
	router.get('/view/:page/{*rest}', viewController.renderPage.bind(viewController));
};
