const assert = require('node:assert/strict');
const { OpenAiCompatibleProvider } = require('../../app/ai/llm/providers/openai-compatible.ts');

const config = { baseURL: 'https://example.invalid/v1/', apiKey: 'fake-secret', model: 'actual' };
const messages = [{ role: 'user', content: '你好' }];

describe('兼容协议模型提供方', () => {
	const originalFetch = global.fetch;
	afterEach(() => { global.fetch = originalFetch; });

	it('发送实际模型名和工具列表，转换 tokens 统计', async () => {
		const tools = [{ type: 'function', function: { name: 'read', description: 'read', parameters: {} } }];
		const message = { role: 'assistant', content: '收到' };
		global.fetch = async (url, request) => {
			assert.equal(url, 'https://example.invalid/v1/chat/completions');
			assert.equal(request.headers.Authorization, 'Bearer fake-secret');
			assert.equal(request.method, 'POST');
			assert.deepEqual(JSON.parse(request.body), { model: 'actual', messages, tools, stream: false });
			return Response.json({
				choices: [{ message, finish_reason: 'stop' }],
				usage: { prompt_tokens: 12, completion_tokens: 2 }
			});
		};
		const result = await new OpenAiCompatibleProvider(config).chat(messages, { model: 'alias', tools });
		assert.deepEqual(result, { message, finishReason: 'stop', usage: { promptTokens: 12, completionTokens: 2 } });
	});

	it('逐字节拆分 SSE，正确解码中文并按 index 合并交错的函数参数', async () => {
		const frame = (delta, reason = null) => 'data: ' + JSON.stringify({ choices: [{ delta, finish_reason: reason }] });
		const text = [
			': ping', frame({ role: 'assistant' }), frame({ content: '你好' }),
			frame({ tool_calls: [
				{ index: 1, id: 'second', function: { name: 'two', arguments: '{"n":' } },
				{ index: 0, id: 'first', function: { name: 'one', arguments: '{"x":' } }
			] }),
			frame({ tool_calls: [
				{ index: 0, function: { arguments: '1}' } },
				{ index: 1, function: { arguments: '2}' } }
			] }),
			frame({}, 'tool_calls'), 'data: {"choices":[]}', 'data: [DONE]'
		].join('\r\n\r\n');
		global.fetch = async (url, request) => {
			assert.equal(JSON.parse(request.body).stream, true);
			return new Response(new ReadableStream({
				start(controller) {
					for (const byte of Buffer.from(text)) controller.enqueue(Uint8Array.of(byte));
					controller.close();
				}
			}));
		};
		const chunks = await Array.fromAsync(new OpenAiCompatibleProvider(config).stream(messages));
		assert.deepEqual(chunks, [{ delta: '你好' }, {
			finishReason: 'tool_calls',
			toolCalls: [
				{ index: 0, type: 'function', id: 'first', function: { name: 'one', arguments: '{"x":1}' } },
				{ index: 1, type: 'function', id: 'second', function: { name: 'two', arguments: '{"n":2}' } }
			]
		}]);
	});

	it('拒绝截断的流和上游错误，不回显服务端正文', async () => {
		const provider = new OpenAiCompatibleProvider(config);
		global.fetch = async () => new Response('data: {"choices":[]}\n\n');
		await assert.rejects(Array.fromAsync(provider.stream(messages)), /提前结束/);
		global.fetch = async () => new Response('fake-secret', { status: 429 });
		await assert.rejects(provider.chat(messages), { message: '模型服务请求失败，HTTP 429' });
	});

	it('超时与调用方取消都能中断请求', async () => {
		global.fetch = (url, { signal }) => new Promise((resolve, reject) => {
			signal.addEventListener('abort', () => reject(signal.reason), { once: true });
		});
		const controller = new AbortController();
		const pending = new OpenAiCompatibleProvider(config).chat(messages, { signal: controller.signal });
		controller.abort();
		await assert.rejects(pending, { name: 'AbortError' });
		await assert.rejects(new OpenAiCompatibleProvider({ ...config, timeoutMs: 10 }).chat(messages), { name: 'TimeoutError' });
	});
});
