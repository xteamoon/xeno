import { PKG_VERSION } from '../../../xeno-core/utils/pkg-root.ts';
import type { JsonSchema, McpServerConfig } from '../../../types/ai.d.ts';
import { openStdio, readFrames, stopStdio, type Frame } from './internal/transport.ts';

interface RemoteTool { name: string; description?: string; inputSchema: JsonSchema }
interface Result { isError?: boolean; content: Array<{ type: string; text?: string }> }

export class McpClient {
	private readonly config: McpServerConfig;
	private child?: ReturnType<typeof openStdio>;
	private nextId = 0;
	private session?: string;
	private readonly pending = new Map<number, (frame: Frame) => void>();
	private readonly lifetime = new AbortController();
	private stopping?: Promise<void>;
	protocolVersion = '2025-03-26';

	constructor(config: McpServerConfig) {
		this.config = config;
	}

	async connect() {
		if (this.config.command) {
			this.child = openStdio(this.config, frame => this.receive(frame), () => this.lifetime.abort());
		}
		const info = await this.request<{ protocolVersion: string }>('initialize', {
			protocolVersion: this.protocolVersion, capabilities: {}, clientInfo: { name: 'xeno', version: PKG_VERSION }
		});
		if (!info?.protocolVersion) throw new Error('MCP 握手失败');
		this.protocolVersion = info.protocolVersion;
		await this.request('notifications/initialized');
	}

	private receive(frame: Frame) {
		if (frame?.jsonrpc !== '2.0' || frame.id === undefined || frame.method) return;
		this.pending.get(frame.id)?.(frame);
	}

	private async post(frame: Frame, signal: AbortSignal) {
		const headers = new Headers(this.config.headers);
		headers.set('Content-Type', 'application/json');
		headers.set('Accept', 'application/json, text/event-stream');
		if (this.session) headers.set('mcp-session-id', this.session);
		if (frame.method !== 'initialize') headers.set('mcp-protocol-version', this.protocolVersion);
		const response = await fetch(this.config.url!, {
			method: 'POST', headers, body: JSON.stringify(frame), signal, redirect: 'error'
		});
		if (!response.ok) throw new Error('MCP HTTP ' + response.status);
		if (frame.method === 'initialize') this.session = response.headers.get('mcp-session-id') ?? undefined;
		if (frame.id === undefined) return;
		await readFrames(response, reply => {
			this.receive(reply);
			return !this.pending.has(frame.id!);
		});
		if (this.pending.has(frame.id)) throw new Error('MCP 连接中断');
	}

	private async request<T>(method: string, params?: unknown, signal?: AbortSignal): Promise<T> {
		const id = ++this.nextId;
		const notify = method.startsWith('notifications/');
		const frame: Frame = { jsonrpc: '2.0', method, params, id: notify ? undefined : id };
		const stop = new AbortController();
		const timeout = AbortSignal.timeout(this.config.timeoutMs ?? 30000);
		const active = AbortSignal.any([this.lifetime.signal, stop.signal, timeout, ...signal ? [signal] : []]);
		try {
			return await new Promise<T>((resolve, reject) => {
				const abort = () => reject(new Error(timeout.aborted ? 'MCP 请求超时' : 'MCP 请求中断'));
				if (active.aborted) return abort();
				active.addEventListener('abort', abort, { once: true });
				if (!notify) this.pending.set(id, reply => {
					this.pending.delete(id);
					if (reply.error) reject(new Error('MCP RPC 错误'));
					else resolve(reply.result as T);
				});
				if (this.child) {
					this.child.stdin.write(JSON.stringify(frame) + '\n');
					if (notify) resolve(undefined as T);
				} else {
					this.post(frame, active).then(() => {
						if (notify) resolve(undefined as T);
					}, () => reject(new Error('MCP HTTP 请求失败')));
				}
			});
		} finally {
			this.pending.delete(id);
			stop.abort();
		}
	}

	async listTools() {
		const tools: RemoteTool[] = [];
		let cursor: string | undefined;
		do {
			const page: { tools: RemoteTool[]; nextCursor?: string } = await this.request('tools/list', { cursor });
			tools.push(...page.tools);
			cursor = page.nextCursor;
			if (cursor && (!page.tools.length || tools.length > 10000)) throw new Error('MCP 工具列表无效');
		} while (cursor);
		return tools;
	}

	callTool(name: string, args: unknown, signal?: AbortSignal) {
		return this.request<Result>('tools/call', { name, arguments: args }, signal);
	}

	close() {
		this.lifetime.abort();
		return this.stopping ??= this.child ? stopStdio(this.child) : Promise.resolve();
	}
}
