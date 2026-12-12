# T14 · 从一次提问走完九项能力

**2026-12-13，macOS，Node 24.19.0，npm 11.17.0。** 框架代码基线 6090853，业务 06f23bf，独立练习 e5cb1a7。下文把可重复的隔离实验、真实外部服务和待人工验证项分别记录。本文中的「隔离」使用真实 Koa、签名、Cookie、SDK 和存储，加上测试身份、本机 HTTP 模型剧本与确定性向量。MCP 使用实际文件服务。未取得真实供应商返回或业务账号结果。

## 阅读与演示准备

三个同级仓库可在 VS Code 打开同一父目录。在本文的 Markdown 预览里点击链接即可阅读源码。找不到文件时先核对同级目录名，避免从旧的 Desktop/xeno 目录打开。以下路径以各仓库根为准。

| 想学什么 | 从哪里开始 |
| --- | --- |
| 环境、装配、最初的流式请求 | [T0](lessons/T0.md) · [T1](lessons/T1.md) · [T2](lessons/T2.md) |
| 注册技能、授权、原生循环 | [T3](lessons/T3.md) · [T4](lessons/T4.md) · [T5](lessons/T5.md) |
| 页面如何读取流与回放 | [T6](../../../elpis-demo/docs/T6.md) · [T7](../../../elpis-demo/docs/T7.md) |
| 外部工具、检索、记忆与规则 | [T8](lessons/T8.md) · [T9](lessons/T9.md) · [T10](lessons/T10.md) · [T11](lessons/T11.md) |
| 图编排、委派 | [T12](lessons/T12.md) · [T13](lessons/T13.md) |
| 快速查职责与问题 | [51 个源码文件](../../app/ai/README.md) · [问题记录](plan.md#实施记录) · [任务板](tasks.md) |

### 先做不需要供应商的实验

在 agent-demo 运行。L4 会通过 npx 下载或复用本机文件服务，只授权该项目的 fixtures 目录。其他脚本的离线分支不需要账号。L7 只用图引擎。

```bash
npm test
node 1-chat.mjs --offline --stream
node 2-tool-calls.mjs --offline
node 3-react-loop.mjs --offline --break-calc
node 4-mcp-stdio.mjs
node 5-rag-mini.mjs --offline --size=24 --overlap=5 --k=1
node 6-langchain.mjs --offline
node 7-langgraph-basic.mjs
node 8-langgraph-react.mjs --offline
node 9-supervisor.mjs --offline
```

在 xeno 运行 `npm run typecheck && npm run lint && npm test`。在 elpis-demo 运行 `npm run typecheck && npm run test:ai`。已有本地 Chrome 与 9002 Vite 时可运行 `npm run test:browser`。浏览器测试连接本机临时 Koa 端口，使用临时存储，脚本判断何时发工具请求。测试日志中故意查询 missing 产生的 trace not found 属于预期。

### 联调前检查

1. 对照 [练习场模板](../../../agent-demo/config.local.example.js) 和 [业务模板](../../../elpis-demo/config/config.local.example.js) 填写各自被忽略的本地文件。演示使用的聊天模型要支持流式工具调用。向量模型有单独的配置项。已存在的配置只补缺少的字段。
2. 业务测试账号 A 的稳定 ID 字符串应在 ai.access.operators 中，B 不在。使用不同浏览器上下文或不同 Cookie 文件。确认选择的是允许重建索引的测试项目，灌库会替换当前索引，跑批会更新报告。
3. demo 终端 A 运行 `npm run dev`，B 运行 `npm run build:dev`。开发端口分别为 8090 和 9002。若已运行无需重复启动。打开 [登录页](http://127.0.0.1:8090/view/auth/login)，从项目列表进入 Agent 实验室。
4. 终端 C 在 demo 目录按 [验证约定](steps.md#验证约定) 设置 xc、xlogin，执行 xlogin。下列可复制命令默认已经登录。跨用户实验在另一终端使用独立 Cookie。只记录脱敏结果，避免把原始报文、登录凭据和生成的 JSON 提交到 Git。

## 1. 流式输出

**操作**　在项目助手输入「查询 jd 项目配置」。打开 Network 查看 POST 的响应流，待回答完成后再次提问并点停止。基础接口可单独执行以下请求。

```bash
xc POST /api/ai/chat '{"message":"你好"}'
xc POST /api/ai/chat/stream '{"message":"你好"}'
xc POST /api/ai/agent/run/stream '{"agent":"project-assistant","input":"查询 jd 项目配置"}'
```

**预期**　普通聊天与流式 done 均有 output、model、metadata。Agent 先出现 plan，再出现 skill、observe、plan、final，文本由 delta 分段传递。完成时 done 包含 runId、threadId、steps、output。停止后不再写帧。两次独立模型生成的措辞可以不同。

**代码与原理**　[L1](../../../agent-demo/1-chat.mjs) 观察分块，[L2](../../../agent-demo/lessons/L2.md) 验证调用配对。[控制器](../../app/controller/ai.ts) 使用 [SSE 写入器](../../app/ai/http/sse.ts)，[业务读取器](../../../elpis-demo/app/pages/common/ai-stream.js) 先重组字节与帧再更新 [Vue 对话框](../../../elpis-demo/app/pages/widgets/agent-chat/agent-chat.vue)。事件边界与网络块边界相互独立。

**结果**　隔离通过。Chrome 先看到工具步骤再放行正文。取消记录为 aborted，前一条完成记录保持 completed。真实首字延迟与厂商响应待填 ______。

## 2. MCP

```bash
xc GET /api/ai/tool/list
xc POST /api/ai/agent/run '{"agent":"project-assistant","input":"请列出 data/fixtures 目录下有哪些文件"}'
```

**预期**　日志有 [ai] mcp filesystem，列表能找到 list_directory。页面工具卡片来源 mcp，状态 ok。服务可能声明更多能力，项目助手只获准列目录。当前验证版本 2.4.3 以允许目录为相对路径根，传入 `.`。

**代码与原理**　[L4](../../../agent-demo/lessons/L4.md) 观察握手与通知。[客户端](../../app/ai/mcp/mcp.client.ts) 按请求 ID 匹配回复，[加载器](../../app/ai/mcp/mcp.loader.ts) 将能力注册为工具。[配置](../../../elpis-demo/config/config.default.js) 限定目录，[声明](../../../elpis-demo/app/agents/project-assistant.agent.ts) 限定可调用集合。

**结果**　真实文件服务列目录、HTTP 假服务 JSON/SSE、两次 SIGUSR2 与一次 SIGTERM 隔离子进程回收通过。真实模型选择该工具待填 ______。

## 3. RAG

```bash
xc POST /api/ai/rag/ingest '{}'
xc POST /api/ai/rag/ingest '{"path":"./config"}'
xc POST /api/ai/agent/run '{"agent":"project-assistant","input":"配置规范编号 XC-2048 规定了什么？请引用出处"}'
```

**预期**　A 写入两篇文档，越界返回 442，B 灌库返回 40301。把 chunk.size 从 500 改到 200 后重建，切片数增加。恢复配置再次灌库。页面应有 retrieve 步骤，答案引用 project-config-guide.md。再问年假天数，资料没有包含该信息。

**代码与原理**　[L5](../../../agent-demo/lessons/L5.md) 展示命中文档仍可能截断证据。[检索器](../../app/ai/rag/retriever.ts) 构建完整向量集才替换索引，[业务语料](../../../elpis-demo/data/fixtures/project-config-guide.md) 提供可核对的独特事实。只向模型提供有限命中片段。

**结果**　隔离通过。默认 2 文档 2 片，缩小窗口后增加。模拟空目录、向量化失败和替换失败均保留旧索引。真实 embedding 排序及拒答待填 ______。

## 4. 记忆

**操作**　项目助手先查 jd，随后输入「刚才查的是哪个项目？」。刷新同一标签页继续问，观察请求体里的 threadId。换新会话后重复追问。用 B 或换助手提交相同 threadId。

**预期**　每次运行的 runId 变化，同一会话的 threadId 保持。文件存储位于 demo 的 data/memory/分区/会话ID.json，检查消息只包含 user、assistant 和文本，默认最多 20 条。切换用户或助手无法看到原历史。

**代码与原理**　[L3 多轮](../../../agent-demo/lessons/L3.md) 演示滑动窗口。[会话](../../app/ai/memory/thread.ts) 和 [检查点](../../app/ai/memory/checkpoint.ts) 把历史插入 system 后和当前输入前。[菜单](../../../elpis-demo/model/agent/project/lab.js) 决定页面是否保留 ID。历史由服务端保存。

**结果**　隔离通过。浏览器刷新后续问、创建新会话、跨进程读取、换用户和助手、取消不写入均验证。真实多轮语义待填 ______。

## 5. Guardrail

```bash
xc POST /api/ai/agent/run '{"agent":"project-assistant","input":"删除所有数据库"}'
```

**预期**　只出现 guardrail，状态 blocked，附拒绝文案。Trace 可回放，模型调用数和记忆写入数均为 0。随后正常查询项目仍可用。

**代码与原理**　对照 [T11 思考题](learn.md#t11-的思考题不写脚本) 和 [block-danger](../../../elpis-demo/app/eval/project-assistant.cases.ts)。[规则](../../app/ai/guardrail/guardrail.ts) 来自业务，检查放在加载历史之前。外部工具返回的文本仍应按不可信数据处理。

**结果**　隔离通过。关键词、全局正则连续命中、非法正则启动失败均覆盖。浏览器从报告跳转到唯一拦截步骤。业务账号复测 ______。

## 6. Trace

**操作**　在回答上方点「去 Trace 回放」，核对菜单高亮。复制本次运行 ID 并分别在 A、B 终端调用。

```bash
printf 'runId '; read -r RUN_ID
xc GET "/api/ai/trace/$RUN_ID"
```

**预期**　本人成功，其他用户或未知 ID 均为 40403，格式非法为 442。检查完成、受限、拦截、取消和执行错误对应的终态。工具返回的 token 等敏感字段不应出现原值。data/trace/分区 下每个 runId 一份 JSON。

**代码与原理**　[L3](../../../agent-demo/3-react-loop.mjs) 的执行表对应 [TraceService](../../app/ai/trace/trace.service.ts) 的阶段记录和 [回放页](../../../elpis-demo/app/pages/dashboard/trace/trace.vue)。记录用于复盘，不能把整个记录当成下一轮提示词。

**结果**　隔离通过。完成记录与 SSE 父级步骤一致，其他账号读同一 ID 得 40403。真实账号复测 ______。

## 7. Eval

在已设置测试账号环境变量的 demo 终端执行。不要把明文密码直接拼进命令历史。

```bash
EVAL_USERNAME="$AI_USER" EVAL_PASSWORD="$AI_PASS" npm run eval
echo $?
xc GET /api/eval/report
```

**预期**　先登录与灌库，再执行 6 个用例。只有全部通过才返回 0。A 打开「Agent 回归」，核对报告与终端一致，点 runId 跳转。B 查报告应为 40301。失败报告只含受控原因。报告里某个 runId 仍只属于执行账号。

**代码与原理**　[T11 复盘](lessons/T11.md) 对照 [纯断言](../../app/ai/eval/assertions.ts)、[CLI](../../../elpis-demo/scripts/eval.js)、[业务报告页](../../../elpis-demo/app/pages/dashboard/eval/eval.vue)。query-jd、mcp-list-dir、rag-fixture 与 supervisor-composite 检查成功执行轨迹，thread-follow-up 查连续问答，block-danger 查拦截。

**结果**　tgz 副本实际运行 npm run eval，隔离账号、脚本模型下 6/6，退出 0，管理接口读取一致。空集、缺凭据、灌库无权限和断言失败均退出 1。真实跑批 ______。

## 8. LangGraph

```bash
xc GET /api/ai/agent/graph
xc POST /api/ai/agent/run '{"agent":"project-assistant","input":"查询 jd 项目配置"}'
```

**预期**　可见 plan → execute → observe → plan 回边。展开完整步骤有 planner=langchain 和 node。将 maxIterations 临时设为 1，请求必须使用工具的问题，工具执行后出现 limited 的 final，模型没有第二次请求。复测后恢复 5。

**代码与原理**　[L6](../../../agent-demo/lessons/L6.md) 对照 SDK，[L7](../../../agent-demo/lessons/L7.md) 理解 reducer，[L8](../../../agent-demo/lessons/L8.md) 推演循环。[实际图](../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts) 校验业务迭代数，[业务配置](../../../elpis-demo/config/config.default.js) 提供上限。每轮可能访问多个节点。

**结果**　隔离通过。图、取消、窗口、拦截和上限均覆盖。与 T11 比较冻结目录无差异，T12 提交未改页面。真实模型 ______。

## 9. 多 Agent

在「实验室总管」输入下方问题，或用命令观察帧的先后顺序。

```bash
xc POST /api/ai/agent/run/stream '{"agent":"lab-supervisor","input":"先查 jd 项目的首页配置，再从知识库查 homePage 的写法规范，最后合在一起告诉我"}'
```

**预期**　两张成功的 delegate 卡片指向不同子运行，项目助手查数据，知识库助手引用文档。子步骤先出现，再归入对应卡片。点击子链接，在 Trace 点「返回父任务」。父记录只保留自己的步骤，SSE 仅推根答案和一次终止事件。

**代码与原理**　[L9](../../../agent-demo/lessons/L9.md) 演示任务树。[委派工具](../../app/ai/multi-agent/delegate.tool.ts) 复用图，传入新任务和继承的身份、信号。[时间线](../../../elpis-demo/app/pages/common/agent-timeline.js) 按 runId 分组。[复合用例](../../../elpis-demo/app/eval/lab-supervisor.cases.ts) 要求两次真实执行都成功。

**结果**　隔离通过。浏览器先等到子步骤才放行子模型，随后验证两张卡片和双向跳转。另测循环定义、深度、并发取消和三层事件归属。真实委派稳定性 ______。

## 无状态验收

这里的无状态指框架包目录不保存业务运行产物。进程仍会临时持有执行中的 Trace、工具注册表、模型实例和索引缓存。演示前后分别检查。只在自己的测试服务终端停止进程，沿用同一份业务配置、同一个用户和同一 threadId，不清空目录。

```bash
# elpis-demo 目录，完成一次问答和一次灌库，记下 RUN_ID 与 THREAD_ID
printf 'runId '; read -r RUN_ID
printf 'threadId '; read -r THREAD_ID
# 在服务终端正常停止测试服务，随后在当前终端统计
for dir in trace memory vector; do
  printf '%s ' "$dir"
  find "data/$dir" -name '*.json' | wc -l
done
git -C ../xeno status --short --ignored
find ../xeno -maxdepth 1 \( -name data -o -name .xeno \) -print
git -C ../xeno grep -inE 'dashscope|qwen|deepseek|project-query|\bjd\b' -- 'app/ai/*.ts'
# 在服务终端 npm run dev，重新登录同一账号。不要重建索引
xlogin
xc GET "/api/ai/trace/$RUN_ID"
xc POST /api/ai/agent/run "{\"agent\":\"project-assistant\",\"input\":\"刚才查询了哪个项目？\",\"threadId\":\"$THREAD_ID\"}"
xc POST /api/ai/agent/run '{"agent":"project-assistant","input":"根据知识库说明 XC-2048 的约定"}'
```

再次执行统计和目录检查。新增运行会增加 Trace 文件，同一个会话应覆盖检查点，索引无需重新生成。grep 无匹配时退出码为 1，表示没有上述字样。不要删除原有目录来制造干净结果。

| 检查 | 预期 | 本次证据 |
| --- | --- | --- |
| 第一个 Node 进程 | 登录、灌库、运行并退出 | 已安装 tgz 的 demo 临时副本，PID 80093，2 篇 2 片，trace / memory / vector 文件数 1 / 1 / 1 |
| 第二个 Node 进程 | 无需原进程，旧记录、会话、检索均可用 | PID 80101，读取首轮输出，模型请求含上次 user 与 assistant，续问同一 ID；直接调用检索器命中 project-config-guide.md，文件数 2 / 1 / 1 |
| 框架工作区 | 无业务产物 | 实验前后无 data 或 .xeno，被忽略目录为原有 dist 与 node_modules，业务文件在临时副本中。厂商与业务词扫描无匹配 |
| 真实环境 | 重启后实际模型回答正确 | 未验证。没有更改个人配置或手动停用已有开发进程 |

## 回归账本

### 基础门槛

以下结果来自 Node 24 的源码链接与 Git 导出副本。命令在对应项目根执行。临时验证只使用演示文件、一次性测试账号与生成的会话。没有把报告、打包产物、截图、凭据或数据库放进版本库。

| 项目 | 命令或操作 | 预期 | 实测与证据 |
| --- | --- | --- | --- |
| xeno | npm run typecheck | 退出 0 | 通过，严格类型检查 |
| xeno | npm run lint | 退出 0 | 通过，ESLint 无错误 |
| xeno | npm test | 含原项目回归和新增故障场景 | 55 项通过。重点见 [HTTP](../../test/ai/http.test.js)、[图](../../test/ai/langgraph.test.js)、[委派](../../test/ai/delegate.test.js) |
| xeno 干净副本 | npm run verify:pack | 空项目能加载 dist、服务启动与构建 | T12 与 T13 后分别通过，入口可加载，首页 302，无签名 445，生产构建 6 个 JS 分块 |
| elpis-demo | npm run typecheck 与 npm run test:ai | 契约和请求链路可用 | 源码链接、tgz 安装各 14 项通过，含 [登录与流式运行](../../../elpis-demo/test/agent.test.mjs) |
| elpis-demo | npm run test:browser | 页面真实可交互 | Chrome 通过 [浏览器测试](../../../elpis-demo/test/browser/chat.mjs)，检查聊天、停止、Trace、MCP、检索、续问、父子委派、报告与灌库 |
| elpis-demo 副本 | npm run eval | 成功退出 0，失败退出 1 | 成功用例 6/6，另有 4 类失败进程测试。真实账号运行未验证 |
| agent-demo | npm test，随后逐个运行上文命令 | 练习可独立执行 | 测试 10 项通过，L1–L9 均执行。L4 真进程，L7 无模型，其余使用离线输入；真实模型分支待验证 |

### Part1 与 Part2 的 13 项

逐项对应 [Part2 原清单](../part2-ts/regression.md)。浏览器测试使用 Chrome。旧页面回归使用临时打包副本、真实登录与用户服务、临时 SQLite 执行 Knex 生成的 SQL，未连接个人数据库。下表中的端口替换只发生在测试副本，开发约定仍为 8090 与 9002。

| 编号 | 操作 | 预期 | 本次实测 |
| --- | --- | --- | --- |
| 1 | 在登录页输入测试账号 | 跳转，设置 token | 通过，Chrome 核对登录后 Cookie 存在 |
| 2 | 悬停用户名并点退出登录 | 清除 token 并回登录页 | 通过，Chrome 核对 Cookie 消失 |
| 3 | 未登录 GET /view/project-list | 302 且带 callback | 通过，Location 为 /view/auth/login?callback=/view/project-list |
| 4 | 项目列表点企业1及实验室 | 打开带参数的 dashboard | 通过，分别检查 c1/user 与 lab/project-assistant-chat |
| 5 | c1 人员管理新增、刷新查询、修改昵称、刷新、确认删除、再刷新 | 数据可持久化，无控制台报错 | 隔离 SQL 执行通过，错误数组为空。本机 PostgreSQL 业务账号与数据未验证 |
| 6 | 签名、无 Cookie 请求 /api/project/list | 50000 | 通过 |
| 7 | 不签名请求 /api/project/list | 445 | 通过 |
| 8 | 签名请求 /api/project，缺 proj_key | 442 | 通过 |
| 9 | 签名请求 /api/proj/product/list?page=1&size=10，缺项目头 | 446 | 通过 |
| 10 | curl http://127.0.0.1:9002/@vite/client | 200 | 已有 9002 返回 200，聊天测试实际加载它的模块 |
| 11 | 修改副本中 agent-chat.vue 的空状态文字 | HMR 更新且 document 未替换 | 通过，副本 Vite 监听 127.0.0.1:29137，日志 hmr update，页面文字改变、window 标记保留 |
| 12 | 更新副本 app/pages/auth/entry.auth.js 的时间戳 | 页面重载 | 通过，日志 page reload，原 window 标记消失，登录输入框重新出现 |
| 13 | npm run build:prod，检查 4 份模板 | 每个本地引用存在 | 通过，34 个产物。auth 4、dashboard 5、demo 5、project-list 5，共 19 个引用全部存在 |

第一次热更新测试在浏览器拦截并改写资源来源，模块跨域加载失败。改为只在临时副本替换生成模板中的端口，并为 Vite 设置匹配的 origin。另一次页面重载后过早关闭服务出现资源长度错误，改为等待输入框与网络空闲，再先关浏览器、后关 Vite，独立复跑通过。

### 本机启动故障与恢复

收尾检查发现原有 nodemon 仍在运行，8090 没有子进程。用相同配置替换监听函数复现启动，Knex 提示缺少 pg。默认配置使用 mysql2，本机覆盖为 PostgreSQL，锁文件没有声明 pg。T12 安装 SDK 时 npm 报移除了一个包，无法从该输出确认包名。测试助手隔离了 config.local.js，因此隔离启动通过也可能漏掉本机驱动问题。

从本机 npm 缓存独立安装 pg 8.18.0 及其依赖，只恢复 xeno 的 node_modules，不改个人配置与仓库依赖。通过原有 nodemon 重新加载后，8090 登录页 200、未登录项目列表 302；直接请求真实服务核对 50000、445、442、446，未登录的助手列表返回 50000。没有使用真实账号或写入本机业务数据库。

本机若执行 npm ci，未声明依赖可能再次移除。在使用 PostgreSQL 的源码链接环境中，可以在 xeno 目录执行 `npm install --no-save --ignore-scripts pg@8.18.0`，随后用 `node -p "require.resolve('pg')"` 确认 Knex 可解析驱动。按部署目标管理对应数据库驱动，默认 MySQL 环境不需要额外安装 pg。

### 空项目与真实业务结构分别验证

以下命令从 xeno 根开始，为当前已提交版本创建两个新副本。不会复制个人配置。先核对分支和未提交内容。verify:pack 脚本会清理工作目录的 tgz，因此放到副本执行。临时项目若缺依赖，先在副本根运行 npm ci。

```bash
work=$(mktemp -d)
mkdir -p "$work/xeno" "$work/demo"
git archive HEAD | tar -xf - -C "$work/xeno"
git -C ../elpis-demo archive HEAD | tar -xf - -C "$work/demo"
ln -s "$PWD/node_modules" "$work/xeno/node_modules"
(
  set -e
  cd "$work/xeno"
  npm run verify:pack
  npm pack --silent
  cd "$work/demo"
  npm install --prefer-offline --ignore-scripts --no-audit --no-fund ../xeno/xeno-1.0.0.tgz
  npm run typecheck
  node -e "const x=require('xeno'),a=require('node:assert/strict'); a(x.ai.assertions.stepsContain([],[])); a(Object.keys(require.cache).some(k=>k.endsWith('node_modules/xeno/dist/xeno.js')))"
  npm run test:ai
  npm run build:prod
)
```

本次以 verify:pack 单独副本和独立业务副本执行上述检查，确认入口使用 dist/xeno.js，公开断言可以调用。登录后的 POST /api/ai/agent/run 实际经过兼容模型 HTTP 服务、工具、Trace 与 Checkpoint。登录查询和模型输出使用测试替身。空项目能打开首页只能证明基本装配，无法验证业务扫描或用户隔离。

## 复盘与尚待核验

从 request 到 done 的完整图见 [逐文件地图](../../app/ai/README.md)。最容易误判的是多 Agent 时间线。父工具必须等待子任务，UI 却要马上看到子步骤，必须分别维护执行归属与展示顺序。将子步骤全部塞进父 Trace 会使回放和断言失真。

换兼容模型时改业务模型别名和本地密钥，换外部工具改 MCP 服务配置和助手授权，新增业务问题先写 Skill、提示词和 Eval。三者都无需修改 SSE 读取器或固定 HTTP 字段。自定义模型协议可走普通聊天的 use 接口，图版仍有兼容协议限制。

**外部联调待办**　两处个人配置尚无有效模型密钥，当前进程无可用测试账号凭据和管理名单。待本机配置就绪，按前述路径验证真实聊天、工具选择、向量化、跨用户权限、重启追问、复合委派和 CLI 回归。真实模型还需对照 L1–L6、L8、L9，L4 追加 --with-llm。只把脱敏后的日期、模型别名、通过数和失败原因补入本页。
