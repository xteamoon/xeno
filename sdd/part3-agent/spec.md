# Part3 spec · Agent Runtime Harness

> 需求分析。先走完 spec → plan → tasks，再贴实现 Prompt（开头钉三件套）。本文件在 **xeno** 仓库。
> 施工单见 steps.md，原理练习见 learn.md。课程原版（Nest 架构）施工单留档在 pre-steps.md，仅供对照。

## 目标

在已有 **Vite（Part1）+ Koa + TypeScript（Part2）** 之上，给 xeno 加一层**可上线的 Agent Runtime Harness**。框架提供运行时、协议与扩展点；业务（查项目、RAG 语料、MCP 进程、模型选型、存储路径）全部在 elpis-demo 注入，不把 demo 逻辑写进框架。

同时这是一条**学习路线**：每个能力先用几十行裸代码跑通原理（learn.md），再装进框架（steps.md）。

## 稳定面（合同）

- `serverStart()` / `frontendBuild()` 签名不变；**8090 / 9002** 双终端不变
- **契约唯一真源**：`xeno/types/ai.d.ts`。框架实现与 demo 业务都 `import type` 它；demo 侧 `import type { ... } from 'xeno'`
- `POST /api/ai/agent/run` 响应 `data` 为 `{ runId, output, steps }`，**字段名锁死**；后续只能追加字段（如 `threadId`），不能改名、不能删
- step 至少含 `type` / `round` / `name` / `agent`；`type` 取值 `plan | skill | tool | observe | final | guardrail | delegate`，**只能追加不能改名**
- 流式端点用 SSE，事件名 `delta` / `step` / `done` / `error`。正常结束时，`done` 发送本次结果按 Koa 成功响应封装的完整对象 `{ success: true, data, metadata }`。已开流的请求失败时以 `error` 结束，每条连接最多一个终止事件。
- `/api/ai/*` 和 demo 的 `/api/eval/report` 都要验签和登录。签名不是用户身份；没有业务侧确认的身份就拒绝。直接调试 Skill、重建共享索引、查看回归报告还需管理权限。
- Trace 只允许本人回放；会话按用户和 Agent 隔离。`runId` / `threadId` 是标识，不是访问凭证。委派继承调用者身份和取消信号，不继承父会话。
- 前端全部在 **elpis-demo**：页面走已有 `moduleType: custom` 扩展位；框架**不新增** `moduleType`、不在 `xeno/app/pages` 加 Agent 页面
- demo 的 Skill 和 Agent 由框架扫描 `app/skills/**/*.skill.{js,ts}` 和 `app/agents/**/*.agent.{js,ts}` 注册。Agent 直接 import `app/prompts/` 中的 prompt，LLM Provider 由配置项 `use` 指向 `app/llm-providers/` 中的实现。四类扩展均可直接加载。
- 配置一律写在 demo `config/config.*.js` 的 **`ai` 段**（`access` / `llm` / `store` / `mcp` / `rag` / `embedding` / `runtime` / `guardrail` / `tool` / `eval`）；`config.local.js` 的 `ai` 与 default **同结构**，只覆盖密钥。只深合并 `ai`，其他顶层配置保持 Part2 的覆盖语义。未配置 AI 不影响旧项目启动和旧 API。
- 框架代码遵守 Part2 约束：可擦除 TS 语法、相对 import 带 `.ts`、相对路径动态 import 用 `CODE_EXT`、被 loader 加载的模块不用顶层 await、`verify:pack` 通过

## 禁止

- demo 里自写 `runAgent()` / while 循环绕过框架 Orchestrator
- LangChain / LangGraph 绕过框架直接对外；HTTP 留两套可切换的 runtime 入口（如 `ai.runtime.engine`）
- 把「查项目」这类**业务语义**、任何厂商名 / 模型名写进框架源码
- Orchestrator / Executor 里出现 `if (mcp)` / `if (rag)` 这类分支：MCP 工具、检索一律当 Tool 走注册表
- 为 Chat 另起 `index.html`、`entry.*.js` 或独立前端工程
- 改 `runId` / `output` / `steps` 字段名，或改已有 step `type` 取值、SSE 事件名
- 为演示关掉鉴权，或把 `/api/ai/*` 加入白名单
- 框架暴露 `/api/ai/eval` 或任何跑批端点（回归跑批是 demo 的 node 脚本）
- 第二套配置入口：`llm.config.js`、`store.config.js`、`mcp.config.js`、`rag.config.js`、`guardrail.config.js` 等
- 框架硬编码存储路径或业务数据；框架自带的 `file` 驱动只是参考实现，路径由 demo 配置，可用 `use:` 换成 demo 自己的实现
- 装饰器、`enum` 等非可擦除语法；声明一律是普通对象（`const x: SkillDefinition = { ... }`）
- 把真实 apiKey、密码、Cookie、Authorization 写进仓库、日志、Trace、Checkpoint、Eval 报告或模型上下文；不得向前端回显凭据或上游原始错误

## 验收（Part 结束）

- T0–T14 任务板逐条达标（见 tasks.md）。T0 和 T1 可用离线样例验收环境和契约，模型与账号联调从 T2 开始。
- learn.md 的 L1–L9 裸脚本都跑过，walkthrough 标注对应的练习编号。Guardrail / Eval 对照 T11 思考题和实际运行的回归用例。
- walkthrough 覆盖：流式、MCP、RAG、记忆、Guardrail、Trace、Eval、LangGraph、多 Agent
- **无状态验收**：重启后能回放旧 Trace、接续原会话、复用原索引；AI 持久化只出现在 demo 配置的路径下（`elpis-demo/data/`）。对比运行前后，xeno 无新增运行产物（含被忽略的文件），不要求清除已有工作区改动。
- Part1 稳定面未被破坏：dashboard CRUD、9002 HMR、`build:prod` 产物与 tpl
- 服务端稳定面未被破坏：442 / 445 / 446 / 50000、cookie `token` 行为
- Part2 稳定面未被破坏：typecheck / lint 零报错、`npm test` 全绿、`verify:pack` 通过
