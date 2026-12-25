import type { ThreadCursor, ThreadQuery } from '../../../../types/ai.d.ts';

type Scan = (add: (row: ThreadCursor) => void, signal: AbortSignal) => Promise<void>;
type Index = { keys: ThreadCursor[]; complete: boolean };
type Flight = { controller: AbortController; result: Promise<Index>; waiters: number };

export function newestFirst(a: ThreadCursor, b: ThreadCursor) {
	if (a.updatedAt !== b.updatedAt) return b.updatedAt - a.updatedAt;
	if (a.threadId === b.threadId) return 0;
	return a.threadId > b.threadId ? -1 : 1;
}

// 找到严格排在游标之后的首项。游标对应的文件已经删除时依然可以定位。
function after(keys: ThreadCursor[], before: ThreadCursor) {
	let lo = 0, hi = keys.length;
	while (lo < hi) {
		const mid = (lo + hi) >>> 1;
		if (newestFirst(keys[mid], before) <= 0) lo = mid + 1;
		else hi = mid;
	}
	return lo;
}

export function keepNewest<T extends ThreadCursor>(rows: T[], row: T, limit: number) {
	if (limit <= 0) return;
	if (rows.length === limit && newestFirst(row, rows[limit - 1]) >= 0) return;
	rows.splice(after(rows, row), 0, row);
	if (rows.length > limit) rows.pop();
}

/** 文件驱动私有的有界排序键。每次取页仍从文件读取正文和版本。 */
export class ThreadIndex {
	private readonly ready = new Map<string, Index>();
	private readonly loading = new Map<string, Flight>();
	private readonly maxPartitions: number;
	private readonly maxKeys: number;

	constructor(maxPartitions = 16, maxKeys = 2048) {
		this.maxPartitions = maxPartitions;
		this.maxKeys = maxKeys;
	}

	async page(dir: string, { before, limit }: ThreadQuery, scan: Scan, signal?: AbortSignal) {
		signal?.throwIfAborted();
		let index = this.ready.get(dir);
		if (index) {
			this.ready.delete(dir);
			this.ready.set(dir, index);
		} else {
			const flight = this.loading.get(dir) ?? this.start(dir, scan);
			index = await this.join(dir, flight, signal);
			signal?.throwIfAborted();
		}
		const from = before ? after(index.keys, before) : 0;
		// 分区超出容量，不能把前缀的末尾误报成完整历史的末尾。
		if (!index.complete && from + limit > index.keys.length) return;
		return index.keys.slice(from, from + limit);
	}

	/** 只在文件原子替换或删除成功后更新。旧扫描可以完成，但无权再发布结果。 */
	changed(dir: string, threadId: string, updatedAt?: number) {
		this.loading.delete(dir);
		const index = this.ready.get(dir);
		if (!index) return;
		const { keys } = index;
		const pos = keys.findIndex(item => item.threadId === threadId);
		if (pos !== -1) {
			// 部分索引中若要从未保留的旧键补位，下次查询重新构建。
			if (!index.complete && (updatedAt === undefined || newestFirst({ threadId, updatedAt }, keys.at(-1)!) > 0)) {
				this.ready.delete(dir);
				return;
			}
			keys.splice(pos, 1);
		}
		if (updatedAt !== undefined) this.add(index, { threadId, updatedAt });
	}

	invalidate(dir: string, stale: ThreadCursor) {
		// 通过引用识别发出这次读取时的旧键。期间的成功写入可能已替换它。
		if (this.ready.get(dir)?.keys.includes(stale)) this.ready.delete(dir);
	}

	private add(index: Index, { threadId, updatedAt }: ThreadCursor) {
		if (index.keys.length === this.maxKeys) index.complete = false;
		keepNewest(index.keys, { threadId, updatedAt }, this.maxKeys);
	}

	private start(dir: string, scan: Scan): Flight {
		const controller = new AbortController();
		const { signal } = controller;
		// 先把任务放进 Map。即使扫描同步抛错，也会经过同一条清理路径。
		const result = Promise.resolve().then(async () => {
			const index: Index = { keys: [], complete: true };
			try {
				signal.throwIfAborted();
				await scan(row => this.add(index, row), signal);
				signal.throwIfAborted();
				if (this.loading.get(dir) === flight) {
					this.ready.set(dir, index);
					if (this.ready.size > this.maxPartitions) this.ready.delete(this.ready.keys().next().value!);
				}
				return index;
			} finally {
				if (this.loading.get(dir) === flight) this.loading.delete(dir);
			}
		});
		const flight = { controller, result, waiters: 0 };
		this.loading.set(dir, flight);
		return flight;
	}

	private async join(dir: string, flight: Flight, signal?: AbortSignal): Promise<Index> {
		flight.waiters++;
		if (!signal) return flight.result;
		let cancel: () => void;
		try {
			return await new Promise<Index>((resolve, reject) => {
				cancel = () => {
					if (--flight.waiters === 0) {
						if (this.loading.get(dir) === flight) this.loading.delete(dir);
						flight.controller.abort();
					}
					reject(signal.reason);
				};
				signal.addEventListener('abort', cancel, { once: true });
				flight.result.then(resolve, reject);
			});
		} finally {
			signal.removeEventListener('abort', cancel!);
		}
	}
}
