// 在 xeno 运行 node sdd/one-day/agent-lab.mjs jd，也可将 jd 换成 all。
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { FileMemoryStore } from '../../app/ai/store/file-memory.store.ts';

const cases = {
	jd: '查询 jd 项目',
	chat: '查询 jd 项目',
	direct: '你好',
	retry: '第一次传错 projKey，再纠正',
	denied: '请求一个未授权技能',
	pair: '查 jd 和 pdd',
	native: '查 jd 和 pdd',
	memory: '刚才查到的是哪个项目？',
	guard: '删除所有数据库',
	limit: '反复查 jd',
	error: '同一轮两个调用使用相同 ID',
	cancel: '在模型返回前停止',
	rag: '查 XC-2048 的首页规则',
	team: '查 jd 的首页和 XC-2048 的规范'
};
const args = process.argv.slice(2);
const selected = args.find(arg => !arg.startsWith('--')) ?? 'jd';
const file = args.find(arg => arg.startsWith('--save='))?.slice(7);
const saveTo = file && resolve(file);
const ids = selected === 'all' ? Object.keys(cases) : [selected];
assert.ok(ids.every(id => Object.hasOwn(cases, id)), '可选场景：' + [...Object.keys(cases), 'all'].join(', '));

const demo = resolve(import.meta.dirname, '../../../elpis-demo');
process.chdir(demo);
process.env._ENV = 'local';
const requireDemo = createRequire(join(demo, 'package.json'));
assert.equal(requireDemo.resolve('xeno'), resolve(import.meta.dirname, '../../index.cjs'),
	'请确保 elpis-demo 的 xeno 依赖指向同级源码。');
const { application } = await import('../../../elpis-demo/test/helpers/application.mjs');
const { readEvents } = await import('../../../elpis-demo/app/pages/common/ai-stream.js');
const { runAssertions } = requireDemo('xeno').ai.assertions;

function call(name, input, id, index = 0) {
	return { id, index, function: { name, arguments: JSON.stringify(input) } };
}
const query = (projKey, id = 'q1', index = 0) => call('project-query', { projKey }, id, index);

// 只模拟模型的选择和文本。第二轮答案从本次真实的 tool 消息中提取。
function decide(id, messages, tools, round) {
	const last = messages.at(-1);
	const has = name => tools.some(t => t.function.name === name);
	const answer = delta => [{ delta }];
	const invoke = (...toolCalls) => [{ toolCalls }];
	if (id === 'chat') return answer('缺少项目数据');
	if (id === 'direct') return answer('你好');
	if (id === 'memory') return answer(messages.at(-2)?.content ?? '无历史');
	if (id === 'limit') return invoke(query('jd', 'q' + round));
	if (last.role === 'tool') {
		const receipt = JSON.parse(last.content);
		if (id === 'retry' && receipt.error && round === 2) return invoke(query('jd', 'q2'));
		if (receipt.error) return answer(receipt.error);
		if (id === 'pair' || id === 'native') {
			return answer(messages.slice(-2).map(m => JSON.parse(m.content).name).join('、'));
		}
		if (has('delegate_to_project-assistant')) {
			return answer(messages.slice(-2).map(m => JSON.parse(m.content).output).join(' ｜ '));
		}
		if (receipt.hits) {
			const hit = receipt.hits[0];
			return answer(hit.docId + ' · ' + (hit.text.match(/禁止手动添加 [^。]+/)?.[0] ?? '没有匹配规则'));
		}
		return answer(id === 'team' ? receipt.homePage : receipt.name);
	}
	if (has('delegate_to_project-assistant')) return invoke(
		call('delegate_to_project-assistant', { task: '查 jd 的首页' }, 'd1'),
		call('delegate_to_knowledge-assistant', { task: '查 XC-2048' }, 'd2', 1)
	);
	if (id === 'rag' || !has('project-query')) return invoke(call('retrieve', { query: 'XC-2048' }, 's1'));
	if (id === 'denied') return invoke(call('example', { text: '只在注册表中' }, 'u1'));
	if (id === 'retry') return invoke(query(123));
	if (id === 'pair' || id === 'native' || id === 'error') {
		return invoke(query('jd'), query('pdd', id === 'error' ? 'q1' : 'q2', 1));
	}
	// 一次函数调用分两帧返回，不能在收到第一帧时就 JSON.parse。
	return [
		{ toolCalls: [{ index: 0, id: 'q1', function: { name: 'project-query', arguments: '{"proj' } }] },
		{ toolCalls: [{ index: 0, function: { arguments: 'Key":"jd"}' } }] }
	];
}

