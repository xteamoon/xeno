// Node 24。所有探针只在此进程启用。计时与计数分开，正常请求没有埋点成本。
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { performance } from 'node:perf_hooks';
import Ajv from 'ajv';
import { ChatOpenAI } from '@langchain/openai';
import { AIMessageChunk } from '@langchain/core/messages';
import loadRoutes from '../../xeno-core/loader/router-schema.ts';
import verify from '../../app/middleware/api-params-verify.ts';
import { validateInput } from '../../app/ai/skill/validate-input.ts';
import { ToolRegistry } from '../../app/ai/tool/tool.registry.ts';
import { Checkpoint } from '../../app/ai/memory/checkpoint.ts';
import { ThreadQueue } from '../../app/ai/memory/thread-queue.ts';
import { ThreadService } from '../../app/ai/memory/thread.service.ts';
import { FileMemoryStore } from '../../app/ai/store/file-memory.store.ts';
import { LangChainPlanner } from '../../app/ai/lc-lg-runtime/langchain/langchain-planner.ts';

function integer(name, fallback, min, max) {
	const prefix = '--' + name + '=';
	const value = Number(process.argv.find(arg => arg.startsWith(prefix))?.slice(prefix.length) ?? fallback);
	assert.ok(Number.isInteger(value) && min <= value && value <= max, prefix + min + '…' + max);
	return value;
}
const count = integer('threads', 128, 20, 5000);
const samples = integer('samples', 21, 3, 100);
const pageSize = 8;
const parallel = 4;
const root = await fs.mkdtemp(join(tmpdir(), 'xeno-perf-'));
const scope = { userId: 'reader', agent: 'assistant' };
const id = i => 't' + String(i).padStart(5, '0');
const messages = Array.from({ length: 16 }, (_, i) => ({
	role: i % 2 ? 'assistant' : 'user', content: i + ' 这是一段合成的会话内容。'.repeat(10)
}));
const row = i => ({ threadId: id(i), updatedAt: 1000 + Math.floor(i / 2), revision: 'r' + i, messages });
const results = {};
let loads = 0;

// 单独执行一次带探针的相同操作，读次数只计本次创建的目录。
async function workCounts(run) {
	const work = { compile: 0, concat: 0, files: 0, scans: 0, loads: 0 };
	const undo = [];
	function observe(object, name, key, when = () => true) {
		const original = object[name];
		object[name] = function (...args) {
			if (when(...args)) work[key]++;
			return original.apply(this, args);
		};
		undo.push(() => { object[name] = original; });
	}
	const local = file => typeof file === 'string' && file.startsWith(root + sep);
	const before = loads;
	try {
		observe(Ajv.prototype, 'compile', 'compile');
		observe(AIMessageChunk.prototype, 'concat', 'concat');
		observe(fs, 'readFile', 'files', local);
		observe(fs, 'opendir', 'scans', local);
		syncBuiltinESMExports();
		await run();
		work.loads = loads - before;
		return Object.fromEntries(Object.entries(work).filter(([, value]) => value));
	} finally {
		for (const restore of undo) restore();
		syncBuiltinESMExports();
	}
}

async function measure(name, run) {
	await run(); // 预热代码和文件系统。冷查询的每个样本仍然构造全新驱动。
	const elapsed = [];
	for (let i = 0; i < samples; i++) {
		const start = performance.now();
		await run();
		elapsed.push(performance.now() - start);
	}
	elapsed.sort((a, b) => a - b);
	const at = q => Number(elapsed[Math.ceil(q * samples) - 1].toFixed(4));
	results[name] = { p50Ms: at(0.5), p95Ms: at(0.95), work: await workCounts(run) };
}

async function validation() {
	const app = { businessPath: root, logger: { info() {} } };
	loadRoutes(app);
	const check = verify(app);
	const ctx = {
		request: { body: { agent: scope.agent, threadId: 'one', input: '问', resume: true } },
		method: 'POST', path: '/api/ai/agent/run'
	};
	const bad = { ...ctx, request: { body: { ...ctx.request.body, userId: 'untrusted' } } };
	await check(bad, () => assert.fail('未知属性不应通过'));
	assert.equal(bad.body.code, 442);
	await measure('http1000', async () => {
		let calls = 0;
		const next = () => { calls++; };
		for (let i = 0; i < 1000; i++) await check(ctx, next);
		assert.equal(calls, 1000);
	});
	const again = { ...bad, body: undefined };
	await check(again, () => assert.fail('预热后仍应校验'));
	assert.equal(again.body.code, 442);

	const registry = new ToolRegistry();
	registry.register({
		name: 'sample', description: 'test', source: 'mcp', async execute() {},
		inputSchema: {
			$schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object', required: ['query'],
			additionalProperties: false, properties: { query: { type: 'string', minLength: 1 } }
		}
	});
	const schema = registry.get('sample').inputSchema;
	assert.equal(validateInput(schema, {}).ok, false);
	const input = { query: '问' };
	await measure('tool1000', async () => {
		let valid = 0;
		for (let i = 0; i < 1000; i++) valid += Number(validateInput(schema, input).ok);
		assert.equal(valid, 1000);
	});
	assert.equal(validateInput(schema, { query: '' }).ok, false);
}

