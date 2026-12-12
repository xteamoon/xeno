import { ChatOpenAI } from '@langchain/openai';
import { AIMessage, HumanMessage, SystemMessage, ToolMessage, type AIMessageChunk } from '@langchain/core/messages';
import type { LlmMessage, LlmToolCall } from '../../../../types/ai.d.ts';
import type { XenoApp } from '../../../../types/app.ts';
import { resolveLlmConfig, resolveLlmProvider } from '../../llm/internal/load-llm-config.ts';
import { AiError } from '../../errors.ts';
import type { Session } from '../../runtime/run-session.ts';
import { asBoundTool } from './skill-tool.adapter.ts';

function asMessage(message: LlmMessage) {
	const content = message.content ?? '';
	switch (message.role) {
		case 'system': return new SystemMessage(content);
		case 'user': return new HumanMessage(content);
		case 'tool': return new ToolMessage({ content, tool_call_id: message.tool_call_id! });
		case 'assistant': {
			const tool_calls = [];
			const invalid_tool_calls = [];
			for (const { id, function: fn } of message.tool_calls ?? []) {
				try {
					tool_calls.push({ id, name: fn.name, args: JSON.parse(fn.arguments) });
				} catch {
					invalid_tool_calls.push({ id, name: fn.name, args: fn.arguments, error: '参数 JSON 无效' });
				}
			}
			return new AIMessage({ content, tool_calls, invalid_tool_calls });
		}
	}
}

export class LangChainPlanner {
	private readonly app: XenoApp;
	constructor(app: XenoApp) { this.app = app; }

	async plan(messages: LlmMessage[], { agent, tools, hooks }: Session): Promise<LlmMessage> {
		const config = resolveLlmConfig(this.app);
		const alias = agent.model ?? config.default;
		const selected = config.models?.[alias];
		if (selected?.use || selected?.provider !== 'openai-compatible') {
			throw new AiError('LangChain Planner 只支持 openai-compatible 模型');
		}
		resolveLlmProvider(this.app, alias); // 复用 T2 的占位密钥和地址检查。
		const llm = new ChatOpenAI({
			apiKey: selected.apiKey!.trim(), model: selected.model, configuration: { baseURL: selected.baseURL },
			maxRetries: 0, timeout: selected.timeoutMs ?? 60000, streaming: true, streamUsage: false
		});
		const bound = tools.length ? llm.bindTools(tools.map(asBoundTool)) : llm;
		const stream = await bound.stream(messages.map(asMessage), { signal: hooks.signal });
		let response: AIMessageChunk | undefined;
		for await (const chunk of stream) {
			hooks.signal?.throwIfAborted();
			response = response ? response.concat(chunk) : chunk;
			if (chunk.text) await hooks.onDelta?.(chunk.text);
		}
		if (!response) throw new AiError('模型未返回消息');
		const calls: LlmToolCall[] = [];
		for (const call of response.tool_calls ?? []) {
			calls.push({ type: 'function', id: call.id ?? '', function: { name: call.name, arguments: JSON.stringify(call.args) } });
		}
		for (const call of response.invalid_tool_calls ?? []) {
			calls.push({ type: 'function', id: call.id ?? '', function: { name: call.name ?? '', arguments: call.args ?? '' } });
		}
		if (calls.some(call => !call.id || !call.function.name) || new Set(calls.map(call => call.id)).size !== calls.length) {
			throw new AiError('模型调用缺少名称或唯一 ID');
		}
		return calls.length ? { role: 'assistant', content: response.text || null, tool_calls: calls }
			: { role: 'assistant', content: response.text };
	}
}
