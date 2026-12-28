import type { AiRuntime, HitlConfig } from '../../types/ai.d.ts';
import type { XenoApp } from '../../types/app.ts';
import { LlmGateway } from './llm/llm.gateway.ts';
import { SkillScanner } from './skill/skill.scanner.ts';
import { AgentScanner } from './agent/agent.scanner.ts';
import { ToolRegistry } from './tool/tool.registry.ts';
import { builtinTools } from './tool/builtin/index.ts';
import { Planner } from './runtime/planner.ts';
import { Executor } from './runtime/executor.ts';
import { Guardrail } from './guardrail/guardrail.ts';
import { loadGuardrailConfig } from './guardrail/internal/load-guardrail-config.ts';
import { McpLoader } from './mcp/mcp.loader.ts';
import { loadMcpConfig } from './mcp/internal/load-mcp-config.ts';
import { Orchestrator } from './runtime/orchestrator.ts';
import { LangGraphOrchestrator } from './lc-lg-runtime/langgraph/langgraph-orchestrator.ts';
import { LangChainPlanner } from './lc-lg-runtime/langchain/langchain-planner.ts';
import { resolveMaxIterations, resolveMaxDelegateDepth } from './lc-lg-runtime/internal/load-runtime-config.ts';
import { registerDelegateTools } from './multi-agent/supervisor.ts';
import { TraceService } from './trace/trace.service.ts';
import { resolveStore, resolveTraceStore } from './store/internal/load-store-config.ts';
import { FileVectorStore } from './store/file-vector.store.ts';
import { FileMemoryStore } from './store/file-memory.store.ts';
import { Checkpoint } from './memory/checkpoint.ts';
import { ThreadQueue } from './memory/thread-queue.ts';
import { ThreadService } from './memory/thread.service.ts';
import { resolveMaxTurns, resolveThreadQueueOptions } from './memory/internal/load-memory-config.ts';
import { EmbeddingGateway } from './embedding/embedding.gateway.ts';
import { embeddingConfig } from './embedding/internal/load-embedding-config.ts';
import { Retriever } from './rag/retriever.ts';
import { resolveRagOptions } from './rag/internal/load-rag-config.ts';
import { retrieveTool } from './tool/builtin/retrieve.tool.ts';
import { askUser } from './tool/builtin/ask-user.tool.ts';
import { humanPolicy } from './interaction/policy.ts';
import { HitlService } from './interaction/hitl.service.ts';
import { FileInteractionStore } from './store/file-interaction.store.ts';

/** 组合根。后续各层的实例和依赖统一在这里组装。 */
export function createAiRuntime(app: XenoApp): AiRuntime {
	const skills = new SkillScanner();
	skills.scan();
	const tools = new ToolRegistry(skills);
	for (const create of builtinTools) tools.register(create({ app }));
	const { hitl: hitlConfig, store } = (app.config.ai ?? {}) as {
		hitl?: HitlConfig; store?: { interaction?: { path?: string; use?: string } }
	};
	const policy = humanPolicy(hitlConfig);
	if (policy.enabled && !store?.interaction?.path?.trim() && !store?.interaction?.use?.trim()) {
		throw new Error('[ai] 人工介入需要配置 ai.store.interaction');
	}
	if (hitlConfig?.askUser) tools.register(askUser);
	const rag = new Retriever(app, new EmbeddingGateway(app), () => resolveStore(app, 'vector', FileVectorStore));
	if (embeddingConfig(app)) tools.register(retrieveTool(resolveRagOptions(app).tool, rag));
	else if (app.config.ai) console.warn('[ai] 未配置 ai.embedding，retrieve 未启用');
	const agents = new AgentScanner();
	agents.scan();
	const llm = new LlmGateway(app);
	const trace = new TraceService(() => resolveTraceStore(app));
	const planner = new Planner(llm);
	const executor = new Executor({ app, skills, tools, policy });
	const memory = new Checkpoint(() => resolveStore(app, 'memory', FileMemoryStore), resolveMaxTurns(app));
	const guardrail = new Guardrail(loadGuardrailConfig(app));
	const guard = (input: string) => {
		const result = guardrail.check(input);
		if (!result.safe) return { rule: result.reason!, output: '这个请求触发了输入限制，请换一种方式提问。' };
	};
	const queue = new ThreadQueue(resolveThreadQueueOptions(app));
	const hitl = new HitlService({
		agents, trace, queue, policy, guard,
		resolve: () => resolveStore(app, 'interaction', FileInteractionStore),
		resume: (continuation, hooks) => graph.run(continuation.previous.agent, continuation.previous.input, hooks, continuation)
	});
	const deps = { executor, agents, skills, tools, trace, memory, guard, interaction: policy.enabled ? hitl : undefined };
	const threads = new ThreadService(agents, queue, memory, policy.enabled ? hitl.checkPending.bind(hitl) : undefined);
	const nativeOrchestrator = { run: threads.schedule(new Orchestrator({ ...deps, planner })) };
	const graph: LangGraphOrchestrator = new LangGraphOrchestrator(deps, new LangChainPlanner(app), resolveMaxIterations(app));
	const orchestrator = { run: threads.schedule(graph), describe: () => graph.describe() };
	registerDelegateTools(tools, agents, { orchestrator, trace, maxDepth: resolveMaxDelegateDepth(app) });
	// extend 可能先加载 ai 再加载 logger，等同步挂载结束后再访问日志实例。
	const mcp = new McpLoader(loadMcpConfig(app));
	const ready = Promise.resolve().then(async () => {
		if (skills.list().length) {
			app.logger.info('[ai] skills: ' + skills.list().map(skill => skill.name).join(', '));
			app.logger.info('[ai] tools payload: ' + JSON.stringify(skills.toToolsPayload(), null, 2));
		}
		app.logger.info('[ai] tools: ' + tools.listNames().join(', '));
		await mcp.load(tools, app.logger);
		for (const name of hitlConfig?.requireApproval ?? []) {
			if (!skills.get(name) && !tools.get(name)) throw new Error('[ai] 审批策略引用了不存在的工具: ' + name);
		}
		agents.checkReferences(skills, tools);
		app.logger.info('[ai] runtime ready');
	});

	return {
		threads,
		hitl,
		rag,
		skills,
		tools,
		agents,
		llm,
		orchestrator,
		nativeOrchestrator,
		trace,
		ready,
		close: () => mcp.close()
	};
}
