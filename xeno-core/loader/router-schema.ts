import path from 'node:path';
import loadModule from '../utils/load-module.ts';
import scanFiles from '../utils/scan-files.ts';
import type { XenoApp, RouterSchemaMap } from '../../types/app.ts';

/**
 * router-schema loader
 * @param {object} app koa 实例
 *
 * 通过 'json-schema & ajv' 对 API 规则进行约束，配合 api-params-verify 中间件使用
 *
 * app/router-schema/**.js
 
   输出：
   app.routerSchema = {
	   '${api1}': ${jsonSchema},
	   '${api2}': ${jsonSchema}
   }
 *
 */
export default (app: XenoApp): void => {
	let routerSchema: RouterSchemaMap = {};

	// 读取 xeno/app/router-schema 与 业务/app/router-schema 下所有的 .js / .ts 文件
	const dirs = [
		path.resolve(import.meta.dirname, '../../app/router-schema'),
		path.resolve(app.businessPath, './router-schema')
	];
	dirs.forEach(dir => {
		scanFiles(dir).forEach(file => {
			routerSchema = {
				...routerSchema,
				...loadModule<RouterSchemaMap>(path.resolve(file))
			};
		});
	});

	app.routerSchema = routerSchema;
};
