const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SkillScanner } = require('../../app/ai/skill/skill.scanner.ts');
const { validateInput } = require('../../app/ai/skill/validate-input.ts');
const { sanitize, publicSkillError } = require('../../app/ai/sanitize.ts');

describe('Skill 扫描', () => {
	let root;
	const skill = '{ name:"echo", description:"echo input", inputSchema:{type:"object"}, async execute(input){return input} }';
	beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-')); });
	afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

	it('递归加载 CommonJS 和 TS，按授权名取声明，执行函数不会发给模型', () => {
		fs.mkdirSync(path.join(root, 'nested'));
		fs.writeFileSync(path.join(root, 'a.skill.js'), 'module.exports=' + skill);
		fs.writeFileSync(path.join(root, 'nested', 'b.skill.ts'), 'export default ' + skill.replace('"echo"', '"other"'));
		fs.writeFileSync(path.join(root, 'ignored.js'), 'throw new Error()');
		const scanner = new SkillScanner();
		scanner.scan(root);
		assert.equal(scanner.list().length, 2);
		assert.deepEqual(scanner.toToolsPayload([]), []);
		assert.deepEqual(scanner.toToolsPayload(['echo']), [{
			type: 'function', function: { name: 'echo', description: 'echo input', parameters: { type: 'object' } }
		}]);
	});

	it('非法定义指出文件，重名同时给出两个文件', () => {
		const scanner = new SkillScanner();
		const bad = path.join(root, 'bad.skill.js');
		fs.writeFileSync(bad, 'module.exports=' + skill.replace('"echo"', '"bad name"'));
		assert.throws(() => scanner.scan(root), /bad.skill.js/);
		fs.unlinkSync(bad);
		for (const file of ['first.skill.js', 'second.skill.js']) fs.writeFileSync(path.join(root, file), 'module.exports=' + skill);
		assert.throws(() => scanner.scan(root), /first.skill.js.*second.skill.js/);
	});

	it('校验输入，只公开显式业务提示，过滤嵌套凭据', () => {
		const schema = { type: 'object', required: ['text'] };
		assert.equal(validateInput(schema, {}).ok, false);
		assert.equal(validateInput(schema, { text: 'ok' }).ok, true);
		assert.equal(publicSkillError(new Error('private')), '技能执行失败');
		assert.doesNotMatch(JSON.stringify(sanitize({ nested: [{ apiKey: 'private', cookie: 'private' }] })), /private/);
	});
});
