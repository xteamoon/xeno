import type { AiAppLike, McpConfig } from '../../../../types/ai.d.ts';

export function loadMcpConfig(app: AiAppLike): McpConfig {
	const config = (app.config.ai as { mcp?: McpConfig })?.mcp;
	if (!config?.enabled) return { enabled: false, servers: [] };
	const servers = (config.servers ?? []).filter(server => {
		if (server.command && server.url) throw new Error('ai.mcp.servers 只能选择 command 或 url');
		if (server.name?.trim() && (server.command || server.url)) return true;
		console.warn('[ai] mcp 缺少名称或传输方式，已跳过');
		return false;
	});
	return { enabled: true, servers };
}
