import type { AiRuntime } from '../../types/ai.d.ts';
import type { XenoApp } from '../../types/app.ts';
import { LlmGateway } from './llm/llm.gateway.ts';
import { SkillScanner } from './skill/skill.scanner.ts';
import { AgentScanner } from './agent/agent.scanner.ts';
import { ToolRegistry } from './tool/tool.registry.ts';
import { builtinTools } from './tool/builtin/index.ts';

/** 组合根。后续各层的实例和依赖统一在这里组装。 */
export function createAiRuntime(app: XenoApp): AiRuntime {
	const skills = new SkillScanner();
	skills.scan();
	const tools = new ToolRegistry(skills);
	for (const create of builtinTools) tools.register(create({ app }));
	const agents = new AgentScanner();
	agents.scan();
	// extend 可能先加载 ai 再加载 logger，等同步挂载结束后再访问日志实例。
	const ready = Promise.resolve().then(() => {
		if (skills.list().length) {
			app.logger.info('[ai] skills: ' + skills.list().map(skill => skill.name).join(', '));
			app.logger.info('[ai] tools payload: ' + JSON.stringify(skills.toToolsPayload(), null, 2));
		}
		app.logger.info('[ai] tools: ' + tools.listNames().join(', '));
		agents.checkReferences(skills, tools);
		app.logger.info('[ai] runtime ready');
	});

	return {
		skills,
		tools,
		agents,
		llm: new LlmGateway(app),
		ready,
		async close() {
			// T1 尚未持有需要释放的资源。
		}
	};
}
