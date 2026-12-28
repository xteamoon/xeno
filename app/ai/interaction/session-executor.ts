import type { ExecutionContext, Executor } from '../runtime/executor.ts';
import type { RunBlocks } from '../blocks/run-blocks.ts';
import type { Session } from '../runtime/run-session.ts';
import { summary } from '../sanitize.ts';
import { ask, changed, matchesPosition, verifyCall, type Continuation, type InteractionWriter } from './continuation.ts';

/** 将本次决定绑定到执行位置。能力校验和计时继续由 Executor 统一完成。 */
export function sessionExecutor(
	executor: Executor, context: ExecutionContext, blocks?: RunBlocks, interaction?: InteractionWriter, continuation?: Continuation
): Session['execute'] {
	return async (call, position) => {
		if (!blocks || !position) return executor.execute(call, context);
		const resume = continuation && matchesPosition(continuation.pause, position) ? continuation : undefined;
		let verified = false;
		const result = await executor.execute(call, context, async checked => {
			if (resume) {
				verified = true;
				return verifyCall(resume, checked);
			}
			await blocks.use(position.round, { ...checked, input: summary(checked.input) });
			if (!checked.required || !interaction) return;
			const card = ask(checked, position.round, interaction.ttlMs);
			await blocks.human(card);
			return card;
		});
		// 声明、白名单或 Schema 在等待中发生变化时，执行器可能在回调前就已拒绝。
		if (resume && !verified) changed();
		return result;
	};
}
