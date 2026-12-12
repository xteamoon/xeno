const assert = require('node:assert/strict');
const create = require('../../app/ai/tool/builtin/service-invoke.tool.ts').default;
const { ToolRegistry } = require('../../app/ai/tool/tool.registry.ts');

describe('service-invoke', () => {
	it('只允许精确匹配并保留实例 this，其余方法从未调用', async () => {
		let calls = 0;
		const catalog = { value: 7, read({ add }) { calls++; return this.value + add; }, write() { calls++; } };
		const app = { service: { catalog }, config: {} };
		const input = { service: 'catalog', method: 'read', args: [{ add: 2 }] };
		await assert.rejects(create({ app }).execute(input), /不允许/);
		app.config.ai = { tool: { serviceInvoke: { allow: ['catalog.read'] } } };
		const tool = create({ app });
		await assert.rejects(tool.execute({ ...input, method: 'write' }), /不允许/);
		assert.equal(calls, 0);
		assert.equal(await tool.execute(input), 9);
		assert.equal(calls, 1);
	});

	it('禁止重名和跨注册表覆盖', () => {
		const tool = create({ app: { config: {} } });
		const tools = new ToolRegistry();
		tools.register(tool);
		assert.deepEqual(tools.listNames(), [tool.name]);
		assert.throws(() => tools.register(tool), /duplicate/);
		assert.throws(() => new ToolRegistry({ get: () => tool }).register(tool), /duplicate/);
	});
});
