const assert = require('node:assert/strict');
const { LangGraphOrchestrator } = require('../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts');
const { registerDelegateTools } = require('../../app/ai/multi-agent/supervisor.ts');
const { TraceService } = require('../../app/ai/trace/trace.service.ts');
const { ToolRegistry } = require('../../app/ai/tool/tool.registry.ts');
const { Executor } = require('../../app/ai/runtime/executor.ts');

function fixture({ maxDepth = 2, links = { root: ['child'], child: [] }, onChild, limit = 3 } = {}) {
	const definitions = Object.entries(links).map(([name, agents]) => ({
		name, description: name, agents, skills: [], tools: name === 'root' ? ['delegate_to_child'] : []
	}));
	const agents = { list: () => definitions, get: name => definitions.find(item => item.name === name) };
	const tools = new ToolRegistry();
	const skills = { get: () => undefined, toToolsPayload: () => [] };
	const records = new Map();
	const trace = new TraceService(() => ({
		save: async (_, record) => records.set(record.runId, record),
		load: async (_, id) => records.get(id)
	}));
	const executor = new Executor({ app: {}, skills, tools });
	const runner = new LangGraphOrchestrator({
		trace, agents, skills, tools, executor,
		guard: input => input === 'block' ? { rule: 'blocked', output: 'refused' } : undefined
	}, { async plan(messages, { agent, hooks }) {
		const last = messages.at(-1);
		if (last.role === 'tool') return { role: 'assistant', content: last.content };
		if (agent.name !== 'root') {
			assert.equal(messages.length, 1);
			await onChild?.(last.content, hooks);
			if (!agent.agents.length) return { role: 'assistant', content: 'child ' + last.content };
		}
		const task = last.content.replace('task ', '');
		return { role: 'assistant', content: null, tool_calls: [{
			id: 'call', type: 'function', function: { name: 'delegate_to_' + (agent.agents[0] ?? 'child'), arguments: JSON.stringify({ task }) }
		}] };
	} }, limit);
	registerDelegateTools(tools, agents, { trace, orchestrator: runner, maxDepth });
	const run = (input, hooks) => runner.run('root', input, { userId: 'A', ...hooks });
	return { run, records };
}

describe('子 Agent 委派', () => {
	it('多级消息独立，实时转发保留原始归属，Trace 只含本级', async () => {
		const { run, records } = fixture({ links: { root: ['child'], child: ['leaf'], leaf: [] } });
		const events = [];
		const root = await run('task hello', { onStep: step => events.push(step) });
		const first = root.steps.find(step => step.type === 'delegate');
		assert.equal(first.status, 'ok');
		const child = records.get(first.meta.subRunId);
		const leaf = records.get(child.steps.find(step => step.type === 'delegate').meta.subRunId);
		assert.equal(child.parentRunId, root.runId);
		assert.equal(leaf.parentRunId, child.runId);
		assert.equal(leaf.input, 'hello');
		assert.deepEqual(events.filter(step => !step.meta?.runId), root.steps);
		assert.ok(events.findIndex(s => s.agent === 'child') < events.indexOf(first));
		for (const record of records.values()) {
			assert.ok(record.steps.every(step => step.agent === record.agent));
			if (record === records.get(root.runId)) continue;
			const forwarded = events.filter(step => step.meta?.runId === record.runId);
			assert.equal(forwarded.length, record.steps.length);
			assert.ok(forwarded.every(step => step.meta.parentRunId === record.parentRunId));
		}
	});
	it('拒绝环、错误引用、通过 tools 绕过、越深、拦截与受限子任务', async () => {
		assert.throws(() => fixture({ links: { root: ['child'], child: ['root'] } }), /循环/);
		assert.throws(() => fixture({ links: { root: ['missing'] } }), /不存在/);
		for (const options of [{ maxDepth: 0 }, { links: { root: [], child: [], other: ['child'] } }]) {
			const { run, records } = fixture(options);
			const root = await run('task a');
			assert.equal(records.size, 1);
			assert.equal(root.steps[1].status, 'error');
			assert.match(root.output, /超过上限|未授权/);
		}
		const blocked = await fixture().run('task block');
		assert.equal(blocked.steps[1].status, 'error');
		const limited = await fixture({ links: { root: ['child'], child: ['leaf'], leaf: [] }, limit: 1 }).run('task a');
		assert.equal(limited.steps[1].status, 'error');
	});
	it('并发时取消一个委派链，另一个独立完成', async () => {
		const a = Promise.withResolvers();
		const { run, records } = fixture({ onChild: async (input, hooks) => {
			if (input === 'A') {
				a.resolve();
				await new Promise(resolve => hooks.signal.addEventListener('abort', resolve, { once: true }));
				hooks.signal.throwIfAborted();
			}
		} });
		const stop = new AbortController();
		const left = [], right = [];
		const cancelled = assert.rejects(run('task A', { signal: stop.signal, onStep: s => left.push(s) }));
		await a.promise;
		const other = run('task B', { onStep: s => right.push(s) });
		stop.abort();
		await cancelled;
		const result = await other;
		assert.ok(result.output.includes('child B'));
		assert.equal([...records.values()].filter(item => item.status === 'aborted').length, 2);
		assert.notEqual(left.find(s => s.meta?.runId).meta.runId, right.find(s => s.meta?.runId).meta.runId);
	});
});
