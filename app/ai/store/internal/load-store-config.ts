import path from 'node:path';
import loadModule from '../../../../xeno-core/utils/load-module.ts';
import type { AiAppLike, TraceStore } from '../../../../types/ai.d.ts';
import { AiError } from '../../errors.ts';
import { FileTraceStore } from '../file-trace.store.ts';

interface StoreConfig { use?: string; path?: string; driver?: string; [key: string]: unknown }

export function resolveStore<T>(app: AiAppLike, kind: string, FileStore: new (root: string) => T): T {
	const ai = app.config.ai as { store?: Record<string, StoreConfig> } | undefined;
	const config = ai?.store?.[kind];
	if (config?.use) {
		const Custom = loadModule<new (options: StoreConfig) => T>(path.resolve(config.use));
		return new Custom(config);
	}
	if (!config?.path?.trim()) throw new AiError(`未配置 ai.store.${kind}.path`);
	return new FileStore(path.resolve(config.path));
}

export function resolveTraceStore(app: AiAppLike): TraceStore {
	return resolveStore(app, 'trace', FileTraceStore);
}
