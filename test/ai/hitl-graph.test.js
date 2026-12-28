const assert = require('node:assert/strict');
const { LangGraphOrchestrator } = require('../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts');
const { Executor } = require('../../app/ai/runtime/executor.ts');
const { TraceService } = require('../../app/ai/trace/trace.service.ts');
const { ToolRegistry } = require('../../app/ai/tool/tool.registry.ts');
const { askUser } = require('../../app/ai/tool/builtin/ask-user.tool.ts');
const { humanPolicy } = require('../../app/ai/interaction/policy.ts');
const { Checkpoint } = require('../../app/ai/memory/checkpoint.ts');

function call(id, name = 'write', input = { id }) {
	return { type: 'function', id, function: { name, arguments: JSON.stringify(input) } };
}
function fixture(calls) {
	const plans = [];
	const effects = [];
	const records = [];
	const history = [];
	const pauses = [];
	const policy = humanPolicy({ requireApproval: ['write'], askUser: true });
	const tools = new ToolRegistry();
	tools.register(askUser);
	for (const name of ['read', 'write']) tools.register({
		name, source: 'builtin', description: '测试' + name, inputSchema: {
			type: 'object', properties: { id: { type: 'string' } }, required: ['id']
		},
		async execute({ id }) { effects.push(id); return id; }
	});
	const skills = { get() {}, toToolsPayload: () => [] };
	const agent = { name: 'demo', skills: [], tools: tools.listNames(), prompt: 'private-system-prompt' };
	const trace = new TraceService(() => ({ save: async (_, record) => records.push(structuredClone(record)) }));
	const memory = new Checkpoint(() => ({
		load: async () => history.at(-1), save: async (_, value) => history.push(value)
	}), 8);
	const executor = new Executor({ app: {}, skills, tools, policy });
	const runner = new LangGraphOrchestrator({
		agents: { get: () => agent }, skills, tools, trace, memory, executor,
		interaction: { ttlMs: policy.ttlMs, save: async (_, pause) => pauses.push(structuredClone(pause)) }
	}, { plan: async messages => {
		plans.push(messages);
		return messages.at(-1).role === 'tool' ? { role: 'assistant', content: '已处理' }
			: { role: 'assistant', content: '先检查', tool_calls: calls };
	} }, 3);
	const run = (decision, hooks) => runner.run('demo', '开始', { userId: 'a', threadId: 'one', ...hooks },
		decision && { decision, previous: records.at(-1), pause: pauses.at(-1) });
	return { run, plans, effects, pauses, history, records, agent, executor };
}

