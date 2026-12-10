import { CODE_EXT } from '../../xeno-core/utils/code-ext.ts';

// 本地开发启动 vite dev server（对照 webpack/dev.js：Express :9002）
// vite 与配置在函数内动态加载：serverStart 不会因此加载 vite（相对路径动态 import 用 CODE_EXT，见 code-ext.ts）
export default async (): Promise<void> => {
	const { createServer, mergeConfig } = await import('vite');
	const { baseConfig } = await import(`./config/vite.base${CODE_EXT}`) as typeof import('./config/vite.base.ts');
	const { default: devConfig } = await import(`./config/vite.dev${CODE_EXT}`) as typeof import('./config/vite.dev.ts');

	const server = await createServer({
		// 配置全部由 xeno 提供，不读取业务目录下的 vite.config.*
		configFile: false,
		...mergeConfig(baseConfig, devConfig)
	});

	await server.listen();
	console.log(`[vite] dev server running at http://127.0.0.1:${server.config.server.port}`);
};
