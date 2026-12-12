import path from 'node:path';
import xenoDefaultConfig from '../../config/config.default.ts';
import { deepMerge } from '../utils/deep-merge.ts';
import loadModule, { resolveModuleFile } from '../utils/load-module.ts';
import type { XenoApp } from '../../types/app.ts';

type Config = Record<string, unknown>;

// 业务配置文件：config.xxx.js 或 config.xxx.ts，不存在时抛错（由调用方捕获）
function loadBusinessConfig(dir: string, name: string): Config {
	const file = resolveModuleFile(path.resolve(dir, name));
	if (!file) {
		throw new Error(`${name} not found`);
	}
	return loadModule<Config>(file);
}

/**
 *  config loader
 *  @param {object} app koa 实例
 *
 *  配置区分 本地/测试/生产，通过 env 环境读取不同文件配置 evn.config
 *  通过 env.config 覆盖 default.config 加载到 app.config 中
 *
 *  目录下对应的 config 配置
 *  默认配置 config/config.default.js
 *  本地配置 config/config.local.js
 *  测试配置 config/config.beta.js
 *  生产配置 config/config.prod.js
 *
 */
export default (app: XenoApp): void => {
	const framework: Config = xenoDefaultConfig;
	let business: Config = {};

	// 业务 config 目录及相关文件
	const businessConfigPath = path.resolve(process.cwd(), './config');
	try {
		business = loadBusinessConfig(businessConfigPath, 'config.default');
	} catch {
		console.log('[exception] default.config file exception');
	}

	// 获取 env.config
	let envConfig: Config = {};
	try {
		if (app.env.isLocal()) { // 本地环境
			envConfig = loadBusinessConfig(businessConfigPath, 'config.local');
		} else if (app.env.isBeta()) { // 测试环境
			envConfig = loadBusinessConfig(businessConfigPath, 'config.beta');
		} else if (app.env.isProduction()) { // 生产环境
			envConfig = loadBusinessConfig(businessConfigPath, 'config.prod');
		}
	} catch {
		console.log('[exception] env.config file exception');
	}

	// 旧配置继续按顶层覆盖。缺少 ai 的老项目不会被注入空配置。
	const layers = [framework, business, envConfig];
	app.config = { ...framework, ...business, ...envConfig };
	const aiLayers = layers.filter(layer => Object.hasOwn(layer, 'ai'));
	if (aiLayers.length) {
		app.config.ai = deepMerge(...aiLayers.map(layer => layer.ai));
	}
};
