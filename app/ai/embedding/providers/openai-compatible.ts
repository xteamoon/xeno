import type { EmbeddingProvider, LlmModelConfig } from '../../../../types/ai.d.ts';
import { AiError } from '../../errors.ts';

export class EmbeddingHttpProvider implements EmbeddingProvider {
	private readonly model: LlmModelConfig;
	constructor(model: LlmModelConfig) { this.model = model; }

	async embed(texts: string[], signal?: AbortSignal) {
		const { baseURL, model, apiKey, timeoutMs } = this.model;
		const timeout = AbortSignal.timeout(timeoutMs ?? 60000);
		const response = await fetch(baseURL?.replace(/\/+$/, '') + '/embeddings', {
			method: 'POST', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
			headers: { Authorization: 'Bearer ' + apiKey?.trim(), 'Content-Type': 'application/json' },
			body: JSON.stringify({ model, input: texts })
		});
		if (!response.ok) {
			await response.body?.cancel();
			throw new AiError('向量化请求失败，HTTP ' + response.status);
		}
		const { data } = await response.json() as { data: Array<{ index: number; embedding: number[] }> };
		return data.sort((a, b) => a.index - b.index).map((item, i) => {
			if (item.index !== i) throw new AiError('向量响应序号错误');
			return item.embedding;
		});
	}
}
