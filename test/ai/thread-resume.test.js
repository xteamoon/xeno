const assert = require('node:assert/strict');
const { Checkpoint } = require('../../app/ai/memory/checkpoint.ts');
const { ThreadQueue } = require('../../app/ai/memory/thread-queue.ts');
const { ThreadService } = require('../../app/ai/memory/thread.service.ts');
const { Orchestrator } = require('../../app/ai/runtime/orchestrator.ts');
const { LangGraphOrchestrator } = require('../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts');
const { TraceService } = require('../../app/ai/trace/trace.service.ts');

const scope = { userId: 'A', agent: 'one' };
const hooks = { userId: 'A', threadId: 'id', resume: true };
const row = (threadId, text) => ({ threadId, updatedAt: 1, revision: 'r', messages: [{ role: 'user', content: text }] });
const first = view => view.messages[0].content;
const agents = { get: name => ({ name, skills: [], tools: [] }) };
function setup(store) {
	const queue = new ThreadQueue({ maxPendingPerThread: 4, threadQueueTimeoutMs: 1000 });
	const memory = new Checkpoint(() => store, 8);
	const threads = new ThreadService(agents, queue, memory);
	return { memory, queue, threads };
}

describe('续问窗口的一次性交接', () => {
	for (const mode of ['native', 'graph']) {
		it(mode + ' 只读取一次，保持拦截、保存和 Trace 边界', async () => {
			const traces = [], inputs = [];
			let saved, reads = 0, writes = 0;
			const { memory, threads, queue } = setup({
				async load() { reads++; return saved; },
				async save(_, view) { writes++; saved = view; }
			});
			const trace = new TraceService(() => ({ async save(_, record) { traces.push(record.status); } }));
			const deps = {
				memory, agents, trace, skills: { toToolsPayload: () => [] },
				guard: text => text === '拦截' ? { rule: 'block', output: '拒绝' } : undefined
			};
			const planner = { async plan(messages) {
				inputs.push(messages.map(m => m.content));
				const message = { role: 'assistant', content: '答' };
				return mode === 'native' ? { message, action: 'final', output: '答' } : message;
			} };
			const runner = mode === 'native' ? new Orchestrator({ ...deps, planner }) : new LangGraphOrchestrator(deps, planner, 2);
			const run = threads.schedule(runner);
			await assert.rejects(run('one', '不存在', hooks), { code: 40404 });
			assert.deepEqual([reads, writes, traces.length, inputs.length], [1, 0, 0, 0]);
			saved = row('id', '旧');
			assert.equal((await run('one', '拦截', hooks)).output, '拒绝');
			assert.deepEqual([reads, writes, traces, inputs.length], [2, 0, ['blocked'], 0]);
			saved = row('id', '新');
			assert.equal((await run('one', '续', hooks)).output, '答');
			assert.deepEqual([reads, writes, traces], [3, 1, ['blocked', 'completed']]);
			assert.deepEqual(inputs[0], ['新', '续']);
			assert.deepEqual(saved.messages.map(item => item.content), ['新', '续', '答']);
			await run('one', '普通', { ...hooks, resume: false });
			assert.deepEqual([reads, writes], [4, 2]);
			assert.deepEqual(inputs[1], ['新', '续', '答', '普通']);
			await run('one', '子任务', { userId: 'A', parentRunId: 'parent', depth: 1, threadId: 'id' });
			assert.deepEqual([reads, writes, inputs[2]], [4, 2, ['子任务']]);
			assert.equal(queue.size, 0);
		});
	}

	it('实例、用户、助手和 ID 必须全部匹配，只消费一次，嵌套调用结束恢复外层上下文', async () => {
		let reads = 0;
		const { memory, threads } = setup({ async load(_, id) { return row(id, String(++reads)); } });
		const other = setup({ async load(_, id) { return row(id, '另一实例'); } }).memory;
		const inner = threads.schedule({ async run() {
			assert.equal(first(await memory.load({ ...scope, agent: 'two' }, 'id')), '6');
		} });
		const run = threads.schedule({ async run() {
			assert.equal(first(await other.load(scope, 'id')), '另一实例');
			assert.equal(first(await memory.load({ ...scope, userId: 'B' }, 'id')), '2');
			assert.equal(first(await memory.load({ ...scope, agent: 'two' }, 'id')), '3');
			assert.equal(first(await memory.load(scope, 'else')), '4');
			assert.equal(first(await memory.requireExisting(scope, 'id')), '5');
			await inner('two', '内', hooks);
			assert.equal(first(await memory.load({ ...scope }, 'id')), '1');
			assert.equal(first(await memory.load(scope, 'id')), '7');
		} });
		await run('one', '外', hooks);
		assert.equal(reads, 7);
	});

	it('并发续问中每个请求只拿自己的快照，之后的读取都回到存储', async () => {
		const reads = [];
		const { memory, threads, queue } = setup({ async load({ userId }, id) {
			reads.push(userId);
			return row(id, userId);
		} });
		const gate = Promise.withResolvers();
		let active = 0;
		const run = threads.schedule({ async run(agent, _, { userId, threadId }) {
			if (++active === 20) gate.resolve();
			await gate.promise;
			return first(await memory.load({ userId, agent }, threadId));
		} });
		const ids = Array.from({ length: 20 }, (_, i) => 'user-' + i);
		assert.deepEqual(await Promise.all(ids.map(userId => run('one', '问', { ...hooks, userId }))), ids);
		assert.equal(reads.length, 20);
		await memory.load(scope, 'id');
		assert.equal(reads.length, 21);
		assert.equal(queue.size, 0);
	});

	it('异常和提前返回后，即使在运行中创建的延迟回调也无法再使用旧窗口', async () => {
		let text = '旧';
		const { memory, threads, queue } = setup({ async load(_, id) { return row(id, text); } });
		for (const fail of [true, false]) {
			const gate = Promise.withResolvers();
			let delayed;
			text = '旧';
			const run = threads.schedule({ async run() {
				delayed = gate.promise.then(() => memory.load(scope, 'id'));
				if (fail) throw new Error('中途失败');
			} });
			if (fail) await assert.rejects(run('one', '问', hooks), /中途失败/);
			else await run('one', '问', hooks);
			text = '新';
			gate.resolve();
			assert.equal(first(await delayed), '新');
			assert.equal(queue.size, 0);
		}
	});

	it('队首查存储期间取消或报错，不启动运行，下一次能重新读取', async () => {
		const stop = new AbortController();
		let reads = 0, runs = 0;
		const { memory, threads, queue } = setup({ async load(_, id) {
			reads++;
			if (reads === 1) stop.abort();
			if (reads === 2) throw new Error('存储异常');
			return row(id, String(reads));
		} });
		const run = threads.schedule({ async run() { runs++; return first(await memory.load(scope, 'id')); } });
		await assert.rejects(run('one', '取消', { ...hooks, signal: stop.signal }), { name: 'AbortError' });
		await assert.rejects(run('one', '失败', hooks), /存储异常/);
		assert.equal(await run('one', '重试', hooks), '3');
		assert.deepEqual([reads, runs, queue.size], [3, 1, 0]);
	});
});
