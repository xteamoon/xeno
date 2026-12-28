import type { ToolDefinition } from '../../../../types/ai.d.ts';

export interface Question { question: string; choices?: string[] }
const choice = { type: 'string', pattern: '\\S', maxLength: 80 };

export const askUser: ToolDefinition = {
	name: 'ask_user',
	source: 'builtin',
	description: '缺少必要信息时向当前用户提一个问题。可列出 2 到 6 个互斥选项，省略 choices 接受自由文本。不要索取凭据。',
	inputSchema: {
		type: 'object', additionalProperties: false, required: ['question'],
		properties: {
			question: { ...choice, maxLength: 400 },
			choices: { type: 'array', items: choice, minItems: 2, maxItems: 6, uniqueItems: true }
		}
	},
	async execute() { throw new Error('ask_user 需要人工响应'); }
};
