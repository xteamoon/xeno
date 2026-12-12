import type KoaRouter from 'koa-router';
import type aiControllerFactory from '../controller/ai.ts';
import type { XenoApp } from '../../types/app.ts';

type AiController = InstanceType<ReturnType<typeof aiControllerFactory>>;

export default (app: XenoApp, router: KoaRouter): void => {
	const controller = app.controller.ai as AiController;
	router.post('/api/ai/rag/ingest', ctx => controller.ingest(ctx));
	router.post('/api/ai/agent/run', ctx => controller.run(ctx));
	router.post('/api/ai/agent/run/stream', ctx => controller.run(ctx, true));
	router.get('/api/ai/trace/:runId', ctx => controller.trace(ctx));
	router.get('/api/ai/tool/list', ctx => controller.listTools(ctx));
	router.get('/api/ai/agent/graph', ctx => controller.graph(ctx));
	router.get('/api/ai/agent/list', ctx => controller.listAgents(ctx));
	router.post('/api/ai/skill/:name/invoke', ctx => controller.invoke(ctx));
	router.post('/api/ai/chat', ctx => controller.chat(ctx));
	router.post('/api/ai/chat/stream', ctx => controller.chat(ctx, true));
};
