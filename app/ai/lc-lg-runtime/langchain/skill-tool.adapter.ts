import type { LlmToolSpec } from '../../../../types/ai.d.ts';
import { convertToOpenAITool } from '@langchain/core/utils/function_calling';

// 只给 bindTools 提供声明。调用权和超时仍由 Session.execute 交给统一 Executor。
export function asBoundTool(spec: LlmToolSpec) {
	return convertToOpenAITool({
		type: 'function',
		function: { name: spec.function.name, description: spec.function.description, parameters: spec.function.parameters }
	});
}
