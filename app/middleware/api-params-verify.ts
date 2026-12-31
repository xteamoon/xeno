import Ajv from 'ajv';
import type { Middleware } from 'koa';
import type { RouterContext } from '@koa/router';
import type { XenoApp } from '../../types/app.ts';
import { schemaCompiler } from '../../xeno-core/utils/schema-validator.ts';

const fields = ['headers', 'body', 'query', 'params'] as const;

/**
 * API 参数校验
 */
export default (app: XenoApp): Middleware => {
	const ajv = new Ajv();
	const $schema = 'http://json-schema.org/draft-07/schema#';
	const validator = schemaCompiler(rule => ajv.compile({ ...rule, $schema }));
	return async (ctx, next) => {
		// 只对 API 参数校验
		if (ctx.path.indexOf('/api/') < 0) {
			return await next();
		}

		// 获取请求参数
		const { path, method } = ctx;

		app.logger.info(`[${method} ${path}]`);

		const schema = app.routerSchema[path]?.[method.toLowerCase()];

		if (!schema) {
			return await next();
		}

		for (const field of fields) {
			const rule = schema[field];
			if (!rule) continue;
			const data = field === 'params' ? (ctx as unknown as Partial<RouterContext>).params : ctx.request[field];
			if (!data) continue;
			const validate = validator(rule);
			let errors;
			try {
				const result = validate(data);
				if (typeof result !== 'boolean') {
					await result;
					continue;
				}
				if (result) continue;
				// validate.errors 属于最近一次同步调用，在下一次校验前就地格式化。
				errors = validate.errors;
			} catch (error) {
				if (!(error instanceof Ajv.ValidationError)) throw error;
				errors = error.errors;
			}
			ctx.status = 200;
			ctx.body = {
				success: false,
				message: `request validate fail: ${ajv.errorsText(errors)}`,
				code: 442
			};
			return;
		}

		await next();
	};
};
