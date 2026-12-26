const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { syncBuiltinESMExports } = require('node:module');
const { FileVectorStore } = require('../../app/ai/store/file-vector.store.ts');
const { TopK } = require('../../app/ai/store/internal/top-k.ts');

const row = (id, embedding) => ({ id, docId: 'doc', text: '片段' + id, embedding });
function reference(records, q, k) {
	return records.map(({ embedding, ...record }) => {
		const norm = Math.hypot(...q) * Math.hypot(...embedding);
		const dot = q.reduce((sum, x, i) => sum + x * embedding[i], 0);
		return { ...record, score: norm ? dot / norm : 0 };
	}).sort((a, b) => b.score - a.score).slice(0, k);
}

describe('精确向量检索与版本发布', () => {
	let root, file, store;
	beforeEach(async () => {
		root = await fs.mkdtemp(join(tmpdir(), 'vector-index-'));
		file = join(root, 'index.json');
		store = new FileVectorStore(root);
	});
	afterEach(async () => fs.rm(root, { recursive: true, force: true }));

	it('旧文件和空库无需迁移，按原始顺序打破同分，负数和零分都可入选', async () => {
		assert.deepEqual(await store.query([1, 0], 1), []);
		const docs = [
			row('neg', [-1, 0]), row('z', [3, 4]), row('zero', [0, 0]),
			row('a', [6, 8]), row('same', [1, 0]), row('orthogonal', [0, 1])
		];
		await fs.writeFile(file, JSON.stringify(docs));
		const old = new FileVectorStore(root);
		for (const query of [[1, 0], [0, 0], [0, -1], [-1, -1]]) {
			for (const k of [1, 2, 4, 6, 100, Number.MAX_SAFE_INTEGER]) {
				assert.deepEqual(await old.query(query, k), reference(docs, query, k));
			}
		}
		assert.deepEqual((await old.query([1, 0], 2)).map(item => item.id), ['same', 'z']);
		assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), docs);
	});

	it('固定种子对照完整排序，覆盖大量同分、不同维度、非整数坐标与边界 k', async () => {
		let seed = 6431;
		const pick = n => {
			seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
			return Math.floor(seed / 2 ** 32 * n);
		};
		for (const d of [1, 2, 7, 29]) {
			const make = () => Array.from({ length: d }, () => (pick(9) - 4) / 3);
			const docs = Array.from({ length: 93 }, (_, n) => row(String(200 - n), make()));
			await store.replaceAll(docs);
			for (let i = 0; i < 50; i++) {
				const q = make();
				for (const k of [1, 4, 17, 92, 93, 100]) {
					assert.deepEqual(await store.query(q, k), reference(docs, q, k));
				}
			}
		}
	});

	it('写入调用立即取得副本，返回元数据不能反向修改已发布的向量或文件', async () => {
		const input = { ...row('a', [0, 1]), meta: { nested: { group: '保留' } } };
		const data = [input];
		const writing = store.replaceAll(data);
		input.embedding[1] = -1;
		input.meta.nested.group = '入参被修改';
		data.push(row('b', [1, 0]));
		await writing;
		const expected = [{ id: 'a', docId: 'doc', text: '片段a', meta: { nested: { group: '保留' } }, score: 1 }];
		const hits = await store.query([0, 1], 4);
		assert.deepEqual(hits, expected);
		hits[0].meta.nested.group = '返回值被修改';
		hits[0].text = '换掉片段';
		assert.deepEqual(await store.query([0, 1], 4), expected);
		assert.deepEqual(await new FileVectorStore(root).query([0, 1], 4), expected);
	});

	it('拒绝混维、空向量、非法坐标和空替换，旧快照与文件均不受影响', async () => {
		const good = [row('old', [1, 2])];
		await store.replaceAll(good);
		for (const invalid of [
			[], [row('a', [])], [row('a', [1]), row('b', [1, 2])], [null],
			[row('a', [NaN])], [row('a', [Infinity])], [row('a', ['3'])], [row('a', [1, , 2])],
			[{ ...row('bad', [1, 2]), meta: new Date() }], [{ ...row('bad', [1, 2]), meta: { value: 12n } }]
		]) await assert.rejects(store.replaceAll(invalid), /索引|向量/);
		await assert.rejects(store.query([1], 1), /维度不同/);
		for (const invalid of [[null, 1], [NaN, 1], [], [Infinity, 1]]) {
			await assert.rejects(store.query(invalid, 1), /向量/);
		}
		for (const k of [0, -1, 1.2, Infinity]) await assert.rejects(store.query([1, 2], k), /正整数/);
		assert.deepEqual(await store.query([1, 2], 2), reference(good, [1, 2], 2));
		assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), good);
	});

	it('损坏的旧格式不能被缓存，修好后下一次查询重新读取', async () => {
		for (const data of [null, { unexpected: true }, [row('bad', [1, null])]]) {
			await fs.writeFile(file, JSON.stringify(data));
			await assert.rejects(store.query([0, 1], 1), /向量|索引/);
		}
		const good = [row('repaired', [1, 1])];
		await fs.writeFile(file, JSON.stringify(good));
		assert.deepEqual(await store.query([1, 1], 1), reference(good, [1, 1], 1));
	});

	it('长向量不超过函数传参数量，极端尺度避免把非有限分数带入排序', async () => {
		const long = Array(150000).fill(0);
		long[long.length - 1] = 1;
		await store.replaceAll([row('wide', long)]);
		assert.equal((await store.query(long, 1))[0].score, 1);
		for (const size of [1e-200, 1e200]) {
			await store.replaceAll([row('a', [-size]), row('b', [size])]);
			assert.deepEqual((await store.query([size], 2)).map(hit => hit.score), [1, -1]);
		}
	});

	it('最小堆处理两万条记录时只占 k 个候选，同分与负分仍能选出正确的前 k 个位置', () => {
		const k = 13, best = new TopK(k);
		const entries = Array.from({ length: 20000 }, (_, position) => ({ position, score: (position % 31) - 33 }));
		for (const { position, score } of entries) {
			best.offer(position, score);
			assert.ok(best.heap.length <= k);
		}
		assert.deepEqual(best.finish(), entries.sort((a, b) => b.score - a.score).slice(0, k));
	});

	it('替换按调用顺序发布，等待中的读看到旧版，中间一次失败不会阻塞后来者', async () => {
		await store.replaceAll([row('old', [1])]);
		const original = fs.rename;
		const mkdir = fs.mkdir;
		let writes = 0;
		const entered = Promise.withResolvers(), release = Promise.withResolvers();
		const ids = [];
		try {
			fs.mkdir = (dir, options) => {
				if (dir === root) writes++;
				return mkdir(dir, options);
			};
			fs.rename = async (source, target) => {
				if (target === file) {
					const [record] = JSON.parse(await fs.readFile(source, 'utf8'));
					ids.push(record.id);
					if (record.id === 'first') {
						entered.resolve();
						await release.promise;
					}
					if (record.id === 'broken') throw new Error('中间替换失败');
				}
				return original(source, target);
			};
			syncBuiltinESMExports();
			const first = store.replaceAll([row('first', [1])]);
			await entered.promise;
			const bad = assert.rejects(store.replaceAll([row('broken', [1])]), /中间替换失败/);
			const last = store.replaceAll([row('last', [1])]);
			assert.equal((await store.query([1], 1))[0].id, 'old');
			assert.equal(writes, 1);
			release.resolve();
			await Promise.all([first, bad, last]);
			assert.deepEqual(ids, ['first', 'broken', 'last']);
			assert.equal((await store.query([1], 1))[0].id, 'last');
			assert.equal((await new FileVectorStore(root).query([1], 1))[0].id, 'last');
			assert.deepEqual(await fs.readdir(root), ['index.json']);
		} finally {
			release.resolve();
			fs.rename = original;
			fs.mkdir = mkdir;
			syncBuiltinESMExports();
		}
	});
});
