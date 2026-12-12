# Part3 plan · Agent Runtime Harness

> 技术方案。回答：怎么拆层、改哪、对照怎么做。
> 需求见 spec.md，顺序见 tasks.md，施工单见 steps.md，原理练习见 learn.md。
> 前置：Part2（TypeScript）已完成。课程原版施工单（Nest 架构）见 pre-steps.md。

## 改哪 / 不改哪

T0 对照 Part2 回归记录，在 Node 24 下确认 `elpis-demo` 通过 npm 的 `file:../xeno` 链接源码。另建同级 `agent-demo` 完成 L0，用临时配置测试读取和报错。练习场无需引入框架，密钥在 L1 前由使用者自行配置。

| 改 | 不改 |
|----|------|
| 新建 `types/ai.d.ts`（契约唯一真源）、`app/ai/` 分层目录（TS，ESM） | `serverStart()` / `frontendBuild()` 签名 |
| `app/extend/ai.ts`（挂 `app.ai`）、`app/controller/ai.ts`、`app/router/ai.ts`、`app/router-schema/ai.ts` | 现有 API 路径与返回码（442 / 445 / 446 / 50000） |
| `xeno-core/loader/config.ts`：只深合并 `ai`；`app/middleware/api-params-verify.ts` 收窄请求日志；demo 登录中间件传递身份（T2） | 非 AI 配置覆盖语义、旧接口校验与响应、Part1 `.tpl` / 双终端 / 9002 脚本 |
| `xeno.ts` 追加导出 `ai.assertions`（T11）；`package.json` 追加 `types` 字段与 LangChain 依赖 | 框架 `moduleType` 枚举、`xeno/app/pages/**` |
| demo：`app/skills` `app/agents` `app/prompts` `app/llm-providers` `app/eval`、`config` 的 `ai` 段、`data/`、`scripts/eval.js`、Agent 页面与菜单 | Part2 的路径规则、入口桥、可擦除语法约束 |

## 与课程原版（pre-steps.md，Nest）的对照

pre-steps.md 是课程的原版施工单，按 Nest 写的。xeno 在 Part2 决定不用 Nest，所以概念一一翻译成 Koa + 纯 TS：

| 课程原版（Nest） | xeno（Koa + TS） |
|------|------|
| `ai.module.ts` / 各 `*.module.ts` 装配 | `app/ai/index.ts` 的 `createAiRuntime(app)`：**组合根**，在一个函数里手动 new 出各层并传依赖 |
| `ai.controller.ts` | `app/controller/ai.ts` + `app/router/ai.ts` + `app/router-schema/ai.ts`（框架现有约定，loader 自动加载） |
| `@Injectable` / `ModuleRef` / 注入 token | 构造参数显式传依赖（谁需要什么，在组合根里一眼看见） |
| `onModuleInit` / `onModuleDestroy` | `app.ai.ready`（Promise，异步初始化如 MCP 连接）/ `app.ai.close()`（关子进程）+ 进程信号钩子 |
| `ConfigService.get('ai')` | `app.config.ai`（T2 仅对 `ai` 深合并） |
| `dist/skills/**/*.skill.js` + `build:modules` | `app/skills/**/*.skill.{js,ts}` 直接加载（Node 原生类型剥离），**无构建** |
| `promptFile` 路径由扫描器解析 | agent 文件里 `import prompt from '../prompts/x.prompt.ts'`，类型检查覆盖得到 |
| `execute(input: unknown, ctx: SkillContext)` 逐个标参数 | `const skill: SkillDefinition = { ... }` 整体标注，参数类型自动推断（不标注则 TS7006） |
| `app/modules/eval/`（Nest module） | demo `app/controller|router|router-schema/eval.js`（Koa 约定） |
| 预览页放 `complex-view/agent-preview` | demo 页面统一 `app/pages/dashboard/<name>/<name>.vue`（对齐 demo 现有 `todo/todo.vue`） |
| xeno `npm run build` + `npm link` | xeno 无需 build（`file:` 链接直跑 `.ts`）；发布前 `npm run verify:pack` |

课程用于对照概念；当前实现以本目录的 Koa 合同为准，尤其是身份、文件访问范围与失败处理。

## 分层

