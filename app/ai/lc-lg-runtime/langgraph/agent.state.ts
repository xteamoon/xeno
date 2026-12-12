import { Annotation } from '@langchain/langgraph';
import type { LlmMessage, LlmToolCall, Step } from '../../../../types/ai.d.ts';

interface Receipt { call: LlmToolCall; payload: unknown; status: 'ok' | 'error' }

export const AgentState = Annotation.Root({
	messages: Annotation<LlmMessage[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
	steps: Annotation<Step[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
	pendingToolCalls: Annotation<LlmToolCall[]>(),
	receipts: Annotation<Receipt[]>(),
	output: Annotation<string>(),
	iteration: Annotation<number>(),
	limited: Annotation<boolean>()
});
