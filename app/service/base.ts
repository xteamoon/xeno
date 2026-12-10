import superagent from 'superagent';
import type { XenoApp } from '../../types/app.ts';

export default (app: XenoApp) => class BaseService {
	app: XenoApp;
	config: XenoApp['config'];
	curl: typeof superagent;

	/**
	 * service 基类
	 * 统一收拢 service 层的公共方法
	 */
	constructor() {
		this.app = app;
		this.config = app.config;
		this.curl = superagent;
	}
};
