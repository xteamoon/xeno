const glob = require('glob');
const path = require('path');
const fs = require('fs');
const vue = require('@vitejs/plugin-vue');
const xenoTplPlugin = require('../plugins/xeno-tpl-plugin.js');
const xenoCjsPlugin = require('../plugins/xeno-cjs-plugin.js');

// 构造入口：entryName = 文件名（去掉 .js），value = 绝对路径
function handleFile(file, entries = {}) {
	const entryName = path.basename(file, '.js');
	entries[entryName] = file;
}

// 扫描框架 + 业务两棵树的 entry.*.js，merge 成 allEntries
function scanEntries() {
	// 框架：xeno/app/pages/**/entry.*.js
	const xenoPageEntries = {};
	const xenoEntryList = path.resolve(__dirname, '../../pages/**/entry.*.js');
	glob.sync(xenoEntryList).forEach(file => {
		handleFile(file, xenoPageEntries);
	});

	// 业务：cwd/app/pages/**/entry.*.js
	const businessPageEntries = {};
	const businessEntryList = path.resolve(process.cwd(), './app/pages/**/entry.*.js');
	glob.sync(businessEntryList).forEach(file => {
		handleFile(file, businessPageEntries);
	});

	// 与 webpack 一致：业务同名入口覆盖框架
	return Object.assign({}, xenoPageEntries, businessPageEntries);
}

const allEntries = scanEntries();

/**
 * vite 基础配置
 */
const baseConfig = {
	// 模块解析（对照 webpack.base.js resolve，alias key 一字不差）
	resolve: {
		extensions: [ '.js', '.vue', '.less', '.css' ],
		dedupe: [ 'vue', 'element-plus' ],
		alias: (() => {
			const aliasMap = {};
			const blankModulePath = path.resolve(__dirname, '../libs/blank.js');

			// 业务扩展：文件存在用业务的，不存在 fallback 到 blank.js
			const businessAlias = {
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
				'vue': require.resolve('vue'),
				'@babel/runtime/helpers/toConsumableArray': require.resolve('@babel/runtime/helpers/toConsumableArray'),
				'@babel/runtime/helpers/defineProperty': require.resolve('@babel/runtime/helpers/defineProperty'),
				'@babel/runtime/helpers/asyncToGenerator': require.resolve('@babel/runtime/helpers/asyncToGenerator'),
				'@babel/runtime/regenerator': require.resolve('@babel/runtime/regenerator'),
				$xenoPages: path.resolve(__dirname, '../../pages'),
				$xenoCommon: path.resolve(__dirname, '../../pages/common'),
				$xenoCurl: path.resolve(__dirname, '../../pages/common/curl.js'),
				$xenoUtils: path.resolve(__dirname, '../../pages/common/utils.js'),
				$xenoWidgets: path.resolve(__dirname, '../../pages/widgets'),
				$xenoHeaderContainer: path.resolve(__dirname, '../../pages/widgets/header-container/header-container.vue'),
				$xenoSiderContainer: path.resolve(__dirname, '../../pages/widgets/sider-container/sider-container.vue'),
				$xenoSchemaTable: path.resolve(__dirname, '../../pages/widgets/schema-table/schema-table.vue'),
				$xenoSchemaForm: path.resolve(__dirname, '../../pages/widgets/schema-form/schema-form.vue'),
				$xenoSchemaSearchBar: path.resolve(__dirname, '../../pages/widgets/schema-search-bar/schema-search-bar.vue'),
				$xenoStore: path.resolve(__dirname, '../../pages/store'),
				$xenoBoot: path.resolve(__dirname, '../../pages/boot.js'),
				...aliasMap
			};
		})()
	},
	// 插件：vue 对应 vue-loader，xenoTplPlugin 对应 html-webpack-plugin 生成 .tpl
	// xenoCjsPlugin 兼容 pages 里的 module.exports（webpack 时代的业务扩展写法）
	plugins: [
		xenoCjsPlugin(),
		vue(),
		xenoTplPlugin()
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

module.exports = {
	allEntries,
	baseConfig
};
