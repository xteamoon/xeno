const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { syncBuiltinESMExports } = require('node:module');
const { getEventListeners } = require('node:events');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { FileVectorStore } = require('../../app/ai/store/file-vector.store.ts');

const records = [
	{ id: 'a', docId: '1', text: '甲', embedding: [1, 0] },
	{ id: 'b', docId: '2', text: '乙', embedding: [0, 1] }
];
describe('向量索引冷加载', () => {
	let root, store, file, reads, readFile, pause;
	beforeEach(async () => {
		root = await fs.mkdtemp(join(tmpdir(), 'vector-load-'));
		store = new FileVectorStore(root);
		file = join(root, 'index.json');
		await fs.writeFile(file, JSON.stringify(records));
		reads = 0;
		pause = undefined;
		readFile = fs.readFile;
		fs.readFile = async (name, options) => {
			if (name !== file) return readFile(name, options);
			reads++;
			const contents = await readFile(name, options);
			if (pause) await pause(options.signal);
			return contents;
		};
		syncBuiltinESMExports();
	});
	afterEach(async () => {
		fs.readFile = readFile;
		syncBuiltinESMExports();
		await fs.rm(root, { recursive: true, force: true });
	});

	it('并发首次查询只读一次，按各自的问题与 k 选择结果', async () => {
		const versions = await Promise.all([
			store.query([1, 0], 1), store.query([0, 1], 2), store.query([-1, 0], 1)
		]);
		assert.equal(reads, 1);
		assert.deepEqual(versions.map(items => items.map(item => item.id)), [['a'], ['b', 'a'], ['b']]);
		await store.query([1, 0], 1);
		assert.equal(reads, 1);
	});

	it('同一次解析失败交给所有等待者，文件修好后可重试', async () => {
		await fs.writeFile(file, '{');
		const errors = await Promise.allSettled([store.query([1, 0], 1), store.query([0, 1], 1)]);
		assert.ok(errors.every(r => r.status === 'rejected'));
		assert.equal(reads, 1);
		await fs.writeFile(file, JSON.stringify(records));
		assert.equal((await store.query([1, 0], 1))[0].id, 'a');
		assert.equal(reads, 2);
	});

	it('一位取消不影响其他人，最后一位离开后可以立即重读', async () => {
		const gate = Promise.withResolvers(), started = Promise.withResolvers();
		pause = signal => { started.resolve(signal); return gate.promise; };
		const a = new AbortController(), b = new AbortController();
		const first = store.query([1, 0], 1, a.signal);
		const second = store.query([0, 1], 1, b.signal);
		const internal = await started.promise;
		a.abort(new Error('跳过 A'));
		await assert.rejects(first, /跳过 A/);
		assert.equal(internal.aborted, false);
		b.abort();
		await assert.rejects(second, { name: 'AbortError' });
		assert.equal(internal.aborted, true);
		assert.equal(getEventListeners(b.signal, 'abort').length, 0);
		pause = undefined;
		assert.equal((await store.query([1, 0], 1))[0].id, 'a');
		gate.resolve();
		assert.equal(reads, 2);
	});

	it('读取后在准备向量长度时全部取消，不发布未完成的索引，下次访问读取新文件', async () => {
		await fs.writeFile(file, JSON.stringify(Array(5000).fill(records[0])));
		const stop = new AbortController();
		pause = () => { setImmediate(() => stop.abort(new Error('停止准备'))); };
		await assert.rejects(store.query([1, 0], 1, stop.signal), /停止准备/);
		pause = undefined;
		await fs.writeFile(file, JSON.stringify([records[1]]));
		assert.equal((await store.query([1, 0], 1))[0].id, 'b');
		assert.equal(reads, 2);
	});

	it('写入成功后不再等待旧文件，迟到的读取不会覆盖新发布', async () => {
		const gate = Promise.withResolvers(), started = Promise.withResolvers();
		pause = () => { started.resolve(); return gate.promise; };
		const pending = store.query([1, 0], 1);
		await started.promise;
		await store.replaceAll([{ ...records[0], text: '新版本' }]);
		assert.equal((await store.query([1, 0], 1))[0].text, '新版本');
		gate.resolve();
		assert.equal((await pending)[0].text, '甲');
		assert.equal((await store.query([1, 0], 1))[0].text, '新版本');
		assert.equal(reads, 1);
	});
});
