# Part3 plan · Agent Runtime Harness

> 技术方案。回答：怎么拆层、改哪、对照怎么做。
> 需求见 spec.md，顺序见 tasks.md。前置：Part2（TypeScript）已完成。

## 改哪 / 不改哪

| 改 | 不改 |
|----|------|
| 新建 `app/ai/` 分层目录（TS，ESM） | `serverStart()` / `frontendBuild()` 签名 |
| 框架提供 LLM / Agent / 流式协议 / 扫描注册 / Guardrail / Eval CLI | API 路径与返回格式（442 / 445 / 446 / 50000） |
| `xeno-core` 增加 AI loader（扫描 demo `app/ai/`） | Part1 `.tpl` / 双终端 / 9002 脚本 |
| demo `app/ai/` 注入 Skill、Agent、Provider、Store、Embedding | 框架 `moduleType` 枚举 |
| demo `config` 声明 `ai.*`；`sql/` 建表；`mcp/` 示例进程；`eval/` 数据集 | 框架 `app/pages/`（不加 Agent 专用页面或入口） |
| demo `app/pages/` 下 Chat / Trace / Eval 等 custom 页 | Part2 的路径规则、入口桥、可擦除语法约束 |

## 分层

```
app/ai/
  llm/          OpenAI 兼容 Provider（fetch，无厂商 SDK）+ Mock Provider + 注册表
  embedding/    向量化接口（实现由 demo 注入或走同 Provider）
  store/        Trace / Thread / Checkpoint / 向量索引 — 纯接口 + 内存实现（仅测试）
  skill/        Skill 声明 defineSkill + 扫描注册
  tool/         Tool 声明 defineTool + 执行桥（超时、参数校验）
  mcp/          MCP 客户端：外部进程 tool 与内置 Skill 同形态
  agent/        Agent 声明 defineAgent：name / tools / skills / subAgents / planner
  runtime/      Orchestrator：run / stream / step 收集 / 上限 / 取消
  rag/          检索管线：chunk / embed / search（Store 落库）
  memory/       Thread + Checkpoint 读写（Store 实现）
  guardrail/    输入 / 输出 / 工具调用拦截，写 step
  trace/        runId 级步骤回放（读 Store）
  eval/         CLI：跑数据集 → pass/fail 报告文件
  http/         /api/ai/* 的 router / controller / router-schema / SSE 工具
  index.ts      聚合注册，供 xeno-core AI loader 调用
```

## 三种复用方式

| 方式 | 适用 | 示例 |
|------|------|------|
| **扫描注册** | demo 写声明文件，框架启动时扫 | demo `app/ai/skills/*.{js,ts}`、`app/ai/agents/*.{js,ts}`；每个文件 `export default defineSkill({...})` |
| **接口 + 换实现** | 框架定契约，demo 注入具体实现 | demo `app/ai/store.{js,ts}`、`app/ai/embedding.{js,ts}`、`app/ai/providers/*.{js,ts}`，均导出 `(app) => 实现` 工厂（同 xeno 现有 loader 约定） |
| **纯框架逻辑** | 与业务无关的编排与协议 | Orchestrator、SSE、Guardrail 钩子、step 形态、Eval CLI |

- 声明是普通对象：`defineSkill` / `defineTool` / `defineAgent` 只做类型推导与校验，不用装饰器
- demo 是 JS 项目也能写：`.js` 用 `module.exports = defineSkill(...)`；要写 `.ts` 时 demo 自己的目录放 `{"type":"module"}` 并配 tsconfig
- 不需要 `build:modules`：Part2 之后框架 loader 直接加载 `.js` / `.ts`

## 框架无状态

- Trace、记忆、向量索引**一律走 Store 接口**；框架不内置文件路径、SQLite 或 MySQL 表
- 框架自带的内存 Store **只用于测试**，启动时 demo 未注入 Store 则报错退出（不静默降级到内存）
- 重启服务：框架零残留；同 `threadId` 上下文仍在 = Store 实现正确，不是框架内存

### demo 的 Store 实现

