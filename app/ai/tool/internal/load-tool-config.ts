import type { AiAppLike } from '../../../../types/ai.d.ts';

export function serviceAllowList(app: AiAppLike): Set<string> {
	const ai = app.config.ai as { tool?: { serviceInvoke?: { allow?: string[] } } } | undefined;
	const names = ai?.tool?.serviceInvoke?.allow;
	return new Set(Array.isArray(names) ? names : []);
}
