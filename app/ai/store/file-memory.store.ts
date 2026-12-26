import path from 'node:path';
import { constants } from 'node:fs';
import { lstat, opendir, unlink } from 'node:fs/promises';
import type { MemoryScope, MemoryStore, ThreadCheckpoint, ThreadCursor, ThreadQuery } from '../../../types/ai.d.ts';
import { AiError } from '../errors.ts';
import { assertId, isId, partition, readJson, replaceJson } from './internal/files.ts';
import { ThreadIndex, keepNewest, newestFirst } from './internal/thread-index.ts';

const BATCH_SIZE = 8;

async function info(file: string) {
	try {
		return await lstat(file);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
	}
}

export class FileMemoryStore implements MemoryStore {
	private readonly root: string;
	private readonly index = new ThreadIndex();
	constructor(root: string) { this.root = root; }

	private async directory({ userId, agent }: MemoryScope) {
		const dir = path.join(this.root, partition(userId, agent));
		const stat = await info(dir);
		if (stat && !stat.isDirectory()) throw new AiError('会话目录异常');
		return dir;
	}

	private async file(dir: string, threadId: string) {
		assertId(threadId);
		const file = path.join(dir, threadId + '.json');
		const stat = await info(file);
		if (stat && !stat.isFile()) throw new AiError('会话文件异常');
		return file;
	}

	private async read(file: string, threadId: string, signal?: AbortSignal) {
		// 目录枚举和打开文件之间，不能跟随后来换入的链接。
		const saved = await readJson<ThreadCheckpoint>(file, constants.O_RDONLY | constants.O_NOFOLLOW, signal);
		if (saved === undefined) return;
		if (saved?.threadId !== threadId || !Number.isSafeInteger(saved.updatedAt) || saved.updatedAt < 0) {
			throw new AiError('会话记录异常');
		}
		return saved;
	}

	async load(scope: MemoryScope, threadId: string) {
		const dir = await this.directory(scope);
		return this.read(await this.file(dir, threadId), threadId);
	}

	async save(scope: MemoryScope, checkpoint: ThreadCheckpoint) {
		const dir = await this.directory(scope);
		const { threadId, updatedAt } = checkpoint;
		if (!Number.isSafeInteger(updatedAt) || updatedAt < 0) throw new AiError('会话记录异常');
		await replaceJson(await this.file(dir, threadId), checkpoint);
		this.index.changed(dir, threadId, updatedAt);
	}

	async delete(scope: MemoryScope, threadId: string) {
		const dir = await this.directory(scope);
		await unlink(await this.file(dir, threadId));
		this.index.changed(dir, threadId);
	}

	private async scan(dir: string, add: (row: ThreadCheckpoint) => void, signal?: AbortSignal) {
		signal?.throwIfAborted();
		let entries;
		try {
			entries = await opendir(dir);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
			throw error;
		}
		const batch: string[] = [];
		const flush = async () => {
			const rows = await Promise.all(batch.map(id => this.read(path.join(dir, id + '.json'), id, signal)));
			batch.length = 0;
			signal?.throwIfAborted();
			// 目录枚举和打开文件之间另一请求可能刚好删除该文件。
			for (const row of rows) if (row) add(row);
		};
		for await (const entry of entries) {
			signal?.throwIfAborted();
			if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
			const id = entry.name.slice(0, -5);
			if (!isId(id)) continue;
			batch.push(id);
			if (batch.length === BATCH_SIZE) await flush();
		}
		if (batch.length) await flush();
	}

	private async readPage(dir: string, keys: ThreadCursor[], signal?: AbortSignal) {
		const page: ThreadCheckpoint[] = [];
		for (let i = 0; i < keys.length; i += BATCH_SIZE) {
			const batch = keys.slice(i, i + BATCH_SIZE);
			const rows = await Promise.all(batch.map(async ({ threadId }) =>
				this.read(await this.file(dir, threadId), threadId, signal)));
			signal?.throwIfAborted();
			for (const [j, row] of rows.entries()) {
				if (!row || row.updatedAt !== batch[j].updatedAt) {
					// 文件在取页期间被删除或改变了顺序，不能直接返回短页。
					this.index.invalidate(dir, batch[j]);
					return;
				}
				page.push(row);
			}
		}
		return page;
	}

	async list(scope: MemoryScope, query: ThreadQuery, signal?: AbortSignal) {
		signal?.throwIfAborted();
		const dir = await this.directory(scope);
		const page: ThreadCheckpoint[] = [];
		const select = (record: ThreadCheckpoint) => {
			if (!query.before || newestFirst(record, query.before) > 0) keepNewest(page, record, query.limit);
		};
		let scanned = false;
		const keys = await this.index.page(dir, query, (add, shared) => {
			// 发起扫描者顺手保留自己的一页，避免把刚读过的文件再打开一次。共享索引只保存排序键。
			scanned = true;
			return this.scan(dir, row => {
				add(row);
				select(row);
			}, shared);
		}, signal);
		signal?.throwIfAborted();
		if (scanned) return page;
		if (keys) {
			const current = await this.readPage(dir, keys, signal);
			if (current) return current;
		}

		// 超出索引范围或排序键已失效时，只保留这一页所需的记录。
		await this.scan(dir, select, signal);
		return page;
	}
}
