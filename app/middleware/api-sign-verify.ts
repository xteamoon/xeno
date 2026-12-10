import md5 from 'md5';
import type { Middleware } from 'koa';
import type { XenoApp } from '../../types/app.ts';

interface ApiSignVerifyConfig {
	whiteList?: string[];
}

/**
 * API 签名合法性校验
 */
export default (app: XenoApp): Middleware => {
	return async (ctx, next) => {
		// 校验白名单
		const signConfig = app.config?.apiSignVerify as ApiSignVerifyConfig | undefined;
		if (signConfig?.whiteList?.includes(ctx.path)) {
			return await next();
		}

		// 只对 API 请求做签名校验
		if (ctx.path.indexOf('/api') < 0) {
			return await next();
		}

		const { path, method } = ctx;
		const { headers } = ctx.request;
		const sSign = headers.s_sign as string | undefined;
		const st = headers.s_t as string | undefined;

		const signKey = 'klx05hb3n1c9ujp8uhxbs2ikkiowp212';
		const signature = md5(`${signKey}_${st}`);
		app.logger.info(`[${method} ${path}] signature: ${signature}`);

		if (!sSign || !st || signature !== sSign.toLowerCase() || Date.now() - Number(st) > 600000) {
			ctx.status = 200;
			ctx.body = {
				success: false,
				message: 'signature not correct or api timeout!!',
				code: 445
			};
			return;
		}

		await next();
	};
};
