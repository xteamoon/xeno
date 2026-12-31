const assert = require('node:assert/strict');
const Koa = require('koa');
const bodyParser = require('koa-bodyparser');
const createApiSignVerify = require('../../app/middleware/api-sign-verify.ts').default;
const createBaseService = require('../../app/service/base.ts').default;

function patchProperty(target, key, value) {
	const hadOwn = Object.prototype.hasOwnProperty.call(target, key);
	const descriptor = hadOwn ? Object.getOwnPropertyDescriptor(target, key) : undefined;
	Object.defineProperty(target, key, {
		value,
		writable: true,
		enumerable: true,
		configurable: true
	});
	return () => {
		if (descriptor) {
			Object.defineProperty(target, key, descriptor);
		} else {
			delete target[key];
		}
	};
}

function startTestServer() {
	const app = new Koa();
	app.config = {};
	app.use(bodyParser({ enableTypes: ['json'] }));
	// 直接复用框架内置签名中间件，避免在测试中复制签名常量
	app.use(createApiSignVerify(app));
	app.use(async (ctx) => {
		if (ctx.path === '/timeout') {
			await new Promise(resolve => setTimeout(resolve, 250));
			ctx.body = { success: true, data: 'late' };
			return;
		}
		if (ctx.path === '/http-500') {
			ctx.status = 500;
			ctx.body = { error: 'boom' };
			return;
		}
		if (ctx.path === '/biz-error') {
			const code = Number(ctx.query.code || 50000);
			ctx.body = { success: false, code, message: `err-${code}` };
			return;
		}
		ctx.body = {
			success: true,
			data: {
				method: ctx.method,
				pathname: ctx.path,
				query: { ...ctx.query },
				queryEntries: [...new URL(ctx.url, 'http://127.0.0.1').searchParams.entries()],
				headers: ctx.headers,
				body: ctx.request.body && Object.keys(ctx.request.body).length > 0 ? ctx.request.body : null
			},
			metadata: { echoed: true }
		};
	});

	return new Promise((resolve) => {
		const server = app.listen(0, '127.0.0.1', () => {
			const { port } = server.address();
			resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
		});
	});
}

