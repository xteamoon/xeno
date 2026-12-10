// 开发环境配置：对照 webpack.dev.js DEV_SERVER_CONFIG + webpack/dev.js 的 CORS headers
import path from 'node:path';
import type { UserConfig } from 'vite';
import { PKG_ROOT } from '../../../xeno-core/utils/pkg-root.ts';

const devConfig: UserConfig = {
	server: {
		host: '0.0.0.0',
		port: 9002,
		// tpl 写死 9002：端口被占直接报错，不自动换端口
		strictPort: true,
		// tpl 由 Koa 渲染，页面跨域加载 9002 脚本
		cors: true,
		hmr: true,
		// 页面在 8090，资源 URL（如 Vue 里的相对图片）必须带 9002 前缀，否则会打到 8090
		origin: 'http://127.0.0.1:9002',
		// 框架 pages 在业务 root 之外（/@fs/...），需显式放行 xeno 包根
		fs: {
			allow: [
				process.cwd(),
				path.resolve(PKG_ROOT)
			]
		}
	}
};

export default devConfig;
