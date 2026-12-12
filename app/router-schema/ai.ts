import type { RouterSchemaMap } from '../../types/app.ts';

const body = {
	type: 'object',
	properties: { message: { type: 'string', minLength: 1, pattern: '\\S' } },
	required: ['message']
};

const text = { type: 'string', pattern: '\\S' };
const run = {
	type: 'object',
	properties: { agent: text, input: text, threadId: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' } },
	required: ['agent', 'input'],
	additionalProperties: false
};

const schema: RouterSchemaMap = {
	'/api/ai/rag/ingest': { post: { body: {
		type: 'object', properties: { path: text }, additionalProperties: false
	} } },
	'/api/ai/agent/run': { post: { body: run } },
	'/api/ai/agent/run/stream': { post: { body: run } },
	'/api/ai/chat': { post: { body } },
	'/api/ai/chat/stream': { post: { body } }
};
export default schema;