```
types/
  ai.d.ts              Agent 全部契约（纯类型，唯一真源），按任务逐步补充
  public.d.ts          对外类型入口（package.json "types"），re-export ai.d.ts
app/ai/
  README.md            分层地图：目录 · 职责 · 由哪个任务填
  index.ts             createAiRuntime(app)：组合根，返回 AiRuntime
  http/sse.ts          SSE 写出工具（T2）
  llm/                 LLM 网关 + OpenAI 兼容 Provider + 配置解析（T2）
  skill/               扫描 demo app/skills，转成 tools 声明（T3）
  tool/                Tool 注册表 + 内置工具（每个文件一把）（T4，T9 加 retrieve）
  agent/               扫描 demo app/agents（纯声明）（T4）
  runtime/             自研 ReAct：planner / executor / orchestrator（T5，T12 起冻结为对照教材）
  trace/               runId 级步骤记录（旁路，不参与决策）（T5）
  store/               Trace / Memory / Vector 的 file 参考实现 + 配置解析（T5 / T9 / T10）
  mcp/                 MCP 客户端（stdio + HTTP）+ 适配成 Tool（T8）
  embedding/           Embedding 网关 + OpenAI 兼容实现（T9）
  rag/                 切分 / 灌库 / 检索（T9）
  memory/              Thread（窗口）+ Checkpoint（持久化）（T10）
  guardrail/           循环前输入检查（T11）
  eval/assertions.ts   断言纯函数（T11）
  lc-lg-runtime/       LangChain Planner + LangGraph 编排（T12，HTTP 生产路径）
  multi-agent/         子 Agent 作为工具的委派（T13）
app/extend/ai.ts       app.ai = createAiRuntime(app)
app/controller/ai.ts   /api/ai/* 控制器
app/router/ai.ts       /api/ai/* 路由
app/router-schema/ai.ts  /api/ai/* 参数校验（不合法返回 442）
```

## 三种复用方式

| 方式 | 适用 | 示例 |
|------|------|------|
| **扫描注册** | demo 写声明文件，框架启动时扫 | `app/skills/*.skill.ts`、`app/agents/*.agent.ts` |
| **接口 + 换实现** | 框架定契约，demo 用 `use:` 指向自己的实现 | `ai.llm.models.mock.use`、`ai.store.trace.use` |
| **纯框架逻辑** | 与业务无关的编排与协议 | Orchestrator、SSE、Guardrail 钩子、MCP 客户端、断言库 |

`use:` 统一纪律：值是**相对 demo 项目根的文件路径字符串**（如 `'app/llm-providers/mock.provider.ts'`），框架用 `loadModule` 加载，取默认导出的 class，以该配置项为参数 new 出实例。配置里只放数据（字符串、数字、数组、正则），不放 class / 函数，深合并才可预测。

## 装配方式（组合根）

- `app/extend/ai.ts`：`export default (app) => createAiRuntime(app)`，extend loader 把返回值挂到 `app.ai`
- `xeno-core/index.ts` 顺序为 controller → service → config → extend。Controller 在处理请求时才取 `app.ai`；组合根能读配置，但不能假定同批的 `app.logger` 已挂载。启动日志等 extend 全部挂载后再写。
- **同步部分**（扫描 skill / agent、注册内置工具）在 `createAiRuntime` 里完成；**异步部分**（MCP 连接、启动日志汇总）放进 `app.ai.ready`
- `app/controller/ai.ts` 先核验身份与权限，再 `await app.ai.ready`。可选 MCP 单服连接失败只禁用该服；重复声明、委派环等本地定义错误同步报错。无 `ai` 配置时不连接外部服务、不创建目录、不注册进程钩子。
- `app.ai.close()`：关闭 MCP 子进程等资源；在 `SIGINT` / `SIGTERM` / `SIGUSR2`（nodemon 重启）时调用，避免残留子进程
- 依赖方向：`controller → app.ai（组合根暴露的对象）→ 各层`；各层之间只通过构造参数传依赖，**不 import 别的层的单例**

## 契约文件（types/ai.d.ts）

纯类型，零运行时；自包含（不 import 框架 `.ts` 实现文件，不依赖 demo 没装的类型包）。按任务逐步补：

| 任务 | 加入的类型 |
|------|------|
| T1 | `SkillContext` · `SkillDefinition` · `AgentDefinition` · `AiRuntime`（最小形状） |
| T2 | `LlmMessage` · `LlmToolCall` · `LlmToolSpec` · `LlmChatOptions` · `LlmChatResult` · `LlmStreamChunk` · `LlmProvider` · `LlmModelConfig` |
| T4 | `ToolContext` · `ToolDefinition` · `BuiltinToolFactory` · `ToolInfo` · `AgentInfo` |
| T5 | `StepType` · `Step` · `RunResult` · `TraceRecord` · `TraceStore` · SSE 事件类型 |
| T8 | `McpConfig` · `McpServerConfig` |
| T9 | `EmbeddingProvider` · `VectorRecord` · `VectorHit` · `VectorStore` · `Chunk` · `Chunker` · `RagOptions` |
| T10 | `MemoryEntry` · `ThreadCheckpoint` · `MemoryStore`；`RunResult.threadId` |
| T11 | `GuardrailRuleSet` · `GuardrailCheckResult` · `EvalCase` · `EvalSuite` · `AssertSpec` |
| T13 | `AgentDefinition.agents`；`Step.meta.subRunId` |

