const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { partition } = require('../../app/ai/store/internal/files.ts');
const { FileMemoryStore } = require('../../app/ai/store/file-memory.store.ts');
const { Checkpoint } = require('../../app/ai/memory/checkpoint.ts');

const scope = { userId: 'A', agent: 'one' };
const id = i => 't' + String(i).padStart(4, '0');
const row = (i, updatedAt = Math.floor(i / 2)) => ({
	threadId: id(i), updatedAt, revision: 'r' + i, messages: [{ role: 'user', content: 'message' + i }]
});
const expected = (start, count) => Array.from({ length: count }, (_, i) => id(start - i));

describe('文件驱动的分页成本和一致性', () => {
	let root, dir, store, memory;
	beforeEach(async () => {
		root = await fs.mkdtemp(join(tmpdir(), 'thread-index-'));
		dir = join(root, partition(scope.userId, scope.agent));
		store = new FileMemoryStore(root);
		memory = new Checkpoint(() => store, 8);
	});
	afterEach(async () => fs.rm(root, { recursive: true, force: true }));

	async function seed(count) {
		await fs.mkdir(dir);
		for (let i = 0; i < count; i += 16) {
			const batch = Array.from({ length: Math.min(16, count - i) }, (_, j) => row(i + j));
			await Promise.all(batch.map(data => fs.writeFile(join(dir, data.threadId + '.json'), JSON.stringify(data))));
		}
	}

	it('按批扫描，热页只回读实际候选，同毫秒保存后可见新版本，删除后能续翻', async () => {
		await seed(39);
		const read = store.read.bind(store);
		let calls = 0, active = 0, peak = 0;
		store.read = async (...args) => {
			calls++;
			peak = Math.max(peak, ++active);
			try { return await read(...args); } finally { active--; }
		};
		const list = before => memory.list(scope, { limit: 8, before });
		const first = await list();
		assert.deepEqual(first.items.map(r => r.threadId), expected(38, 8));
		assert.equal(calls, 39);
		assert.ok(peak > 1 && peak <= 8);
		calls = 0;
		assert.deepEqual((await list()).items, first.items);
		assert.deepEqual((await list(first.next)).items.map(r => r.threadId), expected(30, 8));
		assert.equal(calls, 18);
		await store.save(scope, { ...row(38), revision: 'updated', messages: [{ role: 'user', content: '新正文' }] });
		const recent = (await list()).items[0];
		assert.deepEqual([recent.revision, recent.preview, calls], ['updated', '新正文', 27]);
		await store.delete(scope, first.next.threadId);
		assert.deepEqual((await list(first.next)).items.map(r => r.threadId), expected(30, 8));
		await store.save(scope, row(0, 300));
		assert.equal((await list()).items[0].threadId, id(0));
		assert.equal(calls, 45);
	});

	it('四个并发首访只扫描一次，返回值互不共享正文，各身份独立', async () => {
		await seed(32);
		const other = { userId: 'B', agent: 'one' };
		await store.save(other, row(0, 100));
		let scans = 0;
		const scan = store.scan.bind(store);
		store.scan = (...args) => { scans++; return scan(...args); };
		const pages = await Promise.all(Array.from({ length: 4 }, () => store.list(scope, { limit: 9 })));
		assert.equal(scans, 1);
		pages[0][0].messages[0].content = '已修改';
		for (const page of pages.slice(1)) assert.deepEqual(page[0], row(31));
		assert.deepEqual((await store.list(scope, { limit: 9 }))[0], row(31));
		assert.deepEqual(await store.list(other, { limit: 9 }), [row(0, 100)]);
		assert.equal(scans, 2);
	});

	it('读坏文件、写入失败、替换成符号链接都不能静默改变索引，缺页能补足', async () => {
		await seed(6);
		const list = () => store.list(scope, { limit: 2 });
		const file = join(dir, id(5) + '.json');
		await fs.writeFile(file, '{');
		await assert.rejects(list(), SyntaxError);
		await fs.writeFile(file, JSON.stringify(row(5)));
		assert.deepEqual(await list(), [row(5), row(4)]);
		const broken = row(0, 300);
		broken.cycle = broken;
		await assert.rejects(store.save(scope, broken), TypeError);
		assert.deepEqual(await list(), [row(5), row(4)]);
		await fs.unlink(file);
		await fs.symlink(join(dir, id(4) + '.json'), file);
		await assert.rejects(list(), /会话文件异常/);
		await assert.rejects(store.delete(scope, id(5)), /会话文件异常/);
		await fs.unlink(file);
		assert.deepEqual(await list(), [row(4), row(3)]);
		await list();
		await fs.writeFile(join(dir, id(4) + '.json'), JSON.stringify(row(4, 0)));
		assert.deepEqual(await list(), [row(3), row(2)]);
	});

	it('超过默认容量仍能读到最后一条，并在删除后补齐边界页', async function () {
		this.timeout(15000);
		await seed(2055);
		const first = await memory.list(scope, { limit: 8 });
		assert.deepEqual(first.items.map(r => r.threadId), expected(2054, 8));
		const edge = await memory.list(scope, { limit: 8, before: row(10) });
		assert.deepEqual(edge.items.map(r => r.threadId), expected(9, 8));
		const last = await memory.list(scope, { limit: 8, before: edge.next });
		assert.deepEqual(last.items.map(r => r.threadId), [id(1), id(0)]);
		assert.equal(last.next, undefined);
		await store.delete(scope, id(2054));
		const again = await memory.list(scope, { limit: 8, before: row(10) });
		assert.deepEqual(again, edge);
		assert.equal(store.index.ready.get(dir).keys.length, 2048);
	});

	it('热页回读期间取消，终止后续批次，其他请求仍可查询', async () => {
		await seed(40);
		await store.list(scope, { limit: 21 });
		const stop = new AbortController();
		const read = store.read.bind(store);
		let calls = 0;
		store.read = (...args) => {
			if (++calls === 1) stop.abort();
			return read(...args);
		};
		await assert.rejects(store.list(scope, { limit: 21 }, stop.signal), { name: 'AbortError' });
		assert.ok(calls <= 8);
		assert.deepEqual(await store.list(scope, { limit: 1 }), [row(39)]);
	});
});
