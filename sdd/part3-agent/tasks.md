# Part3 tasks · Agent Runtime Harness

当前进度见 [T14 验收记录](walkthrough.md#回归账本)。按课次查源码版本与文档请看 [提交与教材索引](#提交与教材索引)。真实账号和供应商验收仍待完成。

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

### 2026-12-13 · L1、T2 离线验证

| 范围 | 实测结果 |
| --- | --- |
| L1 | 离线普通回复与流式文本一致，原始帧含 role、两个文本增量、停止原因和 [DONE]。跨块中文正确解码 |
| T2 框架 | 仅 `ai` 递归合并，覆盖别名解析、交错工具参数、取消、超时、错误脱敏和流式时机。首帧测试在客户端实际读到数据后才放行下一帧 |
| T2 业务 | 隔离测试替换数据库用户查询，使用 demo 登录控制器和 Cookie。mock 与 local 各收到 15、17 个文本增量，各一次 done，与普通响应一致。缺密钥时返回 JSON 配置路径 |
| 8090 | 向现有 `/api/ai/chat/stream` 发送未签名、已签名无身份、已签名空对象的请求，分别得到 JSON 445、50000、442 |

**待真实联调**　练习场和 demo 本地均未配置模型密钥，未用真实业务账号登录。L1 的真实请求、T2 的真实登录和模型普通及流式回复尚未验收。

### [T3 · 技能声明、校验与执行](lessons/T3.md)

框架 typecheck、lint 和 30 项测试通过，demo typecheck 和 7 项测试通过。使用隔离登录替身和真实 jd 配置验证 40301、40401、442、50000 和成功结果。实际账号联调待本地配置。

**问题与处理**　动态路径无法按固定 key 找到 Schema，改为查到技能后校验。显式公开业务错误，隐藏底层异常。

### [T4 · 工具注册、Agent 声明和服务授权](lessons/T4.md)

框架 typecheck、lint 和 32 项测试通过。demo typecheck 和 8 项测试通过。隔离登录测试读取两个列表，验证真实 project.getList、拒绝未授权方法，独立测试验证 this 和调用计数。

**问题与处理**　旧测试缺少启动阶段已加载的 config，出现 1 项失败。按实际生命周期补全测试对象，保留延迟挂载 logger 的回归检查。

### [T5 · ReAct、双端点和用户分区 Trace](lessons/T5.md)

框架 typecheck、lint 和 38 项测试通过。demo typecheck、9 项测试及单独重跑网络中断用例通过。模拟模型驱动真实项目读取、SSE、跨账号回放、HTTP 断开后的 aborted 与上一轮 completed 检查。

**问题与处理**　Promise.withResolvers 在框架 ES2023 类型检查报 TS2550，改用普通 Promise 管理取消。通过等待 Trace 完成信号代替猜测中断后的落盘时间。

### [T8 · MCP 客户端](lessons/T8.md)

[T6](../../../elpis-demo/docs/T6.md) 与 [T7](../../../elpis-demo/docs/T7.md) 单独提交于 demo。T8 框架 42 项、demo 11 项通过。隔离进程两次重启和终止均回收子进程。Chrome 实测 tool/list 和成功的 mcp 卡片，真实文件服务，模拟登录与模型。

**问题与处理**　首次 npm 元数据过期、目录重复和 JSON Schema 版本不兼容，处理细节见 L4 和本课。

### [T9 · 知识库如何进入对话](lessons/T9.md)

框架 45 项、demo 12 项通过。两个样本文档默认各一片，size 改成 200 后切片增多。隔离账号验证 40301、442。Chrome 验证 retrieve 卡片命中正文与回答引用，使用确定性向量和脚本模型。

**问题与处理**　L5 小窗口实验只找到半句话，故增加正文断言。故障测试分别覆盖空库、向量化失败、磁盘替换失败，并从新实例重读旧索引。未改个人配置，真实向量服务和模型回答待验。

### [T10 · 跨轮问答与持久化](lessons/T10.md)

框架 47 项、demo 12 项及 Chrome 通过。新建运行时读取同一临时目录验证持久化，跨用户、跨助手、子任务、取消和失败均未污染原会话。

**问题与处理**　L3 的窗口按消息数计，设为 2 只保留一问一答。已覆盖奇数窗口。文件存储没有跨进程的并发写锁，同一会话应串行提问。未重启用户的开发服务，真实模型续问待验。

### [T11 · 输入拦截和行为回归](lessons/T11.md)

框架 49 项、demo 13 项、Chrome 通过。脚本模型下 5 个用例通过，实测灌库、刷新与报告跳转。普通账号 40301，空集、缺凭据、灌库无权限、调用断言不满足均退出 1。

**问题与处理**　为防止错误退出被误算成测试通过，子进程测试还检查失败用例编号和落盘报告，并比对 HTTP 读取结果。真实账号和模型跑批待验。

### [T12 · 对照两套编排实现](lessons/T12.md)

框架 52 项、demo 13 项、Chrome 与 5 个隔离 Eval 用例通过。与 T11 比较，runtime 和 demo 页面零差异。独立副本 verify:pack 通过 require、302、445 与生产构建，生成 6 个 JS 分块。

**问题与处理**　沿用 additional_kwargs 会触发 SDK 旧版工具消息警告，改用 AIMessage 的 tool_calls 和 invalid_tool_calls。首次全测曾出现一次 text/plain，单测与连续三次复跑及后续全测均通过，原因未确定。打包两次 ETARGET，刷新 pluginutils、nanoid 等过期元数据后通过。真实供应商仍待验证。

### [T13 · 把子助手作为受限工具](lessons/T13.md)

框架 55 项、demo 14 项、Chrome 和 6 个隔离 Eval 用例通过。Chrome 在子模型暂缓返回时已看到子步骤，随后看到两张委派卡片，核对父子回放。冻结目录与 T11 无差异。

**问题与处理**　L9 用固定数组位置取回执失败，改为按 ID 关联。界面也按 ID 处理先到的子步骤。测试模型控制委派行为，真实模型能否稳定选择两个助手仍需单独验收。

### [T14 · 九项能力演示、发布和复盘](walkthrough.md)

源码与教学内容已落地。2026-12-13 最终复测为 xeno 55 项、elpis-demo 14 项、agent-demo 10 项，另有 Chrome 流程通过。verify:pack 两次通过。安装 tgz 的 demo 副本确认 dist 入口和断言导出、登录后的 agent/run、跨进程恢复、生产模板引用与 6 项隔离 Eval。旧页面在临时 SQLite 环境完成 CRUD、登录与登出。详情见 [回归账本](walkthrough.md#回归账本)。

**尚未验收**　真实模型、真实 embedding、实际业务 A/B 账号及本机 PostgreSQL 数据读写尚未验证。不要用隔离通过数代替这些结果。配置就绪后从 [联调准备](walkthrough.md#联调前检查) 接续。

### 提交与教材索引

三个仓库各自提交。T0、T1 是既有合并提交，保留原历史。T6、T7 只变更业务仓库。T14 只改文档，包含本表、入门补课、逐文件地图、操作手册和问题记录。

| 课次 | xeno | elpis-demo | 练习场及提交 |
| --- | --- | --- | --- |
| [T0 环境](lessons/T0.md) | 969c056 | fb1c894 | [L0](../../../agent-demo/README.md) 0dba2b7 |
| [T1 契约](lessons/T1.md) | 969c056 | fb1c894 | 同上 |
| [T2 流式模型](lessons/T2.md) | 342c64c | e1753b7 | [L1](../../../agent-demo/1-chat.mjs) 8c10dfb |
| [T3 技能](lessons/T3.md) | 1a66f26 | 9b9e563 | [L2](../../../agent-demo/lessons/L2.md) 1347e52 |
| [T4 工具与声明](lessons/T4.md) | 91d1b03 | ebccf97 | 复用 L2 |
| [T5 自研循环](lessons/T5.md) | 0b19af2 | 3840db8 | [L3](../../../agent-demo/lessons/L3.md) 1731240 |
| [T6 对话组件](../../../elpis-demo/docs/T6.md) | — | c3d4dca | 复用 L1 |
| [T7 业务页面](../../../elpis-demo/docs/T7.md) | — | f054da1 | — |
| [T8 MCP](lessons/T8.md) | 826c127 | 99ae903 | [L4](../../../agent-demo/lessons/L4.md) 4d32d51 |
| [T9 RAG](lessons/T9.md) | de73867 | 3485140 | [L5](../../../agent-demo/lessons/L5.md) 904b98c |
| [T10 会话](lessons/T10.md) | a7aacf3 | 29214b3 | 复用 L3 多轮 |
| [T11 拦截与评测](lessons/T11.md) | efbf8c6 | 4954c20 | [思考题](learn.md#t11-的思考题不写脚本) |
| [T12 图](lessons/T12.md) | a22f3bb | 7d428a6 | [L6](../../../agent-demo/lessons/L6.md) 19f9d25 · [L7](../../../agent-demo/lessons/L7.md) c57946c · [L8](../../../agent-demo/lessons/L8.md) 7825075 |
| [T13 委派](lessons/T13.md) | 6090853 | 06f23bf | [L9](../../../agent-demo/lessons/L9.md) e5cb1a7 |
| [T14 复盘](walkthrough.md) | 本次文档提交 | — | 全部练习 |
