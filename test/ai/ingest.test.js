const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { Retriever } = require('../../app/ai/rag/retriever.ts');
const { FileVectorStore } = require('../../app/ai/store/file-vector.store.ts');
const { EmbeddingGateway } = require('../../app/ai/embedding/embedding.gateway.ts');
const Controller = require('../../app/controller/ai.ts').default;

describe('RAG', () => {
	it('先判权限和完整语料边界，失败时保留文件及缓存，成功才切换', async () => {
		const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'corpus-'));
		try {
			const root = path.join(dir, 'docs');
			const file = path.join(root, 'a.md');
			await fs.mkdir(root);
			await fs.writeFile(file, '旧证据');
			const app = { config: { ai: { store: { vector: { fixturesPath: root } } } } };
			let calls = 0;
			const store = new FileVectorStore(dir);
			const rag = new Retriever(app, { async embed(texts) {
				calls++;
				if (texts.includes('失败')) throw new Error('fail');
				return texts.map(() => [1, 0]);
			} }, () => store);
			app.ai = { rag };
			const ctx = { state: { aiUserId: 'ordinary' }, request: { body: {} } };
			await new (Controller(app))().ingest(ctx);
			assert.equal(ctx.body.code, 40301);
			for (const bad of [root, '../', path.relative(process.cwd(), dir)]) {
				await assert.rejects(rag.ingestFromDirectory(bad), { code: 442 });
			}
			const link = path.join(root, 'z.md');
			await fs.symlink(dir, link);
			await assert.rejects(rag.ingestFromDirectory(), { code: 442 });
			await fs.unlink(link);
			await fs.writeFile(path.join(dir, 'private.md'), 'private');
			await fs.symlink(path.join(dir, 'private.md'), link);
			await assert.rejects(rag.ingestFromDirectory(), { code: 442 });
			assert.equal(calls, 0);
			await fs.unlink(link);
			assert.deepEqual(await rag.ingestFromDirectory(), { ingested: 1, chunks: 1 });
			for (const text of ['', '失败', '替换失败']) {
				await fs.writeFile(file, text);
				const original = store.file;
				if (text === '替换失败') store.file = root;
				await assert.rejects(rag.ingestFromDirectory());
				store.file = original;
				assert.equal((await rag.retrieve('查询'))[0].text, '旧证据');
				assert.equal((await new FileVectorStore(dir).query([1, 0], 1))[0].text, '旧证据');
			}
			await fs.writeFile(file, '新证据');
			await rag.ingestFromDirectory();
			assert.equal((await rag.retrieve('查询'))[0].text, '新证据');
		} finally { await fs.rm(dir, { recursive: true, force: true }); }
	});

	it('兼容接口分批，失败只重试一次，按 index 恢复顺序', async () => {
		let calls = 0;
		const server = createServer(async (req, res) => {
			let raw = '';
			for await (const chunk of req) raw += chunk;
			if (++calls === 1 || calls > 3) return res.writeHead(503).end();
			const { input } = JSON.parse(raw);
			res.end(JSON.stringify({ data: input.map((text, index) => ({ index, embedding: [Number(text)] })).reverse() }));
		});
		server.listen(0, '127.0.0.1');
		await once(server, 'listening');
		try {
			const model = { provider: 'openai-compatible', model: 'demo', baseURL: 'http://127.0.0.1:' + server.address().port, apiKey: 'xxxx' };
			const embedding = { default: 'demo', models: { demo: model }, batchSize: 2 };
			const gateway = new EmbeddingGateway({ config: { ai: { embedding } } });
			await assert.rejects(gateway.embed(['1']), /apiKey/);
			model.apiKey = 'fixture';
			assert.deepEqual(await gateway.embed(['1', '2', '3']), [[1], [2], [3]]);
			await assert.rejects(gateway.embed(['1']), /503/);
			embedding.batchSize = 0;
			await assert.rejects(gateway.embed(['1']), /batchSize/);
			assert.equal(calls, 5);
		} finally { server.close(); }
	});
});
