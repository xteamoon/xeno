type Schema = Record<string, unknown>;

const registered = new WeakSet<object>();

/** 只登记加载器已经复制的 JSON 声明。冻结嵌套规则与数组，避免校验器和模型看到不同的约束。 */
export function registerSchema(schema: Schema): void {
	function visit(value: unknown) {
		if (!value || typeof value !== 'object' || registered.has(value)) return;
		registered.add(value);
		Object.freeze(value);
		for (const child of Object.values(value)) visit(child);
	}
	visit(schema);
}

/** 每种编译策略独立缓存。未登记的可变对象始终交回底层校验库处理。 */
export function schemaCompiler<T>(compile: (schema: Schema) => T) {
	const cache = new WeakMap<Schema, T>();
	return (schema: Schema): T => {
		const cached = cache.get(schema);
		if (cached !== undefined) return cached;
		const validate = compile(schema);
		if (registered.has(schema)) cache.set(schema, validate);
		return validate;
	};
}