async function resume() {
	const record = row(1);
	const memory = new Checkpoint(() => ({ load: async () => { loads++; return record; } }), 20);
	const queue = new ThreadQueue({ maxPendingPerThread: 8, threadQueueTimeoutMs: 30000 });
	const threads = new ThreadService({ get: () => ({ name: scope.agent }) }, queue, memory);
	// 只量预检与生命周期读取的交接。模型、保存和 Trace 由端到端实验验证。
	const run = threads.schedule({ run: async (_, __, hooks) => memory.load(scope, hooks.threadId) });
	const hooks = { userId: scope.userId, threadId: record.threadId, resume: true };
	await measure('resume100', async () => {
		for (let i = 0; i < 100; i++) {
			const value = await run(scope.agent, '追问', hooks);
			assert.equal(value.messages.length, record.messages.length);
			assert.equal(value.messages.at(-1).content, record.messages.at(-1).content);
		}
		assert.equal(queue.size, 0);
	});
}

async function stream() {
	const parts = Array.from({ length: 1000 }, (_, i) => new AIMessageChunk(i % 2 ? '文' : '中'));
	const model = { provider: 'openai-compatible', baseURL: 'http://127.0.0.1:1/v1', model: 'test', apiKey: 'fixture' };
	const planner = new LangChainPlanner({ config: { ai: { llm: { default: 'test', models: { test: model } } } } });
	const stream = Object.getOwnPropertyDescriptor(ChatOpenAI.prototype, 'stream');
	const fetch = globalThis.fetch;
	try {
		globalThis.fetch = () => { throw new Error('基准禁止外发'); };
		ChatOpenAI.prototype.stream = async function* () { yield* parts; };
		await measure('text1000', async () => {
			const text = [];
			const result = await planner.plan([{ role: 'user', content: '问' }], {
				agent: {}, tools: [], hooks: { onDelta: value => text.push(value) }
			});
			assert.equal(text.length, parts.length);
			assert.equal(text.join(''), '中文'.repeat(500));
			assert.equal(result.content, text.join(''));
		});
	} finally {
		globalThis.fetch = fetch;
		if (stream) Object.defineProperty(ChatOpenAI.prototype, 'stream', stream);
		else delete ChatOpenAI.prototype.stream;
	}
}

async function directory() {
	const create = () => {
		const store = new FileMemoryStore(root);
		const memory = new Checkpoint(() => store, 20);
		return { store, page: before => memory.list(scope, { limit: pageSize, before }) };
	};
	const warm = create();
	for (let i = 0; i < count; i += 16) {
		const batch = Array.from({ length: Math.min(16, count - i) }, (_, j) => warm.store.save(scope, row(i + j)));
		await Promise.all(batch);
	}
	const expect = (page, offset = 0) => {
		assert.deepEqual(page.items.map(item => item.threadId),
			Array.from({ length: pageSize }, (_, i) => id(count - offset - i - 1)));
		assert.equal(page.next.threadId, page.items.at(-1).threadId);
		assert.equal(page.items[0].messageCount, messages.length);
		assert.ok(page.items.every(item => item.preview.startsWith('0 这是一段')));
	};
	const before = (await warm.page()).next;
	await measure('listCold', async () => expect(await create().page()));
	await measure('listWarm', async () => expect(await warm.page()));
	await measure('listNext', async () => expect(await warm.page(before), pageSize));
	await measure('listBurst4', async () => {
		const cold = create();
		const pages = await Promise.all(Array.from({ length: parallel }, () => cold.page()));
		for (const page of pages) expect(page);
	});
	let sequence = 0;
	await measure('writeThenList', async () => {
		const revision = 'updated' + ++sequence;
		await warm.store.save(scope, { ...row(count - 1), revision });
		const page = await warm.page();
		expect(page);
		assert.equal(page.items[0].revision, revision);
	});
}

try {
	await validation();
	await resume();
	await stream();
	await directory();
	const setup = { node: process.version, arch: process.arch, count, samples, pageSize, parallel };
	if (process.argv.includes('--json')) console.log(JSON.stringify({ setup, results }));
	else {
		console.log(setup);
		console.table(Object.fromEntries(Object.entries(results).map(([name, { work, ...time }]) =>
			[name, { ...time, ...work }])));
	}
} finally {
	await fs.rm(root, { recursive: true, force: true });
}
