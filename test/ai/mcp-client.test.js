const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { McpClient } = require('../../app/ai/mcp/mcp.client.ts');
const { createAiRuntime } = require('../../app/ai/index.ts');
const stdio = { name: 'echo', command: process.execPath, args: ['test/fixtures/fake-mcp-server.mjs'], env: { OK: 'yes' }, timeoutMs: 1000 };

describe('MCP', () => {
	it('连续两次重启与终止都先回收本实例的子进程', async function() {
		if (process.platform === 'win32') return this.skip();
		this.timeout(8000);
		for (const signal of ['SIGUSR2', 'SIGUSR2', 'SIGTERM']) {
			const owner = require('node:child_process').fork('test/fixtures/mcp-owner.mjs', [], { silent: true });
			const exit = once(owner, 'exit');
			try {
				const [pid] = await Promise.race([once(owner, 'message'), exit.then(() => { throw new Error('提前退出'); })]);
				owner.kill(signal);
				assert.equal((await exit)[1], signal);
				assert.throws(() => process.kill(pid, 0), /ESRCH/);
			} finally {
				if (owner.exitCode === null && !owner.signalCode) owner.kill('SIGKILL');
			}
		}
	});
	it('stdio 逐行握手、环境隔离、乱序与多次关闭', async () => {
		const client = new McpClient(stdio);
		const prev = process.env.MCP_SECRET;
		try {
			process.env.MCP_SECRET = 'private';
			await client.connect();
			assert.equal(client.protocolVersion, 'negotiated');
			assert.equal((await client.listTools())[0].name, 'echo');
			const replies = await Promise.all([32, 0].map(ms => client.callTool('echo', { ms })));
			const [slow, fast] = replies.map(result => JSON.parse(result.content[0].text));
			assert.equal(slow.args.ms, 32);
			assert.equal(fast.args.ms, 0);
			assert.equal(fast.ok, 'yes');
			assert.equal(fast.key, undefined);
			await client.close();
			assert.throws(() => process.kill(fast.pid, 0), /ESRCH/);
		} finally {
			if (prev === undefined) delete process.env.MCP_SECRET;
			else process.env.MCP_SECRET = prev;
			await client.close();
		}
	});

	it('一个服务不可用，另一个工具也能注册，进程退出拒绝所有等待者', async () => {
		const before = process.listenerCount('SIGUSR2');
		const app = { logger: console, config: { ai: { mcp: { enabled: true, servers: [
			{ name: 'missing' }, { name: 'broken', command: '/nonexistent/executable' }, stdio
		] } } } };
		const runtime = createAiRuntime(app);
		try {
			await runtime.ready;
			assert.equal(process.listenerCount('SIGUSR2'), before + 1);
			const tool = runtime.tools.get('echo');
			assert.equal(tool.source, 'mcp');
			assert.deepEqual(JSON.parse(await tool.execute({ n: 1 }, {})).args, { n: 1 });
			const client = new McpClient(stdio);
			await client.connect();
			await Promise.all(['wait', 'exit'].map(name => assert.rejects(client.callTool(name, {}), /中断/)));
			await client.close();
		} finally { await runtime.close(); }
		assert.equal(process.listenerCount('SIGUSR2'), before);
		app.config.ai.mcp.servers = [{ ...stdio, url: 'invalid' }];
		assert.throws(() => createAiRuntime(app), /command/);
	});

	it('HTTP JSON、跨块 SSE、协商头、通知、超时和关闭', async () => {
		const seen = [];
		const server = createServer(async (req, res) => {
			let body = '';
			for await (const chunk of req) body += chunk;
			const { id, method, params } = JSON.parse(body);
			seen.push({ headers: req.headers, id, params });
			const reply = result => JSON.stringify({ jsonrpc: '2.0', id, result });
			if (method === 'initialize') {
				res.setHeader('mcp-session-id', 'session');
				res.end(reply({ protocolVersion: 'agreed' }));
			} else if (method === 'notifications/initialized') res.writeHead(202).end();
			else if (method === 'tools/list') {
				res.setHeader('Content-Type', 'text/event-stream');
				res.write(':ping\r\n\r\ndata: {"jsonrpc":"2.0","method":"ping"}\n\ndata: ');
				const bytes = Buffer.from(reply({ tools: [{ name: '天气' }] }) + '\r\n\r\n');
				const cut = bytes.indexOf('天') + 1;
				res.write(bytes.subarray(0, cut));
				setImmediate(() => res.write(bytes.subarray(cut)));
			}
		});
		server.listen(0, '127.0.0.1');
		await once(server, 'listening');
		const client = new McpClient({ url: 'http://127.0.0.1:' + server.address().port, headers: { custom: 'value' }, timeoutMs: 300 });
		try {
			await client.connect();
			assert.equal((await client.listTools())[0].name, '天气');
			assert.deepEqual(seen[0].params.clientInfo, { name: 'xeno', version: require('../../package.json').version });
			assert.equal(seen[1].id, undefined);
			for (const { headers } of seen.slice(1)) {
				assert.equal(headers['mcp-session-id'], 'session');
				assert.equal(headers['mcp-protocol-version'], 'agreed');
				assert.equal(headers.accept, 'application/json, text/event-stream');
				assert.equal(headers.custom, 'value');
			}
			await assert.rejects(client.callTool('hang', {}), /超时/);
			assert.equal(client.pending.size, 0);
			const promise = assert.rejects(client.callTool('hang', {}), /中断/);
			await client.close();
			await promise;
			assert.ok(server.listening);
		} finally {
			await client.close();
			server.closeAllConnections();
			server.close();
		}
	});
});
