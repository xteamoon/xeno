# Part3 tasks · Agent Runtime Harness

> 任务板。一节课只执行一条。前置：Part2 已完成。
> 每条任务：先做「先修」里的裸脚本（learn.md），弄懂原理；再按 steps.md 贴施工单，正文不改，不追加口语。
> 每条任务做完，回答 steps.md 该节末尾的「复盘」问题，答不上来就回到 learn.md 重跑。
> 完成 = 分单自检通过 + 本节验证通过。未联调记「未验证」及原因；不以离线脚本代替真实模型、页面或打包联调。T2 起用管理账号 A、普通账号 B 验证权限。

| 任务 | 先修 | 完成标准 |
|------|------|----------|
| T0 环境准备 | Part2、L0 | Node 24，demo 从同级 xeno 加载，已核对 Part2 回归记录。独立 agent-demo 的 `npm test` 用假值验证配置读取和错误提示，本地配置被 Git 忽略 |
| T1 目录骨架 | T0 | xeno 的 Skill / Agent 契约、分层目录和 `app.ai` 就绪，启动日志打出 `[ai] runtime ready`，typecheck / lint / `npm test` 全绿。demo 三个目录各有 README 与示例，`npm run typecheck` 和 `npm run test:ai` 通过 |
| T2 LLM 通路 | L1 | 仅 `ai` 深合并，local 只填 apiKey，非 AI 配置与旧项目行为不变；真实模型、`mock` / `local` 切换成功，缺 key 指出配置路径。`chat/stream` 逐块输出，`done` 含 metadata 与 `chat` 同构；开流后失败只有一次 `error`；缺签名 / 未登录 / 非法参数分别返回 JSON 445 / 50000 / 442，日志无凭据 |
| T3 首个 Skill | L2 | 启动日志打出 skill 列表和 tools 声明；A 直接 invoke 返回真实项目，不存在的项目报明确错误，缺参数 442，不存在的 skill 40401；B 直接 invoke 返回 40301 |
| T4 Tool + Agent 扫描 | L2 | `/api/ai/tool/list` 与 `/api/ai/agent/list` 返回注册表；agent 是纯声明无执行逻辑；`service-invoke` 只能调白名单里的方法 |
| T5 Orchestrator | L3 | `agent/run` 返回 `runId` + `output` + `steps`，可见 `plan → skill → observe → … → final`；流式先 step 再 delta，最后 done；A 可回放自己的 Trace，B 查同一 ID 得 40403；缺 trace 路径时报配置键且不建目录；单测覆盖上限、工具授权、消息 ID 配对与取消 |
| T6 流式协议 · Chat 组件 | L1 | 临时预览页里 agent-chat 逐字渲染；步骤时间线在答案**之前**出现，plan / observe / final 一个不少；tool-call-card 渲染 skill / tool；停止后 Trace 为 aborted，正常结束的 Trace 保持完成状态 |
| T7 Chat 页 · Trace 页 | — | 「Agent 实验室」菜单下可对话；复制 runId 到 Trace 页回放；从对话页一键跳 Trace 且菜单高亮正确；框架 `app/pages` 零改动 |
| T8 MCP 客户端 | L4 | stdio 和 HTTP 假服务测试通过；demo 只开放 `data/fixtures`，`tool/list` 和 Chat 可见 `source: mcp` 的 `list_directory`；重启不残留子进程 |
| T9 RAG 检索 | L5 | A 灌库返回文档数与切片数，改 `chunk` 重灌切片数变化；Chat 带 docId，steps 可见命中片段；B 灌库 40301，越界 442，重建失败仍可检索旧索引 |
| T10 Thread · Checkpoint | L3（多轮） | 重启后同一用户、同一 Agent 可追问；换用户或 Agent 复用 threadId 读不到原历史；超过 `maxTurns` 只保留最近 N 条消息；取消不写入 |
| T11 Guardrail · Eval | T11 思考题 | 拦截时有 Trace、不调模型、不写记忆；仅输出工具名或执行失败不能通过调用断言；空集、前置或用例失败非零退出；A 看到同一份报告，B 得 40301；框架无 `/api/ai/eval` |
| T12 LangChain · LangGraph | L6 L7 L8 | HTTP 只走 LangGraph；steps 有 `planner: langchain` 和 `node: plan / execute / observe`；`agent/graph` 返回节点与边；取消、隔离、拦截、eval 与 `verify:pack` 通过；Chat / Trace 页和 `runtime/` 未改动 |
| T13 Multi-Agent | L9 | eval 验到 project-assistant 与 knowledge-assistant 两次成功委派；子 run 独立 Trace，SSE 实时展示子步骤且只有根终止帧；验证深度上限、取消传递、并发隔离 |
| T14 Part3 复盘 | 全部 | walkthrough 覆盖九项能力及 L1–L9；无状态验收、Part1 / 服务端 / Part2 回归、`verify:pack` 与 demo 副本安装 tgz 联调均有通过证据 |

走偏了回到 spec.md / plan.md，不追加口语 Prompt。

## 验收记录

### 2026-12-12 · T0、T1

| 范围 | 实测结果 |
| --- | --- |
| T0 环境 | Node 24.19.0，已核对 Part2 回归记录。demo 在空目录用 npm 锁文件安装后解析到同级 xeno。agent-demo 配置测试 5 项通过，本地配置被 Git 忽略 |
| T1 框架 | typecheck、lint 通过，`npm test` 12 项通过，含 2 项生命周期测试 |
| T1 业务 | 源码链接与 tgz 副本都通过类型检查和 2 项示例测试。注释掉类型标注触发 TS7006，拼错技能名只被示例测试发现 |
| T1 启动 | 两种安装方式都用 demo 的 `server.js` 验证初始化，测试进程替换了监听函数。各记录一次 `[ai] runtime ready`，可以等待就绪和关闭。tgz 副本复用框架锁定的依赖版本，确认加载 `dist/xeno.js` |

现有 8090 服务登录页返回 200，未登录访问项目页返回 302。未使用真实账号登录，未请求模型，未执行完整 `verify:pack`。下一步为 L1 和 T2。