xeno 内部 `import type { X } from '../../types/ai.d.ts'`；demo `import type { X } from 'xeno'`（`package.json` 的 `"types": "./types/public.d.ts"`）。每次扩展契约同步从 `public.d.ts` 导出；T1 验两仓 typecheck，T14 在安装 tgz 的 demo 副本再验类型与运行时导出。

## 配置（demo `config/config.default.js` 的 `ai` 段）

```js
ai: {
  access:    { operators: [] },                                                     // T2，demo 的管理账号 ID 列表，默认无权限
  llm: {                                                     // T2
    default: 'qwen',
    models: {
      qwen:     { provider: 'openai-compatible', baseURL: '...', model: '...', apiKey: 'xxxx' },
      deepseek: { provider: 'openai-compatible', baseURL: '...', model: '...', apiKey: 'xxxx' },
      mock:     { use: 'app/llm-providers/mock.provider.ts' },
      local:    { use: 'app/llm-providers/local.provider.ts' },
    },
  },
  tool:      { serviceInvoke: { allow: ['project.getList'] } },                    // T4
  store: {
    trace:  { driver: 'file', path: './data/trace' },                                // T5
    vector: { driver: 'file', path: './data/vector', fixturesPath: './data/fixtures' }, // T9
    memory: { driver: 'file', path: './data/memory', maxTurns: 20 },                 // T10
  },
  mcp:       { enabled: true, servers: [{ name: 'filesystem', command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', './data/fixtures'] }] }, // T8
  embedding: { default: '...', batchSize: 10, models: { ... } },                     // T9
  rag:       { chunk: { size: 500, overlap: 80 }, topK: 4, tool: { description: '...' } }, // T9
  guardrail: { blockedKeywords: [...], blockedPatterns: [/.../i] },                  // T11
  eval:      { casesGlob: '...', reportPath: './data/eval/report.json', apiBase: '...' }, // T11（框架不读）
  runtime:   { maxIterations: 5, maxDelegateDepth: 2 },                              // T12 / T13
}
```

- **仅 `ai` 深合并**（T2）：框架 default → demo default → demo `config.<env>.js`。普通对象递归合并，数组、正则、函数、class 实例、null 整体替换；不修改入参。其他键仍按顶层覆盖；三层都没有 `ai` 时不补空对象。
- `config.local.js` 与 default **同一套结构**，只沿原路径覆盖 `apiKey`（如 `ai.llm.models.qwen.apiKey`）；不另起 keys 表、不用 `apiKeyRef` 间接引用
- 每层一个 `internal/load-*-config.ts` 负责读本层配置、给默认值、报明确错误。`access` 和 `eval` 只由 demo 读取。

## 模型接入

- 框架只有**一份** `openai-compatible` Provider：`POST {baseURL}/chat/completions`，覆盖大部分厂商；源码里不出现任何厂商名
- 选型：`ai.llm.default`，改一行换模型；请求可用 `options.model` 指定别的模型名
- `apiKey` 缺失或仍是占位 `'xxxx'` → 抛明确错误（指出该填哪个配置路径），不静默发请求
- 框架没有的协议：demo 在 `app/llm-providers/` 实现 `LlmProvider`，用 `use:` 接入（mock / local 都走这条）
- Provider 两个方法：`chat()` 非流式；`stream()` 流式，产出文本增量与 tool_calls 增量（按 index 拼接），UTF-8 跨块安全

## HTTP 面

| 方法 · 路径 | 任务 | 请求体 | 响应 `data` |
|------|------|------|------|
| `POST /api/ai/chat` | T2 | `{ message }` | `{ output, model }` |
| `POST /api/ai/chat/stream` | T2 | 同上 | SSE：`delta` … → `done`（= 上一行的完整响应体）/ `error` |
| `POST /api/ai/skill/:name/invoke` | T3 | skill 的 input | `execute` 返回值 |
| `GET /api/ai/tool/list` | T4 | — | `ToolInfo[]`（`name` · `description` · `inputSchema` · `source`） |
| `GET /api/ai/agent/list` | T4 | — | `AgentInfo[]` |
| `POST /api/ai/agent/run` | T5 | `{ agent, input }`（T10 起可传 `threadId`） | `{ runId, output, steps }`（T10 起含 `threadId`） |
| `POST /api/ai/agent/run/stream` | T5 | 同上 | SSE：`delta` / `step` … → `done`（= 上一行的完整响应体）/ `error` |
| `GET /api/ai/trace/:runId` | T5 | — | `TraceRecord` |
| `POST /api/ai/rag/ingest` | T9 | `{ path? }` | `{ ingested, chunks }` |
| `GET /api/ai/agent/graph` | T12 | — | `{ nodes, edges }` |

