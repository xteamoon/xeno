import path from 'node:path';
import { readFile, readdir, stat } from 'node:fs/promises';
import type { AiAppLike, Chunk, EmbeddingProvider, VectorStore } from '../../../types/ai.d.ts';
import { AiError } from '../errors.ts';
import { resolveChunker } from './chunker.ts';
import { resolveFixturesPath, resolveRagOptions, within } from './internal/load-rag-config.ts';

async function documents(root: string, dir: string) {
	const visited = new Set<string>();
	const files: string[] = [];
	async function walk(folder: string) {
		if (visited.has(folder)) return;
		visited.add(folder);
		for (const name of (await readdir(folder)).sort()) {
			const file = await within(root, path.join(folder, name));
			const info = await stat(file);
			if (info.isDirectory()) await walk(file);
			else if (info.isFile() && /\.(md|txt)$/i.test(file)) files.push(file);
		}
	}
	await walk(dir);
	return [...new Set(files)];
}

export class Retriever {
	private readonly app: AiAppLike;
	private readonly embedding: EmbeddingProvider;
	private readonly factory: () => VectorStore;
	private store?: VectorStore;

	constructor(app: AiAppLike, embedding: EmbeddingProvider, factory: () => VectorStore) {
		this.app = app;
		this.embedding = embedding;
		this.factory = factory;
	}

	async ingestFromDirectory(requested?: string) {
		const { root, dir } = await resolveFixturesPath(this.app, requested);
		const files = await documents(root, dir);
		const { chunk } = resolveRagOptions(this.app);
		const chunker = resolveChunker(this.app, chunk);
		const chunks: Chunk[] = [];
		for (const file of files) {
			const docId = path.relative(dir, file).split(path.sep).join('/');
			const text = await readFile(file, 'utf8');
			if (text.trim()) chunks.push(...chunker.chunk(text, { docId }).filter(item => item.text.trim()));
		}
		if (!chunks.length) throw new AiError('语料为空，保留现有索引');
		const store = this.store ??= this.factory();
		const vectors = await this.embedding.embed(chunks.map(item => item.text));
		if (vectors.length !== chunks.length) throw new AiError('向量数与切片数不一致');
		await store.replaceAll(chunks.map(({ docId, text, index }, i) => ({
			id: docId + '#' + index, docId, text, embedding: vectors[i]
		})));
		return { ingested: new Set(chunks.map(item => item.docId)).size, chunks: chunks.length };
	}

	async retrieve(query: string, signal?: AbortSignal) {
		signal?.throwIfAborted();
		const { topK } = resolveRagOptions(this.app);
		const store = this.store ??= this.factory();
		const [vector] = await this.embedding.embed([query], signal);
		signal?.throwIfAborted();
		const hits = await store.query(vector, topK, signal);
		// 自定义驱动可能忽略 signal。它结束时仍要守住本次请求的取消边界。
		signal?.throwIfAborted();
		return hits;
	}
}
