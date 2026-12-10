const assert = require('assert');

// frontendBuild 配置冒烟：只解析 vite 基础配置，不起服务、不构建
describe('frontendBuild vite 基础配置', function() {
	const { allEntries, baseConfig } = require('../../app/vite/config/vite.base.ts');

	it('扫描到框架入口 entry.dashboard', () => {
		assert(allEntries['entry.dashboard']);
		assert(baseConfig.build.rollupOptions.input === allEntries);
	});

	it('alias 含全部 $xeno* / $business* key', () => {
		const keys = Object.keys(baseConfig.resolve.alias);
		const expected = [
			'$xenoPages', '$xenoCommon', '$xenoCurl', '$xenoUtils', '$xenoWidgets',
			'$xenoHeaderContainer', '$xenoSiderContainer', '$xenoSchemaTable',
			'$xenoSchemaForm', '$xenoSchemaSearchBar', '$xenoStore', '$xenoBoot',
			'$businessDashboardRouterConfig', '$businessComponentConfig',
			'$businessFormItemConfig', '$businessSearchItemConfig', '$businessHeaderConfig'
		];
		expected.forEach(key => assert(keys.includes(key), `missing alias ${key}`));
	});

	it('插件含 xeno-cjs-plugin / vite:vue / xeno-tpl-plugin', () => {
		const names = baseConfig.plugins.map(p => p.name);
		[ 'xeno-cjs-plugin', 'vite:vue', 'xeno-tpl-plugin' ].forEach(name => {
			assert(names.includes(name), `missing plugin ${name}`);
		});
	});
});