- JSON 沿用 `app/controller/base.ts`：成功为 `{ success: true, data, metadata }`（metadata 默认 `{}`），失败为 `{ success: false, message, code }`。全部经登录 + 验签。
- 业务码：442 HTTP 参数或直接 invoke 输入非法 · 40301 无管理权限 · 40401 skill 不存在 · 40402 agent 不存在 · 40403 trace 不存在或无权查看 · 50000 其他。循环内工具参数错误是 observation，不是 HTTP 442。
- 固定路径的请求参数在 `app/router-schema/ai.ts` 声明。现有 `api-params-verify` 按实际 `ctx.path` 精确查表，且先于路由运行。动态路径由已匹配的处理函数校验：T3 根据 skill 的 inputSchema 验 body，T5 在读取 Store 前验 runId 格式。

## 身份与数据边界（T2 起，后续端点沿用）

- xeno 全局中间件先验签（445）、校验固定路径参数（442），**不负责登录**。demo 登录中间件验证 `token` 后，从服务端确认的账号写入 `ctx.state.aiUserId`（稳定、非空字符串）和 `ctx.state.aiCanManage`（ID 在 `ai.access.operators` 中）。不能从 body、请求头或未验证的 cookie 直接取身份。
- 所有 AI 处理函数在开流、调用模型或读写 Store 前检查身份；缺失返回 JSON 50000「请重新登录」。直接 invoke、ingest 和 demo 报告还需 `aiCanManage === true`，否则 40301。Trace 和会话即使是管理账号也只读写自己的。Eval 使用授权账号，报告中的 runId 仅该运行账号能回放。
- `api-params-verify` 在业务鉴权前运行；请求日志只留方法与路径，不序列化请求头、参数、正文。AI 边界捕获异常并映射安全消息，不把上游原文或请求对象交给全局错误日志。凭据只用于相应连接；工具结果进入模型、step、存储和响应前先去敏，摘要再截断。用假凭据检查日志和产物。

## Step 与 SSE

```ts
type StepType = 'plan' | 'skill' | 'tool' | 'observe' | 'final' | 'guardrail' | 'delegate';

interface Step {
  type: StepType;
  round: number;                          // ReAct 第几轮，从 1 开始
  name: string;                           // plan / final: 'llm'；skill / tool: 名字；observe: 对应工具名；guardrail: 规则；delegate: 子 agent
  agent: string;                          // 产生这一步的 agent（多 Agent 时区分）
  input?: unknown;                        // 已脱敏
  output?: unknown;                       // 已截断（约 2KB），完整内容只在 messages 里
  source?: 'builtin' | 'mcp' | 'agent';   // tool / delegate 才有
  status?: 'ok' | 'error' | 'blocked' | 'limited';
  ms?: number;
  at: number;                             // 毫秒时间戳
  planner?: 'native' | 'langchain';       // T12
  node?: 'plan' | 'execute' | 'observe';  // T12
  meta?: Record<string, unknown>;         // 如 subRunId（T13）
}
```

SSE 格式（每个事件以空行结束）：

```
event: step
data: {"type":"skill","round":1,"name":"project-query",...}

event: delta
data: {"text":"jd 项目的首页是"}

event: done
data: {"success":true,"data":{"runId":"...","output":"...","steps":[...]},"metadata":{}}
```

- `delta`：模型文本增量；`step`：每产生一步**立即**推送，不等 done
- `done` 的 data 与 JSON 端点响应体逐字段一致；`error` 的 data 为 `{ success: false, code, message }`
- 每轮在调用 Planner 前记录并推送 `plan`，随后模型文本可逐块推送。开流前的鉴权和参数错误沿用 JSON。
- 客户端断开 → `AbortSignal` 传给模型和工具，停止后续调用，不再写帧。Trace 一次收尾：正常 `completed`、轮次耗尽 `limited`、拦截 `blocked`、运行失败 `error`、中途取消 `aborted`。已完成的响应关闭不改状态。
- 前端必须用 `fetch` + `ReadableStream` 读：`EventSource` 只能 GET，也带不了 `s_t` / `s_sign` 签名头

## Agent 执行（ReAct，T5 自研）

- **Agent** = 声明（可用哪些 skill / tool / 子 agent、prompt、model），**不含**执行逻辑
- **Orchestrator** = 唯一执行入口。每次 run 先执行一次输入 Guardrail（T11 前为空），通过后进入循环：
  1. **plan**：带上 agent 可用的 tools 声明调 LLM；拿到原始 assistant 消息
  2. 把 Planner 返回的 assistant 消息 push 进 messages（原生 `tool_calls` 原样保留；兜底转换见下）
  3. 没有 `tool_calls` → **final**，结束
  4. 有 `tool_calls` → 逐个 **execute**（skill 或 tool）→ push `role: 'tool'` 消息（带 `tool_call_id`），**不用** `user: Observation` 代替 → **observe** step → 下一轮
