import { createInterface } from 'node:readline';
let state = 0;
const lines = createInterface({ input: process.stdin });
lines.on('line', line => {
	const { id, method, params } = JSON.parse(line);
	function send(result) { console.log(JSON.stringify({ jsonrpc: '2.0', id, result })); }
	if (state === 0 && method === 'initialize' && params.protocolVersion === '2025-03-26') {
		state++;
		send({ protocolVersion: 'negotiated' });
	} else if (state === 1 && method === 'notifications/initialized' && id === undefined) state++;
	else if (state !== 2) process.exit(2);
	else if (method === 'tools/list') {
		send({ tools: ['echo', 'echo'].map(name => ({ name, inputSchema: { type: 'object' } })) });
	} else if (params.name === 'exit') process.exit();
	else if (params.name !== 'wait') {
		const text = JSON.stringify({ pid: process.pid, args: params.arguments, key: process.env.MCP_SECRET, ok: process.env.OK });
		setTimeout(() => send({ content: [{ type: 'text', text }], isError: params.name === 'fail' }), params.arguments?.ms ?? 0);
	}
});
