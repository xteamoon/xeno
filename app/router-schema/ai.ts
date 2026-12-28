import type { RouterSchemaMap } from '../../types/app.ts';

const body = {
	type: 'object',
	properties: { message: { type: 'string', minLength: 1, pattern: '\\S' } },
	required: ['message']
};

const text = { type: 'string', pattern: '\\S' };
const id = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' };
const run = {
	type: 'object',
	properties: { agent: text, input: text, threadId: id, resume: { type: 'boolean' }, blocks: { type: 'boolean' } },
	if: { required: ['resume'], properties: { resume: { const: true } } },
	then: { required: ['threadId'] },
	required: ['agent', 'input'],
	additionalProperties: false
};

const cursor = {
	type: 'object', additionalProperties: false, required: ['updatedAt', 'threadId'],
	properties: { updatedAt: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER }, threadId: id }
};

function threadBody(fields: Record<string, unknown>, required: string[]) {
	return { post: { body: {
		type: 'object', additionalProperties: false, properties: { agent: text, ...fields }, required: ['agent', ...required]
	} } };
}

const schema: RouterSchemaMap = {
	'/api/ai/thread/list': threadBody({ limit: { type: 'integer', minimum: 1, maximum: 20 }, before: cursor }, []),
	'/api/ai/thread/get': threadBody({ threadId: id }, ['threadId']),
	'/api/ai/thread/delete': threadBody({ threadId: id, revision: id }, ['threadId', 'revision']),
	'/api/ai/rag/ingest': { post: { body: {
		type: 'object', properties: { path: text }, additionalProperties: false
	} } },
	'/api/ai/agent/run': { post: { body: run } },
	'/api/ai/agent/run/stream': { post: { body: run } },
	'/api/ai/chat': { post: { body } },
	'/api/ai/chat/stream': { post: { body } }
};
export default schema;
