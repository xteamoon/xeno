import path from 'node:path';
import { realpath, stat } from 'node:fs/promises';
import type { AiAppLike, RagOptions } from '../../../../types/ai.d.ts';
import { AiError } from '../../errors.ts';

interface Config {
	rag?: { topK?: number; chunk?: Partial<RagOptions['chunk']>; tool?: Partial<RagOptions['tool']>; chunker?: { use?: string } };
	store?: { vector?: { fixturesPath?: string } };
}
export function ragConfig(app: AiAppLike) { return (app.config.ai as Config)?.rag; }

export function resolveRagOptions(app: AiAppLike): RagOptions {
	const config = ragConfig(app);
	const chunk = { size: 500, overlap: 80, ...config?.chunk };
	const topK = config?.topK ?? 4;
	if (!Number.isSafeInteger(topK) || topK < 1) throw new AiError('ai.rag.topK 必须为正整数');
	checkWindow(chunk);
	return {
		chunk, topK,
		tool: { name: 'retrieve', description: '从私有知识库检索相关片段，回答必须引用返回的 docId', ...config?.tool }
	};
}

export function checkWindow({ size, overlap }: RagOptions['chunk']) {
	if (!Number.isSafeInteger(size) || !Number.isSafeInteger(overlap) || overlap < 0 || overlap >= size) {
		throw new AiError('ai.rag.chunk 需要整数且 0 ≤ overlap < size');
	}
}

function invalid() { return new AiError('语料路径无效或越界', 442); }

export async function within(root: string, file: string) {
	const actual = await realpath(file).catch(() => { throw invalid(); });
	const relative = path.relative(root, actual);
	if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw invalid();
	return actual;
}

export async function resolveFixturesPath(app: AiAppLike, requested?: string) {
	const configured = (app.config.ai as Config)?.store?.vector?.fixturesPath;
	if (!configured?.trim()) throw new AiError('未配置 ai.store.vector.fixturesPath');
	if (requested !== undefined && (!requested.trim() || path.isAbsolute(requested))) throw invalid();
	const root = await realpath(configured).catch(() => { throw invalid(); });
	const dir = requested === undefined ? root : await within(root, path.resolve(requested));
	if (!(await stat(dir)).isDirectory()) throw invalid();
	return { root, dir };
}
