# 一天吃透 Xeno 的 AI 与 Agent

**从「查询 jd 项目」开始。** 用户只发了一句话，模型被调用两次，业务函数只执行一次。你今天要能在第二次请求里找到「京东」第一次出现的位置，解释谁有权让它出现，最后亲手改变这一过程。

以 `xeno@6116fe2`（下文称 X）与同级 `elpis-demo@06f23bf`（E）为准。X 提供运行时，E 提供助手、提示词、技能和页面。第三个仓库 [agent-demo](../../../agent-demo/README.md) 用来手写原理，线上请求不经过它。所有源码链接均相对本文，原示例保留上述基线，相关跳转已按 [Part4 会话](../part4-threads/walkthrough.md) 和 [Part5 性能](../part5-performance/walkthrough.md) 更新。源码练习与安装包模式的入口检查见[实验运行环境](lab-runtime.mjs)。

<a id="start"></a>

## 00　一天怎么学

今天只追三种数据。拿到一个变量，先问它给谁看，能活多久。

| 变量 | 消费者 | 生命周期 | 最有用的问题 |
| --- | --- | --- | --- |
| `messages` 与 `tools` | 模型 | 本次运行逐轮重发 | 模型凭什么知道这个答案，又能提出哪些调用？ |
| `steps` 与 SSE 事件 | 运行时、页面、排障者 | 单次运行 | 做了什么，哪一步真的成功？ |
| `checkpoint.messages` | 同一用户、助手、线程的下次运行 | 跨请求 | 下次会记住哪些内容？ |

按 **7 小时有效学习** 安排。每段先写预测，跑完以后再看对应源码。休息时间留给自己。

