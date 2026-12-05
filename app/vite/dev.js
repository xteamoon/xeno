// 本地开发启动 vite dev server（对照 webpack/dev.js：Express :9002）
module.exports = async () => {
	const { createServer, mergeConfig } = require('vite');
	const { baseConfig } = require('./config/vite.base.js');
	const devConfig = require('./config/vite.dev.js');

	const server = await createServer({
		// 配置全部由 xeno 提供，不读取业务目录下的 vite.config.*
		configFile: false,
		...mergeConfig(baseConfig, devConfig)
	});

	await server.listen();
	console.log(`[vite] dev server running at http://127.0.0.1:${server.config.server.port}`);
};