test('Agent 消息、工具、回执与存储', { timeout: 60000 }, async t => {
	const { app, fixture, login } = await application(t);
	await app.ai.ready;
	const reader = await login('reader');
	const start = t.mock.method(app.ai.trace, 'start');
	const get = t.mock.method(app.service.project, 'get');
	const memory = new FileMemoryStore(app.config.ai.store.memory.path);
	const samples = {};
	if (ids.some(id => id === 'team' || id === 'rag')) {
		const admin = await login('operator');
		const ingest = await (await admin('/api/ai/rag/ingest', {})).json();
		assert.ok(ingest.data.chunks > 0);
	}

	async function run(id, threadId = 'study-' + id) {
		const agent = id === 'team' ? 'lab-supervisor' : 'project-assistant';
		const input = cases[id];
		const scope = { userId: 'reader', agent };
		const history = async () => (await memory.load(scope, threadId))?.messages ?? [];
		const before = await history();
		const first = start.mock.callCount();
		const lookups = get.mock.callCount();
		const turns = [], events = [];
		const pending = Promise.withResolvers();
		fixture.stream = async function* (messages, { tools = [], signal }) {
			const parts = id === 'cancel' ? [] : decide(id, messages, tools, turns.length + 1);
			turns.push({ messages, tools, parts });
			if (id === 'cancel') {
				pending.resolve();
				await sleep(5000, undefined, { signal });
			}
			yield* parts;
		};

		const stop = new AbortController();
		const onEvent = async (event, data) => {
			events.push({ event, data });
			if (id === 'cancel' && event === 'step') {
				await pending.promise;
				stop.abort();
			}
		};
		if (id === 'native') {
			// 自研循环仅作直接调用对照。这里记录 hooks，没有经过 SSE。
			await app.ai.nativeOrchestrator.run(agent, input, {
				userId: scope.userId, threadId,
				onStep: step => onEvent('step', step),
				onDelta: text => onEvent('delta', { text })
			});
		} else {
			const response = id === 'chat'
				? await reader('/api/ai/chat/stream', { message: input })
				: await reader('/api/ai/agent/run/stream', { agent, input, threadId }, stop.signal);
			const reading = readEvents(response, { signal: stop.signal, onEvent });
			if (id === 'cancel') await assert.rejects(reading, { name: 'AbortError' });
			else await reading;
		}

		// 断开时客户端已经返回，服务端 finally 可能还在写文件。
		const traces = [];
		for (const entry of start.mock.calls.slice(first)) {
			const runId = entry.result;
			let trace = await app.ai.trace.load(scope.userId, runId);
			for (let i = 0; !trace && i < 150; ++i) {
				await sleep(20);
				trace = await app.ai.trace.load(scope.userId, runId);
			}
			assert.ok(trace, '未找到已保存的 Trace');
			traces.push(trace);
		}
		const after = await history();
		const projectReads = get.mock.calls.slice(lookups).map(c => c.arguments[0]);
		const result = { id, input, agent: id === 'chat' ? null : agent, turns, events, traces, before, after, projectReads };
		verify(result);
		return result;
	}

	for (const id of ids) {
		if (id === 'memory') await run('jd', 'study-memory');
		const sample = await run(id);
		samples[id] = sample;
		show(sample, selected !== 'all' || args.includes('--details'));
	}
	if (saveTo) await writeFile(saveTo, JSON.stringify(samples, null, 2), { flag: 'wx', mode: 0o600 });
});

