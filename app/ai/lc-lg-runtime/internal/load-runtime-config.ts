import type { AiAppLike } from '../../../../types/ai.d.ts';

export function resolveMaxIterations(app: AiAppLike) {
	const ai = app.config.ai as { runtime?: { maxIterations?: number } } | undefined;
	const value = ai?.runtime?.maxIterations;
	return value && Number.isSafeInteger(value) && value > 0 ? value : 5;
}
