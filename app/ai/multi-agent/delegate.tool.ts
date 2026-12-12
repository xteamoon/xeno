import type { AgentDefinition, AgentRunner, ToolDefinition } from '../../../types/ai.d.ts';
import type { TraceService } from '../trace/trace.service.ts';

export interface DelegateDeps {
	orchestrator: AgentRunner;
	trace: TraceService;
	maxDepth: number;
}

export const delegateName = (name: string) => 'delegate_to_' + name;

function failure(publicMessage: string) {
	return Object.assign(new Error(publicMessage), { publicMessage });
}

export function createDelegateTool(child: AgentDefinition, deps: DelegateDeps): ToolDefinition {
	if (!child.description?.trim()) throw new Error('子 Agent 缺少 description: ' + child.name);
	return {
		name: delegateName(child.name), description: child.description, source: 'agent',
		inputSchema: {
			type: 'object', required: ['task'], additionalProperties: false,
			properties: { task: { type: 'string', pattern: '\\S' } }
		},
		async execute(input, { userId, runId: parentRunId, depth, signal, onStep }) {
			const next = depth + 1;
			if (next > deps.maxDepth) throw failure('委派层数超过上限');
			signal?.throwIfAborted();
			const result = await deps.orchestrator.run(child.name, (input as { task: string }).task, {
				userId, signal, depth: next, parentRunId,
				onStep(step) {
					if (!onStep || signal?.aborted) return;
					// 孙级已经完成标记，直接转发，不能改成当前子级的身份。
					if (step.meta?.runId) return onStep(step);
					const runId = deps.trace.runOf(step);
					return onStep({ ...step, meta: { ...step.meta, runId, parentRunId, depth: next } });
				}
			});
			signal?.throwIfAborted();
			const record = await deps.trace.load(userId, result.runId);
			if (record?.status !== 'completed') throw failure('子任务未正常完成');
			return { output: result.output, subRunId: result.runId };
		}
	};
}
