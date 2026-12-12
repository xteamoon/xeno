import type { AgentCatalog, ToolCatalog } from '../../../types/ai.d.ts';
import { createDelegateTool, type DelegateDeps } from './delegate.tool.ts';

export function registerDelegateTools(registry: ToolCatalog, agents: AgentCatalog, deps: DelegateDeps) {
	const visiting = new Set<string>();
	const visited = new Set<string>();
	const targets = new Set<string>();

	function visit(name: string) {
		if (visiting.has(name)) throw new Error('Agent 循环委派: ' + [...visiting, name].join(' → '));
		if (visited.has(name)) return;
		const agent = agents.get(name);
		if (!agent) throw new Error('引用不存在的子 Agent: ' + name);
		visiting.add(name);
		for (const child of agent.agents ?? []) {
			targets.add(child);
			visit(child);
		}
		visiting.delete(name);
		visited.add(name);
	}
	for (const agent of agents.list()) visit(agent.name);
	for (const name of targets) registry.register(createDelegateTool(agents.get(name)!, deps));
}
