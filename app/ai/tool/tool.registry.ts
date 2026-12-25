import type { SkillCatalog, ToolCatalog, ToolDefinition } from '../../../types/ai.d.ts';
import { prepareDefinition } from '../skill/validate-input.ts';

export class ToolRegistry implements ToolCatalog {
	private readonly tools = new Map<string, ToolDefinition>();
	private readonly skills?: SkillCatalog;

	constructor(skills?: SkillCatalog) {
		this.skills = skills;
	}

	register(def: ToolDefinition): void {
		if (this.tools.has(def.name) || this.skills?.get(def.name)) {
			throw new Error('[ai] duplicate tool or skill: ' + def.name);
		}
		const registered = def.name?.trim() && prepareDefinition(def);
		if (!registered) throw new Error('[ai] invalid tool: ' + def.name);
		this.tools.set(def.name, registered);
	}

	get(name: string) { return this.tools.get(name); }
	list() { return [...this.tools.values()]; }
	listNames() { return [...this.tools.keys()]; }
}
