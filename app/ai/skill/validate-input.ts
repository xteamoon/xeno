import Ajv from 'ajv';
import type { JsonSchema, SkillDefinition, ToolDefinition } from '../../../types/ai.d.ts';
import { registerSchema, schemaCompiler } from '../../../xeno-core/utils/schema-validator.ts';

const ajv = new Ajv({ ownProperties: true, addUsedSchema: false });

// MCP 服务常用 2020-12。只接受当前校验器支持的关键字，保留原声明给模型。
const portable = new Ajv({ ownProperties: true, addUsedSchema: false, strictKeywords: true });
const compile = schemaCompiler(schema => {
	if (schema.$schema !== 'https://json-schema.org/draft/2020-12/schema') return ajv.compile(schema);
	const copy = { ...schema };
	delete copy.$schema;
	return portable.compile(copy);
});

export function validateInput(schema: JsonSchema, input: unknown) {
	const validate = compile(schema);
	if (validate.$async) return { ok: false, errors: '工具参数不支持异步校验' };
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

/** 给模型和执行器同一份规则。保留业务方法的 this，包括类实例的私有字段。 */
export function prepareDefinition<T extends SkillDefinition | ToolDefinition>(def: T): T | undefined {
	if (typeof def.description !== 'string' || !def.description.trim() || typeof def.execute !== 'function') return;
	let inputSchema: JsonSchema;
	try {
		inputSchema = structuredClone(def.inputSchema);
		registerSchema(inputSchema);
	} catch {
		return;
	}
	if (!validSchema(inputSchema)) return;
	return { ...def, name: def.name, description: def.description, inputSchema, execute: def.execute.bind(def) };
}
