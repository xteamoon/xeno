const assert = require('node:assert/strict');
const { LangGraphOrchestrator } = require('../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts');
const { Executor } = require('../../app/ai/runtime/executor.ts');
const { TraceService } = require('../../app/ai/trace/trace.service.ts');
const { createTurn, settleTurn, updateTurn, textParts } = require('../../app/pages/common/agent-turn.js');
const { timeline } = require('../../app/pages/common/agent-timeline.js');

function fixture(plans, events) {
	const records = [];
	const skill = {
		name: 'read', description: '读取记录', inputSchema: { type: 'object' },
		async execute({ q }) {
			events.push('execute');
			return { q, token: 'must-hide' };
		}
	};
	const skills = {
		get: name => name === 'read' ? skill : undefined,
		toToolsPayload: () => [{ type: 'function', function: { name: 'read' } }]
	};
	const runner = new LangGraphOrchestrator({
		agents: { get: name => ({ name, skills: ['read'], tools: [] }) }, skills, tools: {},
		trace: new TraceService(() => ({ save: async (_, record) => records.push(record) })),
		executor: new Executor({ app: {}, skills, tools: {} }),
		guard: text => text === '拦截' ? { output: '换个问题', rule: '规则' } : undefined
	}, { plan: async (_, { hooks }) => {
		const message = plans.shift();
		for (const token of message.content ?? '') await hooks.onDelta?.(token);
		return { role: 'assistant', ...message };
	} }, 3);
	return { records, run: (input, hooks = {}) => runner.run('demo', input, { userId: 'a', ...hooks }) };
}

