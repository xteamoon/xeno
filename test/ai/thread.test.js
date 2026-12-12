const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { ensureThread, truncate } = require('../../app/ai/memory/thread.ts');
const { resolveMaxTurns } = require('../../app/ai/memory/internal/load-memory-config.ts');
const { Checkpoint } = require('../../app/ai/memory/checkpoint.ts');
const { FileMemoryStore } = require('../../app/ai/store/file-memory.store.ts');
const { Orchestrator } = require('../../app/ai/runtime/orchestrator.ts');
const { TraceService } = require('../../app/ai/trace/trace.service.ts');

describe('会话', () => {
	it('缺失、非正数与非整数均截断到 20 条', () => {
		const items = Array.from({ length: 32 }, (_, i) => i);
		for (const maxTurns of [undefined, 0, -1, '4', NaN, 1.5]) {
			assert.equal(resolveMaxTurns({ config: { ai: { store: { memory: { maxTurns } } } } }), 20);
			assert.deepEqual(truncate(items, maxTurns), items.slice(-20));
		}
		assert.equal(ensureThread('same'), 'same');
		assert.notEqual(ensureThread(), ensureThread());
		assert.throws(() => ensureThread('../x'), { code: 442 });
	});

	it('重建运行时后仍能续问，分区、子任务、异常和取消互不污染', async () => {
		const root = await fs.mkdtemp(path.join(os.tmpdir(), 'memory-'));
		const scope = { userId: 'A', agent: 'one' };
		const seen = [];
		const stop = new AbortController();
		// 每次都创建新的服务和存储对象，只有文件系统共享。
		function run(text, agent = 'one', userId = 'A', hooks = {}) {
			const runner = new Orchestrator({
				agents: { get: name => ({ name, prompt: 'system', tools: [], skills: [] }) },
				skills: { toToolsPayload: () => [] },
				trace: new TraceService(() => ({ save: async () => {} })),
				memory: new Checkpoint(() => new FileMemoryStore(root), 3),
				planner: { async plan(messages) {
					seen.push(messages.map(item => item.content));
					if (text === 'fail') throw new Error('failed');
					if (text === 'stop') stop.abort();
					return { action: 'final', output: '答', message: { role: 'assistant', content: '答' } };
				} }
			});
			return runner.run(agent, text, { userId, threadId: 'same', ...hooks });
		}
		try {
			assert.equal((await run('一')).threadId, 'same');
			await run('二');
			assert.deepEqual(seen.at(-1), ['system', '一', '答', '二']);
			const read = () => new FileMemoryStore(root).load(scope, 'same');
			const checkpoint = await read();
			assert.deepEqual(checkpoint.messages.map(m => m.content), ['答', '二', '答']);
			assert.equal('steps' in checkpoint, false);
			await run('三', 'two');
			await run('四', 'one', 'B');
			await run('五', 'one', 'A', { depth: 1, parentRunId: 'parent' });
			assert.deepEqual(seen.slice(-3), [['system', '三'], ['system', '四'], ['system', '五']]);
			await assert.rejects(run('fail'));
			await assert.rejects(run('stop', 'one', 'A', { signal: stop.signal }));
			assert.deepEqual(await read(), checkpoint);
		} finally { await fs.rm(root, { recursive: true, force: true }); }
	});
});
