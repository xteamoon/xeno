import { randomUUID } from 'node:crypto';
import type { Step, TraceRecord, TraceStatus, TraceStore } from '../../../types/ai.d.ts';
import { cleanText, sanitize } from '../sanitize.ts';
import { assertId } from '../store/internal/files.ts';

type Pending = Omit<TraceRecord, 'output' | 'endedAt' | 'status'>;

export class TraceService {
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
		this.active.get(runId)?.record.steps.push(sanitize(step));
	}

	async finish(runId: string, output: string, status: TraceStatus): Promise<void> {
		const entry = this.active.get(runId);
		if (!entry) return;
		this.active.delete(runId);
		await this.storage().save(entry.userId, {
			...entry.record, output: cleanText(output), status, endedAt: Date.now()
		});
	}

	load(userId: string, runId: string) {
		assertId(runId);
		return this.storage().load(userId, runId);
	}
}
