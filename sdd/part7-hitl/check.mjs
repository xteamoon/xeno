// 在 xeno 根目录用 Node 24 运行 node --test sdd/part7-hitl/check.mjs，已安装 tgz 副本加 --installed。
// 需先在同级 elpis-demo 构建静态资源（npm run build:prod 或 npm run build:dev）。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { openLab } from '../one-day/lab-runtime.mjs';

const { application, readEvents } = await openLab();
const dir = process.cwd();
const requireDemo = createRequire(join(dir, 'package.json'));
const { agent, menu, tool } = await import(join(dir, 'test/helpers/review.mjs'));
const { chromium } = requireDemo('playwright-core');

async function session(t) {
	const env = await application(t);
	const browser = await chromium.launch(process.env.CHROME_PATH
		? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
	t.after(() => browser.close());
	const context = await browser.newContext({ viewport: { width: 1280, height: 930 } });
	const reader = await env.login('reader');
	const signed = await reader('/api/auth/login', { username: 'reader', password: 'test-only' });
	const cookie = signed.headers.get('set-cookie').split(';')[0];
	const eq = cookie.indexOf('=');
	await context.addCookies([{ name: cookie.slice(0, eq), value: cookie.slice(eq + 1), url: env.origin }]);
	async function open(path = menu) {
		const page = await context.newPage();
		page.setDefaultTimeout(8000);
		await page.goto(env.origin + path);
		await page.getByLabel('输入问题').waitFor();
		return page;
	}
	return { ...env, open, reader };
}

async function send(page, input) {
	const field = page.getByLabel('输入问题');
	await field.fill(input);
	await field.press('Enter');
}

test('双窗口不同 runId 只显示对应原问题与待办，旧审批点击不能执行新待办', async t => {
	const { open, fixture, reader, app } = await session(t);
	let executed = 0;
	const catalog = app.ai.skills.get('project-catalog');
	const originExec = catalog.execute.bind(catalog);
	t.mock.method(catalog, 'execute', async (input, ctx) => {
		executed++;
		return originExec(input, ctx);
	});
	fixture.stream = async function* (messages) {
		const last = messages.at(-1);
		if (last.role === 'tool') {
			yield { delta: '已整理 ' + JSON.parse(last.content).projects.length + ' 个项目' };
			return;
		}
		if (last.content === '首次') yield { delta: '已建立对话' };
		else if (last.content === '只查电商项目') yield { toolCalls: [tool('project-catalog', { scope: '电商项目' })] };
		else yield { toolCalls: [tool('project-catalog', { scope: '全部项目' })] };
	};

	const a = await open();
	await send(a, '首次');
	await a.getByText('已完成', { exact: true }).waitFor();

	const b = await open();
	await b.getByRole('button', { name: '最近会话' }).click();
	await b.locator('button.select').filter({ hasText: '首次' }).click();
	await b.getByRole('region', { name: '已恢复的会话记忆' }).waitFor();

	// 窗口 A 发起首个待办，窗口 B 发送新提问冲突后应恢复 A 的原问题。
	await send(a, '查全部项目');
	await a.getByRole('button', { name: '批准执行' }).waitFor();
	const threadId = await a.evaluate(() => sessionStorage.getItem('xeno-agent-pending:review-assistant'));
	const firstPending = (await (await reader('/api/ai/agent/pending', { threadId, agent })).json()).data;
	assert.equal(firstPending.input, '查全部项目');

	await send(b, '只查电商项目');
	await b.locator('article').last().getByRole('status').filter({ hasNotText: '进行中' }).waitFor();
	const cardB = b.locator('article').filter({ has: b.getByRole('button', { name: '批准执行' }) });
	assert.equal(await cardB.locator('.question').innerText(), firstPending.input);

	// 窗口 A 批准旧待办并立即发起新待办（新 runId）；窗口 B 此时仍停在旧待办。
	await a.getByRole('button', { name: '批准执行' }).click();
	await a.locator('article').last().getByText('已完成', { exact: true }).waitFor();
	assert.equal(executed, 1);

	await send(a, '只查电商项目');
	await a.locator('article').last().getByRole('button', { name: '批准执行' }).waitFor();
	const secondPending = (await (await reader('/api/ai/agent/pending', { threadId, agent })).json()).data;
	assert.equal(secondPending.input, '只查电商项目');
	assert.notEqual(secondPending.runId, firstPending.runId);
	assert.notEqual(secondPending.pending.requestId, firstPending.pending.requestId);

	// 窗口 B 点击旧待办按钮不能触发新待办，并切换到新待办的原问题。
	await cardB.getByRole('button', { name: '批准执行' }).click();
	await cardB.getByRole('alert').filter({ hasText: '已切换到新的待办' }).waitFor();
	assert.equal(executed, 1, '旧窗口点击旧待办不得执行新待办');
	assert.equal(await cardB.locator('.question').innerText(), secondPending.input);
});

test('跨分片凭据不泄露且普通中文单块不拆分多余 delta', async t => {
	const { fixture, login } = await application(t);
	const reader = await login('reader');
	fixture.stream = async function* (messages) {
		if (messages.at(-1).content === '短句') {
			yield { delta: '答B' };
			return;
		}
		for (const part of ['前文 token=', 'demo-placeholder; ', 'Bearer ', 'secret-val, ', 'sk-', 'abcdef1234。']) {
			yield { delta: part };
		}
	};

	const shortEvents = [];
	const shortRes = await reader('/api/ai/agent/run/stream', { agent, input: '短句' });
	await readEvents(shortRes, { onEvent(event) { shortEvents.push(event); } });
	assert.deepEqual(shortEvents, ['step', 'delta', 'step', 'done']);

	let live = '';
	let final;
	let canonical;
	const res = await reader('/api/ai/agent/run/stream', { agent, input: '检查示例', blocks: true });
	await readEvents(res, {
		onEvent(event, data) {
			if (event === 'delta') live += data.text;
			if (event === 'block' && data.type === 'text') canonical = data.text;
			if (event === 'done') final = data.data.output;
		}
	});
	assert.ok(final && canonical);
	for (const text of [live, canonical, final]) {
		assert.doesNotMatch(text, /demo-placeholder|secret-val|abcdef1234/);
	}
});

test('首轮丢失 done 且记忆已提交时，追问留在原线程', async t => {
	const { open, reader, fixture } = await session(t);
	const page = await open();
	const history = [];
	fixture.stream = async function* (messages) {
		history.push(messages.map(m => m.role));
		yield { delta: '正常输出' };
	};
	let first;
	let next;
	await page.route('**/api/ai/agent/run/stream', async route => {
		const body = route.request().postDataJSON();
		if (first) {
			next = body.threadId;
			await route.continue();
			return;
		}
		first = body.threadId;
		const response = await route.fetch();
		await route.fulfill({ response, body: (await response.text()).split('event: done')[0] });
	});
	await send(page, '首次');
	await page.locator('article').last().getByRole('status').filter({ hasNotText: '进行中' }).waitFor();
	const saved = await (await reader('/api/ai/thread/get', { agent, threadId: first })).json();
	assert.equal(saved.data.messages.length, 2);
	await send(page, '继续');
	await page.locator('article').last().getByText('已完成', { exact: true }).waitFor();
	assert.equal(next, first);
	assert.deepEqual(history.at(-1).slice(-3), ['user', 'assistant', 'user']);
});

test('四条 500 汉字检索结果在聊天与只读 Trace 均逐条展示来源，模型仍收到完整回执', async t => {
	const { open, fixture, app } = await session(t);
	const page = await open(menu.replace('review-assistant-chat', 'project-assistant-chat'));
	const hits = Array.from({ length: 4 }, (_, i) => ({
		docId: 'source-' + i + '.md', score: 0.9 - i * 0.1, text: '示'.repeat(500)
	}));
	t.mock.method(app.ai.tools.get('retrieve'), 'execute', async () => ({ hits }));
	let observed;
	fixture.stream = async function* (messages) {
		if (messages.at(-1).role === 'user') yield { toolCalls: [tool('retrieve', { query: '规范' })] };
		else {
			observed = JSON.parse(messages.at(-1).content).hits;
			yield { delta: '根据检索结果给出回答' };
		}
	};
	await send(page, '查规范');
	await page.getByText('已完成', { exact: true }).waitFor();
	assert.equal(observed.length, hits.length);
	assert.equal(observed[0].text.length, 500);
	assert.equal(await page.locator('[data-block=source]').count(), hits.length);
	const runId = (await page.locator('.replay code').textContent())?.trim();
	assert.ok(runId);

	// 核对公开 Trace 摘要体积与只读回放页面来源卡。
	const trace = await app.ai.trace.load('reader', runId);
	const resultBlock = trace.blocks.find(block => block.type === 'tool_result' && block.name === 'retrieve');
	assert.ok(Buffer.byteLength(JSON.stringify(resultBlock.output)) <= 2048);
	assert.equal(resultBlock.output.hits.length, hits.length);

	await page.getByText('去 Trace 回放', { exact: false }).click();
	const replay = page.getByRole('region', { name: '上下文回放' });
	await replay.locator('[data-block=source]').first().waitFor();
	assert.equal(await replay.locator('[data-block=source]').count(), hits.length);
	assert.equal(await replay.locator('[data-interactive]').count(), 0);
});
