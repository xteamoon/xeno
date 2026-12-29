import type { AgentBlock, HumanBlock, RunHooks, Step } from '../../../types/ai.d.ts';
import type { CheckedCall } from '../runtime/executor.ts';
import { sanitize } from '../sanitize.ts';

/** 只记录本级运行的公开内容。保留文字在各次模型调用中的位置。 */
export class RunBlocks {
	readonly items: AgentBlock[];
	private readonly runId: string;
	private readonly emit?: RunHooks['onBlock'];

	constructor(runId: string, emit?: RunHooks['onBlock'], previous: AgentBlock[] = []) {
		this.runId = runId;
		this.emit = emit;
		this.items = [...previous];
	}

	private async publish(block: AgentBlock) {
		const safe = sanitize(block);
		this.items.push(safe);
		if (this.emit) await this.emit(structuredClone(safe));
	}

	async text(round: number, text?: string | null) {
		if (text) await this.publish({ type: 'text', id: 'text:' + round, round, text });
	}

	use(round: number, call: CheckedCall) {
		const kind = call.source === 'agent' ? 'delegate' : call.kind;
		const { callId, name, source, input } = call;
		return this.publish({ callId, name, source, input, kind, type: 'tool_use', id: 'use:' + this.items.length, round });
	}

	async human(block: HumanBlock) {
		// 恢复时最后一块必为当前请求。原地更新，之前的调用与文字不重复发送。
		if (this.items.at(-1)?.id === block.id) this.items.pop();
		await this.publish(block);
	}

	step(step: Step, callId?: string) {
		const { type, name, round, status } = step;
		if (type === 'tool' || type === 'skill' || type === 'delegate') {
			return this.publish({
				type: 'tool_result', id: 'result:' + this.items.length, round, callId: callId!, name,
				kind: type, source: step.source, ms: step.ms, output: step.output,
				status: status === 'ok' ? 'ok' : 'error', subRunId: step.meta?.subRunId
			});
		}
		const identity = this.items.length === 0 ? { runId: this.runId } : {};
		return this.publish({ type: 'status', id: 'step:' + this.items.length, step: type, round, name, status, ...identity });
	}
}