- 上限：`MAX_ITERATIONS = 5`（T5 写在 `runtime.types.ts`；T12 的 LangGraph 版改读 `ai.runtime.maxIterations`）。到上限以 `final` step（`status: 'limited'`）结束并给出说明，不抛裸异常
- Executor：按名找 skill，再找 tool；参数先 `JSON.parse` 再用 ajv 按 `inputSchema` 校验；超时 30 秒。工具失败变成脱敏 observation（`{ error: '...' }`）；整次运行取消不重试、不进入下一轮。执行步骤明确标 `ok` 或 `error`。
- T5 就把本次执行上下文显式传给 Executor 与 Tool：`userId`、`runId`、`agent`、`signal`、`depth`（根为 0）、`onStep`。只存在于本次调用，不进模型参数、不挂在共享注册表。T13 在图层扩展授权工具集合，复用该通道，不回改冻结的 Executor。
- skill 与 tool 重名 → 启动报错；agent 只能看到并调用自己声明的 skill / tool（声明外的调用 → observation 报错）
- Planner 兜底：只有没有原生调用且整段正文是 `{"action":"tool","name":...,"input":...}` 时才转换。生成本地 id，同时补齐 assistant 的 `tool_calls`，再写匹配的 `role: 'tool'`；不能只造一条孤立工具回复。

## Store（T5 / T9 / T10）

- 接口在 `ai.d.ts`；框架 `app/ai/store/` 只有 **file 参考实现**：`FileTraceStore`（每个 runId 一个 JSON）、`FileVectorStore`（一个索引文件）、`FileMemoryStore`（每个 threadId 一个 JSON）
- file 驱动只使用 demo 配置的 `ai.store.<kind>.path`（相对 demo 根）。首次使用该 Store 时若缺路径，返回配置错误并指出缺少的键；不创建默认目录。仅使用旧 API 的项目可在没有 ai 配置时正常启动。
- `ai.store.<kind>.use` 存在时加载 demo 自己的实现（如以后换 MySQL），框架实现让位；同一种 Store 不保留空壳第二实现
- 文件名来自 runId / threadId，先校验 `^[A-Za-z0-9_-]{1,64}$`。Trace 读写按 `userId` 分区，Memory 按 `(userId, agent)` 分区，file 版用分区键的稳定摘要作子目录，不直接拼接账号。自定义 Store 遵守同样边界；分区信息不进入对外结果。

## MCP（T8）

- 配置 `ai.mcp = { enabled, servers: [...] }`；每个 server 有 `command`（stdio，本地拉起子进程）或 `url`（HTTP，连已运行的远程服务）二选一；都没有 → 丢弃并警告；都有 → 报错，不猜
- **stdio**：只传启动必需的环境变量和显式 `env`，不透传整个父进程环境。demo 只开放 `data/fixtures/`，只授权 `list_directory`。**换行分隔的 JSON-RPC**（一行一条，写入末尾 `\n`），**不是** Content-Length 帧；stdout 按行解析，stderr 只记脱敏摘要
- **HTTP（Streamable HTTP）**：POST JSON-RPC 到 url，带 `config.headers`，`Accept: application/json, text/event-stream`；`initialize` 响应头有 `mcp-session-id` 就在后续请求回传；响应可能是 JSON，也可能是 SSE（取 `data` 里的 JSON-RPC）；关闭时只断开，**不杀远端**
- 握手：`initialize`（`protocolVersion: '2025-03-26'`，以服务端返回的版本为准）→ 发 `notifications/initialized`（通知，无 id）→ `tools/list`；调用：`tools/call`
- 每个 MCP 工具适配成 `ToolDefinition`（`source: 'mcp'`），注册进同一个 Tool 注册表；结果 `{ content: [{ type: 'text', text }], isError }` 归一成文本，`isError` 变 observation 错误
- 一个 server 失败不影响其他 server 和服务启动；与已有工具重名 → 跳过并警告
- 不新增 `/api/ai/mcp/*` 端点；Orchestrator / Executor 无 `if (mcp)` 分支

## RAG（T9）

