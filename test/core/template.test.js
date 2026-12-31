const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Koa = require('koa');
const supertest = require('supertest');

const registerMiddleware = require('../../app/middleware.ts').default;

function createStubMiddlewares() {
	const passthrough = async (ctx, next) => {
		await next();
	};
	return {
		errorHandler: passthrough,
		apiSignVerify: passthrough,
		apiParamsVerify: passthrough,
		projectHandler: passthrough
	};
}

function createTemplateApp(cwd, beforeRegister) {
	const prevCwd = process.cwd();
	process.chdir(cwd);
	try {
		const app = new Koa();
		app.middlewares = createStubMiddlewares();
		if (beforeRegister) {
			beforeRegister(app);
		}
		registerMiddleware(app);
		return app;
	} finally {
		process.chdir(prevCwd);
	}
}

describe('模板渲染中间件兼容回归', () => {
	let tempRoot;
	let publicDir;

	beforeEach(() => {
		tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'xeno-tpl-'));
		publicDir = path.join(tempRoot, 'app', 'public');
		fs.mkdirSync(path.join(publicDir, 'partials'), { recursive: true });
	});

	afterEach(() => {
		fs.rmSync(tempRoot, { recursive: true, force: true });
	});

	it('ctx.render 返回 Promise<void>，按 .tpl 渲染 HTML，支持 includes、自动转义与 trimBlocks', async () => {
		fs.writeFileSync(
			path.join(publicDir, 'partials', 'header.tpl'),
			'<header>{{ title }}</header>'
		);
		fs.writeFileSync(
			path.join(publicDir, 'page.tpl'),
			[
				'{% include "partials/header.tpl" %}',
				'{% if show %}',
				'<p>{{ unsafe }}</p>',
				'{% endif %}',
				'<span>done</span>'
			].join('\n')
		);

		let renderResult = Symbol('unset');
		let isPromise = false;

		const app = createTemplateApp(tempRoot);
		app.use(async (ctx, next) => {
			const ret = ctx.render('page', {
				title: 'Demo',
				show: true,
				unsafe: '<script>alert("xss")</script>'
			});
			isPromise = ret instanceof Promise;
			renderResult = await ret;
			await next();
		});
		app.use(async (ctx) => {
			ctx.set('X-Downstream', 'executed');
		});

		const res = await supertest(app.callback()).get('/');
		assert.equal(res.status, 200);
		assert.match(res.headers['content-type'], /^text\/html\b/i);
		assert.equal(res.headers['x-downstream'], 'executed');
		assert.equal(isPromise, true);
		assert.equal(renderResult, undefined);
		assert.equal(
			res.text,
			'<header>Demo</header><p>&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;</p>\n<span>done</span>'
		);
	});

	it('noCache 生效：模板文件更新后无需重启即可读取新内容', async () => {
		const tplPath = path.join(publicDir, 'dynamic.tpl');
		fs.writeFileSync(tplPath, 'version={{ v }}:first');

		const app = createTemplateApp(tempRoot);
		app.use(async (ctx) => {
			await ctx.render('dynamic', { v: 1 });
		});

		const server = app.callback();
		const res1 = await supertest(server).get('/');
		assert.equal(res1.status, 200);
		assert.equal(res1.text, 'version=1:first');

		fs.writeFileSync(tplPath, 'version={{ v }}:second');

		const res2 = await supertest(server).get('/');
		assert.equal(res2.status, 200);
		assert.equal(res2.text, 'version=1:second');
	});

	it('深合并嵌套 ctx.state 与传入参数，且不污染原对象', async () => {
		fs.writeFileSync(
			path.join(publicDir, 'merge.tpl'),
			'{{ user.name }}|{{ user.role }}|{{ user.meta.env }}|{{ shared }}|{{ extra }}'
		);

		let stateAfter;
		let paramsAfter;
		let stateSnapshot;
		let paramsSnapshot;

		const app = createTemplateApp(tempRoot);
		app.use(async (ctx) => {
			ctx.state = {
				user: { name: 'Alice', role: 'guest', meta: { env: 'local' } },
				shared: 'from-state'
			};
			const params = {
				user: { role: 'admin', meta: { env: 'prod' } },
				extra: 'from-param'
			};
			stateSnapshot = structuredClone(ctx.state);
			paramsSnapshot = structuredClone(params);

			await ctx.render('merge', params);

			stateAfter = ctx.state;
			paramsAfter = params;
		});

		const res = await supertest(app.callback()).get('/');
		assert.equal(res.status, 200);
		assert.equal(res.text, 'Alice|admin|prod|from-state|from-param');
		assert.deepEqual(stateAfter, stateSnapshot);
		assert.deepEqual(paramsAfter, paramsSnapshot);
	});

	it('仅传模板名（不传第二个参数）时正常使用 ctx.state 渲染', async () => {
		fs.writeFileSync(path.join(publicDir, 'state-only.tpl'), 'hello {{ who }}');

		const app = createTemplateApp(tempRoot);
		app.use(async (ctx) => {
			ctx.state.who = 'xeno';
			await ctx.render('state-only');
		});

		const res = await supertest(app.callback()).get('/');
		assert.equal(res.status, 200);
		assert.equal(res.text, 'hello xeno');
	});

	it('缺少模板文件时抛出的异常可被业务捕获', async () => {
		let caughtError = null;

		const app = createTemplateApp(tempRoot);
		app.use(async (ctx) => {
			try {
				await ctx.render('missing-template', { name: 'x' });
			} catch (err) {
				caughtError = err;
				ctx.status = 404;
				ctx.body = 'template-missing-caught';
			}
		});

		const res = await supertest(app.callback()).get('/');
		assert.equal(res.status, 404);
		assert.equal(res.text, 'template-missing-caught');
		assert.ok(caughtError instanceof Error);
		assert.match(caughtError.message, /template not found/i);
	});

	it('ctx.render 已定义时抛出错误', async () => {
		let caughtError = null;

		const app = createTemplateApp(tempRoot, (koaApp) => {
			koaApp.use(async (ctx, next) => {
				try {
					await next();
				} catch (err) {
					caughtError = err;
					ctx.status = 500;
					ctx.body = err.message;
				}
			});
			koaApp.use(async (ctx, next) => {
				ctx.render = async () => {};
				await next();
			});
		});

		const res = await supertest(app.callback()).get('/');
		assert.equal(res.status, 500);
		assert.ok(caughtError instanceof Error);
		assert.match(caughtError.message, /ctx\.render is already defined/);
	});

	it('两个独立实例使用各自模板目录互不干扰', async () => {
		const otherRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'xeno-tpl-other-'));
		const otherPublic = path.join(otherRoot, 'app', 'public');
		fs.mkdirSync(otherPublic, { recursive: true });

		try {
			fs.writeFileSync(path.join(publicDir, 'same.tpl'), 'root-A:{{ v }}');
			fs.writeFileSync(path.join(otherPublic, 'same.tpl'), 'root-B:{{ v }}');

			const appA = createTemplateApp(tempRoot);
			appA.use(async (ctx) => {
				await ctx.render('same', { v: '1' });
			});

			const appB = createTemplateApp(otherRoot);
			appB.use(async (ctx) => {
				await ctx.render('same', { v: '2' });
			});

			const [resA, resB] = await Promise.all([
				supertest(appA.callback()).get('/'),
				supertest(appB.callback()).get('/')
			]);
			assert.equal(resA.status, 200);
			assert.equal(resA.text, 'root-A:1');
			assert.equal(resB.status, 200);
			assert.equal(resB.text, 'root-B:2');
		} finally {
			fs.rmSync(otherRoot, { recursive: true, force: true });
		}
	});

	it('渲染失败时异常向上传播并可被 Koa 上游错误处理中间件捕获', async () => {
		let caughtByUpstream = null;

		const app = createTemplateApp(tempRoot, (koaApp) => {
			koaApp.use(async (ctx, next) => {
				try {
					await next();
				} catch (err) {
					caughtByUpstream = err;
					ctx.status = 500;
					ctx.body = 'caught-by-koa-middleware';
				}
			});
		});
		app.use(async (ctx) => {
			await ctx.render('non-existent-upstream');
		});

		const res = await supertest(app.callback()).get('/');
		assert.equal(res.status, 500);
		assert.equal(res.text, 'caught-by-koa-middleware');
		assert.ok(caughtByUpstream instanceof Error);
		assert.match(caughtByUpstream.message, /template not found/i);
	});

	it('创建模板中间件不污染 nunjucks 全局单例环境', async () => {
		const nunjucks = require('nunjucks');
		const globalRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'xeno-njk-global-'));
		try {
			fs.writeFileSync(path.join(globalRoot, 'only-global.tpl'), 'from-global');
			fs.writeFileSync(path.join(publicDir, 'only-global.tpl'), 'from-middleware');

			nunjucks.configure(globalRoot, { noCache: true });
			const app = createTemplateApp(tempRoot);
			app.use(async (ctx) => {
				await ctx.render('only-global');
			});

			const res = await supertest(app.callback()).get('/');
			assert.equal(res.status, 200);
			assert.equal(res.text, 'from-middleware');
			assert.equal(nunjucks.render('only-global.tpl'), 'from-global');
		} finally {
			nunjucks.reset();
			fs.rmSync(globalRoot, { recursive: true, force: true });
		}
	});
});
