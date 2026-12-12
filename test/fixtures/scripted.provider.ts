import type { LlmChatOptions, LlmMessage, LlmStreamChunk } from '../../types/ai.d.ts';

export default class ScriptedProvider {
	readonly requests: Array<{ messages: LlmMessage[]; tools: LlmChatOptions['tools'] }> = [];
	readonly rounds: LlmStreamChunk[][];
	constructor(rounds: LlmStreamChunk[][]) {
		this.rounds = rounds;
	}
	async *stream(messages: LlmMessage[], options: LlmChatOptions) {
		const index = this.requests.length;
		this.requests.push(structuredClone({ messages, tools: options.tools }));
		for (const chunk of this.rounds[Math.min(index, this.rounds.length - 1)]) {
			options.signal?.throwIfAborted();
			yield chunk;
		}
	}
}
