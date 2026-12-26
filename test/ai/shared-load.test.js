const assert = require('node:assert/strict');
const { getEventListeners } = require('node:events');
const { SharedLoad } = require('../../app/ai/store/internal/shared-load.ts');

describe('共享在途读取', () => {
	it('微任务开始前已全员取消时无需读文件，信号处理器被移除', async () => {
		const loads = new SharedLoad();
		const stop = new AbortController();
		let reads = 0;
		const run = () => loads.run('x', async () => ++reads, () => assert.fail('不应该发布'), stop.signal);
		const pending = [run(), run()];
		stop.abort();
		for (const p of [...pending, run()]) await assert.rejects(p, { name: 'AbortError' });
		assert.equal(getEventListeners(stop.signal, 'abort').length, 0);
		assert.deepEqual([loads.size, reads], [0, 0]);
	});

	it('旧任务退出不会移除同键的新任务，完成后回收订阅', async () => {
		const loads = new SharedLoad();
		const old = new AbortController(), current = new AbortController();
		const published = [], gate = Promise.withResolvers();
		const save = value => published.push(value);
		const stale = loads.run('x', async () => 1, save, old.signal);
		loads.forget('x');
		const next = loads.run('x', () => gate.promise, save, current.signal);
		old.abort();
		await assert.rejects(stale, { name: 'AbortError' });
		assert.equal(loads.size, 1);
		const another = loads.run('x', () => assert.fail('不应重复读取'), save);
		gate.resolve(2);
		assert.deepEqual(await Promise.all([next, another]), [2, 2]);
		assert.deepEqual(published, [2]);
		assert.equal(getEventListeners(current.signal, 'abort').length, 0);
		assert.equal(loads.size, 0);
	});

	it('同步抛错和发布失败都能重试，错误只属于正在等待的人', async () => {
		const loads = new SharedLoad();
		let reads = 0;
		const bad = () => { reads++; throw new Error('读取异常'); };
		const fail = () => { throw new Error('发布异常'); };
		const pair = await Promise.allSettled([loads.run('x', bad, fail), loads.run('x', bad, fail)]);
		assert.equal(reads, 1);
		assert.deepEqual(pair.map(r => r.reason.message), ['读取异常', '读取异常']);
		await assert.rejects(loads.run('x', async () => 2, fail), /发布异常/);
		assert.equal(await loads.run('x', async () => 3, value => assert.equal(value, 3)), 3);
		assert.equal(loads.size, 0);
	});
});
