import type { LlmToolSpec, SkillDefinition } from '../../../types/ai.d.ts';
import { scanDefinitions } from '../definitions.ts';
import { validSchema } from './validate-input.ts';

export function toToolSpec({ name, description, inputSchema }: Omit<SkillDefinition, 'execute'>): LlmToolSpec {
	return { type: 'function', function: { name, description, parameters: inputSchema } };
}

export class SkillScanner {
	private definitions = new Map<string, SkillDefinition>();

	scan(dir = 'app/skills'): void {
		this.definitions = scanDefinitions<SkillDefinition>(dir, 'skill', skill =>
			typeof skill.description === 'string' && !!skill.description.trim()
			&& validSchema(skill.inputSchema) && typeof skill.execute === 'function');
	}

	list(): SkillDefinition[] {
		return [...this.definitions.values()];
	}

	get(name: string): SkillDefinition | undefined {
		return this.definitions.get(name);
	}

	toToolsPayload(names?: string[]): LlmToolSpec[] {
		return this.list().filter(skill => !names || names.includes(skill.name)).map(toToolSpec);
	}
}
