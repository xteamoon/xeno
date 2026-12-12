/** demo 用 JSON Schema 描述输入，框架负责校验。 */
export type JsonSchema = Record<string, unknown>;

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
	/** demo 声明参数结构，供框架校验输入。 */
	inputSchema: JsonSchema;
	/** demo 实现业务逻辑，框架传入参数和调用上下文并等待结果。 */
	execute(input: unknown, ctx: SkillContext): Promise<unknown>;
}

export interface AgentDefinition {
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
	/** 框架提供的初始化信号，调用方可等待运行时就绪。 */
	ready: Promise<void>;
	/** 框架提供的关闭入口，应用退出时释放运行时资源。 */
	close(): Promise<void>;
}
