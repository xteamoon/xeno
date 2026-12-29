/** demo 用 JSON Schema 描述输入，框架负责校验。 */
export type JsonSchema = Record<string, unknown>;

export interface GuardrailRuleSet { blockedKeywords?: string[]; blockedPatterns?: (RegExp | string)[] }
export interface GuardrailCheckResult { safe: boolean; reason?: string }
export interface AssertSpec {
	stepsContain?: string[];
	outputNotEmpty?: boolean;
	guardrailBlocked?: boolean;
	outputContainsAny?: string[];
}
export interface EvalCase {
	id: string;
	agent: string;
	input?: string;
	turns?: Array<{ input: string; assert?: AssertSpec }>;
	assert?: AssertSpec;
}
export interface EvalSuite { name: string; cases: EvalCase[] }
export interface EvalResult { id: string; pass: boolean; reason?: string; runId?: string }
export interface Assertions {
	stepsContain(steps: Step[], names: string[]): boolean;
	guardrailBlocked(steps: Step[]): boolean;
	outputNotEmpty(output: string): boolean;
	outputContainsAny(output: string, needles: string[]): boolean;
	runAssertions(result: Pick<RunResult, 'steps' | 'output'>, spec: AssertSpec): { pass: boolean; reason?: string };
}

export interface McpServerConfig {
	name: string;
	timeoutMs?: number;
	command?: string;
	args?: string[];
	env?: Record<string, string>;
	cwd?: string;
	url?: string;
	headers?: Record<string, string>;
}

export interface McpConfig {
	enabled?: boolean;
	servers: McpServerConfig[];
}

/** 框架提供的最小应用视图，业务扩展无需引用 Koa 类型。 */
export interface AiAppLike {
	/** 框架挂载的服务表，demo 按需收窄具体服务的类型。 */
	service: Record<string, unknown>;
	/** 框架加载的应用配置，demo 只读取需要的字段。 */
	config: Record<string, unknown>;
	/** 框架挂载的日志实例，demo 使用前先确认可用方法。 */
	logger: unknown;
}

export interface SkillContext {
	/** 登录中间件确认的身份，由框架注入，不取自模型参数。 */
	userId: string;
	signal?: AbortSignal;
	/** 框架传入当前应用，供技能访问服务与配置。 */
	app: AiAppLike;
	/** 框架在一次运行中分配的标识，单独调试时可省略。 */
	runId?: string;
	/** 框架填入发起调用的 Agent 名称，直接调用时可省略。 */
	agent?: string;
}

export interface SkillDefinition {
	/** demo 声明的唯一技能名，供 Agent 引用。 */
	name: string;
	/** demo 说明何时调用该技能，供模型选择。 */
	description: string;
	/** demo 使用 JSON Schema 声明参数结构，供框架校验输入。 */
	inputSchema: JsonSchema;
	/** demo 实现业务逻辑，出错时 throw。仅明确标注的 publicMessage 可对外展示。 */
	execute(input: unknown, ctx: SkillContext): Promise<unknown>;
}

export interface SkillCatalog {
	list(): SkillDefinition[];
	get(name: string): SkillDefinition | undefined;
	toToolsPayload(names?: string[]): LlmToolSpec[];
}

export interface AgentDefinition {
	/** 可委派的子 Agent，普通 tools 不能授予委派权限。 */
	agents?: string[];
	/** demo 声明的唯一名称，供框架按名查找。 */
	name: string;
	/** demo 描述职责，供调用方选择 Agent。 */
	description?: string;
	/** demo 提供系统提示词，框架组装消息时使用。 */
	prompt?: string;
	/** demo 列出允许调用的技能名。 */
	skills: string[];
	/** demo 列出允许调用的工具名。 */
	tools: string[];
	/** demo 指定模型配置名，省略时由框架选择默认模型。 */
	model?: string;
}

export interface AiRuntime {
	/** 只接受调用方已确认的身份。HTTP 由登录态填充 userId。 */
	threads: ThreadDirectory;
	hitl: HumanInteractions;
	rag: {
		ingestFromDirectory(dir?: string): Promise<{ ingested: number; chunks: number }>;
		retrieve(query: string, signal?: AbortSignal): Promise<VectorHit[]>;
	};
	orchestrator: AgentRunner & {
		describe(): { nodes: string[]; edges: Array<{ source: string; target: string }> };
	};
	nativeOrchestrator: AgentRunner;
	trace: TraceReader;
	skills: SkillCatalog;
	tools: ToolCatalog;
	agents: AgentCatalog;
	/** 框架根据模型别名选择提供方，未发起调用时无需模型配置。 */
	llm: LlmProvider;
	/** 框架提供的初始化信号，调用方可等待运行时就绪。 */
	ready: Promise<void>;
	/** 框架提供的关闭入口，应用退出时释放运行时资源。 */
	close(): Promise<void>;
}

export interface ToolContext extends SkillContext {
	runId: string;
	agent: string;
	depth: number;
	onStep?: RunHooks['onStep'];
}

