import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import glob from 'glob';
import vue from '@vitejs/plugin-vue';
import type { UserConfig } from 'vite';
import xenoTplPlugin from '../plugins/xeno-tpl-plugin.ts';
import xenoCjsPlugin from '../plugins/xeno-cjs-plugin.ts';
import { PKG_ROOT } from '../../../xeno-core/utils/pkg-root.ts';

const cjsRequire = createRequire(import.meta.url);

// 框架 pages 目录（非代码资源，经包根定位）
const XENO_PAGES = path.resolve(PKG_ROOT, './app/pages');

// dedupe 从业务根查找。file: 链接不会把框架依赖提升到业务目录，缺失时统一指向框架的包目录。
const shared = [ 'vue-router', 'pinia', 'element-plus' ];
export function sharedFallbacks(root: string) {
	const aliases: Record<string, string> = {};
	for (const name of shared) {
		try {
			cjsRequire.resolve(name, { paths: [root] });
		} catch {
			aliases[name] = path.dirname(cjsRequire.resolve(name + '/package.json'));
		}
	}
	return aliases;
}

// 构造入口：entryName = 文件名（去掉 .js），value = 绝对路径
function handleFile(file: string, entries: Record<string, string> = {}): void {
	const entryName = path.basename(file, '.js');
	entries[entryName] = file;
}

// 扫描框架 + 业务两棵树的 entry.*.js，merge 成 allEntries
function scanEntries(): Record<string, string> {
	// 框架：xeno/app/pages/**/entry.*.js
	const xenoPageEntries: Record<string, string> = {};
	const xenoEntryList = path.resolve(XENO_PAGES, './**/entry.*.js');
	glob.sync(xenoEntryList).forEach(file => {
		handleFile(file, xenoPageEntries);
	});

	// 业务：cwd/app/pages/**/entry.*.js
	const businessPageEntries: Record<string, string> = {};
	const businessEntryList = path.resolve(process.cwd(), './app/pages/**/entry.*.js');
	glob.sync(businessEntryList).forEach(file => {
		handleFile(file, businessPageEntries);
	});

	// 与 webpack 一致：业务同名入口覆盖框架
	return Object.assign({}, xenoPageEntries, businessPageEntries);
}

export const allEntries = scanEntries();

/**
 * vite 基础配置
 */
export const baseConfig: UserConfig = {
	// 模块解析（对照 webpack.base.js resolve，alias key 一字不差）
	resolve: {
		extensions: [ '.js', '.vue', '.less', '.css' ],
		dedupe: [ 'vue', ...shared ],
		alias: (() => {
			const aliasMap: Record<string, string> = {};
			// blank.js 会被浏览器加载（非代码资源，经包根定位）
			const blankModulePath = path.resolve(PKG_ROOT, './app/vite/libs/blank.js');

			// 业务扩展：文件存在用业务的，不存在 fallback 到 blank.js
			const businessAlias: Record<string, string> = {
				// dashboard 路由扩展配置
				$businessDashboardRouterConfig: './app/pages/dashboard/router.js',
				// schema-view component 扩展配置
				$businessComponentConfig: './app/pages/dashboard/complex-view/schema-view/components/component-config.js',
				// schema-form 扩展配置
				$businessFormItemConfig: './app/pages/widgets/schema-form/form-item-config.js',
				// schema-search-bar 扩展配置
				$businessSearchItemConfig: './app/pages/widgets/schema-search-bar/search-item-config.js',
				// header-container 扩展配置
				$businessHeaderConfig: './app/pages/widgets/header-container/header-config.js'
			};
			Object.keys(businessAlias).forEach(key => {
				const file = path.resolve(process.cwd(), businessAlias[key]);
				aliasMap[key] = fs.existsSync(file) ? file : blankModulePath;
			});

			return {
				...sharedFallbacks(process.cwd()),
				'vue': cjsRequire.resolve('vue'),
				'@babel/runtime/helpers/toConsumableArray': cjsRequire.resolve('@babel/runtime/helpers/toConsumableArray'),
				'@babel/runtime/helpers/defineProperty': cjsRequire.resolve('@babel/runtime/helpers/defineProperty'),
				'@babel/runtime/helpers/asyncToGenerator': cjsRequire.resolve('@babel/runtime/helpers/asyncToGenerator'),
				'@babel/runtime/regenerator': cjsRequire.resolve('@babel/runtime/regenerator'),
				$xenoPages: XENO_PAGES,
				$xenoCommon: path.resolve(XENO_PAGES, './common'),
				$xenoCurl: path.resolve(XENO_PAGES, './common/curl.js'),
				$xenoUtils: path.resolve(XENO_PAGES, './common/utils.js'),
				$xenoWidgets: path.resolve(XENO_PAGES, './widgets'),
				$xenoHeaderContainer: path.resolve(XENO_PAGES, './widgets/header-container/header-container.vue'),
				$xenoSiderContainer: path.resolve(XENO_PAGES, './widgets/sider-container/sider-container.vue'),
				$xenoSchemaTable: path.resolve(XENO_PAGES, './widgets/schema-table/schema-table.vue'),
				$xenoSchemaForm: path.resolve(XENO_PAGES, './widgets/schema-form/schema-form.vue'),
				$xenoSchemaSearchBar: path.resolve(XENO_PAGES, './widgets/schema-search-bar/schema-search-bar.vue'),
				$xenoAgentBlocks: path.resolve(XENO_PAGES, './widgets/agent-blocks/agent-blocks.vue'),
				$xenoToolCallCard: path.resolve(XENO_PAGES, './widgets/agent-blocks/tool-call-card.vue'),
				$xenoStore: path.resolve(XENO_PAGES, './store'),
				$xenoBoot: path.resolve(XENO_PAGES, './boot.js'),
				...aliasMap
			};
		})()
	},
	// 插件：vue 对应 vue-loader，xenoTplPlugin 对应 html-webpack-plugin 生成 .tpl
	// xenoCjsPlugin 兼容 pages 里的 module.exports（webpack 时代的业务扩展写法）
	plugins: [
		xenoCjsPlugin(),
		vue(),
		xenoTplPlugin(allEntries)
	],
	// 样式：对照 webpack less-loader（未传 options，使用 less 默认行为）
	css: {
		preprocessorOptions: {
			less: {}
		}
	},
	build: {
		rollupOptions: {
			input: allEntries
		}
	}
};
