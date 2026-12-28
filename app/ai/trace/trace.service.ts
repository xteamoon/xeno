import { randomUUID } from 'node:crypto';
import type { Step, TraceRecord, TraceStatus, TraceStore } from '../../../types/ai.d.ts';
import { cleanText, sanitize } from '../sanitize.ts';
import { assertId } from '../store/internal/files.ts';

type Pending = Omit<TraceRecord, 'output' | 'endedAt' | 'status'>;

export class TraceService {
	// 在 addStep 与 onStep 之间关联同一对象。未给原始 step 添加传输专用字段。
	private readonly owners = new WeakMap<Step, string>();

	runOf(step: Step) { return this.owners.get(step); }
	private readonly active = new Map<string, { userId: string; record: Pending }>();
	private readonly resolve: () => TraceStore;
	private store?: TraceStore;

	constructor(resolve: () => TraceStore) {
		this.resolve = resolve;
	}

	private storage(): TraceStore {
		return this.store ??= this.resolve();
	}

	start(userId: string, agent: string, input: string, threadId?: string, parentRunId?: string): string {
		this.storage(); // 配置缺失时在调用模型之前失败，旧接口完全不需要初始化 Store。
		const runId = randomUUID();
		this.active.set(runId, { userId, record: { runId, threadId, parentRunId, agent, input: cleanText(input), steps: [], startedAt: Date.now() } });
		return runId;
	}

	addStep(runId: string, step: Step): void {
		this.owners.set(step, runId);
		this.active.get(runId)?.record.steps.push(sanitize(step));
	}

	resume(userId: string, previous: TraceRecord): string {
		const { runId, threadId, startedAt, input, agent, steps } = previous;
		this.active.set(runId, { userId, record: { runId, threadId, startedAt, input, agent, steps: [...steps] } });
		return runId;
	}

	attach(runId: string, blocks: Pending['blocks'], pending?: Pending['pending']): void {
		const entry = this.active.get(runId);
		if (entry && blocks) entry.record.blocks = blocks;
		if (entry && pending) entry.record.pending = pending;
	}

	async finish(runId: string, output: string, status: TraceStatus): Promise<void> {
		const entry = this.active.get(runId);
		if (!entry) return;
		this.active.delete(runId);
		await this.storage().save(entry.userId, {
			...entry.record, output: cleanText(output), status, endedAt: Date.now()
		});
	}

	async closeWaiting(userId: string, previous: TraceRecord, status: 'cancelled' | 'expired' | 'error') {
		const { pending, ...record } = previous;
		const state = status === 'error' ? 'cancelled' : status;
		const blocks = record.blocks?.map(block => block.id === pending?.id ? { ...pending, state } : block);
		const closed: TraceRecord = { ...record, status, blocks, endedAt: Date.now() };
		await this.storage().save(userId, closed);
		return closed;
	}

	load(userId: string, runId: string) {
		assertId(runId);
		return this.storage().load(userId, runId);
	}
}