| 时间 | 学习任务 | 离开这一段前要交的作业 |
| --- | --- | --- |
| 09:00–09:40 | [Chat 与 Agent](#entry)、[能力装配](#compose) | 画出三条入口，指出谁选择默认编排器 |
| 09:40–10:40 | [逐帧读 jd](#messages) | 手写第二次请求的四条消息，圈出 q1 的两个位置 |
| 10:50–12:00 | [循环与图](#graph)、[执行边界](#executor) | 画状态变化，解释双调用和参数错误 |
| 13:00–13:45 | [流式返回](#stream) | 给 Vue 写一个事件处理器，能区分拒绝、报错、停止 |
| 13:45–14:30 | [存储](#stores) | 说明换用户、换助手、换线程的读写差异 |
| 14:40–15:30 | [RAG 与 MCP](#tools) | 定位检索失败发生在注册、检索还是生成 |
| 15:30–16:10 | [多 Agent](#team) | 将 17 条 step 分回三个 run |
| 16:20–17:30 | [独立改造与验收](#practice) | 改一个行为，写断言，脱稿讲解 |

### 第一条命令

在 X 根目录使用 [.node-version](../../.node-version) 指定的 Node 24。当前工作区可直接运行第一行。后续示例均假定终端已切到 Node 24。

```sh
fnm exec --using=24 node sdd/one-day/agent-lab.mjs jd
fnm use 24
node sdd/one-day/agent-lab.mjs all
```

新机器先在 X、E 依次安装依赖，在 E 执行 `node -p "require.resolve('xeno')"` 确认指向同级 `xeno/index.cjs`。本实验用 [E 的测试应用](../../../elpis-demo/test/helpers/application.mjs#L14)，在本机临时端口运行真实中间件、路由、编排、项目服务、流解析和临时文件存储。登录用户、[模型决策](agent-lab.mjs#L42)和 [Embedding](../../../elpis-demo/test/helpers/embedding.cjs) 用测试替身，无需密钥或真实数据库。MCP 默认关闭，因此启动时提示找不到 `list_directory` 是预期现象。

[实验入口](agent-lab.mjs#L84) 把模型收到的 `messages/tools`、模拟端产出的 `parts`、页面解析出的事件、实际 `project.get` 参数、落盘 Trace 和线程前后快照放在一起。[断言](agent-lab.mjs#L170) 检查运行时行为。`parts` 是[模拟服务封装成协议帧之前](../../../elpis-demo/test/helpers/model.mjs)的片段。模型会不会自己选对工具，需要用真实模型另做评测。

想对照完整数据，可用 `node sdd/one-day/agent-lab.mjs all --save=./agent-samples.json`。只新建文件，目标存在时会报错。临时存储随测试清理，导出的文件保留。

<a id="entry"></a>

## 01　同一句话，三种执行方式

把自己放在一个已经有项目查询 API 的前端团队里。若用户点击「查看 jd」按钮，参数和动作都确定，直接调 API 即可。若是一个输入框，用户可能问「它的首页在哪」「这个路径符合内部规范吗」「刚才那两个项目有什么区别」。现在需要决定代词指什么、查哪些来源、是否已经有足够信息回答。本项目把这部分选择交给模型，把执行、权限和终止条件留在程序里。

用你熟悉的状态管理来理解这层分工。模型根据当前上下文提出一个 action，同样的输入可能得到不同的 action。Executor 负责运行有副作用的函数。observe 把成功或失败写成下一轮可读的数据。LangGraph 决定下一步要进入哪个节点。能控制流程的关键是把模型能提出的动作限定到一组有契约、可校验的函数里。

先跑 `chat`、`direct`、`jd`。替换命令最后一个场景名即可。先看模型请求里有没有工具，再看实际有没有执行工具。两者可以独立变化。

```mermaid
flowchart TB
  UI["E · 浏览器 POST"] --> C["X · AiController<br/>用户身份 / 等待 ready"]
  C -->|chat| L["LlmGateway"]
  L --> P["Provider"]
  C -->|agent/run| R["AgentLifecycle.run"]
  R --> G["LangGraph 图"]
  G --> LC["LangChainPlanner"]
  LC --> M["兼容接口的模型"]
  P --> M
  G -->|函数请求| EX["Executor"]
  EX --> S["E · project-query"]
  C -->|管理员直接调技能| S
  S --> B["X · project.get"]
```

| POST 路径（省略 `/api/ai`） | 关键差别 | 先读 |
| --- | --- | --- |
| `/chat`、`/chat/stream` | 从一个 `message` 建一条 user 消息。当前接口没有 Agent 记忆、工具循环和 Trace。`chat` 返回「缺少项目数据」是实验设定 | [chat](../../app/controller/ai.ts#L147) → [LlmGateway](../../app/ai/llm/llm.gateway.ts) |
| `/agent/run`、`/agent/run/stream` | 接收 `agent/input/threadId?`。都走同一个 `app.ai.orchestrator.run`，一个等 JSON，一个订阅事件。`direct` 也经过这里，虽然模型直接说「你好」 | [run](../../app/controller/ai.ts#L50) → [生命周期](../../app/ai/runtime/run-session.ts#L62) |
| `/skill/:name/invoke` | 要管理权限，按名称找 Skill、校验后直接执行。可单测技能，不能据此证明某个助手得到授权 | [invoke](../../app/controller/ai.ts#L130) |

从 [路由](../../app/router/ai.ts#L7) 跳到 [请求校验](../../app/router-schema/ai.ts#L9) 和 [authorized](../../app/controller/ai.ts#L38)。E 的[认证中间件](../../../elpis-demo/app/middleware/auth-token-verify.js#L30)设置 `ctx.state.aiUserId` 和管理能力。模型参数里即使带一个 userId，也替代不了上下文里的登录身份。

**定位题**　接了自定义 `use` 后 Chat 正常，Agent 失败，先看哪？[配置解析](../../app/ai/llm/internal/load-llm-config.ts#L25)允许 Gateway 使用自定义 Provider，按应用与别名缓存。[图版 Planner](../../app/ai/lc-lg-runtime/langchain/langchain-planner.ts#L36) 先查 `agent.model ?? config.default`，主动拒绝 `use` 和非 `openai-compatible`。它复用配置检查，实际请求由 `ChatOpenAI` 发出。改 X 的 HTTP Provider 不一定影响默认 Agent。

<a id="compose"></a>

## 02　谁决定模型能用什么

把 [createAiRuntime](../../app/ai/index.ts#L34) 当成应用启动时的依赖组装函数。第一次只标三处变量，`skills/tools/agents` 是目录，`deps` 是公共依赖，`orchestrator` 是默认策略。

1. [app/extend/ai.ts](../../app/extend/ai.ts#L4) 挂载运行时。[definitions](../../app/ai/definitions.ts#L10) 基于工作目录发现业务文件。[SkillScanner](../../app/ai/skill/skill.scanner.ts#L5) 和 [AgentScanner](../../app/ai/agent/agent.scanner.ts#L12) 分别收集技能与助手。实验先切到 E 工作目录正是为此。
2. [ToolRegistry](../../app/ai/tool/tool.registry.ts#L12) 管理可执行工具，避免名称与技能冲突。内置 `service-invoke`，配置 embedding 才注册检索工具。图编排器创建后才能把子助手包装成工具，因为委派内部还会调用它。
3. 同一组 Executor、Trace、Memory、Guard 交给两套编排器。`app.ai.orchestrator` 指图版，`nativeOrchestrator` 是手写循环。`ready` 等同步挂载结束，再加载 MCP、检查引用。缺失工具会告警，最终暴露给模型的声明以本次组装结果为准。

跟着一个函数看三种形态。

| 阶段 | `project-query` 在这里是什么 | 源码 |
| --- | --- | --- |
| 注册 | 一个有 `name/description/inputSchema/execute` 的对象 | [E 技能](../../../elpis-demo/app/skills/project-query.skill.ts#L16) · [SkillDefinition](../../types/ai.d.ts#L67) |
| 对特定助手开放 | 助手声明里一个字符串。Prompt 解释何时使用，`skills/tools/agents` 列出候选能力 | [E 助手](../../../elpis-demo/app/agents/project-assistant.agent.ts#L4) · [E 提示词](../../../elpis-demo/app/prompts/project-assistant.prompt.ts#L1) |
| 发给模型 | `{type:"function", function:{name,description,parameters}}`，只给说明和输入契约，函数体留在服务端 | [declarations](../../app/ai/runtime/run-session.ts#L52) · [asBoundTool](../../app/ai/lc-lg-runtime/langchain/skill-tool.adapter.ts) |

本次 `jd` 的候选项只有 `project-query`、`service-invoke`、`retrieve`。为什么没有提示词里的 `list_directory`？MCP 关闭。为什么没有已注册的 `example`？当前助手没声明。启动日志里的全量技能、`GET /api/ai/tool/list` 的工具目录与这次模型请求的 `tools` 是三个不同集合。

**设计推论**　[生成 allowed 的那一行](../../app/ai/runtime/run-session.ts#L99)直接从这次的声明提取名称。提示词只能影响选择，服务端保留最终执行权。`denied` 可以证明这一点。

<a id="messages"></a>

## 03　把「查询 jd 项目」拆成两次模型请求

把 DevTools 的 Network 面板想成有两层。浏览器只能看到自己和 Koa 的一次往返。Koa 又作为客户端调用模型两次。用 `jd` 把第二层也打开。

```mermaid
sequenceDiagram
    participant U as 浏览器
    participant X as Xeno 运行时
    participant L as 模型
    participant S as 项目服务
    U->>X: POST 输入和助手名
    X-->>U: step · plan ①
    X->>L: system + user + 工具声明
    L-->>X: q1 要求调用 project-query
    X->>S: 校验后 get("jd")
    S-->>X: 项目配置，名称为京东
    X-->>U: step · skill
    X-->>U: step · observe
    X-->>U: step · plan ②
    X->>L: 原消息 + assistant(q1) + tool(q1)
    L-->>X: 京东
    X-->>U: delta · 京东
    X-->>U: step · final
    X->>X: 保存记忆，结束 Trace
    X-->>U: done · output 与 runId 等
```

### 先手写第二次请求

区分三种上下文。system 讲任务、约束和回答偏好，user 提供本次需求，tools 作为请求的独立字段提供可选函数。第二次调用不会凭空获得第一次的运行状态，应用要把 assistant 的请求和 tool 的结果显式发回去。这也是长对话成本会增长的原因。

下方省略 system 正文、工具声明细节和部分结果字段。两次都带相同 `tools`，第一次 `messages` 只有前两条，第二次加上后两条。

```js
const messages = [
  { role: 'system', content: '你是项目助手…' },
  { role: 'user', content: '查询 jd 项目' },
  { role: 'assistant', content: '', tool_calls: [{
    id: 'q1', type: 'function',
    function: { name: 'project-query', arguments: '{"projKey":"jd"}' }
  }] },
  { role: 'tool', tool_call_id: 'q1', content: '{"key":"jd","name":"京东"}' }
]
```

- **第一轮**　模型提出一个函数调用。`arguments` 是 JSON 字符串。实验故意把它切成 `{"proj` 和 `Key":"jd"}` 两段，片段在同一个 `index: 0` 下归并。`index` 区分同一响应中的多个调用，`id: 'q1'` 匹配后面的回执。只收到第一段时还不能执行业务。
- **两轮之间**　[技能 execute](../../../elpis-demo/app/skills/project-query.skill.ts#L25) 从 `ctx.app.service.project` 调 [get](../../app/service/project.ts#L13)，在已加载的项目配置中查到 [E 的 jd 配置](../../../elpis-demo/model/buiness/project/jd.js)。技能校验 key，只取有限字段，菜单再投影为 `key/name`。这一次查询没有访问商品表。`observe` 把结果编码成 `tool.content`，补上 `tool_call_id`。
- **第二轮**　模型能读到谁请求了什么，也能读到对应结果。实验取回执中的 `name` 输出「京东」。这一轮没有 `tool_calls`，图结束。若只有相同名字的两次 `project-query`，靠 `q1/q2` 才能将两个结果准确配对。

### 为什么断点里有 null，实际请求里是空字符串

读 [LangChainPlanner.plan](../../app/ai/lc-lg-runtime/langchain/langchain-planner.ts#L36)。`bindTools` 绑定声明，`stream` 获取片段，由[流式收集器](../../app/ai/lc-lg-runtime/langchain/collect-message.ts#L20)直接累加普通字符串，工具分片和结构化块交给 SDK 合并。文本部分即时交给 `onDelta`。末尾统一转换为 [X 的 LlmMessage](../../types/ai.d.ts#L152)。纯调用内部可用 `content: null`，下轮 [asMessage](../../app/ai/lc-lg-runtime/langchain/langchain-planner.ts#L11) 使用 `content ?? ''`，所以发送时看到空串。

注意两个边界。能标识出来但参数无法解析的 `invalid_tool_calls` 仍会被转成调用交给 Executor。缺名字、缺 ID、同一轮重复 ID 会直接失败，因为回执无法可靠关联。这里的 `plan` 表示一次决策开始，步骤中没有模型的私有思考文本。

**动手**　在 [decide](agent-lab.mjs#L51) 里看到的 `last.content` 是整份项目 JSON，`JSON.parse(last.content).menu.length` 为 **4**。想让回答改成「4 个菜单」，只需改变第二轮生成规则。想让模型永远看不到菜单详情，就要改变技能的返回结构。这是两个不同的需求。

<a id="graph"></a>

## 04　先写 for 循环，再理解 LangGraph

先遮住源码，尝试写出下面这个简化模型。它保留了图版批量写回的语义，省略钩子、取消和持久化。`execute` 代表服务端受控执行，返回成功结果或失败信息。

```js
async function loop(messages, tools, plan, execute, max = 5) {
  for (let round = 1; round <= max; round++) {
    const assistant = await plan(messages, tools)
    messages.push(assistant)
    if (!assistant.tool_calls?.length) return assistant.content

    const receipts = []
    for (const call of assistant.tool_calls) {
      const result = await execute(call)
      const payload = result.ok ? result.output : { error: result.error }
      receipts.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(payload) })
    }
    messages.push(...receipts)
  }
  return '达到最大轮次'
}
```

它就是这里的 ReAct 闭环。模型根据上下文提出下一步，运行时行动，再把可观察结果放回上下文。每次重新决策都发生在新的模型请求里。对照 [agent-demo 的最小循环](../../../agent-demo/lib/loop.mjs#L3)、[X 手写版](../../app/ai/runtime/orchestrator.ts#L13) 和 [图版](../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts#L67) 读一遍。

```mermaid
flowchart TB
  A["START · iteration = 0"] --> B{"plan 入口<br/>已到上限？"}
  B -->|是| F["记录 final / limited"]
  B -->|否| C["记录 plan，调用模型<br/>追加 assistant，轮次加一"]
  C --> D{"有没有 tool_calls？"}
  D -->|无| E["记录 final / ok"]
  E --> Z["END"]
  F --> Z
  D -->|有| G["execute<br/>顺序执行，收集 receipts"]
  G --> H["observe<br/>追加 tool 消息，清空 receipts"]
  H --> B
```

**源码只有三个业务节点**。图里的判断和 `final` 在 `plan` 内部与条件边上。`step.type` 描述发生的事，`step.node` 说明在哪段代码发生。`jd` 经过 `plan → execute → observe → plan` 四次节点调用，产生五条 Step 和七个 SSE 事件。

### 把 Annotation 当作逐字段 reducer

[agent.state.ts](../../app/ai/lc-lg-runtime/langgraph/agent.state.ts#L6) 中，只有 `messages` 与 `steps` 按 `concat` 合并。节点应返回新增项，返回完整数组会把历史再拼一遍。其余字段用新值覆盖。以下是单次 `jd` 的状态快照。

| 刚结束的位置 | iteration | messages 的角色 | pendingToolCalls | receipts | 累计 Step |
| --- | --- | --- | --- | --- | --- |
| 初始化 | 0 | S U | 未设置 | 未设置 | 0 |
| [plan ①](../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts#L19) | 1 | S U A₁ | q1 | 未设置 | 1 |
| [execute](../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts#L33) | 1 | S U A₁ | q1 | q1 成功 | 2 |
| [observe](../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts#L54) | 1 | S U A₁ T₁ | q1 | 空 | 3 |
| plan ② | 2 | S U A₁ T₁ A₂ | 空 | 空 | 5 |

S、U、A、T 分别表示 system、user、assistant、tool。`observe` 返回时 q1 还留在 pending 里，为什么没执行两遍？下一条边固定回 `plan`，新 plan 用自己的调用列表覆盖它，之后才判断跳转。

[LangGraphOrchestrator](../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts#L29) 复用编译好的图，每次 `invoke` 通过 `configurable.deps` 注入当前会话的 plan、execute 和 recordStep。图负责调度，[AgentLifecycle](../../app/ai/runtime/run-session.ts#L74) 的局部变量负责当前用户和本次请求。`record` 会先将步骤写进局部 steps、Trace 和 hook，再返回给图更新状态。HTTP 返回的 steps 来自生命周期，图版 iterate 只带出 output 和 status。

### 对照实验　同一轮发出两个调用

```sh
node sdd/one-day/agent-lab.mjs pair
node sdd/one-day/agent-lab.mjs native
```

| 关注点 | 默认图版 | 手写版 |
| --- | --- | --- |
| 执行中段 | skill → skill → observe → observe | skill → observe → skill → observe |
| 执行方式 | `for…of` 依次 await，先收集回执 | `for…of` 依次 await，每次马上追加消息 |
| 怎么理解模型 | LangChain 绑定工具和合并片段 | [Planner](../../app/ai/runtime/planner.ts#L21) 调 Gateway，[Provider](../../app/ai/llm/providers/openai-compatible.ts#L71) 处理数据帧。无结构化调用时还尝试解析文本 `{action:'tool',name,input}` |
| 轮次上限 | [配置](../../app/ai/lc-lg-runtime/internal/load-runtime-config.ts#L9) 默认 5 | [常量](../../app/ai/runtime/runtime.types.ts#L4) 固定 5 |
| 实验观测 | HTTP 流，有 done | [直接调 run](agent-lab.mjs#L126) 记录 hooks，绕过 HTTP |

两版都只有两次模型请求。一次 plan 可以要求多个工具。把「同轮多个调用」理解成「同时执行」会低估响应时间。图版用单独的 observe 节点把执行与消息格式分开，代价是多维护一份中间状态。

**边界题**　跑 `limit`，第五次调用工具后还会进入 plan，但会先记录 `final/limited`，没有第六次请求。`recursionLimit = maxIterations * 3 + 3` 是图调度保护，和业务轮次上限分开计算。

<a id="executor"></a>

## 05　模型说要调用，执行器可以拒绝

读 [Executor.execute](../../app/ai/runtime/executor.ts#L26) 时，像读前端表单的一次服务端提交。TypeScript 描述静态形状，模型生成的字符串要经过运行时检查。沿下面五个断点单步走。

| 断点 | 重点观察 | 失败的去向 |
| --- | --- | --- |
| `allowed.has(name)` | 运行时闭包提供的本次白名单 | 未授权时直接返回失败，尚未识别 skill，默认 kind 仍为 tool |
| `skills.get`、`tools.get` | 按注册表取定义，记录 kind 和 source | 定义不存在时返回失败 |
| `JSON.parse(raw)` → [validateInput](../../app/ai/skill/validate-input.ts#L16) | 字符串能被解析只是第一关。这里的 Ajv 检查必填、类型、多余属性 | 产生可供下一轮阅读的错误 |
| `definition.execute(input, ctx)` | 真实函数拿到 app、userId、runId、signal 等上下文 | 业务公开错误经 [publicSkillError](../../app/ai/sanitize.ts#L19) 处理，其他异常用通用文案 |
| `Promise.race`、`finally` | 默认 30 秒单工具超时与请求取消合并，清理 timer 和监听 | 单工具超时可回执。请求级取消向外抛，停止整个循环 |

计时到期意味着运行时结束等待。下游若忽略 signal，已经发出的写操作可能继续。接入写工具时应在业务层处理权限、幂等和取消，别靠提示词承诺「只执行一次」。[service-invoke](../../app/ai/tool/builtin/service-invoke.tool.ts#L16) 还会检查独立的方法白名单，E [只开放 project.getList](../../../elpis-demo/config/config.default.js#L40)。`project-query` 调用 `project.get` 是它自己的实现路径。

### 三种错误，先猜业务函数执行了几次

```sh
node sdd/one-day/agent-lab.mjs retry
node sdd/one-day/agent-lab.mjs denied
node sdd/one-day/agent-lab.mjs error
```

| 场景 | 第一轮结束后发生什么 | 模型请求 / 项目读取 | 结局 |
| --- | --- | --- | --- |
| retry | q1 传入 `123`，得到 `{"error":"工具参数无效: data.projKey should be string"}`。第二轮发 q2 传 `"jd"`，第三轮读结果 | 3 / 1 | completed |
| denied | 模型要求调用未开放的 `example`。记录 `tool/error` 与 `observe/error`，模型随后复述错误 | 2 / 0 | completed |
| error | 两个调用共用 q1，Planner 无法建立唯一对应关系，第一轮内抛出异常 | 1 / 0 | error |

关键区别是还能不能给出一条**可关联的回执**。`retry` 的纠错写在[模拟决策](agent-lab.mjs#L53)里。Executor 没有自动把数字转字符串或重试同一请求。图版模型客户端还设置了 `maxRetries: 0`。工具失败与整次运行失败需要分层观察。

<a id="stream"></a>

## 06　从 Vue 看上下游两段流与终止条件

两段连接各自都有流。模型把文本和结构化调用片段发给服务端，服务端另行定义面向页面的事件。页面无须解析上游的 `choices`、`tool_calls` 或 `[DONE]`。

```mermaid
flowchart TB
  M["模型响应流"] -->|文本片段| D["onDelta"]
  M -->|组装函数请求| A["图与 Executor"]
  A --> R["record · 清理并记 Step"]
  R -->|onStep| S["openSse · PassThrough"]
  D --> S
  A -->|run 返回或抛错| S
  S -->|POST 响应字节流| B["readEvents<br/>解码与分帧"]
  B --> V["Vue · 当前 turn"]
  V -.->|停止，连接关闭| C["responseSignal"]
  C -.->|AbortSignal| A
  C -.->|AbortSignal| M
```

1. [agent-chat.vue](../../../elpis-demo/app/pages/widgets/agent-chat/agent-chat.vue#L163) 新建响应式 turn 与 AbortController，调用 [streamPost](../../../elpis-demo/app/pages/common/ai-stream.js#L77)。这里需要 POST 请求体和自定义头，直接用 fetch 读响应体。
2. [Controller](../../app/controller/ai.ts#L65) 把 PassThrough 赋给 `ctx.body`，启动 run 后让 Koa 尽快拿到流。若在返回前等整轮结束，实时输出会受阻。[openSse](../../app/ai/http/sse.ts#L15) 按空行分帧，`write` 返回 false 时等 `drain`。`record` 也 await hook，慢客户端能影响上游节奏。
3. [readEvents](../../../elpis-demo/app/pages/common/ai-stream.js#L18) 先识别开流前的 JSON 错误，再用 `TextDecoder` 流式解码，缓存半帧，按空行拆分。一个中文字符可能跨网络包，一个网络包也可能装下多个事件。
4. [onEvent](../../../elpis-demo/app/pages/widgets/agent-chat/agent-chat.vue#L182) 将 step 交给时间线，delta 追加临时文本，done 用 `data.output` 覆盖并补齐步骤、保存 threadId，error 标记失败。重新赋值能避免重复展示，也能消除中间轮的过渡文本。最终 output 会清理敏感模式，当前 `onDelta` 直接转发文本，最后覆盖无法撤回已经发送的片段。

### 终局要看三层

| 实验 | 浏览器最后看到 | 根 Trace | 本次 Memory 增量 |
| --- | --- | --- | --- |
| jd、direct、retry、denied | done | completed | +2 |
| guard | guardrail → done | blocked | 0 |
| limit | final / limited → done | limited | +2 |
| error | plan → error | error | 0 |
| cancel | 只收到 plan，主动断开 | aborted | 0 |

`done.success` 表示服务端正常交付了一个 RunResult。判断业务是否成功要看 Step 和 output，必要时用 `GET /api/ai/trace/:runId` 查状态。[RunResult](../../types/ai.d.ts#L260) 没有直接暴露 Trace 的 status。比如 `guard` 在 [guardrail](../../app/ai/guardrail/guardrail.ts#L8) 命中输入规则，0 次模型请求也能收到 done。

**停止为何不能等 done？**　[responseSignal](../../app/ai/http/sse.ts#L6) 监听响应 close 且尚未写完。POST 请求体读完只表示上传完成。断开时页面已经离线，服务端仍要跑 finally。实验 [cancel](agent-lab.mjs#L108) 等模型端收到请求才取消，随后[等 Trace 落盘](agent-lab.mjs#L142)，避免客户端先返回造成误判。普通意外断流又不同，解析器没读到终止帧且没有主动停止时要报告错误。

<a id="stores"></a>

## 07　把手头四个 Store 文件串起来

从正在看的文件倒推调用者。先记三种 ID 的职责。`q1` 匹配一次函数请求与回执，`runId` 标识一次运行，`threadId` 把多次运行接成会话。另有 `userId` 决定读写归属。

```mermaid
flowchart TB
  R["run · userId + agent + threadId"] --> S["trace.start · 新 runId"]
  S --> Q{"输入检查通过？"}
  Q -->|否| F["finally · trace.finish"]
  Q -->|是| L["根运行加载 checkpoint"]
  L --> A["system + 历史问答 + 当前 user"]
  A --> I["iterate · 多轮 messages 与 steps"]
  I -->|completed / limited| W["根运行追加 user 与最终 assistant"]
  I -->|error / aborted| F
  W --> F
  W --> H["Memory · 下一次用户对话"]
  F --> T["Trace · 按 runId 事后查询"]
```

| 打开顺序 | 看哪一处 | 得出的结论 |
| --- | --- | --- |
| 1 · [load-store-config.ts](../../app/ai/store/internal/load-store-config.ts#L9) | `resolveStore(app, kind, FileStore)` | `use` 优先，加载指定构造器并传整个配置。否则需要 `path`，传绝对目录给文件实现。单改 `driver` 字符串不会切换驱动 |
| 2 · [files.ts](../../app/ai/store/internal/files.ts#L14) | `partition / readJson / replaceJson` | 分区名来自对键数组的 JSON 做摘要。ID 只允许 1–64 位字母数字、下划线和短横。缺文件返回 undefined，写入同目录临时文件再 rename |
| 3 · [file-trace.store.ts](../../app/ai/store/file-trace.store.ts#L10) | `traceRoot / partition(userId) / runId.json` | 同一用户可按 runId 看不同助手的运行。接口取登录用户，知道别人的 runId 仍定位不到对方文件 |
| 4 · [file-memory.store.ts](../../app/ai/store/file-memory.store.ts#L24) | `memoryRoot / partition(userId, agent) / threadId.json` | 同一个 threadId 换用户、换助手都会隔离。相同用户和助手换线程也会打开另一份文件 |

### 同一份「京东」，三处数据形状

- **本轮上下文**　`observe` 给模型的是完整的已清理结果 JSON。`summary` 约 2 KiB 的截取用于步骤里的输入和输出，不能据此推断模型上下文大小。长工具结果仍会增加后续每次请求的体积。
- **Trace**　[TraceService](../../app/ai/trace/trace.service.ts#L25) 在 active Map 累积步骤，WeakMap 关联 Step 对象与 runId，`finish` 才保存完整记录。里面有输入、输出、状态、步骤和时间，没有每轮完整模型消息。排查「到底发给了模型什么」要观察 Planner 的输入。
- **Memory**　[Checkpoint](../../app/ai/memory/checkpoint.ts#L64) 读取时若不存在会构造空快照。成功或达到上限后，[appendTurn](../../app/ai/memory/thread.ts#L21) 只追加 user 和最终 assistant。[truncate](../../app/ai/memory/thread.ts#L12) 用 `slice(-limit)`，配置名虽为 `maxTurns`，默认 20 实际按**消息条数**截取，成对时约 10 组问答。

跑 `memory`。实验先在同一线程查询一次，再只展示追问「刚才查到的是哪个项目？」。模型此时收到 `system → user(查询 jd) → assistant(京东) → user(追问)`，没有上次的 q1 和菜单。能答「京东」不代表还能答「第四个菜单的 key」。换句话问自己，若要拿准确的最新菜单，是否应该重新调用技能？

**架构取舍**　页面的 sessionStorage 按助手保存线程标识，消息正文由服务端存储。换线程不会删除旧文件。原子替换只保证单个文件的完整性。Part4 的[会话队列](../../app/ai/memory/thread-queue.ts)让同一实例中共享用户、助手和线程的根运行按顺序读取、追加、保存。明确续问复用一次预检窗口，删除还要核对版本。多个进程写同一目录仍需协调。

<a id="tools"></a>

## 08　RAG 和 MCP 怎样接回同一个循环

先按需求选数据来源。问「jd 的首页实际是什么」查项目配置，问「首页为什么不能加这个前缀」查规范，问「语料目录有哪些文件」需要目录能力。三种请求的模型侧长得很像，背后的数据来源、授权、成本不同。

```mermaid
flowchart TB
  I["管理员 ingest"] --> C["读文档 · 分片 · 向量化"]
  C --> V[("向量索引")]
  M["plan 发出调用"] --> E["Executor · 授权和校验"]
  E -->|project-query| P["项目服务"]
  E -->|retrieve| Q["query 向量化"]
  Q --> V
  E -->|list_directory| T["MCP 客户端"]
  T --> X["外部工具服务"]
  P --> O["observe · 关联调用 ID"]
  V -->|Top K 文本与出处| O
  X -->|文本| O
  O --> L["下一次 plan"]
```

### RAG 分开读写，先查原文，再看分数

**写路径**　跑 `rag` 时，测试先以 operator 调 `POST /api/ai/rag/ingest`。[Retriever](../../app/ai/rag/retriever.ts#L37) 在[限定目录](../../app/ai/rag/internal/load-rag-config.ts#L32)遍历 md 和 txt，[WindowChunker](../../app/ai/rag/chunker.ts#L12) 按 `Array.from(text)` 切 500 个字符，重叠 80，步长 420。这些数没有按模型 token 计量。[EmbeddingGateway](../../app/ai/embedding/embedding.gateway.ts#L10) 分批向量化、检查数量和维度，失败时最多再尝试一次。最后 `replaceAll` 替换索引，空语料会先报错。

**读路径**　[retrieve.tool](../../app/ai/tool/builtin/retrieve.tool.ts#L5) 接受 query，交给[检索器](../../app/ai/rag/retriever.ts#L58)向量化并传递取消信号。[FileVectorStore.query](../../app/ai/store/file-vector.store.ts#L30) 选定一版索引，[分批计算余弦相似度](../../app/ai/store/internal/vector-index.ts#L103)，[只保留前 K 名](../../app/ai/store/internal/top-k.ts#L17)。工具只返回 docId、text、score。输出经同一个 observe 进入模型。这里没有给所有用户消息自动附加知识库。

**亲算一次**　[离线向量器](../../../elpis-demo/test/helpers/embedding.cjs#L3) 只检查 `XC-2048`、`菜单`、`实验室` 是否出现。查询向量是 `[1,0,0]`，[规范文档](../../../elpis-demo/data/fixtures/project-config-guide.md#L3) 是 `[1,1,1]`，余弦分数为 `1 / √3 ≈ 0.577`。查看 `rag` 第二次请求中的 hits，另一个文档分数为 0 仍在列表里。默认 K 为 4，当前只有两个片段，代码没有最低相关度门槛。分数表示相似度，不能当作答案正确的概率。

**排障顺序**　先确认 `tools` 有 retrieve，再查第一轮是否发起调用，接着看第二轮 tool 消息中的文档 ID 与原文，最后核对答案引用。若命中了规范仍答错，检查生成阶段。若文档本身就缺失，查入库、切片和索引。文件索引是共享的 `index.json`，不会自动按登录用户过滤，驱动实例会保留当前版本的记录和长度。

### MCP 负责发现和调用工具

[连接](../../app/ai/mcp/mcp.client.ts#L21) 走 stdio 子进程或 HTTP。`initialize → notifications/initialized → tools/list` 完成握手和分页发现。[McpLoader](../../app/ai/mcp/mcp.loader.ts#L21) 把发现的工具包装成 `source: 'mcp'` 的本地定义。被授权又被选中后，[tools/call](../../app/ai/mcp/mcp.client.ts#L101) 才发出 RPC。模型的 tool_call_id 关联对话，MCP 的 JSON-RPC id 关联传输中的请求和响应，两者由不同组件生成。

`list_directory` 缺失时，先看 enabled、连接日志和注册结果，再看助手声明。离线实验关闭外部文件服务，可用 [MCP 测试](../../test/ai/mcp-client.test.js#L8) 在本地模拟 stdio 和 HTTP。

```sh
_ENV=local ./node_modules/.bin/mocha --exit test/ai/mcp-client.test.js
```

<a id="team"></a>

## 09　多 Agent 的核心是一种特殊工具

跑 `team`，先读 [lab-supervisor 的声明](../../../elpis-demo/app/agents/lab-supervisor.agent.ts#L4)。它自己的 skills 和 tools 都是空数组，却能调两个助手。[declarations](../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts#L18) 会把 `agents` 转成 `delegate_to_*` 工具，同时过滤混在普通 tools 中的委派项。

```mermaid
sequenceDiagram
    participant R as 总管
    participant P as 项目助手
    participant K as 知识助手
    Note over R: 模型请求 1，提出 d1 和 d2
    R->>P: d1 · 查 jd 的首页
    Note over P: 请求 2、3 和 project-query
    P-->>R: output 与 subRunId
    Note over R: 记录第 1 条 delegate
    R->>K: d2 · 查 XC-2048
    Note over K: 请求 4、5 和 retrieve
    K-->>R: output 与 subRunId
    Note over R: 记录第 2 条 delegate
    Note over R: observe 两条回执，请求 6 汇总
```

1. **启动期**　[supervisor.ts](../../app/ai/multi-agent/supervisor.ts#L4) 用 DFS 查缺失引用与循环关系，将被引用的助手注册成工具。运行期有独立深度限制，根从 0 开始，默认最多到 2。
2. **调用期**　[delegate.tool.ts](../../app/ai/multi-agent/delegate.tool.ts#L24) 把 `task` 当作新的用户输入，再次调用图编排器。子助手拿到自己的提示词、候选工具与 runId，沿用登录身份、取消信号和父 runId。它没有继承父 messages，也不读写根会话历史，所以任务需要自包含。
3. **返回期**　子 Trace 必须 completed。父模型最终读到 `{output, subRunId}` 的回执。对子级只传 onStep，子回答不会作为父级文本增量直接拼到页面。此实验只有根的最后一条 delta，实际生成可能拆成多条。
4. **页面重建**　子 step 比父 delegate 早到。[acceptStep](../../../elpis-demo/app/pages/common/agent-timeline.js#L20) 先用 `meta.runId` 暂存子组。[timeline](../../../elpis-demo/app/pages/common/agent-timeline.js#L1) 遇到父 `meta.subRunId` 再嵌入，孙级已经有标记的事件直接透传。

**对账**　这次浏览器收到 17 条 step，加 delta 与 done 共 19 个事件。根 Trace 只有 7 条，两个子 Trace 各 5 条。以 `meta.runId` 区分实时事件归属，以 `parentRunId` 和 `meta.subRunId` 连接持久化记录。看第 6 次模型请求，父级只拿到两个子任务的最终输出和标识，原始菜单与原始检索片段还在各自子任务的上下文里。

**设计选择**　单一项目查询直接用技能更省。多助手适合拆分各自的工具范围、提示词和任务上下文。这个例子引入了 3 份 Trace、6 次顺序模型请求以及两次结果压缩。若只为组合两个独立读取，也可以让同一个助手直接发出两个工具调用。

<a id="practice"></a>

## 10　最后 70 分钟，靠改代码验收

### 10 分钟　不看图，找五个断点

在 X 目录用 VS Code 的 JavaScript 调试终端运行 `node sdd/one-day/agent-lab.mjs jd`。若用普通终端，可执行 `node --inspect-brk sdd/one-day/agent-lab.mjs jd` 再附加 Node 调试器。实验本身有 60 秒测试超时，逐步跟踪太久可在练习副本中调大。

| 先停在 | 观察表达式 | 应看到 |
| --- | --- | --- |
| [run-session](../../app/ai/runtime/run-session.ts#L100) | `[...allowed]`、`messages.map(m => m.role)` | 三个名称、两条消息 |
| [收集器](../../app/ai/lc-lg-runtime/langchain/collect-message.ts#L7) | `response.tool_calls` | q1，已拼好参数 |
| [Executor](../../app/ai/runtime/executor.ts#L48) | `name`、`input`、`context.userId` | project-query、jd、reader |
| [observe](../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts#L59) | `call.id`、`payload.name` | q1、京东 |
| [生命周期返回前](../../app/ai/runtime/run-session.ts#L109) | `output`、`steps.map(s => s.type)` | 京东、五步 |

### 15 分钟　改变答案，保持调用协议不变

在与原实验同目录的练习副本里，给 `decide` 的 `last.role === 'tool'` 分支加一条规则，在处理错误之后返回 `if (id === 'jd') return answer(String(receipt.menu.length))`。只运行 `jd`，先确认原来的「京东」断言失败，再把此场景的预期改为 `'4'`。验证 `projectReads` 仍为 `['jd']`、两次模型请求、一条 ID 为 q1 的回执。你改变了生成规则，技能仍把菜单明细发给模型。

### 30 分钟　把计算移到业务层

新需求是「只把菜单数提供给模型」。在 E 练习副本新建 `project-menu-count.skill.ts`，参数只收 projKey，查合并后的项目配置，只回 `{projKey,count}`。将名字加到助手技能列表，补提示词和测试。完成前先想想，若这个助手仍然拥有 `project-query`，能否保证它绝对拿不到菜单原文？严格限制需同时收窄其他授权与返回值。

可对照[完整技能与集成测试](README.md#practice)。验收包括非法参数未进入业务、普通用户不能直接调管理接口、通过助手得到 4、移除助手授权后直调和 Agent 路径的行为分离。

### 15 分钟　看懂评测到底证明了什么

从 X 根目录执行，使用现有依赖和本地测试替身。

```sh
node sdd/one-day/agent-lab.mjs all
npm test
(cd ../elpis-demo && npm run test:ai)
```

[框架断言](../../app/ai/eval/assertions.ts#L3) 的 `stepsContain` 只统计 status 为 ok 的 skill、tool 和 delegate，按名字判断存在性。没有核对参数、顺序、次数或答案是否忠于原文。给「查 jd」增加断言时，应同时检查 `input.projKey`、成功次数、回执与答案。只检查「京东」两个字无法排除猜测。

[E 的评测集](../../../elpis-demo/app/eval/project-assistant.cases.ts#L5) 与 [eval 脚本](../../../elpis-demo/scripts/eval.js#L32) 是另一层验证。脚本会登录目标服务、重新灌入索引、跑用例并写报告，使用真实模型时可能产生费用。今天的本地实验没有替你运行这条外部链路。评估模型选工具的稳定性时，在独立测试环境多跑自然语言变体，分别统计选对工具、参数正确、答案有依据的比例。

### 合上代码，给同事讲三分钟

- 画一条用户消息如何变成两次模型请求。说出 `index`、`tool_call_id`、`runId`、`threadId` 各自连接哪两个对象。
- 不看日志，预测 `retry`、`denied`、`guard`、`error`、`cancel` 对业务读取、终止事件和记忆的影响。用[执行边界](#executor)与[终局表](#stream)校对。
- 解释为什么根 Trace 里找不到子助手的 `retrieve`，为什么页面却能显示它。用 [team](#team) 的 7 + 5 + 5 验证。
- 给出一个改提示词就能解决的偏好问题，再给出一个必须改 Executor、业务返回值或授权的问题。用测试证明后者生效。

若还有时间补基础，分别在 [agent-demo](../../../agent-demo/README.md) 中运行 `node 3-react-loop.mjs --offline --break-calc` 和 `node 8-langgraph-react.mjs --offline`，对照手写循环与图的状态变化。查更多实现细节用 [X 的逐文件索引](../../app/ai/README.md) 或 [九项实操](../part3-agent/walkthrough.md)。
