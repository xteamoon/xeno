// 生产环境配置：对照 webpack.prod.js（output.path / 自动按依赖图拆包 / terser drop console）
import path from 'node:path';
import type { UserConfig } from 'vite';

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
