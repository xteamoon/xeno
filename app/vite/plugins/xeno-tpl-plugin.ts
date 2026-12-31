// 最小 Vite 插件：dev 写 9002 绝对 URL / prod 写构建产物路径
/// 用于文件更新指向；热更新 -> 9002端口；上线 -> 静态文件
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin, Rollup } from 'vite';
import { PKG_ROOT } from '../../../xeno-core/utils/pkg-root.ts';

// dev server 地址：tpl 由 Koa 渲染，脚本必须写绝对 URL 指向 9002（对齐 webpack dev publicPath）
const DEV = 'http://127.0.0.1:9002';
// prod 资源前缀：对照 webpack.prod.js output.publicPath，Koa 静态目录下的 dist/prod
const PROD = '/dist/prod/';

// 母版：对照 HtmlWebpackPlugin template（非代码资源，经包根定位）
const TEMPLATE_PATH = path.resolve(PKG_ROOT, './app/view/entry.tpl');
// 产物：对照 HtmlWebpackPlugin filename
const OUTPUT_DIR = path.resolve(process.cwd(), './app/public/dist/');

// entry 绝对路径 → vite dev 的 module 路径
// root 内：/app/pages/xxx/entry.xxx.js；root 外（框架 pages）：/@fs/绝对路径
function toModulePath(file: string, root: string): string {
	const rel = path.relative(root, file);
	if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
		return '/' + rel.split(path.sep).join('/');
	}
	return '/@fs' + file.split(path.sep).join('/');
}

/**
 * @param entries 入口表 { entryName: 绝对路径 }，由 vite.base 传入（避免循环依赖）
 */
export default (entries: Record<string, string>): Plugin => ({
	name: 'xeno-tpl-plugin',
	configureServer(server) {
		const template = fs.readFileSync(TEMPLATE_PATH, 'utf8');
		fs.mkdirSync(OUTPUT_DIR, { recursive: true });

		Object.keys(entries).forEach(entryName => {
			const entryModulePath = toModulePath(entries[entryName], server.config.root);
			const scripts =
				`<script type="module" src="${DEV}/@vite/client"></script>` +
				`<script type="module" src="${DEV}${entryModulePath}"></script>`;
			// 与 HtmlWebpackPlugin 默认一致：注入到 </head> 前
			const html = template.replace('</head>', `${scripts}</head>`);
			fs.writeFileSync(path.resolve(OUTPUT_DIR, `${entryName}.tpl`), html);
		});
	},
	generateBundle(options, bundle) {
		const template = fs.readFileSync(TEMPLATE_PATH, 'utf8');
		const outputDir = options.dir ? path.resolve(options.dir, '..') : OUTPUT_DIR;
		fs.mkdirSync(outputDir, { recursive: true });

		Object.keys(entries).forEach(entryName => {
			// 找到该入口对应的 entry chunk
			const entryChunk = Object.values(bundle).find((c): c is Rollup.OutputChunk =>
				c.type === 'chunk' && c.isEntry && c.facadeModuleId === entries[entryName]);
			if (!entryChunk) {
				return;
			}

			// 收集 css：入口 chunk 及其静态依赖共享块引入的 css
			const cssFiles = new Set<string>();
			const visited = new Set<string>();
			const collectCss = (fileName: string): void => {
				if (visited.has(fileName)) {
					return;
				}
				visited.add(fileName);
				const chunk = bundle[fileName];
				if (!chunk || chunk.type !== 'chunk') {
					return;
				}
				chunk.imports.forEach(collectCss);
				(chunk.viteMetadata?.importedCss ?? new Set<string>()).forEach(css => cssFiles.add(css));
			};
			collectCss(entryChunk.fileName);

			const links = [ ...cssFiles ]
				.map(css => `<link rel="stylesheet" href="${PROD}${css}">`)
				.join('');
			const script = `<script type="module" src="${PROD}${entryChunk.fileName}" crossorigin></script>`;
			// 与 dev 一致：注入到 </head> 前
			const html = template.replace('</head>', `${links}${script}</head>`);
			fs.writeFileSync(path.resolve(outputDir, `${entryName}.tpl`), html);
		});
	}
});
