// 生产环境配置：对照 webpack.prod.js（output.path / splitChunks / terser drop console）
const path = require('path');

module.exports = {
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
				manualChunks(id) {
					if (/node_modules/.test(id)) {
						return 'vendor';
					}
					if (/common|widgets/.test(id)) {
						return 'common';
					}
				}
			}
		}
	},
	// 生产去掉 console / debugger
	esbuild: {
		drop: [ 'console', 'debugger' ]
	}
};
