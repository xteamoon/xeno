const assert = require('node:assert/strict');
const { getEventListeners } = require('node:events');
const { ThreadIndex } = require('../../app/ai/store/internal/thread-index.ts');

const key = (threadId, updatedAt = 100) => ({ threadId, updatedAt });
const record = (id, t) => ({ ...key(id, t), revision: 'private', messages: [{ role: 'user', content: 'private' }] });
const first = { limit: 2 };
const unexpected = () => assert.fail('不应重新扫描');
const scanOf = (...rows) => async add => { for (const row of rows) add(row); };

describe('会话排序索引', () => {
	it('不同游标共用同一冷扫描，取消一位不影响其他调用，热页只含排序键', async () => {
		const index = new ThreadIndex();
		const gate = Promise.withResolvers();
		const a = new AbortController(), b = new AbortController();
		let count = 0;
		const scan = async (add, signal) => {
			count++;
			await gate.promise;
			assert.equal(signal.aborted, false);
			for (const id of ['a', 'c', 'b', 'd']) add(record(id));
		};
		const cancelled = index.page('one', first, scan, a.signal);
		const next = index.page('one', { ...first, before: key('c') }, scan, b.signal);
		const front = index.page('one', first, scan);
		a.abort();
		await assert.rejects(cancelled, { name: 'AbortError' });
		gate.resolve();
		assert.deepEqual(await front, [key('d'), key('c')]);
		assert.deepEqual(await next, [key('b'), key('a')]);
		assert.deepEqual(await index.page('one', first, unexpected), await front);
		assert.equal(count, 1);
		assert.equal(getEventListeners(b.signal, 'abort').length, 0);
		assert.equal(index.loading.size, 0);
		assert.deepEqual(index.ready.get('one').keys, ['d', 'c', 'b', 'a'].map(id => key(id)));
	});

	it('最后一位离开才取消底层，重试不会被迟到的旧扫描覆盖', async () => {
		const index = new ThreadIndex();
		const started = Promise.withResolvers(), gate = Promise.withResolvers(), ended = Promise.withResolvers();
		const scan = async (add, signal) => {
			started.resolve(signal);
			await gate.promise;
			add(record('stale'));
			ended.resolve();
		};
		const a = new AbortController(), b = new AbortController();
		const p = index.page('one', first, scan, a.signal);
		const q = index.page('one', first, scan, b.signal);
		const internal = await started.promise;
		a.abort(new Error('A 取消'));
		await assert.rejects(p, /A 取消/);
		assert.equal(internal.aborted, false);
		b.abort();
		await assert.rejects(q, { name: 'AbortError' });
		assert.equal(internal.aborted, true);
		assert.equal(index.loading.size, 0);
		assert.deepEqual(await index.page('one', first, scanOf(record('fresh'))), [key('fresh')]);
		gate.resolve();
		await ended.promise;
		await new Promise(resolve => setImmediate(resolve));
		assert.deepEqual(await index.page('one', first, unexpected), [key('fresh')]);
	});

	it('出错不发布部分结果，共享错误之后可以重试，已有取消信号不启动扫描', async () => {
		const index = new ThreadIndex();
		await assert.rejects(index.page('one', first, unexpected, AbortSignal.abort()), { name: 'AbortError' });
		let attempts = 0;
		const fail = async add => { attempts++; add(record('partial')); throw new Error('读失败'); };
		const results = await Promise.allSettled([index.page('one', first, fail), index.page('one', first, fail)]);
		assert.deepEqual(results.map(r => r.reason.message), ['读失败', '读失败']);
		assert.equal(attempts, 1);
		assert.equal(index.loading.size + index.ready.size, 0);
		assert.deepEqual(await index.page('one', first, scanOf(record('fresh'))), [key('fresh')]);
	});

	it('保存或删除与冷扫描交错时，新请求能立刻独立读取，旧结果不得写回', async () => {
		for (const updatedAt of [200, undefined]) {
			const index = new ThreadIndex();
			const started = Promise.withResolvers(), gate = Promise.withResolvers();
			const old = index.page('dir', first, async add => {
				add(record('a'));
				started.resolve();
				await gate.promise;
			});
			await started.promise;
			index.changed('dir', 'a', updatedAt);
			const current = updatedAt ? [key('a', updatedAt)] : [];
			assert.deepEqual(await index.page('dir', first, scanOf(...current)), current);
			gate.resolve();
			await old;
			assert.deepEqual(await index.page('dir', first, unexpected), current);
		}
	});

	it('按使用顺序淘汰，只留有限条新键，页超出前缀回退，更新与删除不会留下空洞', async () => {
		const index = new ThreadIndex(2, 3);
		const scan = scanOf(record('a'), record('c'), record('b'), record('d'));
		for (const dir of ['one', 'two', 'one', 'three']) {
			assert.deepEqual(await index.page(dir, first, scan), [key('d'), key('c')]);
		}
		assert.deepEqual([...index.ready.keys()], ['one', 'three']);
		assert.equal(index.ready.get('one').keys.length, 3);
		assert.equal(await index.page('one', { ...first, before: key('c') }, unexpected), undefined);
		index.changed('one', 'a', 200);
		assert.deepEqual(await index.page('one', first, unexpected), [key('a', 200), key('d')]);
		index.changed('one', 'a');
		assert.equal(index.ready.has('one'), false);
		assert.deepEqual(await index.page('one', first, scanOf(record('d'), record('c'))), [key('d'), key('c')]);
		index.changed('one', 'd', 50);
		index.changed('one', 'c');
		assert.deepEqual(await index.page('one', first, unexpected), [key('d', 50)]);
	});

	it('并发写入已修正排序时，失效的旧页不能淘汰新键', async () => {
		const index = new ThreadIndex();
		const [stale] = await index.page('one', first, scanOf(record('a')));
		index.changed('one', 'a', 200);
		index.invalidate('one', stale);
		assert.deepEqual(await index.page('one', first, unexpected), [key('a', 200)]);
	});

	it('固定种子混合增删改与任意游标，每个可命中的页都与完整排序一致', async () => {
		const index = new ThreadIndex(3, 9);
		const sources = Array.from({ length: 5 }, () => new Map());
		let seed = 35711, hits = 0, fallbacks = 0;
		const pick = n => {
			seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
			return Math.floor(seed / 2 ** 32 * n);
		};
		const order = (a, b) => a.updatedAt === b.updatedAt
			? (a.threadId === b.threadId ? 0 : a.threadId < b.threadId ? 1 : -1)
			: b.updatedAt - a.updatedAt;
		for (let i = 0; i < 3000; i++) {
			const part = pick(sources.length);
			const source = sources[part];
			const dir = String(part);
			const id = 'id' + pick(20);
			const at = pick(4) ? pick(5) : undefined;
			if (at === undefined) source.delete(id);
			else source.set(id, key(id, at));
			index.changed(dir, id, at);
			const before = pick(2) ? key('id' + pick(20), pick(5)) : undefined;
			const limit = 1 + pick(5);
			const rows = [...source.values()];
			const actual = await index.page(dir, { before, limit }, scanOf(...rows));
			const all = rows.sort(order);
			const match = row => !before || order(row, before) > 0;
			if (!actual) {
				fallbacks++;
				assert.ok(all.length > 9 && all.slice(0, 9).filter(match).length < limit);
			} else {
				hits++;
				assert.deepEqual(actual, all.filter(match).slice(0, limit));
			}
			assert.ok(index.ready.size <= 3);
			assert.deepEqual(index.ready.get(dir).keys, all.slice(0, 9));
		}
		assert.ok(hits > 1000 && fallbacks > 100);
	});
});
