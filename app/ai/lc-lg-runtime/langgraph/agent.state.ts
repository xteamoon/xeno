import { Annotation } from '@langchain/langgraph';
import type { HumanBlock, LlmMessage, LlmToolCall, Step } from '../../../../types/ai.d.ts';
import type { Receipt } from '../../interaction/continuation.ts';

export const AgentState = Annotation.Root({
	messages: Annotation<LlmMessage[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
	steps: Annotation<Step[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
	pendingToolCalls: Annotation<LlmToolCall[]>(),
	receipts: Annotation<Receipt[]>(),
	waiting: Annotation<HumanBlock>(),
	output: Annotation<string>(),
	iteration: Annotation<number>(),
	limited: Annotation<boolean>()
});
