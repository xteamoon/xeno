const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const Koa = require('koa');
const supertest = require('supertest');
const { build } = require('vite');
const vue = require('@vitejs/plugin-vue');
const registerXenoMiddleware = require('../../app/middleware.ts').default;

const xenoRoot = path.resolve(__dirname, '../..');
const staticLogoPath = path.join(xenoRoot, 'app/public/static/logo.png');
const legacyLogoPath = path.join(xenoRoot, 'app/pages/widgets/header-container/asserts/logo.png');
const headerVuePath = path.join(xenoRoot, 'app/pages/widgets/header-container/header-container.vue');
const entryTplPath = path.join(xenoRoot, 'app/view/entry.tpl');
const tplPluginUrl = pathToFileURL(path.join(xenoRoot, 'app/vite/plugins/xeno-tpl-plugin.ts')).href;

describe('header-container 静态图标复用', function() {
	it('保留 app/public/static/logo.png 且移除组件内部重复副本', () => {
		assert.equal(fs.existsSync(staticLogoPath), true);
		assert.equal(fs.existsSync(legacyLogoPath), false);
		assert.ok(fs.statSync(staticLogoPath).size > 0);
	});

	it('生产构建保留运行时 /static/logo.png，不解析为本地资产也不输出副本', async () => {
		const output = await build({
			configFile: false,
			root: xenoRoot,
			base: '/dist/prod/',
			publicDir: false,
			plugins: [ vue() ],
			logLevel: 'silent',
			build: {
				write: false,
				minify: false,
				lib: {
					entry: headerVuePath,
					formats: [ 'es' ],
					fileName: () => 'header-container.mjs'
				},
				rollupOptions: {
					external: [ 'vue', '$businessHeaderConfig' ]
				}
			}
		});

		const outputs = Array.isArray(output) ? output : [ output ];
		const items = outputs.flatMap(item => item.output);
		assert.equal(items.some(item => /logo.*\.png$/i.test(item.fileName)), false);

		const entryChunk = items.find(item => item.type === 'chunk');
		assert.ok(entryChunk, 'expected built JS chunk for header-container');
		assert.match(entryChunk.code, /['"]\/static\/logo\.png['"]/);
		assert.equal(entryChunk.code.includes('/dist/prod/static/logo.png'), false);
		assert.equal(entryChunk.code.includes('asserts/logo.png'), false);
	});

	it('Xeno 全局中间件与开发模板始终由 /static/ 提供同一静态图标', async () => {
		const staticBuf = fs.readFileSync(staticLogoPath);
		const app = new Koa();
		const passThrough = (_ctx, next) => next();
		app.middlewares = {
			errorHandler: passThrough,
			apiSignVerify: passThrough,
			apiParamsVerify: passThrough,
			projectHandler: passThrough
		};
		registerXenoMiddleware(app);

		const res = await supertest(app.callback())
			.get('/static/logo.png')
			.buffer(true)
			.parse((response, callback) => {
				const chunks = [];
				response.on('data', chunk => chunks.push(chunk));
				response.on('end', () => callback(null, Buffer.concat(chunks)));
			});

		assert.equal(res.status, 200);
		assert.equal(Buffer.compare(res.body, staticBuf), 0);

		// 校验入口模板与开发模板生成逻辑仍保留 /static/logo.png，不改写到 9002 开发端口
		const entryTpl = fs.readFileSync(entryTplPath, 'utf8');
		assert.equal(entryTpl.includes('href="/static/logo.png"'), true);

		const tmpWorkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xeno-dev-tpl-'));
		try {
			const dashboardEntry = path.join(xenoRoot, 'app/pages/dashboard/entry.dashboard.js');
			execFileSync(process.execPath, [
				'--input-type=module',
				'-e',
				`import tplPlugin from ${JSON.stringify(tplPluginUrl)};
				const plugin = tplPlugin({ 'entry.dashboard': ${JSON.stringify(dashboardEntry)} });
				plugin.configureServer({ config: { root: process.cwd() } });`
			], { cwd: tmpWorkDir, stdio: 'pipe' });
			const devTpl = fs.readFileSync(path.join(tmpWorkDir, 'app/public/dist/entry.dashboard.tpl'), 'utf8');
			assert.equal(devTpl.includes('href="/static/logo.png"'), true);
			assert.equal(devTpl.includes('href="/static/normalize.css"'), true);
			assert.equal(devTpl.includes('http://127.0.0.1:9002/static/'), false);
		} finally {
			fs.rmSync(tmpWorkDir, { recursive: true, force: true });
		}
	});
});
