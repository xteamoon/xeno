import { AgentLifecycle, type Answer, type RuntimeDeps, type Session } from '../../runtime/run-session.ts';
import type { LangChainPlanner } from '../langchain/langchain-planner.ts';
import { compileAgentGraph, type GraphDeps } from './agent.graph.ts';
import type { AgentDefinition } from '../../../../types/ai.d.ts';
import { delegateName } from '../../multi-agent/delegate.tool.ts';
import { changed } from '../../interaction/continuation.ts';

export class LangGraphOrchestrator extends AgentLifecycle {
	protected override readonly structured = true;
	private readonly graph = compileAgentGraph();
	private readonly planner: Pick<LangChainPlanner, 'plan'>;
	private readonly maxIterations: number;

	constructor(deps: RuntimeDeps, planner: Pick<LangChainPlanner, 'plan'>, maxIterations: number) {
		super(deps);
		this.planner = planner;
		this.maxIterations = maxIterations;
	}

	protected override declarations(agent: AgentDefinition) {
		const regular = agent.tools.filter(name => this.deps.tools.get(name)?.source !== 'agent');
		const children = (agent.agents ?? []).map(delegateName);
		return super.declarations({ ...agent, tools: [...regular, ...children] });
	}

	describe() {
		const graph = this.graph.getGraph();
		return { nodes: Object.keys(graph.nodes), edges: graph.edges.map(({ source, target }) => ({ source, target })) };
	}

	protected async iterate(session: Session): Promise<Answer> {
		const deps: GraphDeps = {
			maxIterations: this.maxIterations, execute: session.execute, recordStep: session.record,
			plan: async (messages, round) => {
				const message = await this.planner.plan(messages, session);
				await session.blocks?.text(round, message.content);
				return message;
			}
		};
		const { cursor } = session;
		if (cursor && cursor.iteration > this.maxIterations) changed();
		const start = cursor ? {
			messages: [...session.messages, ...cursor.messages], iteration: cursor.iteration,
			pendingToolCalls: cursor.messages.at(-1)!.tool_calls!, receipts: cursor.receipts
		} : { messages: session.messages, iteration: 0 };
		const state = await this.graph.invoke(start, {
			configurable: { deps }, signal: session.hooks.signal, recursionLimit: this.maxIterations * 3 + 3
		});
		if (state.waiting) {
			return {
				status: 'waiting', pending: state.waiting,
				cursor: {
					messages: state.messages.slice(session.messages.length),
					iteration: state.iteration, receipts: state.receipts
				}
			};
		}
		return { output: state.output, status: state.limited ? 'limited' : 'completed' };
	}
}