- 用 demo 已有的 MySQL（`config.db`，xeno 已带 knex + mysql2）
- 建表 SQL 放 demo `sql/`：`t_ai_trace`、`t_ai_thread`、`t_ai_checkpoint`、`t_ai_chunk`
- 向量以 JSON 列存储，`search(vector, k)` 在 demo Store 内做余弦相似度（fixture 规模足够）；框架只定接口，换向量库只改 demo

## 模型接入

- **一份 OpenAI 兼容 Provider** 覆盖大部分厂商（baseURL + apiKey + model 走配置），用原生 `fetch`
- 选型链：demo `config/config.default.js` → `ai.llm.default`（改一行换厂商仍通）
- apiKey 只放 demo `config/config.local.js`（已在 `.gitignore`，当前不存在，T2 创建）；日志与 Trace 里脱敏
- 框架未内置的模型：demo 在 `app/ai/providers/` 实现 `LlmProvider` 并注册
- **Mock Provider**：按脚本回放固定回复与 tool call，`npm test` 与 `npm run eval` 默认使用，`--live` 才调真实模型
- Chat 与 Agent 共用 LLM 通路，不另起 HTTP 栈

## HTTP 面

| 路径 | 请求 | 响应 |
|------|------|------|
| `POST /api/ai/chat` | `{ input, threadId? }` | `{ output, threadId }` |
| `POST /api/ai/chat/stream` | 同上 | SSE：`token`… → `done`（同上结构）/ `error` |
| `GET /api/ai/tool/list` | — | 已注册 Tool（含 MCP tool、Skill） |
| `GET /api/ai/agent/list` | — | 已注册 Agent（纯声明） |
| `POST /api/ai/agent/run` | `{ agent, input, threadId? }` | `{ runId, output, steps }` |
| `POST /api/ai/agent/run/stream` | 同上 | SSE：`step` / `token`… → `done`（与上一行同构）/ `error` |
| `GET /api/ai/trace` | `?runId=` | `{ runId, agent, status, input, output, steps, startedAt, endedAt }` |

- 每个端点都有 router-schema，参数不合法照常返回 442
- 鉴权 / 验签与业务 API 同等对待；返回外层沿用 `{ success, code, message, data }`

## Step 形态

```ts
type StepType = 'llm' | 'skill' | 'tool' | 'mcp' | 'rag' | 'memory'
              | 'guardrail' | 'delegate' | 'planner' | 'limit';

interface Step {
  type: StepType;
  round: number;        // 第几轮（从 1 开始）
  name: string;         // skill / tool / agent / 规则名
  agent: string;        // 产生这一步的 agent（多 Agent 时看链路）
  input?: unknown;      // 已脱敏
  output?: unknown;     // 已脱敏
  ms?: number;
  status?: 'ok' | 'error' | 'blocked';
  meta?: Record<string, unknown>;  // 如 planner=langchain、node=plan、rag 命中片段与出处
}
```

- spec 锁定 `type` / `round` / `name` / `agent` 与已有 `type` 取值；其余字段可加不可删
- Trace `status`：`ok` / `error` / `aborted` / `limited`

## 流式协议

- 传输：`POST` + `Content-Type: text/event-stream`；事件 `step` / `token` / `done` / `error`
- `done` payload 与 JSON 端点同构；`error` payload `{ runId, code, message }`，Trace 记 `error`
- 前端必须用 `fetch` + `ReadableStream`：`EventSource` 只能 GET 且不能带 `s_t` / `s_sign` 签名头
- 流式 fetch 工具放 demo `app/pages/` 下（复用 curl.js 的签名逻辑），框架 `app/pages/` 不新增
- Koa 侧：`ctx.respond` 交给 PassThrough 流，关闭压缩与缓冲；客户端断开 → `AbortSignal` 传给 Orchestrator，Trace 记 `aborted`

## Agent 执行

