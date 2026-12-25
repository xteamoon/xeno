const assert = require('node:assert/strict');
const { AIMessageChunk } = require('@langchain/core/messages');
const { collectMessage } = require('../../app/ai/lc-lg-runtime/langchain/collect-message.ts');

const text = value => new AIMessageChunk(value);
const block = (index, value) => new AIMessageChunk({ content: [{ type: 'text', index, text: value }] });
const part = (index, id, name, args, content = '') => new AIMessageChunk({
	content, tool_call_chunks: [{ type: 'tool_call_chunk', index, id, name, args }]
});
const stream = async function* (chunks) { yield* chunks; };

// 旧版每块合并完整消息。把 SDK 的结果作为分片解析顺序及文本的独立参照。
function reference(chunks) {
	const all = chunks.reduce((left, right) => left.concat(right));
	const tools = [...all.tool_calls, ...all.invalid_tool_calls].map(call => ({
		type: 'function', id: call.id,
		function: { name: call.name, arguments: typeof call.args === 'string' ? call.args : JSON.stringify(call.args) }
	}));
	return tools.length ? { role: 'assistant', content: all.text || null, tool_calls: tools }
		: { role: 'assistant', content: all.text };
}

describe('LangChain 消息流的收集', () => {
	it('中文、换行、代理对和元数据空块保持原序，纯字符串流不合并 SDK 对象', async () => {
		const chunks = ['中', '', '文', '\n', '\uD83D', '\uDE03'].map(text);
		chunks.push(new AIMessageChunk({ content: '', response_metadata: { finish_reason: 'stop' } }));
		const expected = reference(chunks);
		for (const chunk of chunks) chunk.concat = () => assert.fail('纯文本不应 concat');
		const deltas = [];
		const result = await collectMessage(stream(chunks), { onDelta: delta => deltas.push(delta) });
		assert.deepEqual(deltas, ['中', '文', '\n', '\uD83D', '\uDE03']);
		assert.equal(deltas.join(''), '中文\n😃');
		assert.deepEqual(result, expected);
		assert.deepEqual(await collectMessage(stream([text('')]), {}), { role: 'assistant', content: '' });
		await assert.rejects(collectMessage(stream([]), {}), /模型未返回消息/);
	});

	it('两路工具参数与文字交错，保持 SDK 解析结果、工具顺序和完整文本', async () => {
		const chunks = [
			text('先'), part(0, 'a', 'lookup', '{"city":"', '查'), text('询'),
			part(1, 'b', 'sum', '{"values":['), part(0, undefined, undefined, '北京"}'),
			text('，'), part(1, undefined, undefined, '2,3]}', '再'), text('回答')
		];
		const deltas = [];
		const result = await collectMessage(stream(chunks), { onDelta: value => deltas.push(value) });
		assert.deepEqual(result, reference(chunks));
		assert.equal(result.content, '先查询，再回答');
		assert.equal(result.content, deltas.join(''));
		assert.deepEqual(result.tool_calls.map(c => [c.id, c.function.name, JSON.parse(c.function.arguments)]), [
			['a', 'lookup', { city: '北京' }], ['b', 'sum', { values: [2, 3] }]
		]);
	});

	it('保留无效参数给执行器处理，工具独占消息为 null，缺 ID、缺名称和重复 ID 失败', async () => {
		const invalid = [text(''), part(0, 'bad', 'tool', '!'), text('')];
		const result = await collectMessage(stream(invalid), {});
		assert.deepEqual(result, reference(invalid));
		assert.equal(result.content, null);
		assert.equal(result.tool_calls[0].function.arguments, '!');
		const complete = [new AIMessageChunk({ content: '', tool_calls: [{ name: 'echo', id: 'x', args: { ok: true } }] })];
		assert.deepEqual(await collectMessage(stream(complete), {}), reference(complete));
		for (const chunks of [
			[part(0, undefined, 'tool', '{}')], [part(0, 'a', undefined, '{}')],
			[part(0, 'same', 'tool', '{}'), text('a'), part(1, 'same', 'other', '{}')]
		]) await assert.rejects(collectMessage(stream(chunks), {}), /缺少名称或唯一 ID/);
	});

	it('结构化内容按块编号合并，增量按到达顺序，字符串前缀里的工具调用仍保留', async () => {
		const chunks = [
			text('答'), part(0, 'a', 'ask', '{"k":'), block(1, '一'), block(2, '二'), block(1, '三'),
			part(0, undefined, undefined, '3}'), text('。')
		];
		const deltas = [];
		const actual = await collectMessage(stream(chunks), { onDelta: value => deltas.push(value) });
		assert.equal(deltas.join(''), '答一二三。');
		assert.equal(actual.content, '答一三二。');
		assert.deepEqual(actual, reference(chunks));
	});

	it('固定种子打散文本、内容块和多路工具，与 SDK 全量合并对照', async () => {
		let seed = 11361;
		const pick = n => {
			seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
			return Math.floor(seed / 2 ** 32 * n);
		};
		for (let i = 0; i < 128; i++) {
			const tools = Array.from({ length: pick(4) }, (_, j) => [
				part(j, 'call' + j, 'ask' + j, '{"x":'),
				part(j, undefined, undefined, '"中文'), part(j, undefined, undefined, '"}')
			]);
			const chunks = [];
			for (let n = 0; n < 15; n++) {
				const pending = tools.filter(call => call.length);
				if (pending.length && pick(2)) chunks.push(pending[pick(pending.length)].shift());
				else if (i % 2 && pick(2)) chunks.push(block(pick(3), '块' + n));
				else chunks.push(text(pick(3) ? '文' : ''));
			}
			chunks.push(...tools.flat());
			assert.deepEqual(await collectMessage(stream(chunks), {}), reference(chunks));
		}
	});

	it('首块即时可见，回调未放行时不拉取下一块', async () => {
		const first = Promise.withResolvers(), gate = Promise.withResolvers();
		let read = 0;
		async function* source() {
			read++;
			yield text('甲');
			read++;
			yield text('乙');
		}
		const output = collectMessage(source(), { async onDelta(value) {
			first.resolve(value);
			await gate.promise;
		} });
		assert.equal(await first.promise, '甲');
		assert.equal(read, 1);
		gate.resolve();
		assert.equal((await output).content, '甲乙');
		assert.equal(read, 2);
	});

	it('预先取消、回调内取消或写出错误立即停止拉取并释放迭代器', async () => {
		for (const action of ['before', 'cancel', 'error']) {
			const stop = new AbortController();
			let read = 0, closed = false;
			async function* source() {
				try {
					read++;
					yield text('甲');
					read++;
					yield text('乙');
				} finally { closed = true; }
			}
			if (action === 'before') stop.abort();
			const run = collectMessage(source(), { signal: stop.signal, onDelta() {
				if (action === 'error') throw new Error('写出失败');
				stop.abort();
			} });
			await assert.rejects(run, action === 'error' ? /写出失败/ : { name: 'AbortError' });
			assert.equal(read, action === 'before' ? 0 : 1);
			assert.equal(closed, action !== 'before');
		}
	});
});
