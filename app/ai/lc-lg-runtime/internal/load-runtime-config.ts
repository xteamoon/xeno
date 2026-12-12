import type { AiAppLike } from '../../../../types/ai.d.ts';

export function resolveMaxDelegateDepth(app: AiAppLike) {
	const ai = app.config.ai as { runtime?: { maxDelegateDepth?: number } } | undefined;
	const value = ai?.runtime?.maxDelegateDepth;
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 2;
}

export function resolveMaxIterations(app: AiAppLike) {
	const ai = app.config.ai as { runtime?: { maxIterations?: number } } | undefined;
	const value = ai?.runtime?.maxIterations;
	return value && Number.isSafeInteger(value) && value > 0 ? value : 5;
}