describe('HTTP 客户端兼容（BaseService superagent 与前端 curl axios）', () => {
	let server;
	let baseUrl;

	before(async () => {
		const started = await startTestServer();
		server = started.server;
		baseUrl = started.baseUrl;
	});

	after(async () => {
		await new Promise(resolve => server.close(resolve));
	});

	it('BaseService.curl 支持链式 GET/POST、查询参数、请求头与超时', async () => {
		const BaseService = createBaseService({ config: { flag: true } });
		const service = new BaseService();
		assert.equal(service.config.flag, true);

		const getRes = await service.curl
			.get(`${baseUrl}/echo`)
			.query({ page: '2' })
			.set('x-custom', 'from-superagent')
			.timeout({ response: 5000, deadline: 5000 });
		assert.equal(getRes.status, 200);
		assert.equal(getRes.body.data.method, 'GET');
		assert.equal(getRes.body.data.query.page, '2');
		assert.equal(getRes.body.data.headers['x-custom'], 'from-superagent');

		const postRes = await service.curl
			.post(`${baseUrl}/echo`)
			.set('x-mode', 'post')
			.send({ hello: 'world' });
		assert.equal(postRes.status, 200);
		assert.equal(postRes.body.data.method, 'POST');
		assert.deepEqual(postRes.body.data.body, { hello: 'world' });
	});

	it('前端 curl 保留签名校验、proj_key、业务错误形状、超时 504 与 HTTP 错误返回', async () => {
		const restores = [
			patchProperty(globalThis, 'window', {
				projKey: 'demo-proj',
				navigator: { userAgent: '' },
				location: { href: 'http://127.0.0.1/' }
			}),
			patchProperty(globalThis, 'document', {
				addEventListener() {},
				removeEventListener() {},
				createElement: () => ({})
			})
		];

		try {
			const { ElMessage } = await import('element-plus');
			const toastMessages = [];
			restores.push(patchProperty(ElMessage, 'error', (msg) => { toastMessages.push(msg); }));

			const { default: curl } = await import('../../app/pages/common/curl.js');

			// 1. 成功响应：签名通过框架 apiSignVerify 校验，/api/proj/ 注入 proj_key
			const ok = await curl({
				url: `${baseUrl}/api/proj/item`,
				method: 'post',
				headers: { 'x-trace': 't1' },
				query: { k: 'v' },
				data: { a: 1 }
			});
			assert.equal(ok.success, true);
			assert.deepEqual(ok.metadata, { echoed: true });
			assert.equal(ok.data.method, 'POST');
			assert.equal(ok.data.query.k, 'v');
			assert.deepEqual(ok.data.body, { a: 1 });
			assert.equal(ok.data.headers['x-trace'], 't1');
			assert.equal(ok.data.headers.proj_key, 'demo-proj');
			assert.ok(ok.data.headers.s_t);
			assert.ok(ok.data.headers.s_sign);

			// 非 /api/proj/ 路径不注入 proj_key
			const nonProj = await curl({
				url: `${baseUrl}/api/common/ping`,
				method: 'get'
			});
			assert.equal(nonProj.success, true);
			assert.equal(nonProj.data.headers.proj_key, undefined);
			assert.deepEqual(nonProj.data.queryEntries, []);

			// 1.5 query 序列化兼容 axios 0.19：嵌套对象、普通数组、对象数组、Date、null/undefined、空格中文、URLSearchParams，且不修改入参
			const originalQuery = {
				filter: { status: 1, tag: 'vip', nested: { ok: true } },
				ids: [1, 2, 3],
				items: [{ a: 1 }, { b: 'x' }],
				at: new Date('2026-01-02T03:04:05.000Z'),
				keep: 1,
				dropNull: null,
				dropUndef: undefined,
				arr: [1, null, undefined, 2],
				q: 'hello world 中文 测试'
			};
			const querySnapshot = structuredClone(originalQuery);
			const complexRes = await curl({
				url: `${baseUrl}/api/common/query`,
				method: 'get',
				query: originalQuery
			});
			assert.equal(complexRes.success, true);
			assert.deepEqual(originalQuery, querySnapshot);
			assert.deepEqual(complexRes.data.queryEntries, [
				['filter', '{"status":1,"tag":"vip","nested":{"ok":true}}'],
				['ids[]', '1'],
				['ids[]', '2'],
				['ids[]', '3'],
				['items[]', '{"a":1}'],
				['items[]', '{"b":"x"}'],
				['at', '2026-01-02T03:04:05.000Z'],
				['keep', '1'],
				['arr[]', '1'],
				['arr[]', 'null'],
				['arr[]', 'undefined'],
				['arr[]', '2'],
				['q', 'hello world 中文 测试']
			]);

			const usp = new URLSearchParams([['k', 'v1'], ['k', 'v2'], ['q', 'hello 中文']]);
			const uspRes = await curl({
				url: `${baseUrl}/api/common/usp`,
				method: 'get',
				query: usp
			});
			assert.equal(uspRes.success, true);
			assert.deepEqual(uspRes.data.queryEntries, [
				['k', 'v1'],
				['k', 'v2'],
				['q', 'hello 中文']
			]);

			// 2. 业务错误：仅在断言期间捕获 console.error，覆盖各错误码与提示
			const errorLogs = [];
			const restoreConsoleError = patchProperty(console, 'error', (...args) => { errorLogs.push(args); });
			try {
				const cases = [
					[442, '请求参数异常'],
					[445, '请求不合法'],
					[446, '缺少项目必要参数'],
					[50000, 'err-50000'],
					[50001, '自定义异常提示']
				];
				for (const [code, expectedToast] of cases) {
					const bizErr = await curl({
						url: `${baseUrl}/biz-error`,
						method: 'get',
						query: { code: String(code) },
						errorMessage: '自定义异常提示'
					});
					assert.deepEqual(bizErr, { success: false, code, message: `err-${code}` });
					assert.equal(toastMessages.at(-1), expectedToast);
					assert.equal(errorLogs.at(-1)[0], `err-${code}`);
				}
			} finally {
				restoreConsoleError();
			}

			// 3. 超时返回 { message: 'Request Timeout', code: 504 }
			const timedOut = await curl({
				url: `${baseUrl}/timeout`,
				method: 'get',
				timeout: 50
			});
			assert.deepEqual(timedOut, { message: 'Request Timeout', code: 504 });

			// 4. 非 2xx HTTP 错误 resolve error 对象
			const httpErr = await curl({
				url: `${baseUrl}/http-500`,
				method: 'get'
			});
			assert.ok(httpErr instanceof Error);
			assert.equal(httpErr.response.status, 500);
		} finally {
			while (restores.length > 0) {
				restores.pop()();
			}
		}

		// 验证无原值的全局属性已彻底 delete 恢复
		assert.equal(Object.prototype.hasOwnProperty.call(globalThis, 'window'), false);
		assert.equal(Object.prototype.hasOwnProperty.call(globalThis, 'document'), false);
	});
});
