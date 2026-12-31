const assert = require('node:assert/strict');
const http = require('node:http');
const Koa = require('koa');
const { createCompatibleRouter } = require('../../xeno-core/loader/router.ts');

async function withRouterServer(setupOrRouter, run, routerOpts) {
	const app = new Koa();
	const router = typeof setupOrRouter === 'function' ? createCompatibleRouter(routerOpts) : setupOrRouter;
	if (typeof setupOrRouter === 'function') setupOrRouter(router);
	app.use(router.routes());
	app.use(router.allowedMethods());

	const server = http.createServer(app.callback());
	await new Promise((resolve, reject) => {
		server.once('error', reject);
		server.listen(0, '127.0.0.1', resolve);
	});
	const { port } = server.address();

	const req = (path, method = 'GET') => new Promise((resolve, reject) => {
		const r = http.request({ host: '127.0.0.1', port, method, path }, res => {
			const chunks = [];
			res.on('data', c => chunks.push(c));
			res.on('end', () => {
				const raw = Buffer.concat(chunks).toString('utf8');
				let json = null;
				try { json = raw ? JSON.parse(raw) : null; } catch { json = null; }
				resolve({ statusCode: res.statusCode, headers: res.headers, raw, json });
			});
		});
		r.on('error', reject);
		r.end();
	});

	try {
		await run(req, router);
	} finally {
		await new Promise(resolve => server.close(resolve));
	}
}

