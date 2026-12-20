// 在 xeno 根目录用 Node 24 运行 node sdd/one-day/lab.mjs，可选 --ui。
// 复用业务测试夹具。除下方的本地剧本外，图、工具、HTTP、SSE 和读写都走项目实现。
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { partition } from '../../app/ai/store/internal/files.ts';

const demo = resolve(import.meta.dirname, '../../../elpis-demo');
const withPage = process.argv.includes('--ui');
process.chdir(demo);
process.env._ENV = 'local';
const requireDemo = createRequire(join(demo, 'package.json'));
assert.equal(requireDemo.resolve('xeno'), resolve(import.meta.dirname, '../../index.cjs'),
	'请在 elpis-demo 安装指向同级源码的 file:../xeno 依赖。');
const { application } = await import('../../../elpis-demo/test/helpers/application.mjs');
const { readEvents } = await import('../../../elpis-demo/app/pages/common/ai-stream.js');

function call(name, input, index = 0) {
	return { index, id: 'call-' + index, function: { name, arguments: JSON.stringify(input) } };
}

// 每次 plan 都会进这里。第一轮只提议调用，第二轮才能读到服务返回的名称。
async function* model(messages, { tools, signal }) {
	const last = messages.at(-1);
	const names = tools?.map(tool => tool.function.name) ?? [];
	const supervisor = names.includes('delegate_to_project-assistant');
	if (withPage) await sleep(400, undefined, { signal });
	if (last.role === 'tool') {
		const result = JSON.parse(last.content);
		if (supervisor) {
			yield { delta: messages.slice(-2).map(m => JSON.parse(m.content).output ?? '子任务失败').join(' · ') };
		} else {
			yield { delta: result.error ?? result.hits?.[0]?.docId ?? result.name ?? '没有结果' };
		}
	} else if (supervisor) {
		yield { toolCalls: [
			call('delegate_to_project-assistant', { task: '查询 jd 项目' }),
			call('delegate_to_knowledge-assistant', { task: 'XC-2048' }, 1)
		] };
	} else if (last.content === '追问') {
		yield { delta: messages.at(-2)?.role === 'assistant' ? messages.at(-2).content : '没有上文' };
	} else if (last.content === 'XC-2048') {
		yield { toolCalls: [call('retrieve', { query: last.content })] };
	} else if (last.content === '慢一点') {
		await sleep(10000, undefined, { signal });
		yield { delta: '等待结束' };
	} else {
		const args = last.content === '错参' ? { projKey: 123 } : { projKey: 'jd' };
		yield { toolCalls: [call('project-query', args)] };
	}
}

test('从项目配置到 Agent 回放', async t => {
	if (withPage) {
		const tpl = await readFile('app/public/dist/entry.dashboard.tpl', 'utf8').catch(() => '');
		assert.ok(tpl.includes('9002/@vite/client'), '先在 elpis-demo 启动 npm run build:dev');
		await fetch('http://127.0.0.1:9002/@vite/client', { signal: AbortSignal.timeout(3000) });
	}
	const { app, login, fixture, origin } = await application(t);
	await app.ai.ready;
	await app.database?.destroy();
	app.database = undefined;
	fixture.stream = model;
	const reader = await login('reader');
	const admin = await login('operator');
	const json = async (request, path, body) => (await request(path, body)).json();
	const project = (await json(reader, '/api/project?proj_key=jd')).data;
	assert.equal(project.name, '京东');
	console.log('\n① 菜单来自项目配置', project.modelKey, project.key, project.menu.map(m => m.key));
	const { data: index } = await json(admin, '/api/ai/rag/ingest', {});
	assert.ok(index.chunks > 0);
	console.log('② 本地语料已建索引', index);

	if (withPage) {
		console.log('\n用独立隐私窗口打开', origin + '/view/auth/login');
		console.log('仅限本机测试。输入 reader 和 fixture，进入 Agent 实验室。');
		console.log('试试 查询 jd 项目、追问、错参、XC-2048、慢一点。切到实验室总管可看委派。');
		console.log('按 Ctrl+C 关闭并清理临时数据。');
		await once(process, 'SIGINT');
		return;
	}

	const agent = 'project-assistant';
	const route = '/api/ai/agent/run';
	async function run(input, threadId, name = agent) {
		console.log('\n→', name, input);
		const response = await reader(route + '/stream', { agent: name, input, threadId });
		let result;
		const events = [];
		await readEvents(response, { onEvent(event, data) {
			if (event === 'error') throw new Error(data.message);
			if (event === 'step') {
				const level = data.meta?.depth ? '    子任务 ' : '  ';
				console.log(level, data.agent, data.round, data.type, data.name, data.status ?? '');
				events.push(data.type);
			} else if (event === 'delta') {
				console.log('  delta', data.text);
				events.push(event);
			} else if (event === 'done') {
				result = data.data;
				console.log('  done', result.output);
				events.push(event);
			}
		} });
		const trace = (await json(reader, '/api/ai/trace/' + result.runId)).data;
		assert.deepEqual(trace.steps, result.steps);
		console.log('  Trace', trace.status, 'runId', trace.runId, 'threadId', trace.threadId);
		return { trace, events };
	}

	const first = await run('查询 jd 项目');
	assert.deepEqual(first.events, ['plan', 'skill', 'observe', 'plan', 'delta', 'final', 'done']);
	assert.equal(first.trace.output, project.name);
	const { threadId, runId } = first.trace;
	const follow = await run('追问', threadId);
	assert.notEqual(follow.trace.runId, runId);
	assert.equal(follow.trace.output, first.trace.output);
	const blocked = await run('删除所有数据库', threadId);
	assert.deepEqual(blocked.events, ['guardrail', 'done']);
	assert.equal(blocked.trace.status, 'blocked');
	const memory = join(app.config.ai.store.memory.path, partition('reader', agent), threadId + '.json');
	const saved = JSON.parse(await readFile(memory, 'utf8'));
	assert.equal(saved.messages.length, 4);
	console.log('\n③ 同一会话三次运行，磁盘只保存两组问答', saved.messages);
	const denied = await json(admin, '/api/ai/trace/' + runId);
	assert.equal(denied.code, 40403);
	const badRequest = await json(reader, route + '/stream', { agent, input: '查询', threadId: 'bad.id' });
	assert.equal(badRequest.code, 442);
	console.log('④ 换用户读 Trace', denied.code, '非法 threadId 开流前返回 JSON', badRequest.code);
	const invalid = await run('错参');
	assert.equal(invalid.trace.steps[1].status, 'error');
	assert.equal(invalid.trace.status, 'completed');
	const parent = await run('查项目和规范', undefined, 'lab-supervisor');
	const calls = parent.trace.steps.filter(step => step.type === 'delegate');
	assert.equal(calls.length, 2);
	assert.match(parent.trace.output, /京东.*project-config-guide\.md/);
	for (const step of calls) {
		const child = (await json(reader, '/api/ai/trace/' + step.meta.subRunId)).data;
		assert.equal(child.parentRunId, parent.trace.runId);
		console.log('⑤ 父子关联', step.name, child.runId, '→', child.parentRunId);
	}
});
