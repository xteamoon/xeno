// 在 xeno 运行 node sdd/part6-retrieval/lab.mjs。在安装包验证副本中加 --installed。
import assert from 'node:assert/strict';
import test from 'node:test';
import { openLab } from '../one-day/lab-runtime.mjs';

const { application, readEvents, storeModule } = await openLab();
const { FileVectorStore } = storeModule('file-vector.store');
const { TopK } = storeModule('internal/top-k');

test('客户端关闭 SSE，停止检索，不保存半轮历史，下一问可读到最后一条证据', { timeout: 15000 }, async t => {
	const { app, login, fixture } = await application(t);
	await app.ai.ready;
	const reader = await login('reader');
	const agent = 'project-assistant', threadId = 'retrieve-stop';
	const scope = { agent, userId: 'reader' };
	const request = { agent, threadId, input: '查 XC-2048' };
	const count = 32768;
	// 直接造好临时语料。只有最后一条和问题方向相同，重试必须完整扫描才能找到它。
	const writer = new FileVectorStore(app.config.ai.store.vector.path);
	await writer.replaceAll(Array.from({ length: count }, (_, i) => ({
		id: String(i), docId: '实验.md', text: '片段 ' + i, embedding: i === count - 1 ? [1, 0, 0] : [0, 1, 0]
	})));
	const expected = '片段 ' + (count - 1);
	assert.equal((await app.ai.rag.retrieve('XC-2048'))[0].text, expected);
	const planned = Promise.withResolvers();
	let turns = 0;
	fixture.stream = async function* (messages) {
		turns++;
		await planned.promise;
		const last = messages.at(-1);
		if (last.role === 'tool') {
			const { hits } = JSON.parse(last.content);
			yield { delta: hits[0].text };
			return;
		}
		yield { toolCalls: [{ index: 0, id: 'lookup', function: { name: 'retrieve', arguments: '{"query":"XC-2048"}' } }] };
	};

	const stop = new AbortController();
	const start = t.mock.method(app.ai.trace, 'start');
	const run = t.mock.method(app.ai.orchestrator, 'run');
	const query = t.mock.method(FileVectorStore.prototype, 'query');
	const offer = TopK.prototype.offer;
	let scanned = 0;
	const counter = t.mock.method(TopK.prototype, 'offer', function (index, score) {
		// 这里只碰客户端 fetch 的控制器，服务端须通过响应连接的 close 自行感知。
		if (++scanned === 1) stop.abort();
		return offer.call(this, index, score);
	});
	const response = await reader('/api/ai/agent/run/stream', request, stop.signal);
	const events = [];
	await assert.rejects(readEvents(response, { signal: stop.signal, onEvent(event, data) {
		events.push(event);
		if (event === 'step' && data.type === 'plan') planned.resolve();
	} }), { name: 'AbortError' });
	assert.deepEqual(events, ['step']);
	// 客户端返回时，服务端可能仍在等待网络事件或写入 Trace。等待真实任务收尾。
	assert.equal(query.mock.callCount(), 1);
	await assert.rejects(query.mock.calls[0].result, { name: 'AbortError' });
	assert.equal(query.mock.calls[0].arguments[2].aborted, true);
	await assert.rejects(run.mock.calls[0].result);
	counter.mock.restore();
	assert.ok(scanned > 0 && scanned < count, '检索未在扫描中途退出');
	assert.equal(turns, 1);
	const trace = await app.ai.trace.load(scope.userId, start.mock.calls[0].result);
	assert.equal(trace.status, 'aborted');
	assert.deepEqual(trace.steps.map(step => step.type), ['plan']);
	assert.deepEqual((await app.ai.threads.list(scope)).items, []);
	console.log('① 客户端收到 plan，关闭 SSE。已打分', scanned, '/', count, '条，Trace 为 aborted，记忆为空');

	const retry = await (await reader('/api/ai/agent/run', request)).json();
	assert.equal(retry.success, true);
	assert.equal(retry.data.output, expected);
	assert.equal(turns, 3);
	const saved = await app.ai.threads.get(scope, threadId);
	assert.deepEqual(saved.messages.map(m => m.content), [request.input, expected]);
	console.log('② 同一会话重新发问，命中', expected, '，只保存本次问答');
});
