import type { LlmMessage, LlmToolCall } from '../../../types/ai.d.ts';
export type { RunHooks } from '../../../types/ai.d.ts';

export const MAX_ITERATIONS = 5;
export const TOOL_TIMEOUT_MS = 30000;

export interface PlanResult {
	action: 'tool' | 'final';
	message: LlmMessage;
	toolCalls: LlmToolCall[];
	output?: string;
}
