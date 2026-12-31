const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Koa = require('koa');
const supertest = require('supertest');
const loadRouter = require('../../xeno-core/loader/router.ts').default;

function createRouterApp(businessDir, homePage = '/view/project-list') {
	const app = new Koa();
	app.businessPath = businessDir;
	app.options = { name: 'router-test', homePage };
	app.env = { get: () => 'local', isLocal: () => true, isBeta: () => false, isProduction: () => false };
	app.logger = { info() {}, error() {} };
	app.controller = {
		view: {
			async renderPage(ctx) {
				ctx.body = { page: ctx.params.page, path: ctx.path };
			}
		},
		project: {
			async get(ctx) { ctx.body = { ok: 'project' }; },
			async getList(ctx) { ctx.body = { ok: 'list' }; },
			async getModelList(ctx) { ctx.body = { ok: 'model_list' }; }
		},
		ai: {
			async ingest(ctx) { ctx.body = { ok: 'ingest' }; },
			async run(ctx) { ctx.body = { ok: 'run' }; },
			async pending(ctx) { ctx.body = { ok: 'pending' }; },
			async respond(ctx) { ctx.body = { ok: 'respond' }; },
			async thread(ctx) { ctx.body = { ok: 'thread' }; },
			async trace(ctx) { ctx.body = { runId: ctx.params.runId }; },
			async listTools(ctx) { ctx.body = { ok: 'tools' }; },
			async graph(ctx) { ctx.body = { ok: 'graph' }; },
			async listAgents(ctx) { ctx.body = { ok: 'agents' }; },
			async invoke(ctx) { ctx.body = { name: ctx.params.name }; },
			async chat(ctx) { ctx.body = { ok: 'chat' }; }
		}
	};
	loadRouter(app);
	return supertest(app.callback());
}

describe('路由加载、参数、通配符与 GET 兜底', () => {
	it('支持框架参数路由、深层 /view/:page/*、业务路由及 GET 兜底重定向', async () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xeno-router-'));
		try {
			fs.mkdirSync(path.join(root, 'router'), { recursive: true });
			fs.writeFileSync(
				path.join(root, 'router/business.js'),
				`module.exports = (app, router) => {
					router.get('/api/demo/:id', async (ctx) => {
						ctx.body = { id: ctx.params.id };
					});
					router.post('/api/demo/create', async (ctx) => {
						ctx.body = { created: true };
					});
					router.get('/legacy/*', async (ctx) => {
						ctx.body = { legacyPath: ctx.path };
					});
				};`
			);

			const client = createRouterApp(root, '/view/home');

			// 1. 框架页面路由与深层通配符
			const single = await client.get('/view/dashboard');
			assert.equal(single.status, 200);
			assert.deepEqual(single.body, { page: 'dashboard', path: '/view/dashboard' });

			const deep = await client.get('/view/dashboard/sider/detail/123');
			assert.equal(deep.status, 200);
			assert.deepEqual(deep.body, { page: 'dashboard', path: '/view/dashboard/sider/detail/123' });

			// 2. 框架动态参数路由
			const trace = await client.get('/api/ai/trace/run-42');
			assert.equal(trace.status, 200);
			assert.deepEqual(trace.body, { runId: 'run-42' });

			const invoke = await client.post('/api/ai/skill/search/invoke');
			assert.equal(invoke.status, 200);
			assert.deepEqual(invoke.body, { name: 'search' });

			// 3. 业务动态参数与旧通配符路由
			const bizParam = await client.get('/api/demo/99');
			assert.equal(bizParam.status, 200);
			assert.deepEqual(bizParam.body, { id: '99' });

			const bizLegacy = await client.get('/legacy/a/b/c');
			assert.equal(bizLegacy.status, 200);
			assert.deepEqual(bizLegacy.body, { legacyPath: '/legacy/a/b/c' });

			// 4. GET 兜底重定向（根路径与未知深层路径）
			const rootRedirect = await client.get('/');
			assert.equal(rootRedirect.status, 302);
			assert.equal(rootRedirect.headers.location, '/view/home');

			const deepRedirect = await client.get('/not/found/page');
			assert.equal(deepRedirect.status, 302);
			assert.equal(deepRedirect.headers.location, '/view/home');

			// 5. allowedMethods 对方法不匹配返回 405
			const wrongMethod = await client.delete('/api/demo/create');
			assert.equal(wrongMethod.status, 405);
		} finally {
			fs.rmSync(root, { recursive: true, force: true });
		}
	});
});
