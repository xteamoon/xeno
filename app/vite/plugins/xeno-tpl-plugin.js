// 最小 Vite 插件：dev 写 9002 绝对 URL / prod 写构建产物路径（后续任务实现）
/// 用于文件更新指向；热更新 -> 9002端口；上线 -> 静态文件
const fs = require('fs');
const path = require('path');

// dev server 地址：tpl 由 Koa 渲染，脚本必须写绝对 URL 指向 9002（对齐 webpack dev publicPath）
const DEV = 'http://127.0.0.1:9002';

// 母版：对照 HtmlWebpackPlugin template
const TEMPLATE_PATH = path.resolve(__dirname, '../../view/entry.tpl');
// 产物：对照 HtmlWebpackPlugin filename
const OUTPUT_DIR = path.resolve(process.cwd(), './app/public/dist/');

// entry 绝对路径 → vite dev 的 module 路径
// root 内：/app/pages/xxx/entry.xxx.js；root 外（框架 pages）：/@fs/绝对路径
function toModulePath(file, root) {
	const rel = path.relative(root, file);
	if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
		return '/' + rel.split(path.sep).join('/');
	}
	return '/@fs' + file.split(path.sep).join('/');
}

module.exports = () => ({
	name: 'xeno-tpl-plugin',
	configureServer(server) {
		// 延迟 require：vite.base.js 也 require 本插件，放顶部会循环依赖
		const { allEntries } = require('../config/vite.base.js');
		const template = fs.readFileSync(TEMPLATE_PATH, 'utf8');
		fs.mkdirSync(OUTPUT_DIR, { recursive: true });

		Object.keys(allEntries).forEach(entryName => {
			const entryModulePath = toModulePath(allEntries[entryName], server.config.root);
			const scripts =
				`<script type="module" src="${DEV}/@vite/client"></script>` +
				`<script type="module" src="${DEV}${entryModulePath}"></script>`;
			// 与 HtmlWebpackPlugin 默认一致：注入到 </head> 前
			const html = template.replace('</head>', `${scripts}</head>`);
			fs.writeFileSync(path.resolve(OUTPUT_DIR, `${entryName}.tpl`), html);
		});
	},
	generateBundle() {
		return;
	}
});
