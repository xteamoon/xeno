import path from 'node:path';
import type { AiAppLike, EmbeddingProvider, LlmModelConfig } from '../../../../types/ai.d.ts';
import loadModule from '../../../../xeno-core/utils/load-module.ts';
import { AiError } from '../../errors.ts';
import { EmbeddingHttpProvider } from '../providers/openai-compatible.ts';

interface Config { default: string; models: Record<string, LlmModelConfig>; batchSize?: number }

export function embeddingConfig(app: AiAppLike) {
	return (app.config.ai as { embedding?: Config })?.embedding;
}

export function resolveEmbedding(app: AiAppLike) {
	const config = embeddingConfig(app);
	if (!config?.default) throw new AiError('未配置 ai.embedding.default');
	const name = config.default;
	const model = config.models?.[name];
	const batchSize = config.batchSize ?? 10;
	if (!Number.isSafeInteger(batchSize) || batchSize < 1) throw new AiError('ai.embedding.batchSize 必须是正整数');
	const key = 'ai.embedding.models.' + name;
	if (model?.use) {
		const Provider = loadModule<new (model: LlmModelConfig) => EmbeddingProvider>(path.resolve(model.use));
		return { provider: new Provider(model), batchSize };
	}
	if (model?.provider !== 'openai-compatible' || !model.baseURL || !model.model) throw new AiError('请配置 ' + key);
	if (!model.apiKey?.trim() || ['xxxx', 'sk-...', 'sk-你的key'].includes(model.apiKey.trim())) {
		throw new AiError('请配置 ' + key + '.apiKey');
	}
	return { provider: new EmbeddingHttpProvider(model), batchSize };
}
