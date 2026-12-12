import type { AiAppLike, GuardrailRuleSet } from '../../../../types/ai.d.ts';

export function loadGuardrailConfig(app: AiAppLike) {
	const config = (app.config.ai as { guardrail?: GuardrailRuleSet })?.guardrail;
	try {
		return {
			keywords: (config?.blockedKeywords ?? []).filter(word => word.trim()),
			patterns: (config?.blockedPatterns ?? []).map(rule => new RegExp(rule))
		};
	} catch { throw new Error('ai.guardrail 规则配置错误，请检查关键词与正则'); }
}
