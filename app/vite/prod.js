// 生产构建（对照 webpack/prod.js）
module.exports = async () => {
	const { build, mergeConfig } = require('vite');
	const { baseConfig } = require('./config/vite.base.js');
	const prodConfig = require('./config/vite.prod.js');

	console.log('\n[vite] building... \n');

	try {
		const result = await build({
			// 配置全部由 xeno 提供，不读取业务目录下的 vite.config.*
			configFile: false,
			...mergeConfig(baseConfig, prodConfig)
		});
		// 打印构建结果：每个产物的文件名与大小
		const outputs = [].concat(result).flatMap(r => r.output || []);
		outputs.forEach(o => {
			const size = o.type === 'chunk' ? o.code.length : (o.source.length || 0);
			console.log(`  ${o.fileName}  ${(size / 1024).toFixed(2)} kB`);
		});
		console.log(`\n[vite] build done, ${outputs.length} files\n`);
	} catch (e) {
		// 只打印错误信息，不打印整个错误对象（watchFiles 有几千行）
		console.error(`[vite] build failed: ${e.message}`);
		process.exitCode = 1;
	}
};
