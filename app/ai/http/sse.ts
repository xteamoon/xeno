import { once } from 'node:events';
import { PassThrough } from 'node:stream';
import type { Context } from 'koa';

// POST 请求体读完并不代表浏览器已离开，应观察响应的 close。
export function responseSignal(ctx: Context): AbortSignal {
	if (ctx.res.destroyed && !ctx.res.writableFinished) return AbortSignal.abort();
	const controller = new AbortController();
	ctx.res.once('close', () => {
		if (!ctx.res.writableFinished) controller.abort();
	});
	return controller.signal;
}

export function openSse(ctx: Context, signal = responseSignal(ctx)) {
	const stream = new PassThrough();
	ctx.set('Content-Type', 'text/event-stream; charset=utf-8');
	ctx.set('Cache-Control', 'no-cache');
	ctx.set('Connection', 'keep-alive');
	ctx.body = stream;
	let terminal = false;
	signal.addEventListener('abort', () => stream.destroy(), { once: true });

	async function send(event: 'delta' | 'step' | 'block' | 'done' | 'error', data: unknown): Promise<void> {
		if (signal.aborted || terminal || stream.destroyed || stream.writableEnded) return;
		const frame = 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n';
		terminal = event === 'done' || event === 'error';
		if (!stream.write(frame)) {
			// 客户端读得慢时暂停生产，断开时解除等待。
			await once(stream, 'drain', { signal }).catch(error => {
				if (!signal.aborted) throw error;
			});
		}
	}

	function close(): void {
		if (!stream.destroyed && !stream.writableEnded) stream.end();
	}
	return { send, close, signal };
}
