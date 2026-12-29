const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const Koa = require('koa');
const supertest = require('supertest');
const md5 = require('md5');
const { createAiRuntime } = require('../../app/ai/index.ts');
const { resolveLlmProvider } = require('../../app/ai/llm/internal/load-llm-config.ts');
const { openSse } = require('../../app/ai/http/sse.ts');

function setup(model = { use: 'test/fixtures/provider.ts' }, ai = {}) {
	const app = new Koa();
	const logs = [];
	app.logger = { info: (...args) => logs.push(args), error: (...args) => logs.push(args) };
	app.businessPath = __dirname;
	app.options = {};
	app.config = { ai: { ...ai, llm: { default: 'example', models: { example: model } } } };
	require('../../xeno-core/loader/middleware.ts').default(app);
	require('../../xeno-core/loader/router-schema.ts').default(app);
	require('../../xeno-core/loader/controller.ts').default(app);
	app.ai = createAiRuntime(app);
	require('../../app/middleware.ts').default(app);
	app.use(async (ctx, next) => {
		if (ctx.cookies.get('token') === 'fake-cookie') ctx.state.aiUserId = 'test-user';
		if (ctx.cookies.get('role') === 'manager') ctx.state.aiCanManage = true;
		await next();
	});
	require('../../xeno-core/loader/router.ts').default(app);

	const client = supertest(app.callback());
	const timestamp = String(Date.now());
	const sign = md5('klx05hb3n1c9ujp8uhxbs2ikkiowp212_' + timestamp);
	function post(route = '/api/ai/chat/stream', signed = true, loggedIn = true) {
		const request = client.post(route).set('Authorization', 'Bearer fake-authorization');
		if (signed) request.set('s_t', timestamp).set('s_sign', sign);
		if (loggedIn) request.set('Cookie', 'token=fake-cookie');
		return request;
	}
	return { app, post, logs, sign };
}

function events(response) {
	assert.match(response.type, /text\/event-stream/);
	assert.equal(response.headers['cache-control'], 'no-cache');
	return response.text.trim().split('\n\n').map(frame => {
		const [event, data] = frame.split('\n');
		return { event: event.slice(7), data: JSON.parse(data.slice(6)) };
	});
}

