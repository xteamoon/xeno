import type { AiRuntime } from '../../types/ai.d.ts';
import type { XenoApp } from '../../types/app.ts';
import { LlmGateway } from './llm/llm.gateway.ts';

/** 组合根。后续各层的实例和依赖统一在这里组装。 */
export function createAiRuntime(app: XenoApp): AiRuntime {
	// extend 可能先加载 ai 再加载 logger，等同步挂载结束后再访问日志实例。
	const ready = Promise.resolve().then(() => {
		app.logger.info('[ai] runtime ready');
	});

	return {
		llm: new LlmGateway(app),
		ready,
		async close() {
			// T1 尚未持有需要释放的资源。
		}
	};
}
