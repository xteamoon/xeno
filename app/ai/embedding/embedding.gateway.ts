import type { AiAppLike, EmbeddingProvider } from '../../../types/ai.d.ts';
import { resolveEmbedding } from './internal/load-embedding-config.ts';
import { AiError } from '../errors.ts';

export class EmbeddingGateway implements EmbeddingProvider {
	private readonly app: AiAppLike;
	constructor(app: AiAppLike) { this.app = app; }

	async embed(texts: string[], signal?: AbortSignal) {
		const { provider, batchSize } = resolveEmbedding(this.app);
		const result: number[][] = [];
		for (let i = 0; i < texts.length; i += batchSize) {
			const batch = texts.slice(i, i + batchSize);
			for (let attempt = 0; attempt < 2; attempt++) {
				signal?.throwIfAborted();
				try {
					const vectors = await provider.embed(batch, signal);
					const width = result[0]?.length ?? vectors[0]?.length;
					if (!width || vectors.length !== batch.length || vectors.some(v =>
						!Array.isArray(v) || v.length !== width || !v.every(Number.isFinite))) throw new AiError('向量维度错误');
					result.push(...vectors);
					break;
				} catch (error) {
					signal?.throwIfAborted();
					if (attempt) throw error instanceof AiError ? error : new AiError('向量化失败');
				}
			}
		}
		return result;
	}
}
