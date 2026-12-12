const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { deepMerge } = require('../../xeno-core/utils/deep-merge.ts');
const loadConfig = require('../../xeno-core/loader/config.ts').default;

describe('配置合并', () => {
	it('递归覆盖单个密钥，保留模型参数和其他模型，不修改输入', () => {
		const primary = { provider: 'openai-compatible', baseURL: 'https://example.invalid', model: 'test' };
		const other = { use: 'test.ts' };
		const defaults = { llm: { models: { primary, other } } };
		const local = { llm: { models: { primary: { apiKey: 'test' } } } };
		const originals = structuredClone([defaults, local]);
		const merged = deepMerge(defaults, local);
		assert.deepEqual(merged.llm.models, { primary: { ...primary, apiKey: 'test' }, other });
		assert.deepEqual([defaults, local], originals);
	});

	it('普通对象以外的值整体替换', () => {
		class Example {}
		for (const value of [[2], /example/, () => true, new Example(), null]) {
			assert.equal(deepMerge({ key: [1, 2] }, { key: value }).key, value);
		}
	});

	it('通过真实加载器验证旧项目无 ai、仅 ai 深合并，其余按顶层覆盖', () => {
		const original = process.cwd();
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xeno-config-'));
		const app = { env: { isLocal: () => true } };
		try {
			process.chdir(root);
			fs.mkdirSync('config');
			loadConfig(app);
			assert.equal(Object.hasOwn(app.config, 'ai'), false);
			fs.writeFileSync('config/config.default.js', 'module.exports = { db: { host: "old" }, ai: { llm: { default: "demo" } } }');
			fs.writeFileSync('config/config.local.js', 'module.exports = { db: { port: 1 }, ai: { llm: { models: {} } } }');
			loadConfig(app);
			assert.deepEqual(app.config.db, { port: 1 });
			assert.deepEqual(app.config.ai, { llm: { default: 'demo', models: {} } });
		} finally {
			process.chdir(original);
			fs.rmSync(root, { recursive: true, force: true });
		}
	});
});
