// 在 xeno 运行 node sdd/part4-threads/lab.mjs。三个进程按顺序访问同一份临时记忆。
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

if (!process.send) {
	const root = await mkdtemp(join(tmpdir(), 'xeno-threads-'));
	try {
		for (const phase of ['创建', '恢复并删除', '验证删除']) {
			const child = fork(import.meta.filename, [], { timeout: 30000 });
			child.send({ phase, root });
			const [code] = await once(child, 'exit');
			assert.equal(code, 0, phase + '阶段失败');
		}
	} finally {
		await rm(root, { force: true, recursive: true });
	}
} else {
	const [{ phase, root }] = await once(process, 'message');
	process.disconnect();
	process.chdir(resolve(import.meta.dirname, '../../../elpis-demo'));
	process.env._ENV = 'local';
	const { application } = await import('../../../elpis-demo/test/helpers/application.mjs');

	test(phase, { timeout: 15000 }, async t => {
		const { app, fixture, login } = await application(t);
		for (const kind of ['trace', 'memory']) app.config.ai.store[kind].path = join(root, kind);
		const owner = await login('reader');
		const other = await login('operator');
		const agent = 'project-assistant';
		const run = '/api/ai/agent/run';
		const list = '/api/ai/thread/list';
		const get = '/api/ai/thread/get';
		const remove = '/api/ai/thread/delete';
		const send = async (path, data, user = owner) => (await user(path, data)).json();
		const file = join(root, 'ids.json');
		const seen = [];
		fixture.stream = async function* (messages) {
			const input = messages.filter(entry => entry.role !== 'system').map(entry => entry.content);
			seen.push(input);
			yield { delta: input.length === 1 ? '已记住' : input.at(-3) };
		};
		if (phase === '创建') {
			const result = await send(run, { agent, input: '项目 jd' });
			assert.equal(result.success, true);
			const { runId, threadId } = result.data;
			await writeFile(file, JSON.stringify({ runId, threadId }));
			assert.equal((await send(list, { agent })).data.items.length, 1);
			console.log('① 首问已保存，模型看到', seen[0]);
			return;
		}

		const { runId, threadId } = JSON.parse(await readFile(file, 'utf8'));
		const key = { agent, threadId };
		const ask = { ...key, input: '哪个项目？', resume: true };
		const trace = '/api/ai/trace/' + runId;
		assert.equal((await send(trace)).data.status, 'completed');
		assert.equal((await send(trace, undefined, other)).code, 40403);
		assert.equal((await send(get, key, other)).code, 40404);
		if (phase === '恢复并删除') {
			const before = (await send(get, key)).data;
			assert.equal((await send(run, ask)).data.output, '项目 jd');
			assert.deepEqual(seen, [['项目 jd', '已记住', '哪个项目？']]);
			console.log('② 重启后续问，模型看到', seen[0]);
			assert.equal((await send(remove, { ...key, revision: before.revision })).code, 40901);
			const after = (await send(get, key)).data;
			assert.equal(after.messages.length, 4);
			assert.equal((await send(remove, { ...key, revision: after.revision })).data.deleted, true);
			console.log('③ 旧版删除返回 40901，确认新版后只删除记忆');
			return;
		}

		assert.equal((await send(list, { agent })).data.items.length, 0);
		assert.equal((await send(run, ask)).code, 40404);
		assert.equal(seen.length, 0);
		console.log('④ 再次重启，记忆已删，明确续问返回 40404，模型调用 0 次，原 Trace 仍可回放');
	});
}
