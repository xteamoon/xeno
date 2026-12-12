const assert = require('node:assert/strict');
const { resolveLlmProvider } = require('../../app/ai/llm/internal/load-llm-config.ts');
const { LlmGateway } = require('../../app/ai/llm/llm.gateway.ts');

function application(model) {
	return { config: { ai: { llm: { default: 'example', models: { example: model } } } } };
}

describe('模型配置与网关', () => {
	it('缺少配置和密钥时指出配置路径', () => {
		assert.throws(() => resolveLlmProvider({ config: {} }), /未配置 ai.llm/);
		for (const apiKey of [undefined, '', '  ', 'xxxx', 'sk-...']) {
			const app = application({ provider: 'openai-compatible', apiKey });
			assert.throws(() => resolveLlmProvider(app), /ai.llm.models.example.apiKey 未配置，请在 config\/config.local.js 填写/);
		}
	});

	it('按别名加载业务模块，同应用复用，不同应用隔离', async () => {
		const config = { use: 'test/fixtures/provider.ts' };
		const app = application(config);
		const provider = resolveLlmProvider(app);
		assert.equal(provider, resolveLlmProvider(app, 'example'));
		assert.notEqual(provider, resolveLlmProvider(application(config)));
		assert.throws(() => resolveLlmProvider(app, 'toString'), /未找到/);
		const gateway = new LlmGateway(app);
		app.config.ai.llm.default = 'other';
		const reply = await gateway.chat([], { model: 'example' });
		assert.equal(reply.message.content, '你好');
		assert.equal(provider.calls, 1);
	});
});
