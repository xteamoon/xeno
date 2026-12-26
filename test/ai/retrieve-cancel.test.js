const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { setImmediate: tick } = require('node:timers/promises');
const { FileVectorStore } = require('../../app/ai/store/file-vector.store.ts');
const { TopK } = require('../../app/ai/store/internal/top-k.ts');
const { Retriever } = require('../../app/ai/rag/retriever.ts');
const { retrieveTool } = require('../../app/ai/tool/builtin/retrieve.tool.ts');
const { ToolRegistry } = require('../../app/ai/tool/tool.registry.ts');
const { Executor } = require('../../app/ai/runtime/executor.ts');

const app = { config: { ai: { rag: { topK: 2 } } } };
const options = { name: 'retrieve', description: '检索' };
const embedding = { async embed() { return [[1, 0]]; } };
const hits = [{ id: 'f#0', docId: 'f', text: '原文', score: 0.9, meta: { private: true } }];

describe('检索链路的取消与调度', () => {
	it('预先取消不会创建存储，向量化期间取消不再查询，驱动运行中取消不返回命中', async () => {
		const stop = new AbortController();
		const before = new Retriever(app, embedding, () => assert.fail('不应初始化存储'));
		await assert.rejects(before.retrieve('问', AbortSignal.abort()), { name: 'AbortError' });
		let lookups = 0;
		const during = new Retriever(app, { async embed(_, signal) {
			assert.equal(signal, stop.signal);
			stop.abort(new Error('向量化取消'));
			return [[1, 0]];
		} }, () => ({ async query() { lookups++; return hits; } }));
		await assert.rejects(during.retrieve('问', stop.signal), /向量化取消/);
		assert.equal(lookups, 0);
		const late = new AbortController();
		const custom = new Retriever(app, embedding, () => ({ async query(_, k, signal) {
			assert.equal(k, 2);
			assert.equal(signal, late.signal);
			late.abort(new Error('查询取消'));
			return hits;
		} }));
		await assert.rejects(custom.retrieve('问', late.signal), /查询取消/);
	});

	it('旧两参数驱动可以直接使用，工具只公开出处、正文和分数', async () => {
		const rag = new Retriever(app, embedding, () => ({ async query(vector, k) {
			assert.deepEqual(vector, [1, 0]);
			assert.equal(k, 2);
			return hits;
		} }));
		assert.deepEqual(await rag.retrieve('问'), hits);
		const result = await retrieveTool(options, rag).execute({ query: '问' }, { signal: new AbortController().signal });
		assert.deepEqual(result, { hits: [{ docId: 'f', text: '原文', score: 0.9 }] });
	});

	it('经由真实执行器中止热检索，在扫描中途退出，下一问仍可完成', async () => {
		const root = await fs.mkdtemp(join(tmpdir(), 'retrieve-abort-'));
		const original = TopK.prototype.offer;
		try {
			const store = new FileVectorStore(root);
			const n = 8192;
			await store.replaceAll(Array.from({ length: n }, (_, i) => ({
				id: String(i), docId: 'doc', text: '记录' + i, embedding: [i, 1]
			})));
			const stop = new AbortController();
			let scanned = 0;
			TopK.prototype.offer = function (...args) {
				if (++scanned === 1) setImmediate(() => stop.abort(new Error('用户停止')));
				return original.apply(this, args);
			};
			const rag = new Retriever(app, embedding, () => store);
			const tools = new ToolRegistry();
			tools.register(retrieveTool(options, rag));
			const executor = new Executor({ app, tools, skills: { get() {} } });
			const call = { id: 'a', type: 'function', function: { name: 'retrieve', arguments: '{"query":"问"}' } };
			await assert.rejects(executor.execute(call, {
				allowed: new Set(['retrieve']), signal: stop.signal, runId: 'r', userId: 'A', agent: 'one', depth: 0
			}), /用户停止/);
			const stoppedAt = scanned;
			assert.ok(stoppedAt > 0 && stoppedAt < n, '应在第一批后停止');
			await tick();
			await tick();
			assert.equal(scanned, stoppedAt, '执行器退出后检索仍在后台扫描');
			TopK.prototype.offer = original;
			const query = [1, 0];
			let heartbeat = false;
			setImmediate(() => { heartbeat = true; });
			const pending = store.query(query, 1);
			query[0] = -1;
			const [result] = await pending;
			assert.equal(heartbeat, true);
			assert.equal(result.id, String(n - 1));
		} finally {
			TopK.prototype.offer = original;
			await fs.rm(root, { recursive: true, force: true });
		}
	});

	it('小查询无需等下一轮事件循环，高维查询即使记录少也允许其他回调运行', async () => {
		const root = await fs.mkdtemp(join(tmpdir(), 'retrieve-yield-'));
		try {
			const store = new FileVectorStore(root);
			const one = { id: 'one', docId: 'doc', text: '短文', embedding: [1, 0] };
			await store.replaceAll([one]);
			let yielded = false;
			const scheduled = tick().then(() => { yielded = true; });
			assert.equal((await store.query([1, 0], 1))[0].text, '短文');
			assert.equal(yielded, false);
			await scheduled;
			const vector = Array(2048).fill(1);
			await store.replaceAll(Array.from({ length: 150 }, (_, i) => ({ ...one, id: String(i), embedding: vector })));
			const stop = new AbortController();
			setImmediate(() => stop.abort());
			await assert.rejects(store.query(vector, 2, stop.signal), { name: 'AbortError' });
			assert.equal((await store.query(vector, 1))[0].id, '0');
		} finally { await fs.rm(root, { recursive: true, force: true }); }
	});
});
