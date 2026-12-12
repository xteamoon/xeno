import type { McpConfig, ToolCatalog } from '../../../types/ai.d.ts';
import type { XenoApp } from '../../../types/app.ts';
import { McpClient } from './mcp.client.ts';

const owners = new Set<McpLoader>();
const signals = ['SIGINT', 'SIGTERM', 'SIGUSR2'] as const;
async function shutdown(signal: NodeJS.Signals) {
	await Promise.all([...owners].map(owner => owner.close()));
	process.kill(process.pid, signal);
}

export class McpLoader {
	private readonly clients: McpClient[] = [];
	private readonly config: McpConfig;
	private closed = false;

	constructor(config: McpConfig) {
		this.config = config;
	}

	async load(registry: ToolCatalog, logger: XenoApp['logger']) {
		if (!this.config.enabled) return;
		for (const server of this.config.servers) {
			if (this.closed) return;
			if (server.command) {
				if (!owners.size) for (const signal of signals) process.once(signal, shutdown);
				owners.add(this);
			}
			const client = new McpClient(server);
			this.clients.push(client);
			try {
				await client.connect();
				const names = [];
				for (const tool of await client.listTools()) {
					const { name, description, inputSchema } = tool;
					try {
						registry.register({
							name, description: description || name, inputSchema, source: 'mcp',
							async execute(input, ctx) {
								const result = await client.callTool(name, input, ctx.signal);
								if (result.isError) throw new Error('MCP 工具失败');
								return result.content.filter(part => part.type === 'text').map(part => part.text).join('\n');
							}
						});
						names.push(name);
					} catch { console.warn('[ai] mcp 跳过重名或无效的工具', name); }
				}
				logger.info('[ai] mcp ' + server.name + ': ' + names.join(', '));
			} catch {
				await client.close();
				console.error('[ai] mcp 连接失败', server.name);
			}
		}
	}

	async close() {
		this.closed = true;
		await Promise.all(this.clients.map(client => client.close()));
		if (owners.delete(this) && !owners.size) {
			for (const signal of signals) process.off(signal, shutdown);
		}
	}
}
