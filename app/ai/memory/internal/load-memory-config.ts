import type { AiAppLike } from '../../../../types/ai.d.ts';
import type { ThreadQueueOptions } from '../thread-queue.ts';

export function resolveThreadQueueOptions(app: AiAppLike): ThreadQueueOptions {
	const ai = app.config.ai as { runtime?: Partial<ThreadQueueOptions> } | undefined;
	const { maxPendingPerThread: max, threadQueueTimeoutMs: ms } = ai?.runtime ?? {};
	return {
		maxPendingPerThread: typeof max === 'number' && Number.isSafeInteger(max) && max >= 0 ? max : 8,
		threadQueueTimeoutMs: typeof ms === 'number' && Number.isInteger(ms) && ms > 0 && ms <= 2147483647 ? ms : 30000
	};
}

export function resolveMaxTurns(app?: AiAppLike) {
	const ai = app?.config.ai as { store?: { memory?: { maxTurns?: number } } } | undefined;
	const n = ai?.store?.memory?.maxTurns;
	return n && Number.isSafeInteger(n) && n > 0 ? n : 20;
}
