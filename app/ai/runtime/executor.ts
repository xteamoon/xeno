import type { AiAppLike, LlmToolCall, SkillCatalog, ToolCatalog, ToolContext, ToolDefinition } from '../../../types/ai.d.ts';
import { publicSkillError, sanitize } from '../sanitize.ts';
import { validateInput } from '../skill/validate-input.ts';
import { TOOL_TIMEOUT_MS } from './runtime.types.ts';

type Context = Omit<ToolContext, 'app'> & { allowed: ReadonlySet<string> };
export interface CheckedCall {
	callId: string;
	name: string;
	kind: Execution['kind'];
	source?: ToolDefinition['source'];
	input: unknown;
}
type BeforeExecute = (checked: CheckedCall) => Promise<void>;
export interface Execution {
	ok: boolean;
	kind: 'skill' | 'tool';
	source?: ToolDefinition['source'];
	input?: unknown;
	output?: unknown;
	error?: string;
	ms: number;
}

export class Executor {
	private readonly deps: { app: AiAppLike; skills: SkillCatalog; tools: ToolCatalog };
	private readonly timeout: number;

	constructor(deps: Executor['deps'], timeout = TOOL_TIMEOUT_MS) {
		this.deps = deps;
		this.timeout = timeout;
	}

	async execute(call: LlmToolCall, context: Context, before?: BeforeExecute): Promise<Execution> {
		const started = Date.now();
		const { app, skills, tools } = this.deps;
		const { allowed, signal, ...run } = context;
		const { name, arguments: raw } = call.function;
		const result: Execution = { kind: 'tool', ok: false, ms: 0 };
		const fail = (error: string) => ({ ...result, error, ms: Date.now() - started });
		signal?.throwIfAborted();
		if (!allowed.has(name)) return fail('工具未授权');
		const skill = skills.get(name);
		const tool = skill ? undefined : tools.get(name);
		const definition = skill ?? tool;
		if (!definition) return fail('工具不存在');
		result.kind = skill ? 'skill' : 'tool';
		result.source = tool?.source;
		let input: unknown;
		try {
			input = JSON.parse(raw);
		} catch {
			return fail('参数 JSON 无效');
		}
		result.input = sanitize(input);
		const validation = validateInput(definition.inputSchema, input);
		if (!validation.ok) return fail('工具参数无效: ' + validation.errors);
		if (before) {
			await before({ callId: call.id, name, kind: result.kind, source: result.source, input: result.input });
			signal?.throwIfAborted();
		}

		// 计时器只取消本次工具。整个请求取消时必须退出循环，即使工具不响应 signal。
		const timeout = new AbortController();
		const timer = setTimeout(() => timeout.abort(), this.timeout);
		const combined = signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal;
		let abort: () => void;
		const cancelled = new Promise<never>((_, reject) => {
			abort = () => reject(combined.reason);
			combined.addEventListener('abort', abort, { once: true });
		});
		try {
			const pending = definition.execute(input, { ...run, app, signal: combined });
			const output = await Promise.race([pending, cancelled]);
			signal?.throwIfAborted();
			return { ...result, ok: true, ms: Date.now() - started, output: sanitize(output ?? null) };
		} catch (error) {
			signal?.throwIfAborted();
			return fail(timeout.signal.aborted ? '工具执行超时' : publicSkillError(error));
		} finally {
			clearTimeout(timer);
			combined.removeEventListener('abort', abort!);
		}
	}
}