describe('对话 HTTP 与 SSE', () => {
	it('待办查询与响应需要签名和登录，拒绝注入身份、工具参数与错误动作', async () => {
		const { app, post } = setup();
		await app.ai.ready;
		const basic = { agent: 'one', threadId: 'thread' };
		const respond = { ...basic, requestId: 'request', action: 'approve' };
		const pending = '/api/ai/agent/pending';
		const submit = '/api/ai/agent/respond';
		app.ai.agents.get = name => ({ name });
		for (const [route, body] of [[pending, basic], [submit, respond], [submit + '/stream', respond]]) {
			assert.equal((await post(route, false).send(body)).body.code, 445);
			assert.equal((await post(route, true, false).send(body)).body.code, 50000);
			for (const extra of [{ userId: 'X' }, { threadId: '../' }, { input: '批准' }, { arguments: {} }, { tool: 'write' }]) {
				assert.equal((await post(route).send({ ...body, ...extra })).body.code, 442);
			}
		}
		for (const patch of [{ action: 'answer' }, { action: '好' }, { requestId: '' },
			{ answer: '可以' }, { action: 'answer', answer: '   ' }, { action: 'answer', answer: 'a'.repeat(2001) }]) {
			assert.equal((await post(submit + '/stream').send({ ...respond, ...patch })).body.code, 442);
		}
		const empty = await post(pending).send(basic);
		assert.equal(empty.headers['cache-control'], 'no-store');
		assert.equal(empty.body.data, null);
		assert.equal((await post(submit).send(respond)).body.code, 40903);
		const rejected = events(await post(submit + '/stream').send(respond));
		assert.deepEqual(rejected.map(f => f.event), ['error']);
		assert.equal(rejected[0].data.code, 40903);
		app.ai.hitl.requiresApproval = () => true;
		app.ai.skills.get = () => ({ execute: () => assert.fail('不能绕过审批') });
		const direct = await post('/api/ai/skill/read/invoke').set('Cookie', 'token=fake-cookie; role=manager').send({});
		assert.equal(direct.body.code, 40302);
		await app.ai.close();
	});

	it('只有显式订阅分块的消费者会收到 block，旧 SSE 仍然只有一个终帧', async () => {
		const { app, post } = setup();
		const route = '/api/ai/agent/run/stream';
		await app.ai.ready;
		app.ai.agents.get = () => ({ name: 'demo' });
		app.ai.orchestrator.run = async (_, input, hooks) => {
			const block = { type: 'text', round: 1, id: 'text:1', text: input };
			await hooks.onDelta(input);
			await hooks.onBlock?.(block);
			return { output: input, runId: 'one', steps: [], blocks: [block] };
		};
		const body = { agent: 'demo', input: '文字' };
		assert.deepEqual(events(await post(route).send(body)).map(f => f.event), ['delta', 'done']);
		const frames = events(await post(route).send({ ...body, blocks: true }));
		assert.deepEqual(frames.map(f => f.event), ['delta', 'block', 'done']);
		assert.deepEqual(frames[1].data, frames[2].data.data.blocks[0]);
		assert.equal((await post(route).send({ ...body, blocks: 'yes' })).body.code, 442);
		await app.ai.close();
	});

	it('会话管理复用签名、身份和静态校验，禁止注入身份或文件路径', async () => {
		const { app, post } = setup();
		const agent = 'one';
		const threadId = 'ok';
		const revision = 'v1';
		const list = '/api/ai/thread/list';
		const get = '/api/ai/thread/get';
		const remove = '/api/ai/thread/delete';
		for (const [route, payload] of [[list, { agent }], [get, { agent, threadId }], [remove, { agent, threadId, revision }]]) {
			assert.equal((await post(route, false).send(payload)).body.code, 445);
			assert.equal((await post(route, true, false).send(payload)).body.code, 50000);
			for (const extra of [{ userId: 'A' }, { path: '/' }, { agent: '  ' }, { model: 'x' }]) {
				assert.equal((await post(route).send({ ...payload, ...extra })).body.code, 442);
			}
		}
		for (const [route, fields] of [
			[list, { limit: 0 }], [list, { limit: 21 }], [list, { before: { threadId } }],
			[list, { before: { threadId, updatedAt: 5, path: '/' } }],
			[get, {}], [get, { threadId: '../x' }], [remove, { threadId }], [remove, { threadId, revision: '../x' }]
		]) assert.equal((await post(route).send({ agent, ...fields })).body.code, 442);
		for (const route of ['/api/ai/agent/run', '/api/ai/agent/run/stream']) {
			for (const fields of [{ resume: true }, { threadId, resume: 'true' }]) {
				const response = await post(route).send({ agent, input: 'hello', ...fields });
				assert.equal(response.type, 'application/json');
				assert.equal(response.body.code, 442);
			}
		}
		assert.equal((await post(list).send({ agent })).body.code, 40402);
		await app.ai.close();
	});

	it('存储能力和异常通过业务响应返回，不暴露原始路径与凭据', async () => {
		const { app, post, logs } = setup();
		await app.ai.ready;
		app.ai.agents.get = name => ({ name, skills: [], tools: [] });
		app.ai.threads.list = async () => { throw new Error('/private/fixture token=fake-value'); };
		const answer = await post('/api/ai/thread/list').send({ agent: 'one' });
		assert.equal(answer.body.code, 50000);
		assert.match(answer.body.message, /会话/);
		assert.equal(answer.headers['cache-control'], 'no-store');
		assert.doesNotMatch(JSON.stringify([answer.body, logs]), /private|fake-value/);
		await app.ai.close();
	});

	it('同一会话队满时 JSON 和 SSE 都保留 42901，拒绝请求不产生额外 Trace', async () => {
		const { app, post } = setup(undefined, {
			runtime: { maxPendingPerThread: 0 }, guardrail: { blockedKeywords: ['blocked'] }
		});
		await app.ai.ready;
		app.ai.agents.get = name => ({ name, tools: [], skills: [] });
		const reached = Promise.withResolvers();
		const release = Promise.withResolvers();
		const traces = [];
		app.ai.trace.store = { save: async (_, record) => {
			traces.push(record);
			reached.resolve();
			await release.promise;
		} };
		const route = '/api/ai/agent/run';
		const body = { agent: 'one', input: 'blocked', threadId: 'same' };
		const first = post(route).send(body).then(res => res.body);
		try {
			await reached.promise;
			const json = await post(route).send(body);
			assert.equal(json.body.code, 42901);
			const stream = await post(route + '/stream').buffer(true).send(body);
			assert.deepEqual(events(stream), [{ event: 'error', data: json.body }]);
			assert.equal(traces.length, 1);
		} finally {
			release.resolve();
			assert.equal((await first).success, true);
			await app.ai.close();
		}
	});

	it('签名、身份和参数检查失败时均以 JSON 结束，未调用模型', async () => {
		const { app, post } = setup();
		const provider = resolveLlmProvider(app);
		for (const route of ['/api/ai/chat', '/api/ai/chat/stream']) {
			for (const [signed, loggedIn, body, code] of [
				[false, true, { message: '你好' }, 445],
				[true, false, { message: '你好', aiUserId: 'forged' }, 50000],
				[true, true, {}, 442],
				[true, true, { message: '  ' }, 442],
				[true, true, { message: 1 }, 442]
			]) {
				const response = await post(route, signed, loggedIn).send(body);
				assert.equal(response.type, 'application/json');
				assert.equal(response.body.code, code);
			}
		}
		assert.equal(provider.calls, 0);
	});

	it('缺密钥时仍返回 JSON 配置提示', async () => {
		const { post } = setup({ provider: 'openai-compatible', apiKey: 'xxxx' });
		const response = await post().send({ message: '你好' });
		assert.equal(response.type, 'application/json');
		assert.match(response.body.message, /ai.llm.models.example.apiKey/);
	});

	it('逐块输出，唯一 done 的内容和普通响应一致', async () => {
		const { post } = setup();
		const plain = await post('/api/ai/chat').send({ message: '你好' });
		assert.deepEqual(plain.body, { success: true, data: { output: '你好', model: 'example' }, metadata: {} });
		const frames = events(await post().buffer(true).send({ message: '你好' }));
		assert.deepEqual(frames, [
			{ event: 'delta', data: { text: '你' } },
			{ event: 'delta', data: { text: '好' } },
			{ event: 'done', data: plain.body }
		]);
	});

	it('普通对话、流式分片与最终正文采用同样的脱敏规则，异常不冲刷原文', async () => {
		const { app, post } = setup();
		const input = '收到 token=demo-placeholder, 好';
		app.ai.llm.chat = async () => ({ message: { content: input } });
		app.ai.llm.stream = async function* (messages) {
			for (const delta of input) yield { delta };
			if (messages[0].content === '中断') throw new Error('中断');
		};
		const plain = (await post('/api/ai/chat').send({ message: '继续' })).body;
		assert.equal(plain.data.output, '收到 token=[redacted], 好');
		for (const message of ['继续', '中断']) {
			const response = await post().buffer(true).send({ message });
			const frames = events(response);
			assert.equal(frames.at(-1).event, message === '继续' ? 'done' : 'error');
			assert.equal(frames.slice(0, -1).map(frame => frame.data.text).join(''), plain.data.output);
			assert.doesNotMatch(response.text, /demo-placeholder/);
			if (message === '继续') assert.deepEqual(frames.at(-1).data, plain);
		}
		await app.ai.close();
	});

	it('上游中断只发一次 error，日志和错误不含凭据', async () => {
		const { post, logs, sign } = setup();
		const response = await post('/api/ai/chat/stream?key=fake-query').buffer(true)
			.send({ message: 'fail', password: 'fake-password' });
		const frames = events(response);
		assert.deepEqual(frames.map(frame => frame.event), ['delta', 'error']);
		assert.equal(frames[1].data.success, false);
		assert.equal(frames[1].data.code, 50000);
		const observed = JSON.stringify([logs, response.text]);
		for (const secret of ['fake-cookie', 'fake-password', 'fake-query', 'fake-upstream-secret', 'fake-authorization', sign]) {
			assert.equal(observed.includes(secret), false);
		}
	});

	it('客户端读到第一帧后再允许模型继续，证明没有等待完整回复', async () => {
		const { app, post } = setup();
		const firstFrame = Promise.withResolvers();
		let signal;
		app.ai.llm.stream = async function* (messages, options) {
			signal = options.signal;
			yield { delta: 'first' };
			await firstFrame.promise;
			yield { delta: 'last' };
		};
		const response = await post().buffer(true).parse((incoming, finish) => {
			let text = '';
			incoming.setEncoding('utf8');
			incoming.on('data', chunk => {
				text += chunk;
				if (text.includes('event: delta') && text.includes('first')) firstFrame.resolve();
			});
			incoming.on('end', () => finish(null, { text }));
		}).send({ message: '你好' });
		assert.match(response.body.text, /last/);
		assert.match(response.body.text, /event: done/);
		assert.equal(signal.aborted, false);
	});

	it('仅未完成时断开才取消，终止后不再写帧', async () => {
		for (const finished of [false, true]) {
			const ctx = { set() {}, res: new EventEmitter() };
			const stream = openSse(ctx);
			if (finished) {
				await stream.send('done', {});
				await stream.send('error', {});
				assert.equal(ctx.body.read().toString(), 'event: done\ndata: {}\n\n');
			}
			ctx.res.writableFinished = finished;
			ctx.res.emit('close');
			assert.equal(stream.signal.aborted, !finished);
			await stream.send('delta', { text: 'late' });
			assert.equal(ctx.body.read(), null);
			stream.close();
		}
	});
});
