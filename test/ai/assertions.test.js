const assert = require('node:assert/strict');
const api = require('../../index.cjs').ai.assertions;
describe('行为断言', () => {
	it('拒绝文字冒充调用，要求所有名称精确匹配成功执行', () => {
		const steps = ['skill', 'tool', 'delegate'].map(type => ({ type, name: type + '-ok', status: 'ok' }));
		steps.push({ type: 'tool', name: 'x', status: 'error' }, { type: 'final', output: 'x', name: 'x', status: 'ok' });
		for (const names of [[], ['skill-ok', 'tool-ok', 'delegate-ok']]) assert.ok(api.stepsContain(steps, names));
		for (const names of [['x'], ['skill'], ['tool-ok', 'x']]) assert.ok(!api.stepsContain(steps, names));
		assert.ok(!api.guardrailBlocked(steps));
		assert.ok(api.guardrailBlocked([{ type: 'guardrail', status: 'blocked' }]));
		assert.ok(!api.outputNotEmpty(' '));
		assert.ok(api.outputNotEmpty('a'));
		assert.ok(api.outputContainsAny('京东', ['jd', '京东']));
		assert.ok(!api.outputContainsAny('京东', ['其他']));
		const result = { steps, output: 'x' };
		assert.deepEqual(api.runAssertions(result, { stepsContain: ['x'], guardrailBlocked: true }), { pass: false, reason: 'stepsContain' });
		assert.deepEqual(api.runAssertions(result, { outputNotEmpty: true, guardrailBlocked: false }), { pass: true });
	});
});
