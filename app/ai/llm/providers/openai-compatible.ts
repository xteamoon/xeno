import type {
	LlmChatOptions, LlmChatResult, LlmMessage, LlmModelConfig, LlmProvider, LlmStreamChunk, LlmToolCall
} from '../../../../types/ai.d.ts';

interface Completion {
	choices: Array<{ message?: LlmMessage; delta?: { content?: string; tool_calls?: LlmStreamChunk['toolCalls'] }; finish_reason?: string }>;
	usage?: { prompt_tokens: number; completion_tokens: number };
}

export class LlmResponseError extends Error {}

// 每个 data 行是一条兼容协议的 JSON。一个网络块里可以有多行，也可能只有半个汉字。
async function* dataLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
	const reader = body.getReader();
	const decoder = new TextDecoder();
	let pending = '';
	try {
		while (true) {
			const { done, value } = await reader.read();
			pending += decoder.decode(value, { stream: !done });
			const lines = pending.split(/\r?\n/);
			pending = lines.pop() ?? '';
			if (done) lines.push(pending);
			for (const line of lines) {
				if (line.startsWith('data:')) yield line.slice(5).trim();
			}
			if (done) return;
		}
	} finally {
		await reader.cancel().catch(() => {});
		reader.releaseLock();
	}
}

export class OpenAiCompatibleProvider implements LlmProvider {
	private readonly config: LlmModelConfig;

	constructor(config: LlmModelConfig) {
		this.config = config;
	}

	private async request(messages: LlmMessage[], stream: boolean, options: LlmChatOptions): Promise<Response> {
		const { baseURL, model, timeoutMs, apiKey } = this.config;
		const timeout = AbortSignal.timeout(timeoutMs ?? 60000);
		const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
		const response = await fetch(baseURL?.replace(/\/+$/, '') + '/chat/completions', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey?.trim() },
			body: JSON.stringify({ model, messages, tools: options.tools, stream }),
			signal
		});
		if (!response.ok) {
			await response.body?.cancel().catch(() => {});
			throw new LlmResponseError('模型服务请求失败，HTTP ' + response.status);
		}
		return response;
	}

	async chat(messages: LlmMessage[], options: LlmChatOptions = {}): Promise<LlmChatResult> {
		const response = await this.request(messages, false, options);
		const { choices, usage } = await response.json() as Completion;
		const choice = choices?.[0];
		if (!choice?.message || choice.message.role !== 'assistant') throw new LlmResponseError('模型回复格式异常');
		return {
			message: choice.message,
			finishReason: choice.finish_reason,
			usage: usage && { promptTokens: usage.prompt_tokens, completionTokens: usage.completion_tokens }
		};
	}

	async *stream(messages: LlmMessage[], options: LlmChatOptions = {}): AsyncGenerator<LlmStreamChunk> {
		const response = await this.request(messages, true, options);
		if (!response.body) throw new LlmResponseError('模型未返回响应流');
		const calls = new Map<number, LlmToolCall>();
		let finishReason: string | undefined;
		for await (const data of dataLines(response.body)) {
			if (data === '[DONE]') {
				const final: LlmStreamChunk = { finishReason };
				if (calls.size) {
					final.toolCalls = [...calls].sort(([left], [right]) => left - right)
						.map(([index, call]) => ({ index, ...call }));
				}
				yield final;
				return;
			}
			if (!data) continue;
			const frame = JSON.parse(data) as Completion;
			if (!Array.isArray(frame.choices)) throw new LlmResponseError('模型流格式异常');
			const choice = frame.choices[0];
			if (!choice) continue; // 用量统计帧
			const { delta } = choice;
			if (delta?.content) yield { delta: delta.content };
			for (const part of delta?.tool_calls ?? []) {
				const call = calls.get(part.index) ?? {
					id: '', type: 'function', function: { name: '', arguments: '' }
				};
				call.id ||= part.id ?? '';
				call.function.name ||= part.function?.name ?? '';
				call.function.arguments += part.function?.arguments ?? '';
				calls.set(part.index, call);
			}
			if (choice.finish_reason) finishReason = choice.finish_reason;
		}
		throw new LlmResponseError('模型响应流提前结束');
	}
}
