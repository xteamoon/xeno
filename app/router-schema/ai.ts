import type { RouterSchemaMap } from '../../types/app.ts';

const body = {
	type: 'object',
	properties: { message: { type: 'string', minLength: 1, pattern: '\\S' } },
	required: ['message']
};

const schema: RouterSchemaMap = {
	'/api/ai/chat': { post: { body } },
	'/api/ai/chat/stream': { post: { body } }
};
export default schema;