- **Agent** = 声明（可用哪些 Skill / Tool / 子 Agent、planner），**不含**执行逻辑
- **Orchestrator** = 唯一执行入口：选 Agent → 调 LLM → 解析 tool call → 调 Skill / Tool / MCP → Guardrail → 写 steps → 汇总 output
- 上限（`ai.runtime`，demo 可覆盖）：`maxRounds: 8`、`toolTimeoutMs: 30000`、`maxDelegateDepth: 2`、`maxTokens`；触发时追加 `limit` step 并以 `limited` 结束，不抛裸异常
- Agent 只能调用声明里列出的 Tool / Skill；越权调用记 `guardrail` step 并拒绝
- planner：`native`（默认）/ `langchain` / `langgraph`（T12），都是 Orchestrator 内的可替换策略，产出同一种 steps

## 鉴权与 curl 验收

- 任务板的 curl 验收需要先登录：demo `scripts/ai-curl.sh`
  - `POST /api/auth/login`（`{ username, password }`）拿 cookie `token`
  - 按 `api-sign-verify` 计算 `s_t` / `s_sign`，带 cookie 与签名调 `/api/ai/*`
- 账号从环境变量读取，不写进脚本

## 前端（elpis-demo）

- Chat / Trace / Eval 页：`moduleType: custom` + `customConfig.path`
- 组件：`agent-chat`、`tool-call-card` 等放在 demo `app/pages/dashboard/...`
- 框架 `app/pages/` **不新增** Agent 专用 moduleType、入口或组件

## RAG / MCP / Multi-Agent

- RAG：demo `app/ai/rag-fixture/*.md` → chunk → embed → Store；`ai.rag.chunk`（size / overlap）配置切分粒度；回答带出处，`rag` step 的 `meta` 含命中片段
- MCP：框架 `mcp/` 用 `@modelcontextprotocol/sdk` 做通用客户端；demo `config` 的 `ai.mcp.servers` 声明 `{ name, command, args }`；demo 自带最小 stdio 示例进程 `mcp/demo-server`，不依赖外部安装；外部 tool 在 steps 中与内置 Skill **同形态**（`type: 'mcp'`）
- Multi-Agent：Orchestrator 支持委派；`delegate` step 可见 agent → sub-agent 链路，深度受 `maxDelegateDepth` 限制

## Guardrail

- 配置 `ai.guardrail`：
  - `input`：`maxLength`、`blockPatterns`（如提示词注入关键句）
  - `output`：`redactPatterns`（如 key / token 形态的字符串）
  - `tool`：Agent 声明外的调用一律拒绝
- 拦截写 `guardrail` step（`status: 'blocked'`），Trace 可见；输入被拦时直接以 `done` 返回拦截说明

## Eval

- 数据集：demo `eval/cases/*.json`（输入、期望命中的 skill / 关键词、是否应被拦截）
- `npm run eval`（demo 脚本）调用框架 bin `xeno-eval`（经 Part2 入口桥规则，npm 安装后跑 `dist`）
- 报告写 demo `app/public/eval/report.json`，Eval 页通过 koa-static 读 `/eval/report.json`
- 报告不含 apiKey 与用户数据；**框架不提供** `/api/ai/eval`

## 目录轮廓（实现可微调，职责不能丢）

```
xeno/
  app/ai/                   见「分层」
  xeno-core/loader/ai.ts    扫描 demo app/ai/，调用 app/ai/index.ts 注册
  bin/xeno-eval.cjs         Eval CLI 入口桥（规则同 index.cjs）

elpis-demo/
  app/ai/
    skills/                 project-query 等（defineSkill）
    agents/                 defineAgent 声明
    providers/              自写 LlmProvider（可选）
    store.js                MySQL Store 工厂
    embedding.js            Embedding 工厂
    rag-fixture/            RAG 语料
  config/config.default.js  ai.llm / ai.store / ai.rag / ai.mcp / ai.runtime / ai.guardrail
  config/config.local.js    apiKey（gitignore）
  sql/                      t_ai_* 建表
  mcp/demo-server/          最小 stdio MCP 进程
  eval/cases/               Eval 数据集
  scripts/ai-curl.sh        登录 + 验签的 curl 封装
  app/pages/dashboard/      agent-chat、trace、eval custom 页 + 流式 fetch 工具
```

> `bin/xeno-eval.cjs` 追加进 Part2 plan「剩余 JS 白名单」（同为入口桥）。