- **Embedding**：`ai.embedding` 与 `ai.llm` 同结构（`default` / `models` / `use:` / local 覆盖 apiKey）；框架只有 openai-compatible 实现（`POST {baseURL}/embeddings`），按 `batchSize` 分批、失败重试 1 次
- **Chunker**：框架默认按字符窗口切分（`size` / `overlap` 全部来自 `ai.rag.chunk`，函数体里不写死数字）；`ai.rag.chunker.use` 存在时换成 demo 实现
- **VectorStore**：`replaceAll(records)` / `query(embedding, topK)`；file 版首次查询懒加载，余弦相似度全量比较。全量切分、向量化成功后才替换索引（同目录临时文件 → rename → 刷新缓存）；空语料或失败保留旧索引。
- **灌库**：`POST /api/ai/rag/ingest { path? }` 必须配置 `ai.store.vector.fixturesPath`。省略 path 取该根，传入时按 demo 根解析相对路径。目录和每个文件按真实路径校验，都必须在语料根内；拒绝绝对路径、越界和外链（442），校验完才读内容、调用 embedding。`size`、`topK`、`batchSize` 为正整数，`overlap` 为整数且 `0 ≤ overlap < size`。
- **检索**：内置工具 `retrieve`（`source: 'builtin'`），`inputSchema` 只有 `{ query }`，`topK` 由配置决定、不交给模型猜；输出 `hits[]`（`docId` · `text` · `score`）；name / description 可由 `ai.rag.tool` 覆盖
- 未配置 `ai.embedding` 时不注册 `retrieve`，启动打警告

## Memory（T10）

- **Checkpoint**：`MemoryStore` 在用户和 Agent 分区内按 threadId 持久化对话（只有 user / assistant 文本，**不存** steps）。同一 ID 在其他分区从空历史开始。
- **Thread**：`ensureThread(threadId?)`（有则沿用，无则新建 UUID）；`truncate(messages, maxTurns?)` 滑动窗口 `slice(-N)`，N 是**消息条数**（一条 user、一条 assistant 各算 1），缺省读 `ai.store.memory.maxTurns`，再缺省 20，不允许「没配就不截断」
- Orchestrator：先确定 threadId；Guardrail 通过才加载历史 → 截断 → 插在 system 之后、当前 user 之前；仅 `completed` / `limited` 追加本轮 user + final 输出 → 截断 → 保存。子 run 不加载或写回父会话。
- 响应与 `done` 都带 `threadId`

## Guardrail（T11）

- `ai.guardrail = { blockedKeywords: string[], blockedPatterns: (RegExp | string)[] }`，规则全部来自 demo，框架不内置词表
- 在循环**最前**检查用户输入；不安全 → 写 `guardrail` step（`status: 'blocked'`）、返回拒绝文案，**不调用 LLM**；合同仍是 `runId` / `output` / `steps`
- 输出侧检查、工具权限细化留作思考题（见 learn.md）

## Eval（T11）

- 框架只给**断言纯函数** `app/ai/eval/assertions.ts`（零 Koa 依赖）：`stepsContain` · `outputNotEmpty` · `guardrailBlocked` · `outputContainsAny` · `runAssertions`；经 `require('xeno').ai.assertions` 导出
- 跑批是 demo 的 `scripts/eval.js`（纯 node）：登录 → 先灌库 → 逐个 case **打真实 HTTP** `POST /api/ai/agent/run`（不 import Orchestrator，鉴权与参数校验一起被测到）→ 写报告 → 有失败 `exit 1`
- `stepsContain` 只计 `status: 'ok'` 的执行步骤（skill / tool / delegate），按 `name` 精确匹配，每个期望名字都须出现。回答关键词交给 `outputContainsAny`。未发现用例、登录 / 灌库失败、HTTP 或业务失败都不能判通过。
- 报告写 `ai.eval.reportPath`；demo 自己的业务接口 `GET /api/eval/report` 读报告给页面；框架**没有** `/api/ai/eval`

## LangChain / LangGraph（T12）

- 新目录 `app/ai/lc-lg-runtime/`；`runtime/`（T5 自研 ReAct，含 T10 / T11 的接线）**从 T12 起冻结**，保留为对照教材，正文不再改
- LangChain 只负责：模型请求封装、`bindTools`、tool_calls 解析（`langchain-planner.ts`，step 标 `planner: 'langchain'`）
- 工具执行仍走 runtime 的 Executor（校验、超时、错误转 observation 都不变）；`skill-tool.adapter.ts` 把 skill / tool / MCP 工具转成 LangChain 工具
- LangGraph 负责循环编排：节点 `plan` / `execute` / `observe`，条件边 `plan → execute | END`，回边 `observe → plan`；用 `state.iteration` 对 `ai.runtime.maxIterations` 刹车（不只靠 `recursionLimit`，后者数的是节点访问次数）；每个节点产生的 step 标 `node`
- 图 `compile` 一次；每次运行的依赖经 `configurable.deps` 传入，节点函数不 import 单例
- HTTP 的 `agent/run` 与 `agent/run/stream` 切到 `LangGraphOrchestrator`；Guardrail、Memory、Trace 接在与 T5 相同的位置；合同与 SSE 事件名不变；**不留**切换开关
- LangChain Planner 只支持 `provider: 'openai-compatible'` 的模型；`ai.llm.default` 指向 `use:` 模型时报明确错误
- `GET /api/ai/agent/graph` 返回节点与边，供学习时对照

