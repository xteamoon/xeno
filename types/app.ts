/**
 * xeno 框架共享类型
 */
import type Koa from 'koa';
import type { AiRuntime } from './ai.d.ts';
// knex 0.19 的类型是 export = Knex（函数 + 接口 + 命名空间）
import type Knex from 'knex';

// 环境判断（xeno-core/utils/env.ts）
export interface XenoEnv {
	isLocal(): boolean;
	isBeta(): boolean;
	isProduction(): boolean;
	get(): string;
}

// serverStart(options) 的参数
export interface XenoOptions {
	name?: string; // 项目名称
	homePage?: string; // 项目首页
	[key: string]: unknown;
}

// 日志：本地为 console，其他环境为 log4js logger
export interface XenoLogger {
	info(...args: unknown[]): void;
	error(...args: unknown[]): void;
}

// router-schema：{ '/api/xxx': { get: { query, body, headers, params } } }
export interface RouteSchema {
	headers?: Record<string, unknown>;
	body?: Record<string, unknown>;
	query?: Record<string, unknown>;
	params?: Record<string, unknown>;
}
export type RouterSchemaMap = Record<string, Record<string, RouteSchema>>;

// 按文件路径分层挂载的模块表，如 app.controller.project、app.service.user
export interface ModuleTree {
	[key: string]: unknown;
}

// xeno 启动后在 Koa 实例上挂载的属性
export interface XenoAppExtension {
	options: XenoOptions;
	baseDir: string; // 业务项目根目录（process.cwd()）
	businessPath: string; // 业务 app 目录
	env: XenoEnv;
	config: Record<string, unknown>;
	middlewares: ModuleTree;
	routerSchema: RouterSchemaMap;
	controller: ModuleTree;
	service: ModuleTree;
	// extend：框架内置
	ai: AiRuntime;
	logger: XenoLogger;
	database?: Knex;
}

// Koa 自带 env: string（NODE_ENV），xeno 启动时用 XenoEnv 覆盖，类型上同样替换
export type XenoApp = Omit<Koa, 'env'> & XenoAppExtension;

// 业务 / 框架模块的工厂约定：module.exports = (app) => ...
export type AppFactory<T> = (app: XenoApp) => T;
