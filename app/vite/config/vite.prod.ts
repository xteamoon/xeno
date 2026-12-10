// 生产环境配置：对照 webpack.prod.js（output.path / splitChunks / terser drop console）
import path from 'node:path';
import type { UserConfig } from 'vite';
import { PKG_ROOT } from '../../../xeno-core/utils/pkg-root.ts';

// 框架 pages：npm 安装后位于 node_modules/xeno 下，拆包时不能当成第三方依赖
const XENO_PAGES = path.resolve(PKG_ROOT, './app/pages') + path.sep;

const prodConfig: UserConfig = {
	mode: 'production',
	// 资源公共路径（对照 webpack output.publicPath）：懒加载 chunk / css、css 里的 url() 都依赖它
	base: '/dist/prod/',
	build: {
		// 产物输出路径（对照 output.path）
		outDir: path.resolve(process.cwd(), 'app/public/dist/prod'),
		rollupOptions: {
			output: {
				// 文件名规则（对照 webpack output.filename js/ 与 MiniCssExtractPlugin css/）
				entryFileNames: 'js/[name]-[hash].js',
				chunkFileNames: 'js/[name]-[hash].js',
				assetFileNames(assetInfo) {
					const name = (assetInfo.names && assetInfo.names[0]) || assetInfo.name || '';
					return name.endsWith('.css')
						? 'css/[name]-[hash][extname]'
						: 'assets/[name]-[hash][extname]';
				},
				// 拆包（对照 splitChunks）：先判 vendor，再判 common
				manualChunks(id: string): string | undefined {
					if (/node_modules/.test(id) && !id.startsWith(XENO_PAGES)) {
						return 'vendor';
					}
					if (/common|widgets/.test(id)) {
						return 'common';
					}
					return undefined;
				}
			}
		}
	},
	// 生产去掉 console / debugger
	esbuild: {
		drop: [ 'console', 'debugger' ]
	}
};

export default prodConfig;
