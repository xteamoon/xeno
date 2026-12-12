import { AgentLifecycle, type Answer, type RuntimeDeps, type Session } from '../../runtime/run-session.ts';
import type { LangChainPlanner } from '../langchain/langchain-planner.ts';
import { compileAgentGraph, type GraphDeps } from './agent.graph.ts';

export class LangGraphOrchestrator extends AgentLifecycle {
	private readonly graph = compileAgentGraph();
	private readonly planner: Pick<LangChainPlanner, 'plan'>;
	private readonly maxIterations: number;

	constructor(deps: RuntimeDeps, planner: Pick<LangChainPlanner, 'plan'>, maxIterations: number) {
		super(deps);
		this.planner = planner;
		this.maxIterations = maxIterations;
	}

	describe() {
		const graph = this.graph.getGraph();
		return { nodes: Object.keys(graph.nodes), edges: graph.edges.map(({ source, target }) => ({ source, target })) };
	}

	protected async iterate(session: Session): Promise<Answer> {
		const deps: GraphDeps = {
			maxIterations: this.maxIterations, execute: session.execute, recordStep: session.record,
			plan: messages => this.planner.plan(messages, session)
		};
		const state = await this.graph.invoke({ messages: session.messages, iteration: 0 }, {
			configurable: { deps }, signal: session.hooks.signal, recursionLimit: this.maxIterations * 3 + 3
		});
		return { output: state.output, status: state.limited ? 'limited' : 'completed' };
	}
}
