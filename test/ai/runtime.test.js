const assert = require('node:assert/strict');
const { createAiRuntime } = require('../../app/ai/index.ts');
const loadExtensions = require('../../xeno-core/loader/extend.ts').default;

describe('AI 运行时生命周期', () => {
	it('无 AI 配置时，原有 extend loader 也能挂载 app.ai', async () => {
		const app = { businessPath: __dirname, config: {}, env: { isLocal: () => true } };
		loadExtensions(app);
		assert.ok(app.ai.ready instanceof Promise);
		await app.ai.ready;
		await app.ai.close();
	});

	it('允许稍后同步挂载 logger，多次等待同一个 ready 只记录一次', async () => {
		const app = { config: {}, service: {} };
		const messages = [];
		const runtime = createAiRuntime(app);
		app.logger = { info: message => messages.push(message) };
		assert.deepEqual(messages, []);
		await runtime.ready;
		await runtime.ready;
		assert.deepEqual(messages, ['[ai] tools: service-invoke', '[ai] runtime ready']);
		await runtime.close();
	});
});
