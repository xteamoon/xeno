const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Ajv = require('ajv');
const load = require('../../xeno-core/loader/router-schema.ts').default;
const verify = require('../../app/middleware/api-params-verify.ts').default;
const { ToolRegistry } = require('../../app/ai/tool/tool.registry.ts');
const { SkillScanner } = require('../../app/ai/skill/skill.scanner.ts');
const { validateInput } = require('../../app/ai/skill/validate-input.ts');

describe('声明的生命周期与输入校验', () => {
	let root, original, count;
	beforeEach(() => {
		root = fs.mkdtempSync(path.join(os.tmpdir(), 'xeno-schema-'));
		original = Ajv.prototype.compile;
		count = 0;
		Ajv.prototype.compile = function (...args) {
			count++;
			return original.apply(this, args);
		};
	});
	afterEach(() => {
		Ajv.prototype.compile = original;
		fs.rmSync(root, { recursive: true, force: true });
	});

	function setup() {
		const app = { businessPath: root, logger: { info() {} } };
		const check = verify(app);
		const dir = path.join(root, 'router-schema');
		fs.mkdirSync(dir);
		const file = path.join(dir, 'sample.js');
		fs.writeFileSync(file, `
			const rule = Object.freeze({ type: 'object', required: ['word'], properties: { word: { type: 'string' } } });
			module.exports = { '/api/check': { post: { body: rule }, put: { body: rule } } };`);
		load(app);
		const route = app.routerSchema['/api/check'].post;
		const send = async (body, method = 'POST') => {
			const ctx = { request: { body, headers: {}, query: {} }, params: {}, method, path: '/api/check' };
			await check(ctx, () => { ctx.ok = true; });
			return ctx;
		};
		return { route, send, rule: require(file)['/api/check'].post.body };
	}

	it('路由快照复用规则，不写业务模块，按请求返回自己的错误', async () => {
		const { route, send, rule } = setup();
		assert.notEqual(route.body, rule);
		assert.equal(Object.isFrozen(route.body.properties.word), true);
		rule.properties.word.type = 'number';
		const first = await send({});
		assert.equal(first.status, 200);
		assert.equal(first.body.code, 442);
		assert.equal((await send({ word: '中文' })).ok, true);
		const second = await send({ word: 1 }, 'PUT');
		assert.match(first.body.message, /required property/);
		assert.match(second.body.message, /should be string/);
		assert.equal(count, 1);
		assert.equal(rule.$schema, undefined);
		assert.equal(route.body.$schema, undefined);
	});

	it('替换整个声明后立即生效，外部浅冻结对象里的可变子对象也能更新', async () => {
		const { route, send } = setup();
		assert.equal((await send({ word: 2 })).body.code, 442);
		const dynamic = Object.freeze({ properties: { word: { type: 'number' } } });
		route.body = dynamic;
		assert.equal((await send({ word: 2 })).ok, true);
		dynamic.properties.word.type = 'boolean';
		assert.equal((await send({ word: 2 })).body.code, 442);
		assert.equal((await send({ word: true })).ok, true);
	});

	it('headers、body、query、params 按原顺序短路，未命中方法继续执行', async () => {
		const { route, send } = setup();
		for (const key of ['headers', 'body', 'query', 'params']) route[key] = { required: [key] };
		for (const key of ['headers', 'body', 'query', 'params']) {
			const ctx = await send({});
			assert.match(ctx.body.message, new RegExp(key));
			assert.equal(ctx.ok, undefined);
			delete route[key];
		}
		assert.equal((await send({})).ok, true);
		assert.equal((await send({}, 'GET')).ok, true);
	});

	it('HTTP 的异步声明等待结果，两个并发请求互不影响', async () => {
		const { route, send } = setup();
		route.body = { $async: true, type: 'object', required: ['word'] };
		const [invalid, valid] = await Promise.all([send({}), send({ word: 'ok' })]);
		assert.equal(invalid.body.code, 442);
		assert.match(invalid.body.message, /required property/);
		assert.equal(invalid.ok, undefined);
		assert.equal(valid.ok, true);
	});

	it('MCP 在注册时准备同步校验器，保留版本、ownProperties、执行上下文和动态校验', async () => {
		const registry = new ToolRegistry();
		const version = 'https://json-schema.org/draft/2020-12/schema';
		const schema = { $schema: version, required: ['word'], properties: { word: { type: 'string' } } };
		class Example {
			name = 'echo';
			description = 'example';
			inputSchema = schema;
			#text = 'echo';
			async execute() { return this.#text; }
		}
		registry.register(new Example());
		const tool = registry.get('echo');
		assert.equal(await tool.execute(), 'echo');
		assert.equal(tool.inputSchema.$schema, version);
		assert.equal(Object.isFrozen(tool.inputSchema.required), true);
		const invalid = validateInput(tool.inputSchema, Object.create({ word: 'a' }));
		assert.equal(invalid.ok, false);
		assert.deepEqual(validateInput(tool.inputSchema, { word: 'a' }), { ok: true, errors: '' });
		assert.match(invalid.errors, /required property/);
		assert.equal(count, 1);
		assert.equal(validateInput(schema, { word: 1 }).ok, false);
		schema.properties.word.type = 'number';
		assert.equal(validateInput(schema, { word: 1 }).ok, true);
		assert.equal(validateInput(tool.inputSchema, { word: 1 }).ok, false);
		assert.equal(validateInput({ $async: true, type: 'object' }, 1).ok, false);
		for (const inputSchema of [{ $async: true }, { $schema: version, prefixItems: [] }, null, []]) {
			assert.throws(() => registry.register({ ...tool, name: 'bad', inputSchema }), /invalid tool/);
		}
	});

	it('Skill 使用同一份声明向模型说明并验证，非法定义仍指出源文件', () => {
		const file = path.join(root, 'echo.skill.js');
		fs.writeFileSync(file, `module.exports = Object.freeze({
			name: 'echo', description: 'echo', inputSchema: { type: 'string' }, async execute() {}
		});`);
		const scanner = new SkillScanner();
		scanner.scan(root);
		const { inputSchema } = scanner.get('echo');
		assert.equal(scanner.toToolsPayload()[0].function.parameters, inputSchema);
		assert.notEqual(require(file).inputSchema, inputSchema);
		assert.equal(validateInput(inputSchema, 'a').ok, true);
		assert.equal(validateInput(inputSchema, 1).ok, false);
		assert.equal(count, 1);
		fs.writeFileSync(path.join(root, 'bad.skill.js'), `module.exports = {
			name: 'bad', description: 'bad', inputSchema: { $async: true }, async execute() {}
		};`);
		assert.throws(() => scanner.scan(root), /bad.skill.js/);
	});
});
