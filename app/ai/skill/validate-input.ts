import Ajv from 'ajv';
import type { JsonSchema } from '../../../types/ai.d.ts';

const ajv = new Ajv({ ownProperties: true, addUsedSchema: false });

export function validateInput(schema: JsonSchema, input: unknown) {
	const validate = ajv.compile(schema);
	const ok = validate(input) === true;
	return { ok, errors: ok ? '' : ajv.errorsText(validate.errors) };
}

export function validSchema(schema: unknown): schema is JsonSchema {
	if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return false;
	try {
		const validate = ajv.compile(schema);
		return !validate.$async;
	} catch {
		return false;
	}
}