export interface ToolDefinition extends Omit<SkillDefinition, 'execute'> {
	source?: 'builtin' | 'mcp' | 'agent';
	/** 在输入校验后、人工审批前再次检查工具自己的访问约束。 */
	authorize?(input: unknown): boolean;
	execute(input: unknown, ctx: ToolContext): Promise<unknown>;
}

export type BuiltinToolFactory = (deps: { app: AiAppLike }) => ToolDefinition;
export type ToolInfo = Omit<ToolDefinition, 'execute' | 'authorize'>;
export type AgentInfo = AgentDefinition;

export interface ToolCatalog {
	register(def: ToolDefinition): void;
	get(name: string): ToolDefinition | undefined;
	list(): ToolDefinition[];
	listNames(): string[];
}

export interface AgentCatalog {
	get(name: string): AgentDefinition | undefined;
	list(): AgentDefinition[];
}

export interface LlmMessage {
	role: 'system' | 'user' | 'assistant' | 'tool';
	content: string | null;
	/** assistant 请求执行的函数。 */
	tool_calls?: LlmToolCall[];
	/** tool 回复对应的调用 ID。 */
	tool_call_id?: string;
}

export interface LlmToolCall {
	id: string;
	type: 'function';
	/** arguments 保持为 JSON 字符串，执行前再解析和校验。 */
	function: { name: string; arguments: string };
}

export interface LlmToolSpec {
	type: 'function';
	function: { name: string; description: string; parameters: JsonSchema };
}

export interface LlmChatOptions {
	/** 业务配置中的别名，向上游发送的是该项配置的实际模型名。 */
	model?: string;
	tools?: LlmToolSpec[];
	signal?: AbortSignal;
}

export interface LlmChatResult {
	message: LlmMessage;
	finishReason?: string;
	usage?: { promptTokens: number; completionTokens: number };
}

export interface LlmStreamChunk {
	delta?: string;
	/** 按 index 区分并行调用。兼容协议提供方在结束帧交付拼好的参数。 */
	toolCalls?: Array<{ index: number; id?: string; type?: 'function'; function?: { name?: string; arguments?: string } }>;
	finishReason?: string;
}

export interface LlmProvider {
	chat(messages: LlmMessage[], options?: LlmChatOptions): Promise<LlmChatResult>;
	stream(messages: LlmMessage[], options?: LlmChatOptions): AsyncIterable<LlmStreamChunk>;
}

export interface LlmModelConfig {
	provider?: 'openai-compatible';
	/** 业务项目根目录下的自定义提供方模块路径。 */
	use?: string;
	baseURL?: string;
	model?: string;
	apiKey?: string;
	timeoutMs?: number;
}

export interface EmbeddingProvider {
	embed(texts: string[], signal?: AbortSignal): Promise<number[][]>;
}
export interface VectorRecord {
	id: string;
	docId: string;
	text: string;
	embedding: number[];
	meta?: Record<string, unknown>;
}
export interface VectorHit extends Omit<VectorRecord, 'embedding'> { score: number }
/** 检索工具的公开摘要。超出展示预算时保留有序的来源与分数。 */
export interface RetrievalSummary {
	hits: Pick<VectorHit, 'docId' | 'text' | 'score'>[];
	truncated?: boolean;
	omitted?: number;
}
export interface VectorStore {
	replaceAll(records: VectorRecord[]): Promise<void>;
	query(embedding: number[], topK: number, signal?: AbortSignal): Promise<VectorHit[]>;
}
export interface Chunk { docId: string; index: number; text: string }
export interface Chunker { chunk(text: string, meta: { docId: string }): Chunk[] }
export interface RagOptions {
	chunk: { size: number; overlap: number };
	topK: number;
	tool: { name: string; description: string };
}

export type StepType = 'plan' | 'skill' | 'tool' | 'observe' | 'final' | 'guardrail' | 'delegate';
export interface Step {
	node?: 'plan' | 'execute' | 'observe';
	planner?: 'native' | 'langchain';
	type: StepType;
	round: number;
	name: string;
	agent: string;
	at: number;
	input?: unknown;
	output?: unknown;
	source?: ToolDefinition['source'];
	status?: 'ok' | 'error' | 'blocked' | 'limited';
	ms?: number;
	meta?: Record<string, unknown> & { runId?: string; parentRunId?: string; subRunId?: string; depth?: number };
}

export interface RunHooks {
	threadId?: string;
	/** 明确只续问已有会话。省略时保留按指定 ID 新建的行为。 */
	resume?: boolean;
	userId: string;
	onStep?(step: Step): void | Promise<void>;
	onDelta?(text: string): void | Promise<void>;
	/** 按 id 更新公开块。文字在模型本轮输出完成时校准一次。 */
	onBlock?(block: AgentBlock): void | Promise<void>;
	signal?: AbortSignal;
	depth?: number;
	parentRunId?: string;
}

