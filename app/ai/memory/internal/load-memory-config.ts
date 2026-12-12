import type { AiAppLike } from '../../../../types/ai.d.ts';

export function resolveMaxTurns(app?: AiAppLike) {
	const ai = app?.config.ai as { store?: { memory?: { maxTurns?: number } } } | undefined;
	const n = ai?.store?.memory?.maxTurns;
	return n && Number.isSafeInteger(n) && n > 0 ? n : 20;
}
