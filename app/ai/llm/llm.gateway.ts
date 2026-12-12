import type { LlmProvider, LlmMessage, LlmChatOptions, LlmChatResult, LlmStreamChunk } from '../../../types/ai.d.ts';
import type { XenoApp } from '../../../types/app.ts';
import { resolveLlmProvider } from './internal/load-llm-config.ts';

export class LlmGateway implements LlmProvider {
	private readonly app: XenoApp;

	constructor(app: XenoApp) {
		this.app = app;
	}

	async chat(messages: LlmMessage[], options?: LlmChatOptions): Promise<LlmChatResult> {
		return resolveLlmProvider(this.app, options?.model).chat(messages, options);
	}

	stream(messages: LlmMessage[], options?: LlmChatOptions): AsyncIterable<LlmStreamChunk> {
		// 同步检查配置，保证缺少密钥时控制器仍可返回 JSON。
		return resolveLlmProvider(this.app, options?.model).stream(messages, options);
	}
}
