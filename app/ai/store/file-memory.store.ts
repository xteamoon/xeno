import path from 'node:path';
import { constants } from 'node:fs';
import { lstat, opendir, unlink } from 'node:fs/promises';
import type { MemoryScope, MemoryStore, ThreadCheckpoint, ThreadCursor, ThreadQuery } from '../../../types/ai.d.ts';
import { AiError } from '../errors.ts';
import { assertId, isId, partition, readJson, replaceJson } from './internal/files.ts';

function newestFirst(a: ThreadCursor, b: ThreadCursor) {
	if (a.updatedAt !== b.updatedAt) return b.updatedAt - a.updatedAt;
	if (a.threadId === b.threadId) return 0;
	return a.threadId > b.threadId ? -1 : 1;
}

async function info(file: string) {
	try {
		return await lstat(file);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
	}
}

export class FileMemoryStore implements MemoryStore {
	private readonly root: string;
	constructor(root: string) { this.root = root; }

	private async directory({ userId, agent }: MemoryScope) {
		const dir = path.join(this.root, partition(userId, agent));
		const stat = await info(dir);
		if (stat && !stat.isDirectory()) throw new AiError('会话目录异常');
		return dir;
	}

	private async file(scope: MemoryScope, threadId: string) {
		assertId(threadId);
		const file = path.join(await this.directory(scope), threadId + '.json');
		const stat = await info(file);
		if (stat && !stat.isFile()) throw new AiError('会话文件异常');
		return file;
	}

	private async read(file: string, threadId: string) {
		// 目录枚举和打开文件之间，不能跟随后来换入的链接。
		const saved = await readJson<ThreadCheckpoint>(file, constants.O_RDONLY | constants.O_NOFOLLOW);
		if (saved === undefined) return;
		if (saved?.threadId !== threadId || !Number.isSafeInteger(saved.updatedAt) || saved.updatedAt < 0) {
			throw new AiError('会话记录异常');
		}
		return saved;
	}

	async load(scope: MemoryScope, threadId: string) {
		return this.read(await this.file(scope, threadId), threadId);
	}

	async save(scope: MemoryScope, checkpoint: ThreadCheckpoint) {
		await replaceJson(await this.file(scope, checkpoint.threadId), checkpoint);
	}

	async delete(scope: MemoryScope, threadId: string) {
		await unlink(await this.file(scope, threadId));
	}

	async list(scope: MemoryScope, { limit, before }: ThreadQuery, signal?: AbortSignal) {
		const dir = await this.directory(scope);
		const page: ThreadCheckpoint[] = [];
		let entries;
		try {
			entries = await opendir(dir);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === 'ENOENT') return page;
			throw error;
		}
		for await (const entry of entries) {
			signal?.throwIfAborted();
			if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
			const id = entry.name.slice(0, -5);
			if (!isId(id)) continue;
			const record = await this.read(path.join(dir, entry.name), id);
			// 列表扫描时另一请求可能刚好删除该文件。
			if (!record || (before && newestFirst(record, before) <= 0)) continue;
			page.push(record);
			page.sort(newestFirst);
			if (page.length > limit) page.pop();
		}
		return page;
	}
}
