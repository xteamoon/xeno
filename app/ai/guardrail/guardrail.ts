import type { GuardrailCheckResult } from '../../../types/ai.d.ts';
import type { loadGuardrailConfig } from './internal/load-guardrail-config.ts';

export class Guardrail {
	private readonly rules: ReturnType<typeof loadGuardrailConfig>;
	constructor(rules: Guardrail['rules']) { this.rules = rules; }

	check(input: string): GuardrailCheckResult {
		const text = input.toLowerCase();
		const keyword = this.rules.keywords.find(word => text.includes(word.toLowerCase()));
		const hit = keyword ?? this.rules.patterns.find(pattern => {
			pattern.lastIndex = 0;
			return pattern.test(input);
		});
		return hit ? { safe: false, reason: '命中规则：' + hit } : { safe: true };
	}
}