## Multi-Agent（T13）

- 模式：**子 Agent 作为工具**（supervisor）。`AgentDefinition.agents?: string[]` 声明可委派的子 agent
- 框架为每个被引用的子 agent 生成一个委派工具 `delegate_to_<agentName>`（`source: 'agent'`，`inputSchema: { task }`，description 取子 agent 的 description），注册进 Tool 注册表；agent 可用工具 = skills + tools + 子 agent 委派工具
- 执行委派工具 = 用同一个 Orchestrator 以子 agent 跑一次（新 runId，带 `parentRunId`、深度 +1）；深度超过 `ai.runtime.maxDelegateDepth`（默认 2）→ observation 报错
- 父 run 在委派返回后记 `delegate`（成功带 `meta.subRunId`），自己的 `steps` 和 Trace 只记本级。子 run 有独立 Trace；只向同一条 SSE 转发子 `step`（带 `agent` 和 `meta.runId / parentRunId / depth`），不转发子 `delta` 或终止事件。页面按 runId 分组，不假设父卡片先到。
- `runtime/` 仍冻结：`lc-lg-runtime` 按 `agents` 授权委派，不能经普通 `tools` 绕过；execute 节点将 `source: 'agent'` 映射为 `delegate`。只有子运行 `completed` 算委派成功。

## 前端（elpis-demo）

- 流式请求工具 `app/pages/common/ai-stream.js`：`fetch` + 签名头（算法同 `$xenoCurl`：`md5(signKey_st)`）+ SSE 解析；demo 需 `npm i md5`（demo 的 node_modules 里没有）
- 组件：`app/pages/widgets/agent-chat/agent-chat.vue`、`app/pages/widgets/tool-call-card/tool-call-card.vue`；直接 import `.vue`，不建 `index.js` 桶文件
- 页面：`app/pages/dashboard/agent/agent.vue`、`trace/trace.vue`、`eval/eval.vue`（T6 的 `agent-preview` 为临时页，T7 删除）；路由加在 `app/pages/dashboard/router.js`
- 菜单：新领域 `model/agent/model.js` + 项目 `model/agent/project/lab.js`（Agent 实验室），全部 `moduleType: 'custom'`；页面通过 `useMenuStore().findMenuItem({ key: 'key', value: route.query.key })` 读菜单上的 `agentConfig`（如 `agentName`、`threadEnabled`）
- 配色：dashboard 是暗色主题。Agent 组件根节点自带一套配色（scoped 定义，浅底深字），不依赖全局主题变量；正文不得是白字、近白字或与 placeholder 同色
- 浏览器访问 9002 不要走 VS Code 端口转发（Vite 的大量并发模块请求会被转发隧道丢掉），用 SSH 隧道，见 steps.md「验证约定」

## demo 目录轮廓（实现可微调，职责不能丢）

```
elpis-demo/
  config/config.default.js      ai 段（各任务逐步追加）
  config/config.local.js        apiKey（gitignore）
  config/config.local.example.js  local 的形状样例（入库，值为占位）
  tsconfig.json                 只做类型检查（noEmit），npm run typecheck
  app/skills/                   *.skill.ts（README.md 写文件约定）
  app/agents/                   *.agent.ts
  app/prompts/                  *.prompt.ts
  app/llm-providers/            mock / local / dashscope-native（use: 接入）
  app/eval/                     *.cases.ts
  app/controller|router|router-schema/eval.js   GET /api/eval/report
  app/pages/common/ai-stream.js
  app/pages/widgets/agent-chat/ · tool-call-card/
  app/pages/dashboard/agent/ · trace/ · eval/
  model/agent/model.js · model/agent/project/lab.js
  data/trace/ · memory/ · vector/ · eval/（只留 .gitkeep）· data/fixtures/（RAG 语料，入库）
  scripts/eval.js
```

## 已知约束（来自 Part2，实现时必须遵守）

- 只写可擦除语法；相对 import 带 `.ts`；相对路径动态 import 用 `CODE_EXT`
- 被 loader / 扫描器加载的模块（skill、agent、prompt、provider、cases）**不能有顶层 await**（`require()` 加载会报 `ERR_REQUIRE_ASYNC_MODULE`）
- 非代码资源用 `PKG_ROOT`；代码目录用 `import.meta.dirname`
- 新增依赖后跑 `npm run verify:pack`，确认 npm 安装方式（走 `dist/`）也能用
- T8 手写 MCP 传输，不额外引入 SDK；T12 才引入 LangChain / LangGraph 依赖。

## 实施记录

2026-12-13 记录。原施工单原样保留，最终路径、演示步骤和回归证据见 [walkthrough](walkthrough.md)，分课记录见 [任务板](tasks.md)。源码导航见 [app/ai](../../app/ai/README.md)。

### 设计落点与调整