describe('路由旧语法兼容层 (@koa/router 16 + path-to-regexp 6.3.0)', () => {
	it('非法路径直接抛错，且非旧语法/非法中间件错误不被误判', () => {
		const router = createCompatibleRouter();
		assert.throws(() => router.get('/bad/:id(', () => {}), TypeError);
		assert.throws(() => router.get('/bad/(unclosed', () => {}), TypeError);
		assert.throws(() => router.get('/bad/{unclosed', () => {}), TypeError);
		assert.throws(() => router.get('/ok', 123), Error);
		assert.throws(() => router.get('/typed/:id(\\d+)', 123), Error);
	});

	it('真实 HTTP 验证旧通配符、空尾、可选、正则约束、中文与百分号单次解码、params 一致性及新语法共存', async () => {
		await withRouterServer(router => {
			router.get('/wild/*', async ctx => {
				ctx.body = { params: ctx.params, reqParamsEqual: ctx.params === ctx.request.params };
			});
			router.get('/section/:name/*', async ctx => {
				ctx.body = { params: ctx.params, reqParamsEqual: ctx.params === ctx.request.params };
			});
			router.get('/opt/:category?', async ctx => {
				ctx.body = { category: ctx.params.category ?? null };
			});
			router.get('/typed/:id(\\d+)', async ctx => {
				ctx.body = { params: ctx.params, reqParamsEqual: ctx.params === ctx.request.params };
			});
			router.get('/typed-wild/:id(\\d+)/*', async ctx => {
				ctx.body = { params: ctx.params };
			});
			router.get('/splat/:rest(.*)', async ctx => {
				ctx.body = { params: ctx.params };
			});
			router.get('/plus/:rest+', async ctx => {
				ctx.body = { params: ctx.params };
			});
			router.get(['/arr-a/:x?', '/arr-b/*'], async ctx => {
				ctx.body = { params: ctx.params };
			});
			router.get('/native{/:item}', async ctx => {
				ctx.body = { item: ctx.params.item ?? null };
			});
			router.get(/^\/raw-re\/(\d+)$/, async ctx => {
				ctx.body = { captures: ctx.captures };
			});
			router.get('*', async ctx => {
				ctx.status = 302;
				ctx.set('x-fallback-param', ctx.params['0'] ?? '');
				ctx.redirect('/fallback');
			});
		}, async req => {
			// /* 正常多段、空尾、中文、百分号单次解码、ctx.params === ctx.request.params、无尾斜杠不命中
			const w1 = await req('/wild/a/b/c');
			assert.equal(w1.statusCode, 200);
			assert.deepEqual(w1.json, { params: { '0': 'a/b/c' }, reqParamsEqual: true });

			const wEmpty = await req('/wild/');
			assert.equal(wEmpty.statusCode, 200);
			assert.deepEqual(wEmpty.json, { params: { '0': '' }, reqParamsEqual: true });

			assert.deepEqual((await req('/wild/%E4%B8%AD%E6%96%87/a')).json.params, { '0': '中文/a' });
			assert.deepEqual((await req('/wild/a%2520b')).json.params, { '0': 'a%20b' });
			assert.equal((await req('/wild')).statusCode, 302);

			// /section/:name/* 参数顺序、空尾、中文解码
			assert.deepEqual((await req('/section/%E6%96%87%E6%A1%A3/%E8%B7%AF%E5%BE%84')).json, {
				params: { name: '文档', '0': '路径' },
				reqParamsEqual: true
			});
			assert.deepEqual((await req('/section/docs/')).json.params, { name: 'docs', '0': '' });

			// /:category?（含默认大小写不敏感、尾斜杠、单次解码）
			assert.deepEqual((await req('/opt')).json, { category: null });
			assert.deepEqual((await req('/OPT/')).json, { category: null });
			assert.deepEqual((await req('/opt/%E4%B9%A6%2520')).json, { category: '书%20' });

			// /:id(\d+) 与 /:id(\d+)/*（不放宽约束）
			assert.deepEqual((await req('/typed/123')).json, { params: { id: '123' }, reqParamsEqual: true });
			assert.equal((await req('/typed/abc')).statusCode, 302);
			assert.deepEqual((await req('/typed-wild/42/%E4%B8%AD%E6%96%87%252F')).json.params, { id: '42', '0': '中文%2F' });
			assert.deepEqual((await req('/typed-wild/42/')).json.params, { id: '42', '0': '' });

			// /:rest(.*) 与 /:rest+
			assert.deepEqual((await req('/splat/a/b/c')).json.params, { rest: 'a/b/c' });
			assert.deepEqual((await req('/splat/')).json.params, { rest: '' });
			assert.equal((await req('/splat')).statusCode, 302);
			assert.deepEqual((await req('/plus/%E4%B8%AD/%E6%96%87')).json.params, { rest: '中/文' });
			assert.equal((await req('/plus/')).statusCode, 302);

			// 数组、原生新语法、RegExp、get('*') 兜底
			assert.deepEqual((await req('/arr-a')).json.params, {});
			assert.deepEqual((await req('/arr-b/x/y')).json.params, { '0': 'x/y' });
			assert.deepEqual((await req('/native/ok')).json, { item: 'ok' });
			assert.deepEqual((await req('/raw-re/99')).json, { captures: ['99'] });

			const fb = await req('/not-found');
			assert.equal(fb.statusCode, 302);
			assert.equal(fb.headers.location, '/fallback');
			assert.equal(fb.headers['x-fallback-param'], '/not-found');
		});
	});

	it('真实 HTTP 验证旧正则路由的 router.param（前后声明、多处理器顺序、提前拒绝）、事后 prefix（含 /v1 与 /v11）及命名 URL', async () => {
		let blockedHandlerCalled = false;

		await withRouterServer(router => {
			// 在旧正则路由注册之前声明 router.param('id', ...)
			router.param('id', async (val, ctx, next) => {
				ctx.state.trace = [`param1:${val}`];
				if (val === '999') {
					ctx.status = 403;
					ctx.body = { rejectedBy: 'param1', val };
					return;
				}
				await next();
			});

			router.get('legacy-typed', '/typed/:id(\\d+)', async ctx => {
				if (ctx.params.id === '999') blockedHandlerCalled = true;
				ctx.state.trace.push(`handler:${ctx.params.id}`);
				ctx.body = { id: ctx.params.id, trace: ctx.state.trace };
			});
			router.get('legacy-opt', '/opt/:category?', async ctx => {
				ctx.body = { category: ctx.params.category ?? null };
			});
			router.get('/v11/:id(\\d+)', async ctx => {
				ctx.body = { route: 'v11', id: ctx.params.id };
			});
			router.get('/section/:name/*', async ctx => {
				ctx.body = { name: ctx.params.name, rest: ctx.params['0'] };
			});

			// 在旧正则路由注册之后继续声明同名 router.param('id', ...)
			router.param('id', async (val, ctx, next) => {
				ctx.state.trace.push(`param2:${val}`);
				await next();
			});

			// prefix 调用前：命名 URL 正常生成（与 koa-router@7 一致）
			assert.equal(router.url('legacy-typed', { id: 42 }), '/typed/42');
			assert.equal(router.url('legacy-opt', { category: 'books' }), '/opt/books');
			assert.equal(router.url('legacy-opt', {}), '/opt');

			// 路由注册之后调用 router.prefix('/v1')
			router.prefix('/v1');

			// prefix 调用后：命名 URL 带上 /v1 前缀
			assert.equal(router.url('legacy-typed', { id: 42 }), '/v1/typed/42');
			assert.equal(router.url('legacy-opt', { category: 'books' }), '/v1/opt/books');
		}, async req => {
			// 旧无前缀地址必须返回 404，不能继续访问
			assert.equal((await req('/typed/42')).statusCode, 404);
			assert.equal((await req('/v11/42')).statusCode, 404);
			assert.equal((await req('/section/docs/a')).statusCode, 404);

			// 事后 prefix 生效，且 /v1 + /v11 不被 startsWith 误判
			const ok = await req('/v1/typed/42');
			assert.equal(ok.statusCode, 200);
			assert.deepEqual(ok.json, { id: '42', trace: ['param1:42', 'param2:42', 'handler:42'] });

			const v11 = await req('/v1/v11/7');
			assert.equal(v11.statusCode, 200);
			assert.deepEqual(v11.json, { route: 'v11', id: '7' });

			// param 中间件提前拒绝：返回 403 且绝不到达 handler
			const rejected = await req('/v1/typed/999');
			assert.equal(rejected.statusCode, 403);
			assert.deepEqual(rejected.json, { rejectedBy: 'param1', val: '999' });
			assert.equal(blockedHandlerCalled, false);

			// sensitive + strict 约束仍严格生效
			assert.equal((await req('/v1/Typed/42')).statusCode, 404);
			assert.equal((await req('/v1/typed/42/')).statusCode, 404);
		}, { sensitive: true, strict: true });
	});

	it('真实 HTTP 验证 router.use 中间件洋葱顺序以及 HEAD / OPTIONS / 405 语义', async () => {
		await withRouterServer(router => {
			router.use(async (ctx, next) => {
				ctx.state.order = ['global-before'];
				await next();
				ctx.state.order.push('global-after');
			});
			router.use('/typed', async (ctx, next) => {
				ctx.state.order.push('prefix-before');
				await next();
				ctx.state.order.push('prefix-after');
			});
			router.get('/typed/:id(\\d+)', async ctx => {
				ctx.state.order.push(`handler:${ctx.params.id}`);
				ctx.body = { id: ctx.params.id, order: ctx.state.order };
			});
			router.get('/wild/*', async ctx => {
				ctx.state.order.push(`wild:${ctx.params['0']}`);
				ctx.body = { rest: ctx.params['0'], order: ctx.state.order };
			});
		}, async req => {
			const r1 = await req('/typed/77');
			assert.equal(r1.statusCode, 200);
			assert.deepEqual(r1.json, {
				id: '77',
				order: ['global-before', 'prefix-before', 'handler:77', 'prefix-after', 'global-after']
			});

			const r2 = await req('/wild/foo/bar');
			assert.equal(r2.statusCode, 200);
			assert.deepEqual(r2.json, {
				rest: 'foo/bar',
				order: ['global-before', 'wild:foo/bar', 'global-after']
			});

			const rHead = await req('/typed/77', 'HEAD');
			assert.equal(rHead.statusCode, 200);
			assert.equal(rHead.raw, '');

			const rOpt = await req('/typed/77', 'OPTIONS');
			assert.equal(rOpt.statusCode, 200);
			assert.match(rOpt.headers.allow || '', /\bGET\b/);
			assert.match(rOpt.headers.allow || '', /\bHEAD\b/);

			const r405 = await req('/typed/77', 'POST');
			assert.equal(r405.statusCode, 405);
			assert.match(r405.headers.allow || '', /\bGET\b/);
		});
	});

	it('真实 HTTP 验证同一 child 路由多次挂载到不同父前缀（静态/动态）与二次 prefix 替换互不串用', async () => {
		const child = createCompatibleRouter();
		let blockedHandlerReached = false;

		child.param('id', async (val, ctx, next) => {
			ctx.state.guards = [...(ctx.state.guards || []), `child-id:${val}`];
			if (val === '999') {
				ctx.status = 403;
				ctx.body = { blocked: 'child-id', val };
				return;
			}
			await next();
		});
		child.get('legacy-typed', '/typed/:id(\\d+)', async ctx => {
			if (ctx.params.id === '999' || ctx.params.tenantId === 'blocked') blockedHandlerReached = true;
			ctx.body = {
				route: 'typed',
				params: ctx.params,
				reqParamsEqual: ctx.params === ctx.request.params,
				guards: ctx.state.guards || []
			};
		});
		child.get('legacy-opt', '/opt/:category?', async ctx => {
			ctx.body = {
				route: 'opt',
				params: ctx.params,
				category: ctx.params.category ?? null
			};
		});

		const parent1 = createCompatibleRouter({ prefix: '/v1' });
		parent1.use('/one', child.routes(), child.allowedMethods());

		const parent2 = createCompatibleRouter({ prefix: '/tenants/:tenantId' });
		parent2.param('tenantId', async (val, ctx, next) => {
			ctx.state.guards = [...(ctx.state.guards || []), `tenant:${val}`];
			if (val === 'blocked') {
				ctx.status = 403;
				ctx.body = { blocked: 'tenant', val };
				return;
			}
			await next();
		});
		parent2.use('/two', child.routes(), child.allowedMethods());

		// 命名 URL 各自独立，互不串用
		assert.equal(child.url('legacy-typed', { id: 42 }), '/typed/42');
		assert.equal(child.url('legacy-opt', { category: 'books' }), '/opt/books');
		assert.equal(parent1.url('legacy-typed', { id: 42 }), '/v1/one/typed/42');
		assert.equal(parent1.url('legacy-opt', {}), '/v1/one/opt');
		assert.equal(parent2.url('legacy-typed', { tenantId: 'acme', id: 42 }), '/tenants/acme/two/typed/42');
		assert.equal(parent2.url('legacy-opt', { tenantId: 'acme', category: 'news' }), '/tenants/acme/two/opt/news');

		// 1) child 自身仍使用原始路径，不受挂载污染
		await withRouterServer(r => {
			r.use(child.routes(), child.allowedMethods());
		}, async req => {
			const ok = await req('/typed/42');
			assert.equal(ok.statusCode, 200);
			assert.deepEqual(ok.json, {
				route: 'typed',
				params: { id: '42' },
				reqParamsEqual: true,
				guards: ['child-id:42']
			});
			assert.equal((await req('/v1/one/typed/42')).statusCode, 404);
			assert.equal((await req('/typed/abc')).statusCode, 404);
		});

		// 2) parent1 只匹配 /v1/one/*，且第二次 prefix('/v2') 替换 /v1 而不叠加
		await withRouterServer(parent1, async req1 => {
			const ok = await req1('/v1/one/typed/42');
			assert.equal(ok.statusCode, 200);
			assert.deepEqual(ok.json.params, { id: '42' });
			assert.deepEqual(ok.json.guards, ['child-id:42']);
			assert.deepEqual((await req1('/v1/one/opt')).json.category, null);
			assert.deepEqual((await req1('/v1/one/opt/books')).json.category, 'books');
			assert.equal((await req1('/typed/42')).statusCode, 404);
			assert.equal((await req1('/v1/two/typed/42')).statusCode, 404);
			assert.equal((await req1('/v1/one/typed/abc')).statusCode, 404);

			// 第二次 router.prefix('/v2') 替换旧前缀，不叠加 /v2/v1
			parent1.prefix('/v2');
			assert.equal(parent1.url('legacy-typed', { id: 42 }), '/v2/one/typed/42');
			assert.equal((await req1('/v1/one/typed/42')).statusCode, 404);
			assert.equal((await req1('/v2/v1/one/typed/42')).statusCode, 404);
			assert.equal((await req1('/v2/one/typed/42')).statusCode, 200);
		});

		// 3) parent2 动态前缀 /tenants/:tenantId + /two，父/子参数与越权拦截均生效
		await withRouterServer(parent2, async req2 => {
			const ok = await req2('/tenants/acme/two/typed/42');
			assert.equal(ok.statusCode, 200);
			assert.deepEqual(ok.json, {
				route: 'typed',
				params: { tenantId: 'acme', id: '42' },
				reqParamsEqual: true,
				guards: ['tenant:acme', 'child-id:42']
			});
			assert.deepEqual((await req2('/tenants/acme/two/opt/news')).json, {
				route: 'opt',
				params: { tenantId: 'acme', category: 'news' },
				category: 'news'
			});

			// 父前缀越权拒绝与子参数越权拒绝均不到达 handler
			const rTenantBlock = await req2('/tenants/blocked/two/typed/42');
			assert.equal(rTenantBlock.statusCode, 403);
			assert.deepEqual(rTenantBlock.json, { blocked: 'tenant', val: 'blocked' });

			const rChildBlock = await req2('/tenants/acme/two/typed/999');
			assert.equal(rChildBlock.statusCode, 403);
			assert.deepEqual(rChildBlock.json, { blocked: 'child-id', val: '999' });
			assert.equal(blockedHandlerReached, false);

			assert.equal((await req2('/typed/42')).statusCode, 404);
			assert.equal((await req2('/v1/one/typed/42')).statusCode, 404);
			assert.equal((await req2('/tenants/acme/two/typed/abc')).statusCode, 404);
		});
	});

	it('真实 HTTP 验证中间段匿名星号与 /:rest*（多段、空段、约束、中文/单次解码与未命中 404）', async () => {
		await withRouterServer(router => {
			router.get('/assets/*/preview', async ctx => {
				ctx.body = { route: 'assets', params: ctx.params, reqParamsEqual: ctx.params === ctx.request.params };
			});
			router.get('/files/*/versions/*', async ctx => {
				ctx.body = { route: 'files', params: ctx.params };
			});
			router.get('/items/:id(\\d+)/*/edit', async ctx => {
				ctx.body = { route: 'items', params: ctx.params };
			});
			router.get('/:rest*', async ctx => {
				ctx.body = { route: 'rest', params: ctx.params };
			});
		}, async req => {
			// /assets/*/preview
			assert.deepEqual((await req('/assets/a/b/preview')).json, {
				route: 'assets',
				params: { '0': 'a/b' },
				reqParamsEqual: true
			});
			assert.deepEqual((await req('/assets//preview')).json.params, { '0': '' });
			assert.deepEqual((await req('/assets/%E4%B8%AD%E6%96%87/a%2520b/preview')).json.params, { '0': '中文/a%20b' });
			// /assets/preview 不应命中 /assets/*/preview（命中兜底 /:rest*）
			assert.equal((await req('/assets/preview')).json.route, 'rest');

			// /files/*/versions/*
			assert.deepEqual((await req('/files/a/b/versions/v1/v2')).json.params, { '0': 'a/b', '1': 'v1/v2' });
			assert.deepEqual((await req('/files//versions/')).json.params, { '0': '', '1': '' });
			assert.deepEqual((await req('/files/doc/versions/')).json.params, { '0': 'doc', '1': '' });
			assert.deepEqual(
				(await req('/files/%E6%96%87%E6%A1%A3/versions/%E7%89%88%E6%9C%AC%25201')).json.params,
				{ '0': '文档', '1': '版本%201' }
			);

			// /items/:id(\d+)/*/edit
			assert.deepEqual((await req('/items/42/a/b/edit')).json.params, { id: '42', '0': 'a/b' });
			assert.deepEqual((await req('/items/42//edit')).json.params, { id: '42', '0': '' });
			assert.deepEqual((await req('/items/42/%E4%B8%AD%E6%96%87/a%2520b/edit')).json.params, { id: '42', '0': '中文/a%20b' });
			// 非法 id 不命中 /items/:id(\d+)/*/edit
			assert.equal((await req('/items/abc/a/b/edit')).json.route, 'rest');

			// /:rest*
			assert.deepEqual((await req('/')).json, { route: 'rest', params: {} });
			assert.deepEqual((await req('/a/b/c')).json, { route: 'rest', params: { rest: 'a/b/c' } });
			assert.deepEqual((await req('/%E4%B8%AD/%E6%96%87%2520')).json, { route: 'rest', params: { rest: '中/文%20' } });
		});

		// 无 /:rest* 兜底时，未命中路径返回 404
		await withRouterServer(router => {
			router.get('/assets/*/preview', async ctx => { ctx.body = ctx.params; });
			router.get('/items/:id(\\d+)/*/edit', async ctx => { ctx.body = ctx.params; });
		}, async req => {
			assert.equal((await req('/assets/preview')).statusCode, 404);
			assert.equal((await req('/assets/a/b/other')).statusCode, 404);
			assert.equal((await req('/items/abc/a/b/edit')).statusCode, 404);
		});
	});
});
