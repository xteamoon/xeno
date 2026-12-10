import type { Rollup } from 'vite';
import { CODE_EXT } from '../../xeno-core/utils/code-ext.ts';

// 生产构建（对照 webpack/prod.js）
// vite 与配置在函数内动态加载：serverStart 不会因此加载 vite（相对路径动态 import 用 CODE_EXT，见 code-ext.ts）
export default async (): Promise<void> => {
	const { build, mergeConfig } = await import('vite');
	const { baseConfig } = await import(`./config/vite.base${CODE_EXT}`) as typeof import('./config/vite.base.ts');
	const { default: prodConfig } = await import(`./config/vite.prod${CODE_EXT}`) as typeof import('./config/vite.prod.ts');

	console.log('\n[vite] building... \n');

	try {
		const result = await build({
			// 配置全部由 xeno 提供，不读取业务目录下的 vite.config.*
			configFile: false,
			...mergeConfig(baseConfig, prodConfig)
		});
		// 打印构建结果：每个产物的文件名与大小
		const outputs = ([] as unknown[]).concat(result)
			.flatMap(r => (r as Partial<Rollup.RollupOutput>).output ?? []);
		outputs.forEach(o => {
			const size = o.type === 'chunk' ? o.code.length : (o.source.length || 0);
			console.log(`  ${o.fileName}  ${(size / 1024).toFixed(2)} kB`);
		});
		console.log(`\n[vite] build done, ${outputs.length} files\n`);
	} catch (e) {
		// 只打印错误信息，不打印整个错误对象（watchFiles 有几千行）
		console.error(`[vite] build failed: ${(e as Error).message}`);
		process.exitCode = 1;
	}
};