| 原计划 | 实际落点与理由 |
| --- | --- |
| 自研循环后切换图 | T5 先抽出 runtime/run-session.ts，把准入、消息准备、工具上下文、Trace 收尾放在共享生命周期。T10 与 T11 补齐记忆、输入检查后冻结该目录。T12 只替换 iterate 层，nativeOrchestrator 留作教学，HTTP 只有图入口 |
| 公开类型逐个维护 | types/public.d.ts 使用 export type * 统一转出 ai.d.ts，另声明与入口桥一致的 ai.assertions 值。业务扫描目录使用局部模块声明，入口仍兼容 CommonJS |
| 可选单服故障隔离 | MCP 传输和配置分在 mcp/internal。进程共享信号监听，最后一个实例关闭时移除。未配置 ai 的应用不启用外部工具、不创建目录 |
| 文件服务传 data/fixtures | 实测 2.4.3 会相对允许目录解析。启动参数保持 ./data/fixtures，调用传点号。框架没有写死文件工具名。配置显式设置 npm 优先缓存，首次运行仍需下载 |
| 检索随内置工具加载 | retrieve 只在 embedding 已配置时注册。EmbeddingGateway 统一负责批量、重试与维度检查。向量库和文件存储的路径在真正使用时解析 |
| 每轮状态独立 | 父子运行各有 Trace。步骤归属通过 WeakMap 关联，转发副本补元数据，子任务的文本不流入主回答。业务使用 agent-timeline.js 处理子步骤先到的情况 |
| 演示和真实联调 | 个人密钥只留给本机配置，未写入个人文件。自动化使用独立端口与临时目录。T12 后测试切换到本机模型协议服务，实际执行 SDK 与图。真实账号和供应商结果另列 |

### 实际问题与复现线索

| 阶段 | 现象 | 定位、处理和剩余限制 |
| --- | --- | --- |
| T0–T2 | 目录迁移、点击旧链接找不到文件；普通字符串拼错名字仍可通过类型检查 | 按 realpath 确认源码入口。文档采用同级仓库相对链接。类型检查和业务扫描测试分别验证对象形状与注册关系 |
| T3–T5 | 可能错误授权服务，工具调用 ID 不配对；ES2023 类型检查不认识 Promise.withResolvers | 白名单精确匹配，Reflect.apply 绑定业务实例。兜底补齐 assistant 调用和回执。框架用普通 Promise 清理计时器和监听器 |
| T6–T7 | 字节块可能截断中文；点击跳转后截图短暂保留原菜单色 | 流式 TextDecoder 缓存残片并按事件切分。核对路由与 is-active，再关闭截图动画复查 |
| T8 | initialize 超时、目录重复、Ajv 6 无法解析 2020-12 标识 | 先脱离 MCP 验证 npx，再定位路径基准。保留原 Schema 声明，校验副本只接受兼容关键字。未实现全量新版 JSON Schema |
| T9–T10 | 短窗口命中文档却截断依据；问答窗口易误解为轮数 | 增加命中正文检查。文件替换失败时从旧实例与新实例同时验证。maxTurns 计消息，单个文件没有多进程写锁 |
| T11 | 模型输出中提到名字或工具失败会让宽松断言误判 | 只承认成功的执行步骤。对子进程同时核对退出码、用例 ID、报告与账号权限 |
| T12 | npm 解析旧元数据，SDK 使用旧消息结构时警告；一次签名测试收到 text/plain | 刷新受影响包的元数据后，verify:pack 从干净副本通过。改用结构化工具消息。签名异常未稳定复现，单测与连续三轮全测均通过，保留记录 |
| T13 | 用固定数组位置取工具回执得到 null；子步骤到达时父卡片尚未生成 | 练习脚本按 tool_call_id 查回执。页面先按子 runId 暂存步骤，再按 subRunId 挂接。并发测试只中断指定任务链 |
| T14 | 跨仓库暂存时 shell 提前展开通配符；热更新测试遇到跨域、过早关闭浏览器资源 | 改用明确文件列表。副本调整生成模板的本地端口和 Vite origin，等待浏览器空闲再关闭。未更改业务开发端口或用户进程 |

本机额外出现过 nodemon 存活、8090 无监听的问题。个人数据库配置使用未写入锁文件的 pg 驱动，从缓存恢复依赖后，已有开发服务经原监听器恢复。诊断证据和重装提示见 [启动故障记录](walkthrough.md#本机启动故障与恢复)。

### 适用边界

文件驱动用于单进程学习与验证。多实例部署应单独设计会话并发、索引刷新和访问审计。输入关键词规则无法覆盖外部资料中的间接提示注入。检索资料必须受控，工具授权保持最小范围。自动化能验证协议、隔离和出错路径，真实模型的工具选择、回答质量与外部服务可达性仍需按手册验收。
