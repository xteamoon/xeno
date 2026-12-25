import type { AIMessageChunk } from '@langchain/core/messages';
import type { LlmMessage, LlmToolCall, RunHooks } from '../../../../types/ai.d.ts';
import { AiError } from '../../errors.ts';

function toolCalls(response?: AIMessageChunk): LlmToolCall[] {
	const calls: LlmToolCall[] = [];
	for (const call of response?.tool_calls ?? []) {
		calls.push({ type: 'function', id: call.id ?? '', function: { name: call.name, arguments: JSON.stringify(call.args) } });
	}
	for (const call of response?.invalid_tool_calls ?? []) {
		calls.push({ type: 'function', id: call.id ?? '', function: { name: call.name ?? '', arguments: call.args ?? '' } });
	}
	if (calls.some(call => !call.id || !call.function.name) || new Set(calls.map(call => call.id)).size !== calls.length) {
		throw new AiError('模型调用缺少名称或唯一 ID');
	}
	return calls;
}

/** OpenAI 兼容流的字符串可以直接累加。工具参数和带编号的内容块仍由 SDK 合并。 */
export async function collectMessage(
	stream: AsyncIterable<AIMessageChunk>, hooks: Pick<RunHooks, 'signal' | 'onDelta'>
): Promise<LlmMessage> {
	const { signal } = hooks;
	signal?.throwIfAborted();
	let seen = false;
	let text = '';
	let tools: AIMessageChunk | undefined;
	let blocks: AIMessageChunk | undefined;
	for await (const chunk of stream) {
		signal?.throwIfAborted();
		seen = true;
		const { content } = chunk;
		const delta = typeof content === 'string' ? content : chunk.text;
		if (blocks || typeof content !== 'string') {
			// 后续分片可能修订之前的内容块，不能再按到达顺序计算最终文本。
			blocks = blocks ? blocks.concat(chunk) : chunk;
		} else {
			text += delta;
			if (chunk.tool_call_chunks?.length || chunk.tool_calls?.length || chunk.invalid_tool_calls?.length) {
				tools = tools ? tools.concat(chunk) : chunk;
			}
		}
		if (delta && hooks.onDelta) {
			await hooks.onDelta(delta);
			signal?.throwIfAborted();
		}
	}
	signal?.throwIfAborted();
	if (!seen) throw new AiError('模型未返回消息');
	if (blocks) {
		text += blocks.text;
		tools = tools ? tools.concat(blocks) : blocks;
	}
	const calls = toolCalls(tools);
	return calls.length ? { role: 'assistant', content: text || null, tool_calls: calls }
		: { role: 'assistant', content: text };
}
