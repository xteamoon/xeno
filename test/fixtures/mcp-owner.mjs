import { createAiRuntime } from '../../app/ai/index.ts';
const server = { name: 'demo', command: process.execPath, args: ['test/fixtures/fake-mcp-server.mjs'] };
const runtime = createAiRuntime({ logger: console, config: { ai: { mcp: { enabled: true, servers: [server] } } } });
await runtime.ready;
process.send(JSON.parse(await runtime.tools.get('echo').execute({}, {})).pid);
