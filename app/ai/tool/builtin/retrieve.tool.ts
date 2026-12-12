import type { RagOptions, ToolDefinition, AiRuntime } from '../../../../types/ai.d.ts';

export function retrieveTool(tool: RagOptions['tool'], rag: AiRuntime['rag']): ToolDefinition {
	return {
		...tool, source: 'builtin',
		inputSchema: {
			type: 'object', required: ['query'], additionalProperties: false,
			properties: { query: { type: 'string', pattern: '\\S' } }
		},
		async execute(input, ctx) {
			const hits = await rag.retrieve((input as { query: string }).query, ctx.signal);
			return { hits: hits.map(({ docId, text, score }) => ({ docId, text, score })) };
		}
	};
}