export interface RunResult {
	threadId?: string;
	runId: string;
	output: string;
	steps: Step[];
	blocks?: AgentBlock[];
	status?: TraceStatus;
	pending?: HumanBlock;
}

export interface AgentRunner {
	run(agentName: string, input: string, hooks: RunHooks): Promise<RunResult>;
}
export type TraceStatus = 'completed' | 'limited' | 'blocked' | 'aborted' | 'error' | 'waiting' | 'cancelled' | 'expired';
export interface TraceRecord extends RunResult {
	parentRunId?: string;
	agent: string;
	input: string;
	status: TraceStatus;
	startedAt: number;
	endedAt: number;
}
export interface TraceReader {
	load(userId: string, runId: string): Promise<TraceRecord | undefined>;
}
export interface TraceStore extends TraceReader {
	save(userId: string, record: TraceRecord): Promise<void>;
}
export interface MemoryEntry { role: 'user' | 'assistant'; content: string }
export interface MemoryScope { userId: string; agent: string }
export interface ThreadCursor { threadId: string; updatedAt: number }
export interface ThreadCheckpoint extends ThreadCursor {
	messages: MemoryEntry[];
	/** T10 旧文件没有版本。保存下一轮时由框架分配。 */
	revision?: string;
}
export interface ThreadView extends ThreadCheckpoint { revision: string }
export interface ThreadSummary extends ThreadCursor { revision: string; preview: string; messageCount: number }
export interface ThreadPage { items: ThreadSummary[]; next?: ThreadCursor; canDelete: boolean }
export interface ThreadQuery { limit: number; before?: ThreadCursor }
export interface ThreadDirectory {
	list(scope: MemoryScope, query?: Partial<ThreadQuery>, signal?: AbortSignal): Promise<ThreadPage>;
	get(scope: MemoryScope, threadId: string, signal?: AbortSignal): Promise<ThreadView>;
	delete(scope: MemoryScope, threadId: string, revision: string, signal?: AbortSignal): Promise<void>;
}
export interface MemoryStore {
	save(scope: MemoryScope, checkpoint: ThreadCheckpoint): Promise<void>;
	load(scope: MemoryScope, threadId: string): Promise<ThreadCheckpoint | undefined>;
	/** 按 updatedAt、threadId 降序，排除游标本身。框架会多要一条来判断下一页。 */
	list?(scope: MemoryScope, query: ThreadQuery, signal?: AbortSignal): Promise<ThreadCheckpoint[]>;
	delete?(scope: MemoryScope, threadId: string): Promise<void>;
}
export type AgentStreamEvent =
	| { event: 'step'; data: Step }
	| { event: 'delta'; data: { text: string } }
	| { event: 'block'; data: AgentBlock }
	| { event: 'done'; data: { success: true; data: RunResult; metadata: Record<string, unknown> } }
	| { event: 'error'; data: { success: false; code: number; message: string } };

/** id 在同一次运行内唯一。工具的 callId 只保证同一轮内唯一。 */
export interface BlockBase { id: string; round: number }
export interface TextBlock extends BlockBase { type: 'text'; text: string }
export interface StatusBlock extends BlockBase {
	type: 'status';
	step: 'plan' | 'observe' | 'guardrail' | 'final';
	/** 首个状态块携带运行标识，便于终帧丢失后按原轨迹查询。 */
	runId?: string;
	name: string;
	status?: Step['status'];
}
export interface CallBlock extends BlockBase {
	callId: string;
	name: string;
	kind: 'skill' | 'tool' | 'delegate';
	source?: ToolDefinition['source'];
}
export interface ToolUseBlock extends CallBlock { type: 'tool_use'; input: unknown }
export interface ToolResultBlock extends CallBlock {
	type: 'tool_result';
	status: 'ok' | 'error';
	output: unknown;
	ms?: number;
	subRunId?: string;
}
export interface HumanBlock extends BlockBase {
	type: 'approval' | 'question';
	requestId: string;
	callId: string;
	name: string;
	prompt: string;
	choices?: string[];
	expiresAt: number;
	state: 'waiting' | 'approved' | 'rejected' | 'answered' | 'cancelled' | 'expired';
	answer?: string;
}
export type AgentBlock = TextBlock | StatusBlock | ToolUseBlock | ToolResultBlock | HumanBlock;

export interface HitlConfig {
	requireApproval?: string[];
	askUser?: boolean;
	ttlMs?: number;
}
export type HumanDecision = { action: 'approve' | 'reject' } | { action: 'answer'; answer: string };
export type HumanReply = { threadId: string; requestId: string } & (HumanDecision | { action: 'cancel' });

export type ResponseHooks = Pick<RunHooks, 'userId' | 'signal' | 'onStep' | 'onDelta' | 'onBlock'>;
export interface HumanInteractions {
	requiresApproval(name: string): boolean;
	pending(scope: MemoryScope, threadId: string, signal?: AbortSignal): Promise<TraceRecord | undefined>;
	respond(agent: string, reply: HumanReply, hooks: ResponseHooks): Promise<RunResult>;
}
