import type { SkillCatalog, ToolCatalog, ToolDefinition } from '../../../types/ai.d.ts';
import { validSchema } from '../skill/validate-input.ts';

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
		if (!def.name?.trim() || !def.description?.trim() || !validSchema(def.inputSchema) || typeof def.execute !== 'function') {
			throw new Error('[ai] invalid tool: ' + def.name);
		}
		this.tools.set(def.name, def);
	}

	get(name: string) { return this.tools.get(name); }
	list() { return [...this.tools.values()]; }
	listNames() { return [...this.tools.keys()]; }
}
