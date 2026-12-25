import type { AgentCatalog, AgentDefinition, SkillCatalog, ToolCatalog } from '../../../types/ai.d.ts';
import { scanDefinitions } from '../definitions.ts';

function names(value: unknown): boolean {
	return Array.isArray(value) && value.every(name => typeof name === 'string' && name.trim())
		&& new Set(value).size === value.length;
}

export class AgentScanner implements AgentCatalog {
	private definitions = new Map<string, AgentDefinition>();

	scan(dir = 'app/agents'): void {
		this.definitions = scanDefinitions<AgentDefinition>(dir, 'agent', agent =>
			names(agent.skills) && names(agent.tools) && !('execute' in agent)
			&& (agent.agents === undefined || names(agent.agents))
			&& [agent.description, agent.prompt, agent.model].every(value => value === undefined || typeof value === 'string')
				? agent : undefined);
	}

	get(name: string) { return this.definitions.get(name); }
	list() { return [...this.definitions.values()]; }

	checkReferences(skills: SkillCatalog, tools: ToolCatalog): void {
		for (const agent of this.list()) {
			for (const name of agent.skills) {
				if (!skills.get(name)) console.warn(`[ai] ${agent.name} 引用了不存在的 skill: ${name}`);
			}
			for (const name of agent.tools) {
				if (!tools.get(name)) console.warn(`[ai] ${agent.name} 引用了不存在的 tool: ${name}`);
			}
		}
	}
}
