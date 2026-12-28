import type { BuiltinToolFactory } from '../../../../types/ai.d.ts';
import { serviceAllowList } from '../internal/load-tool-config.ts';

const identifier = { type: 'string', pattern: '^[a-zA-Z_][a-zA-Z0-9_]*$' };

const serviceInvokeTool: BuiltinToolFactory = ({ app }) => {
	const allow = serviceAllowList(app);
	const authorize = (input: unknown) => {
		const { service, method } = input as { service: string; method: string };
		return allow.has(service + '.' + method) && Object.hasOwn(app.service, service) && !(method in Object.prototype);
	};
	return {
		name: 'service-invoke',
		source: 'builtin',
		description: '调用服务器明确允许的服务方法。args 按方法形参顺序传入。',
		inputSchema: {
			type: 'object', additionalProperties: false, required: ['service', 'method', 'args'],
			properties: { service: identifier, method: identifier, args: { type: 'array' } }
		},
		authorize,
		async execute(input) {
			const { service, method, args } = input as { service: string; method: string; args: unknown[] };
			const name = service + '.' + method;
			if (!authorize(input)) throw new Error('service-invoke 不允许调用 ' + name);
			const target = app.service[service] as Record<string, unknown>;
			const handler = target[method];
			if (typeof handler !== 'function') throw new Error('服务方法不存在');
			return Reflect.apply(handler, target, args);
		}
	};
};

export default serviceInvokeTool;
