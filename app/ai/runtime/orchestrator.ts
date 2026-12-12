import { AgentLifecycle, summary } from './run-session.ts';
import type { Session, Answer, RuntimeDeps } from './run-session.ts';
import type { Planner } from './planner.ts';
import { MAX_ITERATIONS } from './runtime.types.ts';

export class Orchestrator extends AgentLifecycle {
	private readonly planner: Planner;
	constructor(deps: RuntimeDeps & { planner: Planner }) {
		super(deps);
		this.planner = deps.planner;
	}

	protected async iterate(session: Session): Promise<Answer> {
		const { messages, tools, hooks, agent, record, execute } = session;
		for (let round = 1; round <= MAX_ITERATIONS; round++) {
			await record({ type: 'plan', name: 'llm', round, planner: 'native' });
			hooks.signal?.throwIfAborted();
			const plan = await this.planner.plan(messages, tools, hooks, agent.model);
			messages.push(plan.message);
			if (plan.action === 'final') {
				await record({ type: 'final', name: 'llm', round, status: 'ok' });
				return { output: plan.output ?? '', status: 'completed' };
			}
			for (const call of plan.toolCalls) {
				const result = await execute(call);
				const name = call.function.name;
				const payload = result.ok ? result.output : { error: result.error };
				const status = result.ok ? 'ok' : 'error';
				messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(payload) });
				await record({
					type: result.kind, round, name, source: result.source, ms: result.ms, status,
					input: summary(result.input), output: summary(payload)
				});
				await record({ type: 'observe', round, name, output: summary(payload), status });
			}
		}
		await record({ type: 'final', round: MAX_ITERATIONS, name: 'llm', status: 'limited' });
		return { output: '达到最大轮次', status: 'limited' };
	}
}
