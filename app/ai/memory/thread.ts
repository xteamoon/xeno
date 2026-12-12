import { randomUUID } from 'node:crypto';
import type { LlmMessage, ThreadCheckpoint } from '../../../types/ai.d.ts';
import { assertId } from '../store/internal/files.ts';
import { resolveMaxTurns } from './internal/load-memory-config.ts';

export function ensureThread(id?: string) {
	if (id === undefined) return randomUUID();
	assertId(id);
	return id;
}

export function truncate<T>(messages: T[], maxTurns?: number) {
	const limit = maxTurns && Number.isSafeInteger(maxTurns) && maxTurns > 0 ? maxTurns : resolveMaxTurns();
	return messages.slice(-limit);
}

export function toLlmMessages(checkpoint: ThreadCheckpoint): LlmMessage[] {
	return checkpoint.messages.map(({ role, content }) => ({ role, content }));
}

export function appendTurn(checkpoint: ThreadCheckpoint, user: string, assistant: string): ThreadCheckpoint {
	return {
		threadId: checkpoint.threadId, updatedAt: Date.now(),
		messages: [...checkpoint.messages, { role: 'user', content: user }, { role: 'assistant', content: assistant }]
	};
}