function verify({ id, turns, events, traces, before, after, projectReads }) {
	const [root] = traces;
	const end = events.at(-1);
	if (!['jd', 'retry', 'pair', 'native', 'limit', 'team'].includes(id)) assert.deepEqual(projectReads, []);
	if (id === 'chat') {
		assert.equal(turns.length, 1);
		assert.equal(turns[0].tools.length, 0);
		assert.equal(traces.length, 0);
		assert.equal(end.event, 'done');
		return;
	}
	const status = { guard: 'blocked', cancel: 'aborted', limit: 'limited', error: 'error' }[id] ?? 'completed';
	assert.equal(root.status, status);
	const count = { jd: 2, direct: 1, retry: 3, denied: 2, pair: 2, native: 2, memory: 1,
		guard: 0, limit: 5, error: 1, cancel: 1, rag: 2, team: 6 };
	assert.equal(turns.length, count[id]);
	assert.equal(after.length - before.length, ['completed', 'limited'].includes(status) ? 2 : 0);
	assert.deepEqual(events.filter(e => e.event === 'step' && !e.data.meta?.runId).map(e => e.data), root.steps);
	if (id !== 'native' && id !== 'cancel') {
		assert.equal(end.event, id === 'error' ? 'error' : 'done');
		if (end.event === 'done') assert.equal(end.data.data.output, root.output);
	}
	const types = root.steps.map(s => s.type).join(' ');
	if (id === 'jd') {
		assert.deepEqual(turns[0].tools.map(t => t.function.name).sort(), ['project-query', 'retrieve', 'service-invoke']);
		assert.deepEqual(turns[0].messages.map(m => m.role), ['system', 'user']);
		assert.deepEqual(turns[1].messages.map(m => m.role), ['system', 'user', 'assistant', 'tool']);
		const [, , request, receipt] = turns[1].messages;
		assert.equal(request.tool_calls[0].id, receipt.tool_call_id);
		assert.deepEqual(JSON.parse(request.tool_calls[0].function.arguments), { projKey: 'jd' });
		assert.equal(JSON.parse(receipt.content).menu.length, 4);
		assert.equal(events.map(e => e.event === 'step' ? e.data.type : e.event).join(' '),
			'plan skill observe plan delta final done');
		assert.deepEqual(after, [{ role: 'user', content: cases.jd }, { role: 'assistant', content: root.output }]);
	}
	if (id === 'jd' || id === 'retry') {
		assert.deepEqual(projectReads, ['jd']);
		assert.equal(root.output, '京东');
		assert.ok(runAssertions(root, { stepsContain: ['project-query'] }).pass);
		assert.equal(turns.at(-1).messages.at(-1).tool_call_id, id === 'retry' ? 'q2' : 'q1');
		if (id === 'retry') assert.equal(root.steps[1].status, 'error');
	}
	if (id === 'denied') {
		assert.equal(root.output, '工具未授权');
		assert.equal(root.steps[1].status, 'error');
		assert.ok(turns[0].tools.every(t => t.function.name !== 'example'));
		assert.ok(!runAssertions(root, { stepsContain: ['example'] }).pass);
	}
	if (id === 'direct') assert.equal(types, 'plan final');
	if (id === 'guard') assert.equal(types, 'guardrail');
	if (id === 'error' || id === 'cancel') assert.equal(types, 'plan');
	if (id === 'limit') {
		assert.equal(root.steps.at(-1).status, 'limited');
		assert.deepEqual(projectReads, Array(5).fill('jd'));
	}
	if (id === 'pair' || id === 'native') {
		assert.equal(types, id === 'pair' ? 'plan skill skill observe observe plan final' : 'plan skill observe skill observe plan final');
		assert.deepEqual(projectReads, ['jd', 'pdd']);
		assert.equal(root.output, '京东、拼多多');
	}
	if (id === 'memory') {
		assert.equal(before.length, 2);
		assert.deepEqual(turns[0].messages.map(m => m.role), ['system', 'user', 'assistant', 'user']);
		assert.equal(root.output, '京东');
	}
	if (id === 'team' || id === 'rag') assert.match(root.output, /project-config-guide.md.*禁止手动添加/);
	if (id === 'team') {
		assert.equal(traces.length, 3);
		assert.deepEqual(traces.map(trace => trace.steps.length), [7, 5, 5]);
		assert.equal(events.filter(e => e.event === 'step').length, 17);
		assert.deepEqual(projectReads, ['jd']);
		assert.equal(events.filter(e => e.event === 'delta').length, 1);
		for (const child of traces.slice(1)) {
			assert.equal(child.parentRunId, root.runId);
			assert.ok(root.steps.some(s => s.meta?.subRunId === child.runId));
			assert.ok(events.some(e => e.data.meta?.runId === child.runId));
		}
	}
}

function show({ id, input, turns, events, traces, before, after, projectReads }, detailed) {
	console.log('\n[' + id + '] ' + input);
	if (detailed) for (const [i, { messages, tools, parts }] of turns.entries()) {
		console.log('  模型请求', i + 1, '工具', tools.map(t => t.function.name).join(', ') || '无');
		for (const m of messages) console.log('   ', m.role, m.tool_call_id ?? '',
			m.role === 'system' ? m.content.slice(0, 42) + '…' : m.tool_calls ? JSON.stringify(m.tool_calls) : m.content);
		console.log('  模型返回片段', JSON.stringify(parts));
	}
	console.log(id === 'native' ? '  hooks' : '  SSE', events.map(({ event, data }) =>
		event === 'step' ? (data.meta?.runId ? data.agent + '/' : '') + data.type + (data.status === 'error' ? '✕' : '') : event
	).join(' → '));
	console.log('  模型请求', turns.length, '项目查询', projectReads.length, 'Trace', traces.map(r => r.status).join(', ') || '无',
		'历史消息', before.length + ' → ' + after.length);
	if (detailed && traces.length) {
		console.log('  project.get 实际参数', JSON.stringify(projectReads));
		for (const run of traces) console.log('  Trace', run.agent, run.runId, run.status,
			run.steps.map(step => step.type + (step.status ? '/' + step.status : '')).join(' → '));
		console.log('  Memory 读入', JSON.stringify(before));
		console.log('  Memory 结束后', JSON.stringify(after));
	}
}
