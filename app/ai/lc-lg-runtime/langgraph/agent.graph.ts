import { StateGraph, START, END } from '@langchain/langgraph';
import type { RunnableConfig } from '@langchain/core/runnables';
import type { Step, LlmMessage } from '../../../../types/ai.d.ts';
import { summary, type Session } from '../../runtime/run-session.ts';
import { AgentState } from './agent.state.ts';

type State = typeof AgentState.State;
export interface GraphDeps {
	plan(messages: LlmMessage[], round: number): Promise<LlmMessage>;
	execute: Session['execute'];
	recordStep: Session['record'];
	maxIterations: number;
}

function dependencies(config: RunnableConfig): GraphDeps {
	return config.configurable!.deps;
}

async function plan(state: State, config: RunnableConfig) {
	const deps = dependencies(config);
	if (state.iteration >= deps.maxIterations) {
		const final = await deps.recordStep({ type: 'final', round: state.iteration, name: 'llm', status: 'limited', node: 'plan' });
		return { steps: [final], limited: true, output: '达到最大轮次', pendingToolCalls: [] };
	}
	const round = state.iteration + 1;
	const steps = [await deps.recordStep({ type: 'plan', name: 'llm', round, planner: 'langchain', node: 'plan' })];
	const message = await deps.plan(state.messages, round);
	const calls = message.tool_calls ?? [];
	if (!calls.length) steps.push(await deps.recordStep({ type: 'final', round, name: 'llm', status: 'ok', node: 'plan' }));
	return { messages: [message], pendingToolCalls: calls, steps, iteration: round, output: message.content ?? '' };
}

async function execute(state: State, config: RunnableConfig) {
	const deps = dependencies(config);
	const receipts: State['receipts'] = [];
	const steps: Step[] = [];
	for (const [index, call] of state.pendingToolCalls.entries()) {
		const result = await deps.execute(call, { round: state.iteration, index });
		const payload = result.ok ? result.output : { error: result.error };
		const status = result.ok ? 'ok' : 'error';
		receipts.push({ call, payload, status });
		const delegated = result.source === 'agent';
		const subRunId = delegated && result.ok ? (payload as { subRunId: string }).subRunId : undefined;
		steps.push(await deps.recordStep({
			type: delegated ? 'delegate' : result.kind,
			name: delegated ? call.function.name.slice('delegate_to_'.length) : call.function.name,
			meta: subRunId ? { subRunId } : undefined, node: 'execute', round: state.iteration,
			status, source: result.source, input: summary(result.input), output: summary(payload), ms: result.ms
		}, call.id));
	}
	return { receipts, steps };
}

async function observe(state: State, config: RunnableConfig) {
	const deps = dependencies(config);
	const messages: LlmMessage[] = [];
	const steps: Step[] = [];
	for (const { call, payload, status } of state.receipts) {
		messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(payload) });
		steps.push(await deps.recordStep({
			type: 'observe', name: call.function.name, round: state.iteration, node: 'observe', status, output: summary(payload)
		}));
	}
	return { messages, steps, receipts: [] };
}

export function compileAgentGraph() {
	return new StateGraph(AgentState)
		.addNode('plan', plan).addNode('execute', execute).addNode('observe', observe)
		.addEdge(START, 'plan')
		.addConditionalEdges('plan', state => state.pendingToolCalls.length ? 'execute' : END, ['execute', END])
		.addEdge('execute', 'observe').addEdge('observe', 'plan').compile();
}
