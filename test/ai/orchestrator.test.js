const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Scripted = require('../fixtures/scripted.provider.ts').default;
const { Planner } = require('../../app/ai/runtime/planner.ts');
const { Executor } = require('../../app/ai/runtime/executor.ts');
const { Orchestrator } = require('../../app/ai/runtime/orchestrator.ts');
const { MAX_ITERATIONS } = require('../../app/ai/runtime/runtime.types.ts');
const { TraceService } = require('../../app/ai/trace/trace.service.ts');
const { FileTraceStore } = require('../../app/ai/store/file-trace.store.ts');
const { resolveTraceStore } = require('../../app/ai/store/internal/load-store-config.ts');
const { toToolSpec } = require('../../app/ai/skill/skill.scanner.ts');

const ask = (name = 'echo', args = '{"text":"hi"}') => [{ toolCalls: [
	{ index: 0, id: 'request-1', function: { name, arguments: args } }
] }];
const answer = [{ delta: '答' }, { delta: '案' }];

function fixture(rounds, execute = async input => input) {
	const records = [];
	const trace = new TraceService(() => ({ save: async (user, record) => records.push({ user, record }) }));
	const echo = { name: 'echo', description: 'echo', inputSchema: { type: 'object', required: ['text'] }, execute };
	const skills = { get: () => echo, toToolsPayload: () => [toToolSpec(echo)] };
	const tools = { get: () => undefined };
	const agents = { get: name => ({ name, skills: ['echo'], tools: [], prompt: 'system' }) };
	const llm = new Scripted(rounds);
	const executor = new Executor({ app: {}, skills, tools }, 20);
	const orchestrator = new Orchestrator({ agents, skills, tools, trace, executor, planner: new Planner(llm) });
	const run = (hooks = {}) => orchestrator.run('test', 'hello password=private', { userId: 'A', ...hooks });
	return { run, records, llm, trace };
}

describe('ReAct 与 Trace', () => {
	it('原生及兜底均有配对 ID，真实执行、脱敏、回放和推送使用相同顺序', async () => {
		for (const first of [ask(), [{ delta: '{"action":"tool","name":"echo","input":{"text":"hi"}}' }]]) {
			const { run, records, llm, trace } = fixture([first, answer], async input => ({ ...input, token: 'private' }));
			const pushed = [];
			const result = await run({ onStep: step => pushed.push(step) });
			assert.equal(result.output, '答案');
			assert.deepEqual(result.steps.map(step => step.type), ['plan', 'skill', 'observe', 'plan', 'final']);
			assert.deepEqual(result.steps, pushed);
			const request = llm.requests[1];
			assert.equal(request.messages[0].role, 'system');
			const [assistant, reply] = request.messages.slice(-2);
			assert.equal(assistant.role, 'assistant');
			assert.equal(reply.role, 'tool');
			assert.ok(reply.tool_call_id);
			assert.equal(reply.tool_call_id, assistant.tool_calls[0].id);
			assert.doesNotMatch(JSON.stringify([records, request]), /private/);
			assert.equal(records[0].record.status, 'completed');
			assert.deepEqual(records[0].record.steps, result.steps);
			await trace.finish(result.runId, '', 'aborted');
			assert.equal(records.length, 1);
		}
	});

	it('上限收尾，不再发起第六次决策', async () => {
		const { run, records, llm } = fixture([ask()]);
		assert.equal((await run()).steps.at(-1).status, 'limited');
		assert.equal(llm.requests.length, MAX_ITERATIONS);
		assert.equal(records[0].record.status, 'limited');
	});

	it('拒绝未授权、非法 JSON 和错误参数，未触发目标方法', async () => {
		let executions = 0;
		for (const first of [ask('hidden'), ask('echo', '{'), ask('echo', '{}')]) {
			const { run, llm } = fixture([first, answer], () => executions++);
			const result = await run();
			assert.equal(result.steps[1].status, 'error');
			assert.ok(JSON.parse(llm.requests[1].messages.at(-1).content).error);
		}
		assert.equal(executions, 0);
	});

	it('工具异常和不响应信号的超时都能回到模型', async () => {
		for (const execute of [async () => { throw new Error('private'); }, () => new Promise(() => {})]) {
			const { run, llm } = fixture([ask(), answer], execute);
			const result = await run();
			assert.equal(result.steps[1].status, 'error');
			assert.equal(result.output, '答案');
			assert.doesNotMatch(llm.requests[1].messages.at(-1).content, /private/);
		}
	});

	it('工具执行时取消，终止循环并且只写一条 aborted 记录', async () => {
		const controller = new AbortController();
		const { run, records, llm } = fixture([ask()], () => {
			controller.abort();
			return new Promise(() => {});
		});
		await assert.rejects(run({ signal: controller.signal }), { name: 'AbortError' });
		assert.equal(llm.requests.length, 1);
		assert.deepEqual(records.map(item => item.record.status), ['aborted']);
	});

	it('存储缺路径时不落盘，合法 ID 分区隔离，非法 ID 拒绝', async () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'traces-'));
		const cwd = process.cwd();
		try {
			process.chdir(root);
			assert.throws(() => resolveTraceStore({ config: { ai: { store: { trace: { driver: 'file' } } } } }), /ai.store.trace.path/);
			assert.deepEqual(fs.readdirSync(root), []);
			const trace = new TraceService(() => new FileTraceStore(root));
			const id = trace.start('user/../../A', 'test', 'hello');
			await trace.finish(id, 'ok', 'completed');
			const reloaded = new FileTraceStore(root);
			assert.equal((await reloaded.load('user/../../A', id)).output, 'ok');
			assert.equal(await reloaded.load('B', id), undefined);
			assert.throws(() => trace.load('A', 'bad.id'), /标识/);
			assert.equal(fs.readdirSync(root).length, 1);
		} finally {
			process.chdir(cwd);
			fs.rmSync(root, { recursive: true, force: true });
		}
	});
});
