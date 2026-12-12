import Ajv from 'ajv';
import type { JsonSchema } from '../../../types/ai.d.ts';

const ajv = new Ajv({ ownProperties: true, addUsedSchema: false });

// MCP 服务常用 2020-12。只接受当前校验器支持的关键字，保留原声明给模型。
const portable = new Ajv({ ownProperties: true, addUsedSchema: false, strictKeywords: true });
function compile(schema: JsonSchema) {
	if (schema.$schema !== 'https://json-schema.org/draft/2020-12/schema') return ajv.compile(schema);
	const copy = { ...schema };
	delete copy.$schema;
	return portable.compile(copy);
}

export function validateInput(schema: JsonSchema, input: unknown) {
	const validate = compile(schema);
	const ok = validate(input) === true;
	return { ok, errors: ok ? '' : ajv.errorsText(validate.errors) };
}

export function validSchema(schema: unknown): schema is JsonSchema {
	if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return false;
	try {
		const validate = compile(schema as JsonSchema);
		return !validate.$async;
	} catch {
		return false;
	}
}
