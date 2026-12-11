# Part3 tasks · Agent Runtime Harness

> 任务板。一节课只执行一条。前置：Part2 已完成。
> 每条任务：先做「先修」里的裸脚本（learn.md），弄懂原理；再按 steps.md 贴施工单，正文不改，不追加口语。
> 每条任务做完，回答 steps.md 该节末尾的「复盘」问题，答不上来就回到 learn.md 重跑。

| 任务 | 先修 | 完成标准 |
|------|------|----------|
| T1 目录骨架 | L0 | xeno：`types/ai.d.ts` 有 Skill / Agent 契约，`app/ai/` 分层目录齐全，启动日志打出 `[ai] runtime ready`；demo：`npm run typecheck` 通过，三个目录各有 README 与空壳；xeno typecheck / lint / `npm test` 全绿 |
| T2 LLM 通路 | L1 | 配置改为深合并（local 只写 apiKey，default 的 provider / baseURL / model 仍在）；`/api/ai/chat` 有回复；`chat/stream` 逐字吐出，`done` 与 JSON 同构；改 `ai.llm.default` 一行换模型仍通；`mock` / `local` 两个 `use:` Provider 跑通；apiKey 缺失时报出明确的配置路径 |
| T3 首个 Skill | L2 | 启动日志打出 skill 列表和「发给模型的 tools 声明」；`skill/project-query/invoke` 返回 model 配置里的真项目；不存在的项目报明确错误；缺参数返回 442；不存在的 skill 返回 40401 |
| T4 Tool + Agent 扫描 | L2 | `/api/ai/tool/list` 与 `/api/ai/agent/list` 返回注册表；agent 是纯声明无执行逻辑；`service-invoke` 只能调白名单里的方法 |
| T5 Orchestrator | L3 | `agent/run` 返回 `runId` + `output` + `steps`；steps 依次可见 `plan → skill → observe → … → final`；`agent/run/stream` 先推 step 再推 delta，最后 done；`trace/:runId` 能回放，`data/trace/` 有对应 JSON；单测覆盖循环与上限 |
| T6 流式协议 · Chat 组件 | L1 | 临时预览页里 agent-chat 逐字渲染；步骤时间线在答案**之前**出现，plan / observe / final 一个不少；tool-call-card 渲染 skill / tool；可中途停止 |
| T7 Chat 页 · Trace 页 | — | 「Agent 实验室」菜单下可对话；复制 runId 到 Trace 页回放；从对话页一键跳 Trace 且菜单高亮正确；框架 `app/pages` 零改动 |
| T8 MCP 客户端 | L4 | demo 声明 filesystem server；`tool/list` 出现 `source: mcp` 的工具；Chat 里 steps 出现外部进程工具，形态同内置工具；重启服务不残留子进程 |
| T9 RAG 检索 | L5 | 灌库返回文档数与切片数；Chat 回答带 docId 出处；steps 可见检索命中片段；改 `ai.rag.chunk` 一行重灌，切片数跟着变 |
| T10 Thread · Checkpoint | L3（多轮） | 追问「刚才问什么」能答；重启服务后同一 threadId 上下文仍在；超过 `maxTurns` 只保留最近 N 条 |
| T11 Guardrail · Eval | — | 危险输入被拦且 Trace 可见、未调用模型；`npm run eval` 跑出 pass / fail 并在有失败时退出码非 0；Eval 页看到同一份报告；框架无 `/api/ai/eval` |
| T12 LangChain · LangGraph | L6 L7 L8 | HTTP 走 LangGraph；steps 含 `planner: langchain` 与 `node: plan / execute / observe`；`GET /api/ai/agent/graph` 返回节点与边；Chat / Trace 页不改；eval 回归通过；`runtime/` 未改动 |
| T13 Multi-Agent | L9 | 复合任务 steps 可见 `delegate` 委派链路，子 run 有独立 Trace；超过委派深度被限；Chat 可见跨 agent 协同；eval 新增多 Agent case 通过 |
| T14 Part3 复盘 | 全部 | walkthrough 覆盖流式 / MCP / RAG / 记忆 / Guardrail / Trace / Eval / LangGraph / 多 Agent；无状态验收通过；Part1 / 服务端 / Part2 稳定面回归通过（含 `verify:pack`） |

走偏了回到 spec.md / plan.md，不追加口语 Prompt。
