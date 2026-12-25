const assert = require('node:assert/strict');
const { getEventListeners } = require('node:events');
const { mkdtemp, rm } = require('node:fs/promises');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { ThreadQueue } = require('../../app/ai/memory/thread-queue.ts');
const { resolveThreadQueueOptions } = require('../../app/ai/memory/internal/load-memory-config.ts');
const { createAiRuntime } = require('../../app/ai/index.ts');

const scope = { userId: 'A', agent: 'one' };
const options = { maxPendingPerThread: 3, threadQueueTimeoutMs: 1000 };

describe('会话排队', () => {
	it('只给相同三元组排队，不把带分隔符的身份拼成同一个键，结束后删键', async () => {
		const queue = new ThreadQueue(options);
		const gate = Promise.withResolvers();
		const events = [];
		const first = queue.run(scope, 'same', async () => {
			events.push('start');
			await gate.promise;
			events.push('finish');
		});
		const next = [1, 2, 3].map(i => queue.run(scope, 'same', async () => events.push(i)));
		const independent = [
			[{ ...scope, userId: 'B' }, 'same'], [{ ...scope, agent: 'two' }, 'same'], [scope, 'other'],
			[{ userId: 'A:x', agent: 'one' }, 'same'], [{ userId: 'A', agent: 'x:one' }, 'same']
		];
		const peers = independent.map(([key, id]) => queue.run(key, id, async () => gate.promise));
		assert.equal(queue.size, 6);
		assert.deepEqual(events, ['start']);
		gate.resolve();
		await Promise.all([first, ...next, ...peers]);
		assert.deepEqual(events, ['start', 'finish', 1, 2, 3]);
		assert.equal(queue.size, 0);
	});

	it('等待者取消立即腾出位置，队满和超时不执行回调，监听器被清掉', async () => {
		const queue = new ThreadQueue({ maxPendingPerThread: 1, threadQueueTimeoutMs: 20 });
		const gate = Promise.withResolvers();
		const first = queue.run(scope, 'same', () => gate.promise);
		const a = new AbortController();
		const b = new AbortController();
		const wait = signal => queue.run(scope, 'same', () => assert.fail('不应执行'), signal);
		const cancelled = assert.rejects(wait(a.signal), { name: 'AbortError' });
		await assert.rejects(wait(), { code: 42901, message: /已满/ });
		a.abort();
		const timeout = assert.rejects(wait(b.signal), { code: 42901, message: /超时/ });
		await cancelled;
		await assert.rejects(wait(a.signal), { name: 'AbortError' });
		await timeout;
		for (const signal of [a.signal, b.signal]) assert.equal(getEventListeners(signal, 'abort').length, 0);
		const accepted = queue.run(scope, 'same', async () => 'ok', b.signal);
		gate.resolve();
		await first;
		assert.equal(await accepted, 'ok');
		assert.equal(getEventListeners(b.signal, 'abort').length, 0);
		assert.equal(queue.size, 0);
	});

	it('运行取消后等原工作实际退出，抛错不中断下一位', async () => {
		const queue = new ThreadQueue(options);
		const gate = Promise.withResolvers();
		const stop = new AbortController();
		const events = [];
		const first = assert.rejects(queue.run(scope, 'id', async () => {
			await gate.promise;
			events.push('trace');
			stop.signal.throwIfAborted();
		}, stop.signal), { name: 'AbortError' });
		const failed = assert.rejects(queue.run(scope, 'id', () => {
			events.push('failed');
			throw new Error('late');
		}), /late/);
		const last = queue.run(scope, 'id', async () => events.push('last'));
		stop.abort();
		await new Promise(resolve => setImmediate(resolve));
		assert.deepEqual(events, []);
		gate.resolve();
		await Promise.all([first, failed, last]);
		assert.deepEqual(events, ['trace', 'failed', 'last']);
		assert.equal(queue.size, 0);
	});

	it('允许零等候，配置不合法时回退默认值', async () => {
		const resolve = runtime => resolveThreadQueueOptions({ config: { ai: { runtime } } });
		const defaults = { maxPendingPerThread: 8, threadQueueTimeoutMs: 30000 };
		assert.deepEqual(resolve(), defaults);
		for (const value of [-2, 1.5, '1', NaN, Infinity, Number.MAX_VALUE]) {
			assert.deepEqual(resolve({ maxPendingPerThread: value, threadQueueTimeoutMs: value }), defaults);
		}
		assert.deepEqual(resolve({ maxPendingPerThread: 0, threadQueueTimeoutMs: 2147483648 }),
			{ ...defaults, maxPendingPerThread: 0 });
		const queue = new ThreadQueue(resolve({ maxPendingPerThread: 0, threadQueueTimeoutMs: 250 }));
		const first = queue.run(scope, 'id', async () => 1);
		await assert.rejects(queue.run(scope, 'id', async () => 2), { code: 42901 });
		assert.equal(await first, 1);
		assert.equal(queue.size, 0);
	});

	it('组合根让图与自研运行共用顺序，子任务独立，收尾完成后再读下一轮', async () => {
		const root = await mkdtemp(join(tmpdir(), 'xeno-queue-'));
		const ai = { guardrail: { blockedKeywords: ['blocked'] }, store: {
			trace: { path: join(root, 'trace') }, memory: { path: join(root, 'memory') }
		} };
		const runtime = createAiRuntime({ config: { ai }, logger: { info() {} } });
		const model = Promise.withResolvers();
		const release = Promise.withResolvers();
		const finishing = Promise.withResolvers();
		const persisted = Promise.withResolvers();
		const seen = [];
		const started = [];
		try {
			await runtime.ready;
			runtime.agents.get = name => ({ name, skills: [], tools: [] });
			const start = runtime.trace.start.bind(runtime.trace);
			runtime.trace.start = (user, name, input, ...rest) => {
				started.push(input);
				return start(user, name, input, ...rest);
			};
			const finish = runtime.trace.finish.bind(runtime.trace);
			runtime.trace.finish = async (...args) => {
				if (args[1] === '答A') {
					finishing.resolve();
					await persisted.promise;
				}
				await finish(...args);
			};
			runtime.llm.stream = async function* (messages) {
				seen.push(messages.map(m => m.content));
				if (messages.at(-1).content === 'A') {
					model.resolve();
					await release.promise;
				}
				yield { delta: '答' + messages.at(-1).content };
			};
			const hooks = { userId: 'A', threadId: 'same' };
			const first = runtime.nativeOrchestrator.run('one', 'A', hooks);
			await model.promise;
			const other = runtime.orchestrator.run('one', 'blocked', hooks);
			const stop = new AbortController();
			const aborted = runtime.orchestrator.run('one', 'never', { ...hooks, signal: stop.signal });
			const last = runtime.nativeOrchestrator.run('one', 'B', hooks);
			stop.abort();
			await assert.rejects(aborted, { name: 'AbortError' });
			await runtime.orchestrator.run('one', 'blocked-child', { ...hooks, parentRunId: 'p', depth: 1 });
			assert.deepEqual(started, ['A', 'blocked-child']);
			release.resolve();
			await finishing.promise;
			assert.deepEqual(started, ['A', 'blocked-child']);
			persisted.resolve();
			await Promise.all([first, other, last]);
			assert.deepEqual(started, ['A', 'blocked-child', 'blocked', 'B']);
			assert.deepEqual(seen, [['A'], ['A', '答A', 'B']]);
			assert.ok(runtime.orchestrator.describe().nodes.includes('plan'));
		} finally {
			release.resolve();
			persisted.resolve();
			await runtime.close();
			await rm(root, { recursive: true, force: true });
		}
	});
});
