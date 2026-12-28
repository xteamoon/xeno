import type { AgentBlock, RunHooks, Step } from '../../../types/ai.d.ts';
import type { CheckedCall } from '../runtime/executor.ts';
import { sanitize } from '../sanitize.ts';

/** 只记录本级运行的公开内容。保留文字在各次模型调用中的位置。 */
export class RunBlocks {
	readonly items: AgentBlock[] = [];
	private readonly emit?: RunHooks['onBlock'];

	constructor(emit?: RunHooks['onBlock']) { this.emit = emit; }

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
		return this.publish({ ...call, kind, type: 'tool_use', id: 'use:' + this.items.length, round });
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
		return this.publish({ type: 'status', id: 'step:' + this.items.length, step: type, round, name, status });
	}
}
