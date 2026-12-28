const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createAiRuntime } = require('../../app/ai/index.ts');
const { LangChainPlanner } = require('../../app/ai/lc-lg-runtime/langchain/langchain-planner.ts');

const scope = { userId: 'alice', agent: 'root' };
const threadId = 'task';
const invoke = { service: 'catalog', method: 'read', args: [7] };
const call = (name = 'service-invoke', params = invoke) => ({
	role: 'assistant', content: '准备读取', tool_calls: [
		{ id: 'tool-1', type: 'function', function: { name, arguments: JSON.stringify(params) } }
	]
});
const reply = (result, action = 'approve') => ({ threadId, action, requestId: result.pending.requestId });

describe('人工介入存储与领取', () => {
	const original = LangChainPlanner.prototype.plan;
	let root, runtimes, plans, effects, plan;
	beforeEach(async () => {
		root = await fs.mkdtemp(join(tmpdir(), 'xeno-interaction-'));
		runtimes = [];
		plans = [];
		effects = [];
		plan = () => call();
		LangChainPlanner.prototype.plan = async messages => {
			plans.push(messages);
			if (messages.at(-1).role === 'tool') return { role: 'assistant', content: '完成' };
			return plan();
		};
	});
	afterEach(async () => {
		LangChainPlanner.prototype.plan = original;
		await Promise.all(runtimes.map(runtime => runtime.close()));
		await fs.rm(root, { force: true, recursive: true });
	});
	async function start() {
		const ai = {
			hitl: { requireApproval: ['service-invoke'], askUser: true },
			tool: { serviceInvoke: { allow: ['catalog.read'] } },
			store: Object.fromEntries(['memory', 'trace', 'interaction'].map(name => [name, { path: join(root, name) }])),
			guardrail: { blockedKeywords: ['危险输入'] }
		};
		const runtime = createAiRuntime({
			config: { ai }, logger: { info() {} },
			service: { catalog: { async read(id) { effects.push(id); return id; } } }
		});
		runtimes.push(runtime);
		await runtime.ready;
		runtime.agents.get = name => ({ name, skills: [], tools: ['service-invoke', 'ask_user'], prompt: 'SECRET_PROMPT' });
		const send = (input = '开始') => runtime.orchestrator.run('root', input, { userId: 'alice', threadId });
		const respond = (body, hooks) => runtime.hitl.respond('root', body, { userId: 'alice', ...hooks });
		const pending = () => runtime.hitl.pending(scope, threadId);
		return { runtime, send, respond, pending };
	}

	it('启用交互必须先配置存储，未知审批对象在就绪前报错', async () => {
		const config = { ai: { hitl: { requireApproval: ['missing'] } } };
		const app = { config, logger: { info() {} } };
		assert.throws(() => createAiRuntime(app), /ai.store.interaction/);
		config.ai.store = { interaction: { path: root } };
		const runtime = createAiRuntime(app);
		runtimes.push(runtime);
		await assert.rejects(runtime.ready, /审批策略引用了不存在的工具/);
	});

	it('重建运行时后继续，重复响应、旧请求、其他用户和其他助手不能执行', async () => {
		const first = await start();
		const waiting = await first.send();
		assert.equal(waiting.status, 'waiting');
		assert.equal((await first.runtime.threads.list(scope)).items.length, 0);
		assert.deepEqual(effects, []);
		const file = join(root, 'interaction', (await fs.readdir(join(root, 'interaction')))[0]);
		assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
		assert.doesNotMatch(await fs.readFile(file, 'utf8'), /SECRET_PROMPT|alice|开始/);
		await first.runtime.close();
		const { runtime, send, respond, pending } = await start();
		assert.equal((await pending()).runId, waiting.runId);
		assert.doesNotMatch(JSON.stringify(await pending()), /SECRET_PROMPT|cursor|receipts/);
		for (const change of [{ userId: 'bob' }, { agent: 'other' }]) {
			assert.equal(await runtime.hitl.pending({ ...scope, ...change }, threadId), undefined);
		}
		await assert.rejects(send('同意'), { code: 40902 });
		await assert.rejects(runtime.threads.delete(scope, threadId, 'v1'), { code: 40902 });
		await assert.rejects(respond(reply(waiting), { userId: 'bob' }), { code: 40903 });
		await assert.rejects(runtime.hitl.respond('other', reply(waiting), { userId: 'alice' }), { code: 40903 });
		await assert.rejects(respond({ ...reply(waiting), threadId: 'other' }), { code: 40903 });
		await assert.rejects(respond({ ...reply(waiting), requestId: 'old' }), { code: 40903 });
		await assert.rejects(respond({ ...reply(waiting), input: {} }), { code: 442 });
		await assert.rejects(respond({ ...reply(waiting, 'answer'), answer: '同意' }), { code: 442 });
		assert.equal(plans.length, 1);
		assert.deepEqual(effects, []);
		const replies = await Promise.allSettled([respond(reply(waiting)), respond(reply(waiting))]);
		assert.equal(replies[0].value.runId, waiting.runId);
		assert.equal(replies[1].reason.code, 40903);
		assert.deepEqual(effects, [7]);
		assert.equal(plans.length, 2);
		assert.equal(await pending(), undefined);
		assert.deepEqual((await runtime.threads.get(scope, threadId)).messages.map(m => m.content), ['开始', '完成']);
		assert.equal((await runtime.trace.load('alice', waiting.runId)).status, 'completed');
		assert.deepEqual(await fs.readdir(join(root, 'interaction')), []);
	});

	it('错误选项、空文本、敏感值和被拦截的回答不会消耗请求', async () => {
		const { send, respond, pending } = await start();
		plan = () => call('ask_user', { question: '选哪个？', choices: ['A', 'B'] });
		const waiting = await send();
		await assert.rejects(respond(reply(waiting)), { code: 442 });
		await assert.rejects(respond({ ...reply(waiting, 'answer'), answer: 'C' }), { code: 442 });
		await respond({ ...reply(waiting, 'answer'), answer: 'A' });
		assert.deepEqual(JSON.parse(plans.at(-1).at(-1).content), { answer: 'A' });
		plan = () => call('ask_user', { question: '补充一下？' });
		const free = await send('追问');
		for (const answer of ['', ' ', '字'.repeat(2001), 'token=abc', '危险输入']) {
			await assert.rejects(respond({ ...reply(free, 'answer'), answer }), { code: 442 });
		}
		assert.equal((await pending()).runId, free.runId);
		await respond({ ...reply(free, 'answer'), answer: '  补充内容  ' });
		assert.deepEqual(JSON.parse(plans.at(-1).at(-1).content), { answer: '补充内容' });
	});

	it('断线前未领取仍可取消，过期直接收尾，不调用模型和工具', async () => {
		const { send, respond, pending, runtime } = await start();
		const waiting = await send();
		await assert.rejects(respond(reply(waiting), { signal: AbortSignal.abort() }), { name: 'AbortError' });
		const cancelled = await respond(reply(waiting, 'cancel'));
		assert.equal(cancelled.status, 'cancelled');
		assert.equal(cancelled.blocks.at(-1).state, 'cancelled');
		assert.equal((await runtime.trace.load('alice', waiting.runId)).pending, undefined);
		assert.equal(await pending(), undefined);
		const expired = await send();
		const now = Date.now;
		try {
			Date.now = () => expired.pending.expiresAt;
			await assert.rejects(respond(reply(expired)), { code: 41001 });
		} finally { Date.now = now; }
		assert.equal((await runtime.trace.load('alice', expired.runId)).status, 'expired');
		assert.equal(await pending(), undefined);
		assert.equal((await runtime.threads.list(scope)).items.length, 0);
		assert.deepEqual(effects, []);
		assert.equal(plans.length, 2);
	});

	it('领取后模型故障不能靠重放请求再次执行', async () => {
		const { send, respond, pending, runtime } = await start();
		const waiting = await send();
		LangChainPlanner.prototype.plan = async () => { throw new Error('模型故障'); };
		await assert.rejects(respond(reply(waiting)), /模型故障/);
		await assert.rejects(respond(reply(waiting)), { code: 40903 });
		assert.equal((await runtime.trace.load('alice', waiting.runId)).status, 'error');
		assert.equal(await pending(), undefined);
		assert.deepEqual(effects, [7]);
	});

	it('排队期间出现待办，续问不能覆盖，拒绝后原线程还能继续', async () => {
		const { send, respond, runtime } = await start();
		const first = send('同意执行');
		const next = assert.rejects(send('同意执行'), { code: 40902 });
		const waiting = await first;
		await next;
		const done = await respond(reply(waiting, 'reject'));
		assert.equal(done.status, 'completed');
		assert.match(plans.at(-1).at(-1).content, /用户已拒绝/);
		assert.deepEqual(effects, []);
		const current = await runtime.threads.get(scope, threadId);
		const follow = await send('继续');
		assert.equal(follow.status, 'waiting');
		assert.notEqual(waiting.runId, follow.runId);
		assert.equal((await runtime.threads.get(scope, threadId)).revision, current.revision);
		await assert.rejects(respond(reply(waiting)), { code: 40903 });
		await respond(reply(follow));
		assert.deepEqual(effects, [7]);
		assert.equal((await runtime.threads.get(scope, threadId)).messages.length, 4);
	});

	it('写检查点或 Trace 失败不发布可执行请求，领取失败不进入工具', async () => {
		const { runtime, send, pending, respond } = await start();
		const { FileInteractionStore } = require('../../app/ai/store/file-interaction.store.ts');
		const { save, claim } = FileInteractionStore.prototype;
		const finish = runtime.trace.finish.bind(runtime.trace);
		let id;
		runtime.trace.finish = async (runId, ...args) => {
			id = runId;
			await finish(runId, ...args);
			throw new Error('Trace 失败');
		};
		try {
			await assert.rejects(send(), /Trace 失败/);
			assert.equal(await pending(), undefined);
			runtime.trace.finish = finish;
			FileInteractionStore.prototype.save = async (_, pause) => { id = pause.runId; throw new Error('保存失败'); };
			await assert.rejects(send(), /保存失败/);
			assert.equal((await runtime.trace.load('alice', id)).status, 'error');
			assert.equal(await pending(), undefined);
			FileInteractionStore.prototype.save = save;
			const waiting = await send();
			FileInteractionStore.prototype.claim = async () => { throw new Error('领取失败'); };
			await assert.rejects(respond(reply(waiting)), /领取失败/);
			assert.equal((await pending()).runId, waiting.runId);
			assert.deepEqual(effects, []);
		} finally { Object.assign(FileInteractionStore.prototype, { save, claim }); }
	});
});
