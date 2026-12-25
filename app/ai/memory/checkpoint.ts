import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomUUID } from 'node:crypto';
import type { MemoryScope, MemoryStore, ThreadCheckpoint, ThreadPage, ThreadQuery, ThreadView } from '../../../types/ai.d.ts';
import { AiError } from '../errors.ts';
import { cleanText } from '../sanitize.ts';
import { isId } from '../store/internal/files.ts';
import { truncate } from './thread.ts';

// 同一进程可能有多个应用和并发运行。只在当前异步调用链交接一次，不按用户常驻缓存正文。
type ResumeContext = { pending?: MemoryScope & { owner: Checkpoint; saved: ThreadView } };
const resume = new AsyncLocalStorage<ResumeContext>();

export class Checkpoint {
	private readonly resolve: () => MemoryStore;
	private readonly limit: number;
	private store?: MemoryStore;
	constructor(resolve: () => MemoryStore, limit: number) {
		this.resolve = resolve;
		this.limit = limit;
	}

	private storage() {
		return this.store ??= this.resolve();
	}

	/** 详情、预览和模型历史共用一份窗口，只投影可公开的字段。 */
	private view(saved: ThreadCheckpoint): ThreadView {
		const { threadId, updatedAt } = saved;
		if (!isId(threadId) || !Number.isSafeInteger(updatedAt) || updatedAt < 0 || !Array.isArray(saved.messages)) {
			throw new AiError('会话记录异常');
		}
		const entries = saved.messages.filter(item =>
			(item?.role === 'user' || item?.role === 'assistant') && typeof item.content === 'string');
		const messages = truncate(entries, this.limit).map(({ role, content }) => ({ role, content: cleanText(content) }));
		// 兼容没有 revision 的旧驱动和 T10 文件，读取时不触发写入。
		const revision = saved.revision ?? createHash('sha256').update(JSON.stringify([threadId, updatedAt, entries])).digest('hex');
		if (!isId(revision)) throw new AiError('会话版本异常');
		return { threadId, updatedAt, revision, messages };
	}

	private async find(scope: MemoryScope, threadId: string): Promise<ThreadView | undefined> {
		const saved = await this.storage().load(scope, threadId);
		if (saved === undefined) return;
		if (saved?.threadId !== threadId) throw new AiError('会话记录异常');
		return this.view(saved);
	}

	async requireExisting(scope: MemoryScope, threadId: string): Promise<ThreadView> {
		const saved = await this.find(scope, threadId);
		if (!saved) throw new AiError('未找到这段会话', 40404);
		return saved;
	}

	/** 队首先确认存在，再进入原有生命周期。拦截、异常或取消也必须释放尚未消费的窗口。 */
	async withExisting<T>(scope: MemoryScope, threadId: string, run: () => Promise<T>): Promise<T> {
		const state: ResumeContext = { pending: { ...scope, owner: this, saved: await this.requireExisting(scope, threadId) } };
		try {
			return await resume.run(state, run);
		} finally {
			state.pending = undefined;
		}
	}

	async load(scope: MemoryScope, threadId: string): Promise<ThreadCheckpoint> {
		const state = resume.getStore();
		const pending = state?.pending;
		if (state && pending?.owner === this && pending.userId === scope.userId && pending.agent === scope.agent
			&& pending.saved.threadId === threadId) {
			state.pending = undefined;
			return pending.saved;
		}
		return (await this.find(scope, threadId)) ?? { threadId, updatedAt: 0, messages: [] };
	}

	async save(scope: MemoryScope, checkpoint: ThreadCheckpoint) {
		await this.storage().save(scope, this.view({ ...checkpoint, revision: randomUUID() }));
	}

	async list(scope: MemoryScope, { limit, before }: ThreadQuery, signal?: AbortSignal): Promise<ThreadPage> {
		const store = this.storage();
		if (!store.list) throw new AiError('当前存储不支持列出会话', 50101);
		const rows = await store.list(scope, { limit: limit + 1, before }, signal);
		const items = rows.slice(0, limit).map(row => {
			const { threadId, updatedAt, revision, messages } = this.view(row);
			const question = messages.find(item => item.role === 'user')?.content.trim().replace(/\s+/g, ' ');
			const preview = question ? [...question].slice(0, 40).join('') : '会话记录';
			return { threadId, updatedAt, revision, preview, messageCount: messages.length };
		});
		const page: ThreadPage = { items, canDelete: typeof store.delete === 'function' };
		const last = items.at(-1);
		if (last && rows.length > limit) page.next = { updatedAt: last.updatedAt, threadId: last.threadId };
		return page;
	}

	async delete(scope: MemoryScope, threadId: string, revision: string, signal?: AbortSignal) {
		const store = this.storage();
		if (!store.delete) throw new AiError('当前存储不支持删除会话', 50101);
		const saved = await this.requireExisting(scope, threadId);
		if (saved.revision !== revision) throw new AiError('会话已更新，请刷新后再确认删除', 40901);
		signal?.throwIfAborted();
		await store.delete(scope, threadId);
	}
}
