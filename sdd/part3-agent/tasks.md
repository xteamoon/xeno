# Part3 tasks · Agent Runtime Harness

> 任务板。一节课只执行一条。前置：Part2 已完成。
> implement = 先读本目录三件套，再贴当前这一条的施工单。施工单正文不改，不追加口语。

| 任务 | 完成标准 |
|------|----------|
| T1 目录骨架 | typecheck / lint / `npm test` 通过；`ls -R app/ai` 分层完整；AI loader 扫到 demo `app/ai/skills` 示例并打印；demo 未注入 Store 时启动报错 |
| T2 LLM 通路 | demo `config.local.js` 放 apiKey；`scripts/ai-curl.sh` 登录 + 验签；curl `/api/ai/chat` 有回复；`chat/stream` 逐字吐出；改 `ai.llm.default` 一行换厂商仍通；demo 自写 Provider 注册跑通；Mock Provider 下 `npm test` 通过 |
| T3 首个 Skill | 启动日志打出 skill 列表；project-query 返回 model 配置里的真项目（经 projectService） |
| T4 Tool + Agent 扫描 | `/api/ai/tool/list` 与 `agent/list` 返回注册表；agent 是纯声明无执行逻辑；声明外工具调用被拒 |
| T5 Orchestrator | `POST /api/ai/agent/run` 返回 runId+output+steps；steps 可见 skill 调用与轮次；超过 maxRounds 出现 `limit` step 并以 limited 结束 |
| T6 流式协议 · Chat 组件 | agent-chat 逐字渲染；tool-call-card 渲染 step；`/agent/run/stream` 端到端通；`done` 与 JSON 同构；失败出 `error` 事件；中途断开 Trace 记 aborted |
| T7 Chat 页 · Trace 页 | dashboard Agent 实验室可对话；复制 runId 到 Trace 页经 `GET /api/ai/trace` 回放；框架 `app/pages` 零改动 |
| T8 MCP 客户端 | demo config 声明 `mcp/demo-server`；Chat steps 出现外部进程 tool，形态同内置 Skill |
| T9 RAG 检索 | fixture 灌库后 Chat 回答带出处；steps 可见检索命中片段；改 `ai.rag.chunk` 一行重灌，切分粒度跟着变 |
| T10 Thread · Checkpoint | 追问「刚才问什么」能答；重启服务同 threadId 上下文仍在 |
| T11 Guardrail · Eval | 危险输入被拦且 Trace 可见；`npm run eval` 跑出 pass/fail（默认 Mock，`--live` 真模型），eval 页看同一份报告；框架无 `/api/ai/eval` |
| T12 LangChain · LangGraph | 作为 Orchestrator 内 planner 接入；steps 含 planner=langchain 或 node=plan\|execute\|observe；Chat / Trace 页不改 |
| T13 Multi-Agent | 复合任务 steps 可见 `delegate` 委派链路；超过 maxDelegateDepth 被限；Chat 可见跨 agent 协同 |
| T14 Part3 复盘 | walkthrough 覆盖流式/MCP/RAG/记忆/Guardrail/Trace/Eval/多 Agent；无状态验收通过；Part1 / 服务端 / Part2 稳定面回归通过（含 `verify:pack`） |

走偏了回到 spec.md / plan.md，不追加口语 Prompt。
