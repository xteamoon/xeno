// xeno 公开 API（经 index.cjs 入口桥导出给业务项目）
import XenoCore from './xeno-core/index.ts';
import * as assertions from './app/ai/eval/assertions.ts';
import FEBuildDev from './app/vite/dev.ts';
import FEBuildProd from './app/vite/prod.ts';
import controllerBase from './app/controller/base.ts';
import serviceBase from './app/service/base.ts';
import type { XenoApp, XenoOptions } from './types/app.ts';

export type { XenoApp, XenoOptions };

export default {
	ai: { assertions },
	/**
	 * 服务端基础
	 */
	Controller: {
		Base: controllerBase
	},
	Service: {
		Base: serviceBase
	},

	/**
	 * 编译构建前端工程
	 * @params env 环境变量 local/production
	 */
	frontendBuild(env?: string): void {
		if (env === 'local') {
			void FEBuildDev();
		} else if (env === 'production') {
			void FEBuildProd();
		}
	},

	/**
	 * 启动 xeno
	 * @params options 项目配置，透传到 xeno-core
	 */
	serverStart(options: XenoOptions = {}): XenoApp {
		const app = XenoCore.start(options);
		return app;
	}
};
