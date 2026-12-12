import { randomUUID } from 'node:crypto';
import type { LlmMessage, LlmProvider, LlmToolCall, LlmToolSpec, RunHooks } from '../../../types/ai.d.ts';
import type { PlanResult } from './runtime.types.ts';

function fallback(content: string): LlmToolCall | undefined {
	try {
		const value = JSON.parse(content);
		if (value?.action !== 'tool' || typeof value.name !== 'string' || !Object.hasOwn(value, 'input')) return;
		return { id: randomUUID(), type: 'function', function: { name: value.name, arguments: JSON.stringify(value.input) } };
	} catch {
		return;
	}
}

export class Planner {
	private readonly llm: LlmProvider;
	constructor(llm: LlmProvider) {
		this.llm = llm;
	}

	async plan(messages: LlmMessage[], tools: LlmToolSpec[], hooks: RunHooks, model?: string): Promise<PlanResult> {
		let content = '';
		const pending = new Map<number, LlmToolCall>();
		const options = { signal: hooks.signal, model, tools: tools.length ? tools : undefined };
		for await (const chunk of this.llm.stream(messages, options)) {
			hooks.signal?.throwIfAborted();
			if (chunk.delta) {
				content += chunk.delta;
				await hooks.onDelta?.(chunk.delta);
			}
			for (const part of chunk.toolCalls ?? []) {
				const call = pending.get(part.index) ?? { id: '', type: 'function', function: { name: '', arguments: '' } };
				call.id ||= part.id ?? '';
				call.function.name ||= part.function?.name ?? '';
				call.function.arguments += part.function?.arguments ?? '';
				pending.set(part.index, call);
			}
		}
		hooks.signal?.throwIfAborted();
		const toolCalls = [...pending].sort(([left], [right]) => left - right).map(([, call]) => call);
		if (!toolCalls.length) {
			const request = fallback(content);
			if (request) toolCalls.push(request);
		}
		const message: LlmMessage = { role: 'assistant', content };
		if (!toolCalls.length) return { action: 'final', message, toolCalls, output: content };
		if (toolCalls.some(call => !call.id || !call.function.name) || new Set(toolCalls.map(call => call.id)).size !== toolCalls.length) {
			throw new Error('模型调用缺少名称或唯一 ID');
		}
		message.content = content || null;
		message.tool_calls = toolCalls;
		return { action: 'tool', message, toolCalls };
	}
}
