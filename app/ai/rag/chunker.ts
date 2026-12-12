import path from 'node:path';
import type { AiAppLike, Chunk, Chunker, RagOptions } from '../../../types/ai.d.ts';
import loadModule from '../../../xeno-core/utils/load-module.ts';
import { checkWindow, ragConfig } from './internal/load-rag-config.ts';

export class WindowChunker implements Chunker {
	private readonly options: RagOptions['chunk'];
	constructor(options: RagOptions['chunk']) {
		checkWindow(options);
		this.options = options;
	}
	chunk(text: string, { docId }: { docId: string }) {
		const { size, overlap } = this.options;
		const chars = Array.from(text);
		const chunks: Chunk[] = [];
		for (let start = 0; start < chars.length; start += size - overlap) {
			chunks.push({ docId, index: chunks.length, text: chars.slice(start, start + size).join('') });
			if (start + size >= chars.length) break;
		}
		return chunks;
	}
}

export function resolveChunker(app: AiAppLike, options: RagOptions['chunk']) {
	const config = ragConfig(app)?.chunker;
	if (!config?.use) return new WindowChunker(options);
	const Custom = loadModule<new (options: object) => Chunker>(path.resolve(config.use));
	return new Custom({ ...options, ...config });
}
