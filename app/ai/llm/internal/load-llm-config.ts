import path from 'node:path';
import type { XenoApp } from '../../../../types/app.ts';
import type { LlmModelConfig, LlmProvider } from '../../../../types/ai.d.ts';
import loadModule from '../../../../xeno-core/utils/load-module.ts';
import { OpenAiCompatibleProvider } from '../providers/openai-compatible.ts';

interface LlmConfig {
	default: string;
	models: Record<string, LlmModelConfig>;
}

type ProviderClass = new (config: LlmModelConfig) => LlmProvider;
const cache = new WeakMap<XenoApp, Map<string, LlmProvider>>();

// 只让框架自己生成的配置提示穿过 HTTP 边界。
export class LlmConfigError extends Error {}

export function resolveLlmConfig(app: XenoApp): LlmConfig {
	const ai = app.config.ai as { llm?: LlmConfig } | undefined;
	if (!ai?.llm) throw new LlmConfigError('未配置 ai.llm');
	if (!ai.llm.default) throw new LlmConfigError('未配置 ai.llm.default');
	return ai.llm;
}

export function resolveLlmProvider(app: XenoApp, name?: string): LlmProvider {
	const { models, default: defaultName } = resolveLlmConfig(app);
	const alias = name ?? defaultName;
	const providers = cache.get(app) ?? new Map<string, LlmProvider>();
	const existing = providers.get(alias);
	if (existing) return existing;
	if (!models || !Object.hasOwn(models, alias)) {
		throw new LlmConfigError('未找到 ai.llm.models 中的模型配置');
	}

	const config = models[alias];
	let provider: LlmProvider;
	if (config.use) {
		const Provider = loadModule<ProviderClass>(path.resolve(process.cwd(), config.use));
		provider = new Provider(config);
	} else if (config.provider === 'openai-compatible') {
		const key = config.apiKey?.trim();
		if (!key || key === 'xxxx' || key === 'sk-...' || key === 'sk-你的key') {
			throw new LlmConfigError(`ai.llm.models.${alias}.apiKey 未配置，请在 config/config.local.js 填写`);
		}
		if (!config.baseURL || !config.model) {
			throw new LlmConfigError(`请配置 ai.llm.models.${alias} 的 baseURL 和 model`);
		}
		provider = new OpenAiCompatibleProvider(config);
	} else {
		throw new LlmConfigError("请配置 provider: 'openai-compatible' 或 use 指向业务模块");
	}

	providers.set(alias, provider);
	cache.set(app, providers);
	return provider;
}
