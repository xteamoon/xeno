const assert = require('node:assert/strict');
const { createAiRuntime } = require('../../app/ai/index.ts');
describe('输入拦截', () => {
	it('只保存 blocked Trace，未配置记忆与模型仍能拦截', async () => {
		const guardrail = { blockedKeywords: ['abc'], blockedPatterns: [/pattern/g, '数字[0-9]'] };
		const app = { config: { ai: { guardrail } }, logger: console };
		const runtime = createAiRuntime(app);
		await runtime.ready;
		runtime.agents.get = () => ({ name: 'test', tools: [], skills: [] });
		const saved = [];
		runtime.trace.store = { save: async (_, record) => saved.push(record) };
		let calls = 0;
		runtime.llm.stream = () => { calls++; throw new Error(); };
		runtime.orchestrator.deps.memory = { load: () => { calls++; }, save: () => { calls++; } };
		for (const input of ['AbC', 'pattern', 'pattern', '数字1']) {
			const result = await runtime.orchestrator.run('test', input, { userId: 'a' });
			assert.equal(saved.at(-1).status, 'blocked');
			assert.deepEqual(result.steps.map(s => s.type), ['guardrail']);
			assert.equal(result.steps[0].status, 'blocked');
			assert.equal(result.runId, saved.at(-1).runId);
			assert.ok(result.threadId);
		}
		assert.equal(calls, 0);
		await runtime.close();
		guardrail.blockedPatterns.push('[');
		assert.throws(() => createAiRuntime(app), /guardrail/);
	});
});
