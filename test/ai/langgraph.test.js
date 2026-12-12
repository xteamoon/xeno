const assert = require('node:assert/strict');
const { LangGraphOrchestrator } = require('../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts');
const { LangChainPlanner } = require('../../app/ai/lc-lg-runtime/langchain/langchain-planner.ts');
const { resolveMaxIterations } = require('../../app/ai/lc-lg-runtime/internal/load-runtime-config.ts');
const { TraceService } = require('../../app/ai/trace/trace.service.ts');
const { Checkpoint } = require('../../app/ai/memory/checkpoint.ts');

function fixture(max) {
	const history = new Map();
	const traces = [];
	const requests = [];
	const trace = new TraceService(() => ({ save: async (_, record) => traces.push(record) }));
	const memory = new Checkpoint(() => ({
		load: async ({ userId }) => history.get(userId),
		save: async ({ userId }, checkpoint) => history.set(userId, checkpoint)
	}), 4);
	const runner = new LangGraphOrchestrator({
		agents: { get: name => ({ name, skills: [], tools: [] }) },
		skills: { toToolsPayload: () => [] }, trace, memory,
		executor: { execute: async () => ({ ok: true, kind: 'tool', output: 'result' }) },
		guard: text => text === 'blocked' ? { rule: 'forbidden', output: 'blocked' } : undefined
	}, { async plan(messages) {
		requests.push(messages);
		if (messages.at(-1).role === 'tool') return { role: 'assistant', content: 'ok' };
		return { role: 'assistant', content: null, tool_calls: [{ id: 'id', type: 'function', function: { name: 'echo', arguments: '{}' } }] };
	} }, max);
	const run = (text, hooks = {}) => runner.run('one', text, { userId: 'A', threadId: 'same', ...hooks });
	return { run, runner, requests, history, traces };
}

describe('LangGraph 编排', () => {
	it('实际图边和节点、消息回执、分区与拦截', async () => {
		const { run, runner, requests, history, traces } = fixture(5);
		assert.ok(runner.describe().edges.some(edge => edge.source === 'observe' && edge.target === 'plan'));
		const result = await run('hello');
		assert.deepEqual(result.steps.map(step => step.node), ['plan', 'execute', 'observe', 'plan', 'plan']);
		assert.equal(result.steps[0].planner, 'langchain');
		assert.equal(requests[1].at(-1).tool_call_id, 'id');
		await run('next');
		assert.deepEqual(requests[2].map(item => item.content), ['hello', 'ok', 'next']);
		await run('other', { userId: 'B' });
		assert.deepEqual(requests[4].map(item => item.content), ['other']);
		const before = history.get('A');
		await run('blocked');
		assert.equal(history.get('A'), before);
		assert.equal(requests.length, 6);
		assert.equal(traces.at(-1).status, 'blocked');
		const stop = new AbortController();
		await assert.rejects(run('abort', { signal: stop.signal, onStep: () => stop.abort() }));
		assert.equal(traces.at(-1).status, 'aborted');
		assert.equal(history.get('A'), before);
	});
	it('只计模型决策，1 轮限制有 final、有记忆', async () => {
		const { run, requests, traces, history } = fixture(1);
		assert.equal((await run('hello')).steps.at(-1).status, 'limited');
		assert.equal(requests.length, 1);
		assert.equal(traces[0].status, 'limited');
		assert.equal(history.get('A').messages.at(-1).content, '达到最大轮次');
		assert.equal(resolveMaxIterations({ config: { ai: { runtime: { maxIterations: -1 } } } }), 5);
	});
	it('自定义 use 模型不走兼容协议', async () => {
		const llm = { default: 'test', models: { test: { use: 'custom' } } };
		const planner = new LangChainPlanner({ config: { ai: { llm } } });
		await assert.rejects(planner.plan([], { agent: {} }), /只支持 openai-compatible/);
	});
});