describe('公开上下文块', () => {
	it('单次发出答B等短句只产生一条 delta，跨分片 Bearer 仍脱敏', async () => {
		const { Orchestrator } = require('../../app/ai/runtime/orchestrator.ts');
		const { Planner } = require('../../app/ai/runtime/planner.ts');
		const chunks = [['答B'], ['答B', 'earer fixture-value']];
		const runner = new Orchestrator({
			planner: new Planner({ async *stream() { for (const delta of chunks.shift()) yield { delta }; } }),
			agents: { get: name => ({ name, skills: [], tools: [] }) },
			skills: { toToolsPayload: () => [], get: () => undefined },
			tools: { get: () => undefined },
			trace: new TraceService(() => ({ save: async () => {} })),
			executor: new Executor({ app: {}, skills: { get: () => undefined }, tools: { get: () => undefined } })
		});
		const events = [];
		const deltas = [];
		const first = await runner.run('demo', 'B', {
			userId: 'a', onStep: () => events.push('step'), onDelta: text => { events.push('delta'); deltas.push(text); }
		});
		assert.deepEqual(events, ['step', 'delta', 'step']);
		assert.deepEqual(deltas, ['答B']);
		assert.equal(first.output, '答B');

		const secondDeltas = [];
		const second = await runner.run('demo', 'B2', { userId: 'a', onDelta: text => secondDeltas.push(text) });
		assert.equal(secondDeltas.join(''), '答[redacted]');
		assert.equal(second.output, '答[redacted]');
	});

	it('分片跨越字段名和值，在公开回调前脱敏，下一轮普通文字仍按原序发送', async () => {
		const call = { id: 'a', type: 'function', function: { name: 'read', arguments: '{}' } };
		const { records, run } = fixture([
			{ content: '先查 token=demo-placeholder', tool_calls: [call] },
			{ content: '结果：正常 token' }
		], []);
		const live = [];
		const boundaries = [];
		const result = await run('继续', {
			onDelta: part => live.push(part),
			onBlock(block) {
				if (block.type === 'text') boundaries.push([live.splice(0).join(''), block.text]);
			}
		});
		assert.deepEqual(boundaries, [
			['先查 token=[redacted]', '先查 token=[redacted]'], ['结果：正常 token', '结果：正常 token']
		]);
		assert.equal(live.length, 0);
		assert.doesNotMatch(JSON.stringify([result, records]), /demo-placeholder/);
	});

	it('首个状态块提供可查证的 runId，丢失 done 也可按原轨迹收尾', async () => {
		const { records, run } = fixture([{ content: '已保存' }], []);
		const turn = createTurn(0, '首次提问');
		const result = await run(turn.input, {
			onBlock: block => updateTurn(turn, 'block', block),
			onDelta: text => updateTurn(turn, 'delta', { text })
		});
		assert.equal(turn.state, 'running');
		assert.equal(turn.runId, result.runId);
		assert.deepEqual(result.blocks.filter(b => b.runId).map(b => b.id), ['step:0']);
		settleTurn(turn, records.find(record => record.runId === turn.runId));
		assert.equal(turn.state, 'done');
		assert.equal(turn.threadId, result.threadId);
		assert.equal(turn.text, result.output);
		assert.equal(turn.recovered, undefined);
	});

	it('同一线程的无主请求和旧运行都要用待办原问题重建，隔离子步骤与块位置', () => {
		const pending = { type: 'approval', id: 'a', state: 'waiting', requestId: 'new', round: 2 };
		const record = {
			runId: 'authorized', threadId: 'same', input: '查全部项目', output: '', steps: [],
			blocks: [{ type: 'status', id: 's', step: 'plan', round: 2 }, pending], status: 'waiting', pending
		};
		for (const runId of [undefined, 'another']) {
			const turn = createTurn(0, '只查电商项目');
			Object.assign(turn, { runId, threadId: 'same', round: 9, pending: { requestId: 'old' } });
			updateTurn(turn, 'step', { meta: { runId: 'child' } });
			updateTurn(turn, 'delta', { text: '上一条' });
			settleTurn(turn, record);
			assert.equal(turn.input, record.input);
			assert.equal(turn.runId, record.runId);
			assert.equal(turn.round, 2);
			assert.equal(turn.children.size, 0);
			assert.deepEqual([...turn.position.keys()], ['s', 'a']);
			assert.equal(turn.pending.requestId, 'new');
			assert.ok(turn.recovered);
			assert.throws(() => settleTurn(turn, { ...record, runId: 'wrong', input: undefined }));
			assert.throws(() => settleTurn(turn, { ...record, threadId: 'other' }));
			assert.equal(turn.runId, record.runId);
			// 同一运行进入后续审批或完成时清除跨运行切换提示。
			const nextPending = { ...pending, id: 'b', requestId: 'next-step' };
			settleTurn(turn, { ...record, blocks: [...record.blocks, nextPending], pending: nextPending });
			assert.equal(turn.recovered, undefined);
			assert.equal(turn.pending.requestId, 'next-step');
		}
	});

	it('同一运行的人工恢复保留子任务，旧版没有 runId 的状态块仍然可用', () => {
		const turn = createTurn(0, '旧版');
		updateTurn(turn, 'block', { id: 's', type: 'status', step: 'plan', round: 1 });
		updateTurn(turn, 'step', { meta: { runId: 'child' } });
		settleTurn(turn, { runId: 'run', steps: [], output: '' });
		settleTurn(turn, { runId: 'run', input: '已脱敏', steps: [], output: '完成' });
		assert.equal(turn.input, '已脱敏');
		assert.equal(turn.children.size, 1);
		assert.equal(turn.recovered, undefined);
	});
	it('同名工具和跨轮相同 ID 保持先后顺序，分片不复制整段正文', async () => {
		const call = id => ({ type: 'function', id, function: { name: 'read', arguments: '{"q":"内容","password":"must-hide"}' } });
		const events = [];
		const { records, run } = fixture([
			{ content: '先查', tool_calls: [call('one'), call('two')] },
			{ content: '再查', tool_calls: [call('one')] },
			{ content: '结论' }
		], events);
		const blocks = [];
		const result = await run('查询', {
			onDelta: text => events.push(text),
			onBlock(block) { blocks.push(block); events.push(block.type === 'status' ? block.step : block.type); }
		});
		assert.deepEqual(events, [
			'plan', '先', '查', 'text', 'tool_use', 'execute', 'tool_result', 'tool_use', 'execute', 'tool_result',
			'observe', 'observe', 'plan', '再', '查', 'text', 'tool_use', 'execute', 'tool_result', 'observe',
			'plan', '结', '论', 'text', 'final'
		]);
		assert.equal(result.output, '结论');
		assert.equal(result.status, 'completed');
		assert.deepEqual(result.blocks, blocks);
		assert.deepEqual(records[0].blocks, blocks);
		assert.equal(new Set(blocks.map(block => block.id)).size, blocks.length);
		assert.deepEqual(blocks.filter(b => b.type === 'text').map(b => b.text), ['先查', '再查', '结论']);
		assert.deepEqual(blocks.filter(b => b.type === 'tool_result').map(b => b.callId), ['one', 'two', 'one']);
		assert.doesNotMatch(JSON.stringify([records, blocks, result]), /must-hide/);
	});

	it('拦截保留答复，无授权的调用只有错误结果，展示回调不能修改 Trace', async () => {
		const { records, run } = fixture([
			{ content: null, tool_calls: [{ id: 'a', type: 'function', function: { name: 'other', arguments: '{}' } }] },
			{ content: '结束' }
		], []);
		const blocked = await run('拦截');
		assert.deepEqual(blocked.blocks.map(b => b.step ?? b.text), ['guardrail', '换个问题']);
		const result = await run('继续', { onBlock: b => { b.type = 'forged'; } });
		assert.equal(result.blocks[1].type, 'tool_result');
		assert.equal(result.blocks[1].status, 'error');
		assert.doesNotMatch(JSON.stringify(records), /forged/);
	});

	it('前端归并器按轮更新增量、原位校准待办并兼容子任务和代码围栏', () => {
		const turn = createTurn(0, '查一下');
		const block = value => updateTurn(turn, 'block', value);
		block({ id: 's0', type: 'status', step: 'plan', round: 1 });
		for (const text of '开始') updateTurn(turn, 'delta', { text });
		assert.equal(turn.blocks.at(-1).text, '开始');
		block({ id: 'text:1', type: 'text', round: 1, text: '开始查询' });
		const card = { type: 'approval', id: 'a', requestId: 'ask', state: 'waiting' };
		block(card);
		assert.equal(turn.pending, undefined);
		updateTurn(turn, 'done', { data: { output: '', steps: [], blocks: [...turn.blocks], pending: card, runId: 'run', status: 'waiting' } });
		assert.equal(turn.pending.requestId, 'ask');
		const child = { type: 'skill', name: 'lookup', meta: { runId: 'child', depth: 1 } };
		updateTurn(turn, 'step', child);
		block({ id: 'r1', type: 'tool_result', kind: 'delegate', subRunId: 'child' });
		assert.deepEqual(timeline(turn).slice(-2).map(row => row.step.type), ['delegate', 'skill']);
		const fence = '`'.repeat(3);
		assert.deepEqual(textParts('前\n' + fence + 'js\n<script>x()</script>\n' + fence + '\n后'), [
			{ text: '前' }, { language: 'js', code: '<script>x()</script>' }, { text: '后' }
		]);
	});
});