describe('LangGraph 人工介入', () => {
	it('策略默认关闭，错误配置不能悄悄取消保护，服务名单在审批卡前检查', async () => {
		assert.equal(humanPolicy().enabled, false);
		for (const value of [null, { approve: ['read'] }, { requireApproval: '*' }, { requireApproval: ['ask_user'] },
			{ askUser: 'yes' }, { ttlMs: -1 }]) assert.throws(() => humanPolicy(value), /配置/);
		const create = require('../../app/ai/tool/builtin/service-invoke.tool.ts').default;
		const app = { service: { catalog: {} }, config: { ai: { tool: { serviceInvoke: { allow: ['catalog.read'] } } } } };
		const tools = new ToolRegistry();
		tools.register(create({ app }));
		const policy = humanPolicy({ requireApproval: ['service-invoke'] });
		const executor = new Executor({ app, tools, skills: { get() {} }, policy });
		const result = await executor.execute(call('1', 'service-invoke', { service: 'catalog', method: 'write', args: [] }),
			{ allowed: new Set(['service-invoke']) }, () => assert.fail('不应生成审批卡'));
		assert.equal(result.ok, false);
	});

	it('同轮中途暂停三次，保持调用位置，恢复不重复模型或已执行的工具', async () => {
		const input = { question: '看哪一组？', choices: ['全部', '最近'] };
		const f = fixture([call('first', 'read'), call('a'), call('b'), call('c', 'ask_user', input)]);
		const one = await f.run();
		assert.equal(one.status, 'waiting');
		assert.equal(one.pending.type, 'approval');
		assert.equal(one.pending.callId, 'a');
		assert.deepEqual(f.effects, ['first']);
		assert.equal(f.pauses[0].cursor.receipts.length, 1);
		assert.doesNotMatch(JSON.stringify(f.pauses), /private-system-prompt|开始/);
		assert.doesNotMatch(JSON.stringify(f.records), /cursor|private-system-prompt/);
		const events = [];
		const two = await f.run({ action: 'approve' }, { onBlock: b => events.push(b) });
		assert.equal(events[0].id, one.pending.id);
		assert.equal(events[0].state, 'approved');
		assert.notEqual(two.pending.requestId, one.pending.requestId);
		assert.equal(two.pending.callId, 'b');
		assert.deepEqual(f.effects, ['first', 'a']);
		const three = await f.run({ action: 'reject' });
		assert.equal(three.pending.type, 'question');
		assert.deepEqual(three.pending.choices, input.choices);
		assert.equal(f.history.length, 0);
		assert.equal(f.plans.length, 1);
		const done = await f.run({ action: 'answer', answer: '最近' });
		assert.equal(done.status, 'completed');
		assert.equal(done.output, '已处理');
		assert.equal(done.pending, undefined);
		assert.deepEqual(f.effects, ['first', 'a']);
		assert.equal(f.plans.length, 2);
		assert.deepEqual(f.plans[1].slice(-4).map(m => m.tool_call_id), ['first', 'a', 'b', 'c']);
		assert.match(f.plans[1].at(-2).content, /拒绝/);
		assert.equal(JSON.parse(f.plans[1].at(-1).content).answer, '最近');
		assert.equal(f.history.length, 1);
		assert.deepEqual(f.history[0].messages.map(m => m.content), ['开始', '已处理']);
		assert.ok(f.records.every(r => r.runId === done.runId && r.startedAt === f.records[0].startedAt));
		assert.deepEqual(done.blocks.filter(b => b.state).map(b => b.state), ['approved', 'rejected', 'answered']);
		assert.equal(done.blocks.filter(b => b.type === 'tool_use').length, 4);
		assert.equal(done.blocks.filter(b => b.type === 'tool_result').length, 4);
	});

	it('参数或权限改变，旧确认不能触发工具', async () => {
		for (const mutate of [
			f => { f.agent.tools = []; },
			f => { f.pauses[0].cursor.messages.at(-1).tool_calls[0].function.arguments = '{"id":"changed"}'; }
		]) {
			const f = fixture([call('a')]);
			await f.run();
			mutate(f);
			await assert.rejects(f.run({ action: 'approve' }), /变更|变化|失效/);
			assert.deepEqual(f.effects, []);
			assert.equal(f.history.length, 0);
		}
	});

	it('非法、含密钥、超大参数与无暂停能力的调用不产生审批或副作用', async () => {
		const f = fixture([call('a', 'write', {}), call('b', 'write', { id: 'x', token: 'hide-me' }),
			call('c', 'write', { id: '字'.repeat(2100) }), call('d', 'ask_user', { question: '  ' })]);
		const result = await f.run();
		assert.equal(result.status, 'completed');
		assert.equal(f.pauses.length, 0);
		assert.equal(result.blocks.filter(b => b.type === 'tool_result' && b.status === 'error').length, 4);
		assert.doesNotMatch(JSON.stringify(result), /hide-me/);
		const other = fixture([call('nested')]);
		await other.run(undefined, { depth: 1, parentRunId: 'parent' });
		const plain = await other.executor.execute(call('direct'), { allowed: new Set(['write']) });
		assert.equal(plain.ok, false);
		assert.equal(other.pauses.length, 0);
		assert.deepEqual(other.effects, []);
	});
});
