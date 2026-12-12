import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import type { McpServerConfig } from '../../../../types/ai.d.ts';

export interface Frame {
	jsonrpc: '2.0';
	id?: number;
	method?: string;
	params?: unknown;
	result?: unknown;
	error?: unknown;
}

export function openStdio(config: McpServerConfig, receive: (frame: Frame) => void, disconnect: () => void) {
	const child = spawn(config.command!, config.args ?? [], {
		cwd: config.cwd ?? process.cwd(),
		env: { PATH: process.env.PATH, HOME: process.env.HOME, ...config.env },
		detached: process.platform !== 'win32'
	});
	child.on('error', disconnect);
	child.on('exit', disconnect);
	child.stdin.on('error', disconnect);
	child.stderr.on('data', bytes => console.warn('[ai] mcp 诊断字节数', bytes.length));
	const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
	lines.on('close', disconnect);
	lines.on('error', disconnect);
	lines.on('line', line => {
		try { receive(JSON.parse(line)); } catch { console.warn('[ai] mcp 无效帧'); }
	});
	return child;
}

export async function stopStdio(child: ChildProcessWithoutNullStreams) {
	const pid = child.pid;
	if (!pid || child.exitCode !== null || child.signalCode !== null) return;
	const exit = once(child, 'exit').catch(() => {});
	child.stdin.end();
	for (const signal of ['SIGTERM', 'SIGKILL'] as const) {
		await Promise.race([exit, delay(500, undefined, { ref: false })]);
		if (child.exitCode !== null || child.signalCode !== null) return;
		try {
			if (process.platform === 'win32') child.kill(signal);
			else process.kill(-pid, signal);
		} catch { return; }
	}
	await exit;
}

// SSE 事件可能跨越多个网络块，也可能包含多行 data。
export async function readFrames(response: Response, receive: (frame: Frame) => boolean) {
	if (!response.headers.get('content-type')?.includes('text/event-stream')) {
		receive(await response.json() as Frame);
		return;
	}
	if (!response.body) throw new Error('MCP 空响应');
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let buffer = '';
	try {
		while (true) {
			const { done, value } = await reader.read();
			buffer += decoder.decode(value, { stream: !done });
			const events = buffer.split(/\r?\n\r?\n/);
			buffer = events.pop()!;
			for (const event of events) {
				const data = event.split(/\r?\n/).filter(line => line.startsWith('data:'))
					.map(line => line.slice(5).trimStart()).join('\n');
				if (data && receive(JSON.parse(data))) return;
			}
			if (done) break;
		}
	} finally {
		await reader.cancel().catch(() => {});
		reader.releaseLock();
	}
}
