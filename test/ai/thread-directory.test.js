const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { partition } = require('../../app/ai/store/internal/files.ts');
const { FileMemoryStore } = require('../../app/ai/store/file-memory.store.ts');
const { Checkpoint } = require('../../app/ai/memory/checkpoint.ts');
const { ThreadQueue } = require('../../app/ai/memory/thread-queue.ts');
const { ThreadService } = require('../../app/ai/memory/thread.service.ts');

const scope = { userId: 'A', agent: 'one' };
const otherUser = { ...scope, userId: 'B' };
const otherAgent = { ...scope, agent: 'two' };
const row = (threadId, updatedAt = 100, messages = [{ role: 'user', content: '问' }]) =>
	({ threadId, updatedAt, messages });

function setup(store, maxTurns = 3) {
	const queue = new ThreadQueue({ maxPendingPerThread: 8, threadQueueTimeoutMs: 1000 });
	const memory = new Checkpoint(() => store, maxTurns);
	const agents = { get: name => ['one', 'two'].includes(name) && { name } };
	return { threads: new ThreadService(agents, queue, memory), memory, queue };
}

describe('会话目录', () => {
	let root, store, dir;
	beforeEach(async () => {
		root = await fs.mkdtemp(join(tmpdir(), 'thread-directory-'));
		store = new FileMemoryStore(root);
		dir = join(root, partition(scope.userId, scope.agent));
	});
	afterEach(async () => fs.rm(root, { force: true, recursive: true }));

	it('空分区不建目录，同毫秒按 ID 翻页，独立实例可以读取旧文件', async () => {
		const { threads } = setup(store);
		assert.deepEqual(await threads.list(scope), { items: [], canDelete: true });
		assert.deepEqual(await fs.readdir(root), []);
		for (const id of ['b', 'd', 'a', 'c']) await store.save(scope, row(id));
		await store.save(scope, row('last', 20));
		await store.save(scope, row('first', 300));
		await store.save(otherUser, row('hidden', 400));
		await store.save(otherAgent, row('hidden', 400));
		for (const file of ['a.json.1.tmp', 'bad.name.json', 'note']) await fs.writeFile(join(dir, file), '{');
		await fs.mkdir(join(dir, 'folder.json'));
		await fs.symlink(join(dir, 'a.json'), join(dir, 'link.json'));
		const beforeRead = await fs.readFile(join(dir, 'd.json'), 'utf8');
		const first = await threads.list(scope, { limit: 2 });
		assert.deepEqual(first.next, { updatedAt: 100, threadId: 'd' });
		const reloaded = setup(new FileMemoryStore(root)).threads;
		const second = await reloaded.list(scope, { limit: 2, before: first.next });
		const third = await reloaded.list(scope, { limit: 2, before: second.next });
		assert.equal('next' in third, false);
		assert.deepEqual([...first.items, ...second.items, ...third.items].map(item => item.threadId),
			['first', 'd', 'c', 'b', 'a', 'last']);
		assert.equal((await reloaded.get(scope, 'd')).revision, first.items[1].revision);
		assert.equal(await fs.readFile(join(dir, 'd.json'), 'utf8'), beforeRead);
	});

	it('同一窗口用于列表、详情和下一轮模型输入，奇数条可从助手开始', async () => {
		const messages = [
			{ role: 'user', content: '已经被截掉' },
			{ role: 'assistant', content: '留在窗口的答复' },
			{ role: 'system', content: '隐藏系统内容' },
			{ role: 'user', content: 'password=fixture-value   \n' + '😀'.repeat(45), unexpected: '内部' },
			{ role: 'tool', content: '隐藏工具记录' },
			{ role: 'assistant', content: '答 Bearer fixture-value', steps: ['多余字段'] }
		];
		await store.save(scope, { ...row('odd', 123, messages), path: root, steps: ['内部'] });
		const { threads, memory } = setup(store);
		const page = await threads.list(scope);
		const view = await threads.get(scope, 'odd');
		assert.deepEqual(view, await memory.load(scope, 'odd'));
		assert.deepEqual(Object.keys(view).sort(), ['messages', 'revision', 'threadId', 'updatedAt']);
		assert.deepEqual(Object.keys(page.items[0]).sort(), ['messageCount', 'preview', 'revision', 'threadId', 'updatedAt']);
		assert.deepEqual(view.messages.map(m => m.role), ['assistant', 'user', 'assistant']);
		assert.equal(view.messages[0].content, '留在窗口的答复');
		assert.equal(view.messages.at(-1).content, '答 [redacted]');
		assert.equal(page.items[0].messageCount, 3);
		assert.equal([...page.items[0].preview].length, 40);
		assert.match(page.items[0].preview, /^password=\[redacted\] 😀+$/u);
		assert.doesNotMatch(JSON.stringify([view, page]), /fixture-value|多余字段|隐藏|内部|已经被截掉/);
		const single = setup(store, 1).threads;
		assert.equal((await single.list(scope)).items[0].preview, '会话记录');
		assert.deepEqual((await single.get(scope, 'odd')).messages, [view.messages.at(-1)]);
	});

	it('版本独立于时间，删除只移除本分区对应文件，其他用户和其他助手互不可见', async () => {
		const { threads, memory } = setup(store);
		await memory.save(scope, row('same'));
		const first = await threads.get(scope, 'same');
		for (const hidden of [otherAgent, otherUser]) {
			await assert.rejects(threads.get(hidden, 'same'), { code: 40404 });
			await assert.rejects(threads.delete(hidden, 'same', first.revision), { code: 40404 });
			await memory.save(hidden, row('same'));
		}
		await memory.save(scope, row('other'));
		await memory.save(scope, row('same'));
		const second = await threads.get(scope, 'same');
		assert.equal(first.updatedAt, second.updatedAt);
		assert.notEqual(first.revision, second.revision);
		await assert.rejects(threads.delete(scope, 'same', first.revision), { code: 40901 });
		assert.deepEqual(await threads.get(scope, 'same'), second);
		await threads.delete(scope, 'same', second.revision);
		assert.deepEqual(await fs.readdir(dir), ['other.json']);
		await assert.rejects(threads.get(scope, 'same'), { code: 40404 });
		await assert.rejects(threads.delete(scope, 'same', second.revision), { code: 40404 });
		for (const hidden of [otherAgent, otherUser]) assert.ok(await threads.get(hidden, 'same'));
	});

	it('读详情和删旧版都在写入完成后执行，取消等待不误删', async () => {
		const { threads, queue, memory } = setup(store);
		await memory.save(scope, row('id'));
		const first = await threads.get(scope, 'id');
		const release = Promise.withResolvers();
		const writing = queue.run(scope, 'id', async () => {
			await release.promise;
			await memory.save(scope, row('id', 300));
		});
		const stop = new AbortController();
		const request = threads.delete(scope, 'id', first.revision, stop.signal);
		const stale = assert.rejects(threads.delete(scope, 'id', first.revision), { code: 40901 });
		const reading = threads.get(scope, 'id');
		stop.abort();
		await assert.rejects(request, { name: 'AbortError' });
		assert.equal((await threads.list(scope)).items[0].revision, first.revision);
		release.resolve();
		await Promise.all([writing, stale]);
		assert.equal((await reading).updatedAt, 300);
		assert.equal(queue.size, 0);
	});

	it('比较版本时断开不执行删除，旧驱动仍能读写但不能伪造管理成功', async () => {
		let value;
		const custom = { load: async () => value, save: async (_, row) => { value = row; } };
		const { threads, memory, queue } = setup(custom);
		assert.deepEqual(await memory.load(scope, 'id'), row('id', 0, []));
		await memory.save(scope, row('id'));
		const { revision } = await threads.get(scope, 'id');
		await assert.rejects(threads.list(scope), { code: 50101 });
		await assert.rejects(threads.delete(scope, 'id', revision), { code: 50101 });
		custom.list = async (key, query) => {
			assert.deepEqual(key, scope);
			assert.equal(query.limit, 11);
			return [value];
		};
		assert.equal((await threads.list(scope)).canDelete, false);
		const stop = new AbortController();
		custom.delete = () => assert.fail('不应删除');
		custom.load = async () => { stop.abort(); return value; };
		await assert.rejects(threads.delete(scope, 'id', revision, stop.signal), { name: 'AbortError' });
		assert.ok(value);
		assert.equal(queue.size, 0);
	});

	it('校验游标、身份与标识，拒绝软链接和文件内的身份错配', async () => {
		const { threads } = setup(store);
		for (const limit of [0, 21, 1.5, '10', NaN]) await assert.rejects(threads.list(scope, { limit }), { code: 442 });
		for (const before of [null, {}, { updatedAt: -1, threadId: 'a' }, { updatedAt: 1, threadId: '../x' }]) {
			await assert.rejects(threads.list(scope, { before }), { code: 442 });
		}
		await assert.rejects(threads.get(scope, '../out'), { code: 442 });
		await assert.rejects(threads.delete(scope, 'id', ''), { code: 442 });
		await assert.rejects(threads.list({ ...scope, userId: ' ' }), { code: 50000 });
		await assert.rejects(threads.list({ ...scope, agent: 'missing' }), { code: 40402 });
		await assert.rejects(threads.list(scope, {}, AbortSignal.abort()), { name: 'AbortError' });
		await store.save(scope, row('id'));
		await fs.symlink(join(dir, 'id.json'), join(dir, 'bad.json'));
		await assert.rejects(threads.get(scope, 'bad'), /会话文件异常/);
		await fs.symlink(dir, join(root, partition(otherUser.userId, otherUser.agent)));
		await assert.rejects(threads.get(otherUser, 'id'), /会话目录异常/);
		await assert.rejects(threads.list(otherUser), /会话目录异常/);
		await fs.writeFile(join(dir, 'wrong.json'), JSON.stringify(row('id')));
		await assert.rejects(threads.get(scope, 'wrong'), /会话记录异常/);
		await assert.rejects(threads.delete(scope, 'wrong', 'abc'), /会话记录异常/);
		assert.ok((await threads.get(scope, 'id')).revision);
	});

	it('只续问在队首查存在性，前一位删除后不会重新创建，普通指定 ID 仍允许创建', async () => {
		const { threads, queue, memory } = setup(store);
		await memory.save(scope, row('id'));
		const { revision } = await threads.get(scope, 'id');
		const leave = Promise.withResolvers();
		const active = queue.run(scope, 'id', () => leave.promise);
		const remove = threads.delete(scope, 'id', revision);
		let calls = 0;
		const run = threads.schedule({ run: async () => { calls++; return 'ok'; } });
		const hooks = { userId: scope.userId, threadId: 'id' };
		const missing = assert.rejects(run('one', 'later', { ...hooks, resume: true }), { code: 40404 });
		leave.resolve();
		await Promise.all([active, remove, missing]);
		await assert.rejects(run('one', 'bad', { userId: 'A', resume: true }), { code: 442 });
		assert.equal(calls, 0);
		assert.equal(await run('one', 'new', hooks), 'ok');
		assert.equal(calls, 1);
		assert.equal(queue.size, 0);
	});
});
