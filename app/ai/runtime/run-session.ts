import type {
	AgentCatalog, AgentDefinition, AgentRunner, LlmMessage, LlmToolCall, LlmToolSpec, RunHooks,
	RunResult, SkillCatalog, Step, ToolCatalog, TraceStatus
} from '../../../types/ai.d.ts';
import type { TraceService } from '../trace/trace.service.ts';
import type { Execution, Executor } from './executor.ts';
import { toToolSpec } from '../skill/skill.scanner.ts';
import { AiError } from '../errors.ts';
import type { Checkpoint } from '../memory/checkpoint.ts';
import { appendTurn, ensureThread, toLlmMessages } from '../memory/thread.ts';
import { cleanText, sanitize } from '../sanitize.ts';
import { RunBlocks } from '../blocks/run-blocks.ts';

export interface RuntimeDeps {
	memory?: Checkpoint;
	agents: AgentCatalog;
	skills: SkillCatalog;
	tools: ToolCatalog;
	trace: TraceService;
	executor: Executor;
	guard?: (input: string) => { rule: string; output: string } | undefined;
}

export interface Session {
	runId: string;
	agent: AgentDefinition;
	messages: LlmMessage[];
	tools: LlmToolSpec[];
	hooks: RunHooks;
	blocks?: RunBlocks;
	record(step: Omit<Step, 'at' | 'agent'>, callId?: string): Promise<Step>;
	execute(call: LlmToolCall, position?: { round: number; index: number }): Promise<Execution>;
}

export type Answer = { output: string; status: 'completed' | 'limited' };

export function summary(value: unknown): unknown {
	if (value === undefined) return;
	const safe = sanitize(value);
	const text = JSON.stringify(safe);
	return Buffer.byteLength(text) > 2048 ? Buffer.from(text).subarray(0, 2045).toString('utf8') + '…' : safe;
}

// 一次运行的生命周期不依赖具体的循环实现。上下文全部在 run 的局部作用域里。
export abstract class AgentLifecycle implements AgentRunner {
	protected readonly deps: RuntimeDeps;
	protected readonly structured: boolean = false;

	constructor(deps: RuntimeDeps) {
		this.deps = deps;
	}

	protected abstract iterate(session: Session): Promise<Answer>;

	protected declarations(agent: AgentDefinition): LlmToolSpec[] {
		const { skills, tools } = this.deps;
		const specs = skills.toToolsPayload(agent.skills);
		for (const name of agent.tools) {
			const tool = tools.get(name);
			if (tool) specs.push(toToolSpec(tool));
		}
		return specs;
	}

	async run(agentName: string, input: string, hooks: RunHooks): Promise<RunResult> {
		const { agents, trace, executor, guard } = this.deps;
		const agent = agents.get(agentName);
		if (!agent) throw new AiError('agent not found: ' + agentName, 40402);
		if (!hooks.userId?.trim()) throw new AiError('请重新登录');
		const scope = { userId: hooks.userId, agent: agentName };
		const threadId = ensureThread(hooks.threadId);
		const memory = hooks.parentRunId || hooks.depth ? undefined : this.deps.memory;
		const runId = trace.start(hooks.userId, agentName, input, threadId, hooks.parentRunId);
		const steps: Step[] = [];
		const blocks = this.structured ? new RunBlocks(hooks.onBlock) : undefined;
		let status: TraceStatus = 'error';
		let output = '';
		const result = (): RunResult => blocks
			? { runId, threadId, output, steps, status, blocks: blocks.items }
			: { runId, threadId, output, steps };
		const record: Session['record'] = async (data, callId) => {
			hooks.signal?.throwIfAborted();
			const step = sanitize({ ...data, at: Date.now(), agent: agentName });
			steps.push(step);
			trace.addStep(runId, step);
			await hooks.onStep?.(step);
			await blocks?.step(step, callId);
			return step;
		};
		try {
			hooks.signal?.throwIfAborted();
			const blocked = guard?.(input);
			if (blocked) {
				await record({ type: 'guardrail', name: blocked.rule, status: 'blocked', round: 1 });
				status = 'blocked';
				output = cleanText(blocked.output);
				await blocks?.text(1, output);
				return result();
			}
			const messages: LlmMessage[] = [];
			if (agent.prompt) messages.push({ role: 'system', content: agent.prompt });
			const checkpoint = await memory?.load(scope, threadId);
			hooks.signal?.throwIfAborted();
			if (checkpoint) messages.push(...toLlmMessages(checkpoint));
			const user = cleanText(input);
			messages.push({ role: 'user', content: user });
			const tools = this.declarations(agent);
			const allowed = new Set(tools.map(tool => tool.function.name));
			const answer = await this.iterate({
				agent, messages, tools, hooks, runId, record, blocks,
				execute: (call, position) => executor.execute(call, {
					allowed, userId: hooks.userId, runId, agent: agentName, signal: hooks.signal,
					depth: hooks.depth ?? 0, onStep: hooks.onStep
				}, blocks && position ? checked => blocks.use(position.round, { ...checked, input: summary(checked.input) }) : undefined)
			});
			hooks.signal?.throwIfAborted();
			output = cleanText(answer.output);
			if (answer.status === 'limited') await blocks?.text((steps.at(-1)?.round ?? 0) + 1, output);
			if (checkpoint) await memory?.save(scope, appendTurn(checkpoint, user, output));
			status = answer.status;
			return result();
		} catch (error) {
			if (hooks.signal?.aborted) status = 'aborted';
			throw error;
		} finally {
			if (blocks) trace.attach(runId, blocks.items);
			await trace.finish(runId, output, status);
		}
	}
}
