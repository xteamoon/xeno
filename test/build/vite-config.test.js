const assert = require('assert');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { createServer } = require('vite');

// frontendBuild 配置冒烟：只在中间件模式中解析依赖，不监听端口、不构建。
describe('frontendBuild vite 基础配置', function() {
	const { allEntries, baseConfig, sharedFallbacks } = require('../../app/vite/config/vite.base.ts');

	it('扫描到框架入口 entry.dashboard', () => {
		assert(allEntries['entry.dashboard']);
		assert(baseConfig.build.rollupOptions.input === allEntries);
	});

	it('alias 含全部 $xeno* / $business* key', () => {
		const keys = Object.keys(baseConfig.resolve.alias);
		const expected = [
			'$xenoPages', '$xenoCommon', '$xenoCurl', '$xenoUtils', '$xenoWidgets',
			'$xenoHeaderContainer', '$xenoSiderContainer', '$xenoSchemaTable',
			'$xenoSchemaForm', '$xenoSchemaSearchBar', '$xenoStore', '$xenoBoot', '$xenoAgentBlocks', '$xenoToolCallCard',
			'$businessDashboardRouterConfig', '$businessComponentConfig',
			'$businessFormItemConfig', '$businessSearchItemConfig', '$businessHeaderConfig'
		];
		expected.forEach(key => assert(keys.includes(key), `missing alias ${key}`));
	});

	it('空业务目录的页面和框架入口解析到同一份路由、状态库与组件库', async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'xeno-resolve-'));
		let server;
		try {
			assert.deepStrictEqual(sharedFallbacks(process.cwd()), {});
			server = await createServer({
				configFile: false, root: dir, server: { middlewareMode: true, hmr: false, watch: null },
				resolve: { ...baseConfig.resolve, alias: { ...baseConfig.resolve.alias, ...sharedFallbacks(dir) } },
				optimizeDeps: { noDiscovery: true }
			});
			for (const name of ['vue-router', 'pinia', 'element-plus']) {
				const resolve = importer => server.pluginContainer.resolveId(name, importer);
				const entry = await resolve(baseConfig.resolve.alias.$xenoBoot);
				assert.ok(entry, name);
				assert.strictEqual((await resolve(path.join(dir, 'app/pages/entry.js')))?.id, entry.id);
			}
		} finally {
			await server?.close();
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it('插件含 xeno-cjs-plugin / vite:vue / xeno-tpl-plugin', () => {
		const names = baseConfig.plugins.map(p => p.name);
		[ 'xeno-cjs-plugin', 'vite:vue', 'xeno-tpl-plugin' ].forEach(name => {
			assert(names.includes(name), `missing plugin ${name}`);
		});
	});
});
