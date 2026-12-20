# Xeno AI & Agent Runtime 彻底吃透指南（51 个源码文件全解）

> [!IMPORTANT]
> **为什么这套代码是前端工程师学 Agent 架构的绝佳样本？**
> 市面上大多数 Agent 教程要么停留在「调 LangChain 黑盒 API 跑个 Demo」，要么陷入几万行过度抽象。而 Xeno 的 [app/ai/](../../../app/ai/index.ts) 只用了 **51 个文件、约 2200 行纯净 TypeScript**，就从零手写了 **工业级 SSE 背压流、OpenAI 流式字节解码、工具白名单沙箱、自研 ReAct 循环、LangGraph 状态图、Multi-Agent 父子委派、零 SDK 的 MCP 客户端（Stdio + HTTP）、RAG 向量灌库与检索、原子文件存储、记忆滑窗、输入护栏与防幻觉评测** —— 并且同时保留了「原生手写版」与「LangGraph 版」同台对照！

---

## 一、全局心智模型：`app.ai` 的七层架构与依赖全景

先把 51 个文件装进 **7 层抽屉** 里。你会发现它的依赖方向极其克制：**永远是上层依赖下层契约，底层基础设施彼此完全解耦**。

```mermaid
flowchart TB
    subgraph L1["第 1 层：前端流式消费与时间线归组 (elpis-demo/app/pages)"]
        VueChat["agent-chat.vue\n会话状态机 + sessionStorage threadId + AbortController"]
        AiStream["ai-stream.js\nPOST fetch + Content-Type 分流 + 双换行切帧"]
        Timeline["agent-timeline.js\n24行核心算法: 先渲染孤儿子步骤, 收到 subRunId 后自动归入父卡片"]
        VueChat --> AiStream
        VueChat --> Timeline
    end

    subgraph L2["第 2 层：HTTP 接入与工业级 SSE 传输 (router / controller / http)"]
        Schema["router-schema/ai.ts (Ajv 入参预检)"]
        Ctrl["controller/ai.ts (10大端点 + authorized 鉴权守卫 + safeMessage 错误收敛)"]
        Sse["ai/http/sse.ts (ctx.res 断连信号 + PassThrough drain 背压 + 单次终态锁)"]
        Schema --> Ctrl --> Sse
    end

    subgraph L3["第 3 层：共用运行边界与双编排核心 (runtime / lc-lg-runtime / multi-agent)"]
        Session["AgentLifecycle (run-session.ts)\n外围不变契约: Guardrail -> Memory读取 -> 工具授权集 -> iterate() -> Memory保存 -> Trace落盘"]
        LG["主力引擎: LangGraphOrchestrator\nStateGraph(plan -> execute -> observe) + LangChainPlanner"]
        Native["对照引擎: Orchestrator (自研 26 行 for 循环) + Planner (含 JSON 兜底)"]
        Multi["Multi-Agent 委派层\nsupervisor.ts (三色 DFS 环检测) + delegate.tool.ts (跨层 step 透传)"]
        Session --> LG
        Session -. "同契约对照" .-> Native
        Multi -->|"包装子 Agent 为受限工具"| LG
    end

    subgraph L4["第 4 层：统一执行沙箱与四源能力注册表 (executor / skill / tool / agent)"]
        Exec["Executor (runtime/executor.ts)\n五道关卡: 授权白名单 -> JSON解析 -> Ajv校验 -> Promise.race单步超时 -> Sanitize脱敏"]
        Skills["SkillScanner (*.skill.ts 业务领域技能)"]
        Agents["AgentScanner (*.agent.ts 纯声明清单)"]
        Tools["ToolRegistry (全局唯一命名空间: service-invoke / retrieve / MCP / delegate_to_*)"]
        LG --> Exec
        Native --> Exec
        Exec --> Skills
        Exec --> Tools
        Session --> Agents
    end

    subgraph L5["第 5 层：外部协议与私有知识库 (mcp / rag)"]
        Mcp["MCP 协议栈 (mcp.loader + mcp.client + transport)\nJSON-RPC 2.0 over Stdio 进程组 & Streamable HTTP/SSE"]
        Rag["RAG 检索管线 (retriever + chunker + load-rag-config)\nrealpath 防软链越界 + 码点滑窗切分 + 全量构建后替换"]
        Mcp -->|"动态注册 source='mcp'"| Tools
        Rag -->|"驱动 retrieve 工具"| Tools
    end

    subgraph L6["第 6 层：模型网关层 (llm / embedding)"]
        LlmGw["LlmGateway + OpenAiCompatibleProvider\nUTF-8 跨块流解码 + 并行 tool_calls 按 index 拼装 + use 自定义扩展"]
        EmbGw["EmbeddingGateway + EmbeddingHttpProvider\n按 batchSize 分批 + 单次重试 + 维度校验 + index 对齐"]
        PlannerRef["Native Planner / Chat 接口"] -.-> LlmGw
        Rag --> EmbGw
    end

    subgraph L7["第 7 层：持久化、记忆、护栏与评测底座 (store / memory / trace / guardrail / eval)"]
        Store["原子文件存储 (files.ts + file-trace / file-memory / file-vector)\nassertId 防穿越 + SHA-256 租户分区 + .tmp 写完 rename 原子替换"]
        Mem["Checkpoint + Thread (双向滑窗裁剪 maxTurns=20)"]
        Trace["TraceService (WeakMap 关联实时 step 归属 + 用户隔离回放)"]
        Guard["Guardrail (关键词 + lastIndex 归零正则) + Sanitize (凭据脱敏) + Assertions (防幻觉纯函数评测)"]
        Mem --> Store
        Trace --> Store
        Rag --> Store
    end

    AiStream == "POST /api/ai/agent/run/stream" ==> Schema
    Session --> Mem
    Session --> Trace
    Session --> Guard
    Native --> LlmGw
```

---

## 二、一天（8 小时）专攻 AI & Agent 实战时刻表

不要按字母序读文件！按 **「请求从浏览器进来，一步步长出肌肉」** 的顺序（即 `sdd/part3-agent` 的 T1→T13 演进序），配合单测边跑边打断点，一天就能彻底拿下：

| 时段 | 阶段目标 | 必读文件（精确到阅读顺序） | 立即运行的验证命令 |
| --- | --- | --- | --- |
| **09:00 - 10:30**<br>（90 min） | **Phase 1：打通流式血管**<br>契约、组合根、SSE 背压、OpenAI 字节流、前端读取器 | 1. [types/ai.d.ts](../../../types/ai.d.ts#L1-L293)<br>2. [app/ai/index.ts](../../../app/ai/index.ts#L32-L81)<br>3. [http/sse.ts](../../../app/ai/http/sse.ts#L6-L40) → [controller/ai.ts](../../../app/controller/ai.ts#L14-L145)<br>4. [load-llm-config.ts](../../../app/ai/llm/internal/load-llm-config.ts#L18-L56) → [llm.gateway.ts](../../../app/ai/llm/llm.gateway.ts#L5-L20) → [openai-compatible.ts](../../../app/ai/llm/providers/openai-compatible.ts#L13-L106)<br>5. 前端对照：[ai-stream.js](../../../../elpis-demo/app/pages/common/ai-stream.js#L1-L66) | `npx mocha --exit test/ai/runtime.test.js test/ai/llm-config.test.js test/ai/provider.test.js test/ai/http.test.js` |
| **10:30 - 12:00**<br>（90 min） | **Phase 2：能力与沙箱**<br>Skill / Tool / Agent 扫描、Ajv 2020-12 兼容、`service-invoke` 与 `Executor` | 1. [definitions.ts](../../../app/ai/definitions.ts#L5-L26) → [validate-input.ts](../../../app/ai/skill/validate-input.ts#L4-L29)<br>2. [skill.scanner.ts](../../../app/ai/skill/skill.scanner.ts#L5-L29) → [tool.registry.ts](../../../app/ai/tool/tool.registry.ts#L4-L25) → [agent.scanner.ts](../../../app/ai/agent/agent.scanner.ts#L9-L32)<br>3. [service-invoke.tool.ts](../../../app/ai/tool/builtin/service-invoke.tool.ts#L6-L28)<br>4. [runtime/executor.ts](../../../app/ai/runtime/executor.ts#L17-L73) → [sanitize.ts](../../../app/ai/sanitize.ts#L2-L24) | `npx mocha --exit test/ai/skill.test.js test/ai/service-invoke.test.js` |
| **13:30 - 15:00**<br>（90 min） | **Phase 3：手写 ReAct 与会话闭环**<br>`AgentLifecycle`、原生 `Planner`/`Orchestrator`、Trace、Memory、Guardrail | 1. [run-session.ts](../../../app/ai/runtime/run-session.ts#L43-L118)<br>2. [planner.ts](../../../app/ai/runtime/planner.ts#L5-L54) → [orchestrator.ts](../../../app/ai/runtime/orchestrator.ts#L6-L40)<br>3. [files.ts](../../../app/ai/store/internal/files.ts#L6-L34) → [trace.service.ts](../../../app/ai/trace/trace.service.ts#L8-L50)<br>4. [thread.ts](../../../app/ai/memory/thread.ts#L6-L26) → [checkpoint.ts](../../../app/ai/memory/checkpoint.ts#L4-L23)<br>5. [guardrail.ts](../../../app/ai/guardrail/guardrail.ts#L4-L17) → [assertions.ts](../../../app/ai/eval/assertions.ts#L3-L29) | `npx mocha --exit test/ai/orchestrator.test.js test/ai/thread.test.js test/ai/guardrail.test.js test/ai/assertions.test.js` |
| **15:00 - 16:45**<br>（105 min） | **Phase 4：LangGraph 状态图与 Multi-Agent 委派**<br>State Reducer、三节点图、父子隔离与前端时间线归组 | 1. [skill-tool.adapter.ts](../../../app/ai/lc-lg-runtime/langchain/skill-tool.adapter.ts#L4-L10) → [langchain-planner.ts](../../../app/ai/lc-lg-runtime/langchain/langchain-planner.ts#L10-L69)<br>2. [agent.state.ts](../../../app/ai/lc-lg-runtime/langgraph/agent.state.ts#L6-L14) → [agent.graph.ts](../../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts#L19-L73) → [langgraph-orchestrator.ts](../../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts#L7-L39)<br>3. [supervisor.ts](../../../app/ai/multi-agent/supervisor.ts#L4-L24) → [delegate.tool.ts](../../../app/ai/multi-agent/delegate.tool.ts#L16-L44)<br>4. 前端精髓：[agent-timeline.js](../../../../elpis-demo/app/pages/common/agent-timeline.js#L1-L24) → [agent-chat.vue](../../../../elpis-demo/app/pages/widgets/agent-chat/agent-chat.vue#L101-L152) | `npx mocha --exit test/ai/langgraph.test.js test/ai/delegate.test.js` |
| **16:45 - 18:15**<br>（90 min） | **Phase 5：手写 MCP 协议栈与 RAG 检索管线**<br>Stdio 进程树回收、HTTP SSE JSON-RPC、向量分批与原子换索引 | 1. [transport.ts](../../../app/ai/mcp/internal/transport.ts#L16-L78) → [mcp.client.ts](../../../app/ai/mcp/mcp.client.ts#L21-L109) → [mcp.loader.ts](../../../app/ai/mcp/mcp.loader.ts#L21-L63)<br>2. [embedding.gateway.ts](../../../app/ai/embedding/embedding.gateway.ts#L5-L31) → [embedding/.../openai-compatible.ts](../../../app/ai/embedding/providers/openai-compatible.ts#L4-L26)<br>3. [load-rag-config.ts](../../../app/ai/rag/internal/load-rag-config.ts#L12-L47) → [chunker.ts](../../../app/ai/rag/chunker.ts#L6-L29) → [retriever.ts](../../../app/ai/rag/retriever.ts#L8-L64) → [file-vector.store.ts](../../../app/ai/store/file-vector.store.ts#L6-L31) | `npx mocha --exit test/ai/mcp-client.test.js test/ai/chunker.test.js test/ai/ingest.test.js` |

---

## 三、深潜一：前后端全双工流式与取消链路（字节级拆解）

很多前端同学写过调大模型接口，但在生产环境往往栽在 **「开流前报错变乱码、中文跨包乱码、慢网内存暴涨、点停止后后端还在跑」** 这四个坑上。Xeno 用一条严丝合缝的双向管道把它们全部解决了：

```mermaid
sequenceDiagram
    participant FE as 浏览器 (agent-chat.vue + ai-stream.js)
    participant Ctrl as AiController + openSse (sse.ts)
    participant Graph as AgentLifecycle + LangGraph / Executor
    participant Up as 上游 LLM / MCP Server

    FE->>Ctrl: POST /api/ai/agent/run/stream (s_sign, Cookie, { agent, input, threadId })
    Note over Ctrl: 1. 开流前校验: 验签(445) / 登录(50000) / 参数(442) / agent存在(40402)
    alt 开流前校验失败 或 缺少 API Key
        Ctrl-->>FE: Content-Type: application/json ({ success: false, code, message })
        Note over FE: ai-stream.js 检测 application/json 直接抛业务异常!
    else 校验通过, 开启 SSE 流
        Ctrl->>Ctrl: signal = responseSignal(ctx) [监听 ctx.res 'close' && !writableFinished]
        Ctrl->>Ctrl: openSse(ctx) -> ctx.body = PassThrough (立即返回给 Koa 刷出 200 EventStream 头!)
        Ctrl->>Graph: void orchestrator.run(..., { signal, onStep, onDelta })
        Graph->>Up: fetch('/chat/completions', { stream: true, signal: AbortSignal.any([timeout, signal]) })
        loop 每次收到上游 TCP Uint8Array
            Up-->>Graph: TextDecoder({ stream: true }) 解码 + 按 \n 切 data: 行
            Graph-->>Ctrl: onStep(step) 或 onDelta(text)
            Ctrl-->>FE: stream.write('event: ...\ndata: ...\n\n') [若缓冲区满则 await drain]
            FE->>FE: 按 \n\n 切帧 -> acceptStep 更新时间线 或 turn.text += delta
        end
        alt 正常结束
            Ctrl-->>FE: event: done (terminal = true, 锁死后续写入) -> stream.end()
        else 用户点击「停止」按钮 (active.abort())
            FE-xCtrl: 浏览器中断 fetch -> TCP 连接关闭 -> ctx.res 触发 'close'
            Ctrl->>Graph: controller.abort() -> signal.aborted = true!
            Graph->>Up: AbortSignal 级联取消上游 fetch / Promise.race 退出工具 / 取消 MCP 请求
            Graph->>Graph: catch 捕获 abort -> status = 'aborted', 不写 Memory, finally 写入 aborted Trace!
        end
    end
```

### 必看 6 处魔鬼代码细节

1. **为什么前端不用浏览器原生 `EventSource`？（[ai-stream.js](../../../../elpis-demo/app/pages/common/ai-stream.js#L18-L66)）**
   - `EventSource` 只支持 `GET` 且不能自定义请求头（无法传 `s_t`/`s_sign` 签名和 `POST` JSON 体）。
   - `readEvents` 先看响应头 `Content-Type`：若是 `application/json`（如未登录 `50000`、缺密钥、参数错 `442`），按普通 JSON 解析报错；若是 `text/event-stream`，用 `pending.split(/\r?\n\r?\n/)` 按**双换行**切 SSE 事件帧，`frames.pop()` 留住半截帧；若底层流 `done === true` 却没收到 `event: done` 或 `event: error`，主动抛 `连接提前结束，未收到终止事件`！

2. **为什么 [llm.gateway.ts](../../../app/ai/llm/llm.gateway.ts#L16-L19) 的 `stream()` 绝不能加 `async *`？**
   ```ts
   stream(messages: LlmMessage[], options?: LlmChatOptions): AsyncIterable<LlmStreamChunk> {
       // 同步检查配置，保证缺少密钥时控制器仍可返回 JSON。
       return resolveLlmProvider(this.app, options?.model).stream(messages, options);
   }
   ```
   > [!CAUTION]
   > **JS 生成器惰性求值陷阱**
   > 如果把 `stream` 写成 `async *stream(...)`，在 [controller/ai.ts](../../../app/controller/ai.ts#L136-L138) 调用 `const chunks = app.ai.llm.stream(...)` 时**函数体一行都不会执行**！等下一行 `openSse(ctx)` 把 `Content-Type: text/event-stream` 发给浏览器后，`for await` 才触发 `resolveLlmProvider` 抛出「未配置 apiKey」——此时已经无法返回 JSON 错误码了！保持普通同步方法返回 `AsyncIterable`，就能在开流前同步拦截配置错误！

3. **为什么监听 `ctx.res.once('close')` 而不是 `ctx.req.once('close')`？（[sse.ts](../../../app/ai/http/sse.ts#L6-L13)）**
   - `POST` 请求的请求体很短，`koa-bodyparser` 读完 JSON 后 `ctx.req` 就会结束，但此时响应流才刚刚开始！
   - 真正的「浏览器断开」发生在 `ctx.res`（`ServerResponse`）触发 `close` 且 `!ctx.res.writableFinished`（尚未正常写完响应）时。并且正常 `done` 写完后 `writableFinished === true`，随后连接关闭**不会误触发 `abort`**（由单测 [http.test.js](../../../test/ai/http.test.js#L126-L142) 专门锁死）。

4. **背压控制（Backpressure）与单次终态锁（[sse.ts](../../../app/ai/http/sse.ts#L21-L34)）**
   - `let terminal = false`：一旦发过 `done` 或 `error`，`terminal` 置为 `true`，后续任何迟到的异步回调再调 `send()` 全部静默丢弃。
   - `if (!stream.write(frame)) await once(stream, 'drain', { signal })`：客户端弱网读得慢时暂停上游消费；同时传入 `{ signal }`，一旦慢客户端干脆断线，立刻唤醒 `drain` 等待并销毁流，不挂死协程。

5. **跨 TCP 包的半个汉字与多行黏包（[openai-compatible.ts](../../../app/ai/llm/providers/openai-compatible.ts#L13-L33)）**
   - `decoder.decode(value, { stream: !done })`：汉字在 UTF-8 占 3 个字节，TCP 分片随时可能把 `好` 切成 `[0xE5]` 和 `[0xA5, 0xBD]` 两个 `Uint8Array`。传 `{ stream: true }` 让 `TextDecoder` 内部缓存不完整字节，不会吐出 `` 乱码。

6. **流式 `tool_calls` 碎片按 `index` 归并（[openai-compatible.ts](../../../app/ai/llm/providers/openai-compatible.ts#L74-L103)）**
   - 模型并行调用两个工具时，流式 chunk 里只有 `delta.tool_calls: [{ index: 0, function: { arguments: '{"a":' } }]` 这样的增量碎片。Provider 用 `Map<number, LlmToolCall>` 按 `part.index` 拼接 `arguments`，直到收到 `[DONE]` 才按 `index` 升序一次性输出完整 `toolCalls`。

---

## 四、深潜二：能力层三剑客（`Skill` / `Tool` / `Agent`）与五道沙箱门禁

### 4.1 为什么要把能力拆成 `Skill`、`Tool`、`Agent` 三个概念？

很多初学者会把它们混为一谈，Xeno 在架构上划出了极其清晰的职责边界：

| 概念 | 代码位置 | 谁来写 | 本质职责 |
| --- | --- | --- | --- |
| **Skill（业务技能）** | 业务仓 `app/skills/*.skill.ts`<br>框架扫描：[skill.scanner.ts](../../../app/ai/skill/skill.scanner.ts) | 业务开发者 | **面向业务领域的原子动作**（如 [project-query.skill.ts](../../../../elpis-demo/app/skills/project-query.skill.ts)）。入参是模型友好的扁平 JSON Schema，内部通过 `ctx.app.service` 查数据并**只挑选最小必要字段返回**，且支持管理员通过 `POST /api/ai/skill/:name/invoke` 单独调试。 |
| **Tool（系统/外部工具）** | 框架 `app/ai/tool/`、`mcp/`、`multi-agent/`<br>注册表：[tool.registry.ts](../../../app/ai/tool/tool.registry.ts) | 框架装配或外部协议接入 | 带 `source: 'builtin' \| 'mcp' \| 'agent'` 标签的通用能力：<br>• `builtin`：`service-invoke`（白名单直调 Koa Service）、`retrieve`（RAG 知识库检索）<br>• `mcp`：从外部 MCP Server 动态拉取的工具<br>• `agent`：`delegate_to_<child>` 子助手委派工具 |
| **Agent（智能体声明）** | 业务仓 `app/agents/*.agent.ts`<br>框架扫描：[agent.scanner.ts](../../../app/ai/agent/agent.scanner.ts) | 业务开发者 | **100% 纯静态声明（无 `execute` 代码！）**：只声明「我是谁（`name`/`description`/`prompt`）、用哪个模型（`model`）、允许用哪些 `skills`、哪些 `tools`、委派哪些子 `agents`」。看 [agent.scanner.ts#L14](../../../app/ai/agent/agent.scanner.ts#L14) 专门写了 `!('execute' in agent)` 强行禁止在 Agent 文件里写执行代码！ |

> [!TIP]
> **注册（Registration）≠ 授权（Authorization）！**
> `SkillScanner` 和 `ToolRegistry` 是**应用级全局能力池**（两者共享命名空间，重名直接启动报错，见 [tool.registry.ts#L13](../../../app/ai/tool/tool.registry.ts#L13)）。比如 MCP 文件服务启动后可能向 `ToolRegistry` 注册了 `read_file`、`write_file`、`list_directory` 10 个工具；但 [project-assistant.agent.ts](../../../../elpis-demo/app/agents/project-assistant.agent.ts#L8) 的 `tools` 只写了 `['service-invoke', 'list_directory', 'retrieve']`。
> 运行时：
> 1. **第一道门（可见性过滤）**：`AgentLifecycle.declarations(agent)` 只把白名单内的工具发给大模型的 `tools` 参数；
> 2. **第二道门（执行期硬拦截）**：即便大模型被 Prompt Injection 诱导猜出了 `write_file` 的名字发起调用，[executor.ts#L34](../../../app/ai/runtime/executor.ts#L34) 的 `if (!allowed.has(name)) return fail('工具未授权')` 也会立刻拦死！

### 4.2 三个极其考究的沙箱实现细节

1. **Ajv v6 与 MCP JSON Schema 2020-12 的跨代兼容（[validate-input.ts](../../../app/ai/skill/validate-input.ts#L6-L14)）**：
   - Xeno 内置的 `ajv@6` 原生只认 Draft-07，而社区 MCP Server（如 `@modelcontextprotocol/server-filesystem`）返回的 `inputSchema` 顶部都带着 `"$schema": "https://json-schema.org/draft/2020-12/schema"`，直接 `ajv.compile` 会直接炸掉。
   - `validate-input.ts` 的解法：浅拷贝一份删掉 `$schema`，交给开启了 `strictKeywords: true` 的 `portable` Ajv 实例编译（遇到真正不支持的 2020-12 关键字仍在注册期安全报错跳过），同时保留原汁原味的 `inputSchema` 发给大模型。

2. **`service-invoke` 的原型链防注入与 `this` 绑定（[service-invoke.tool.ts](../../../app/ai/tool/builtin/service-invoke.tool.ts#L16-L27)）**：
   ```ts
   if (!allow.has(name) || !Object.hasOwn(app.service, service) || method in Object.prototype) {
       throw new Error('service-invoke 不允许调用 ' + name);
   }
   ...
   return Reflect.apply(handler, target, args);
   ```
   - 默认空白名单拒绝一切；即便配置了白名单，`Object.hasOwn` + `!(method in Object.prototype)` 双保险杜绝 `constructor` / `__proto__` 访问；`Reflect.apply(handler, target, args)` 保证 Koa Service 类实例方法里的 `this.app` 不会丢失。

3. **`Executor` 中「工具业务报错 / 单步超时」与「用户取消请求」的生死分界（[executor.ts](../../../app/ai/runtime/executor.ts#L41-L71)）**：
   - **模型传错 JSON / Schema 校验不通过 / Skill 抛错 / 单工具超过 30s (`TOOL_TIMEOUT_MS`)**：`Executor.execute()` **不向外 throw 异常**，而是返回 `{ ok: false, error: '...' }`！编排器会把它包装成 `role: 'tool'` 的 `{ "error": "..." }` 观察消息喂回给大模型 —— **给大模型一次看懂报错、修正参数重试的机会**！
   - **用户点击停止 / 关闭网页（外部 `signal.aborted === true`）**：第 63、66 行连续两次 `signal?.throwIfAborted()`，哪怕工具自己不监听 `signal` 卡死在里面，外层 `Promise.race([pending, cancelled])` 也会瞬间弹出并向上 `throw`，立刻终结整个图循环！

---

## 五、深潜三：Agent 的心脏 —— `AgentLifecycle` 与两套编排引擎逐行对决

先把 [run-session.ts](../../../app/ai/runtime/run-session.ts#L43-L118) 读透：它是 **Template Method（模板方法设计模式）** 的教科书案例。

### 5.1 外围骨架 `AgentLifecycle.run()` 干了哪 8 件事？
无论底下跑的是手写 `for` 循环还是 LangGraph 状态图，外围这 8 步一字不差：
1. **校验 Agent 与用户身份**（`!hooks.userId?.trim()` 直接抛错，杜绝匿名穿透）。
2. **确定 `threadId` 与子任务记忆隔离**：`const memory = hooks.parentRunId || hooks.depth ? undefined : this.deps.memory` —— **只有根任务（`depth === 0`）才读写会话历史**，子任务是一次性纯函数式打工仔！
3. **开启 Trace**：`trace.start(...)`（内部顺便触发 Store 配置校验，缺路径在调大模型前直接报错）。
4. **输入护栏（Guardrail）前置短路**：命中违禁词或正则 → 记录唯一一条 `type: 'guardrail', status: 'blocked'` 步骤 → **0 次模型调用、0 次记忆写入** → `finally` 落盘 `blocked` Trace 并正常返回拒绝文案。
5. **组装初始 `messages`**：`[system(agent.prompt), ...历史问答(checkpoint), user(cleanText(input))]`。
6. **计算最小权限工具集**：`declarations(agent)` 生成发给模型的 `LlmToolSpec[]`，并提取名称集合 `allowed` 锁进 `session.execute` 闭包。
7. **调用子类 `this.iterate(session)`** 驱动核心推理-行动循环。
8. **收尾落盘**：若未被取消，脱敏 `output` 并调用 `memory.save` 追加本轮问答；无论成功、超限、拦截、报错还是取消，`finally` 块保证 `trace.finish(runId, output, status)` 100% 落盘！

### 5.2 核心循环对决：自研 ReAct（`app/ai/runtime/`）vs LangGraph（`app/ai/lc-lg-runtime/`）

先看 LangGraph 编译出的真实状态机拓扑（可通过 `GET /api/ai/agent/graph` 实时查看）：

```mermaid
stateDiagram-v2
    [*] --> plan: START (初始 state: messages, iteration = 0)

    state plan {
        [*] --> CheckLimit
        CheckLimit --> EmitLimited: iteration >= maxIterations (默认 5)\n记 step(final, status='limited', node='plan')\n设置 limited=true, pendingToolCalls=[]
        CheckLimit --> CallLLM: iteration < maxIterations\nround = iteration + 1\n记 step(plan, planner='langchain', node='plan')\n调用 LangChainPlanner.plan(state.messages)
        CallLLM --> HasTools: 返回 tool_calls 非空\npendingToolCalls = calls
        CallLLM --> NoTools: 返回无 tool_calls (流式 onDelta 已推完)\n记 step(final, status='ok', node='plan')
    }

    plan --> execute: 条件边 pendingToolCalls.length > 0
    plan --> [*]: 条件边 pendingToolCalls.length === 0 -> END

    state execute {
        [*] --> RunExecutor: 遍历 pendingToolCalls\n调用统一 Session.execute(call)\n收集 receipts = [{ call, payload, status }]\n记 step(skill / tool / delegate, node='execute')
    }

    execute --> observe: 固定边

    state observe {
        [*] --> BuildToolMsg: 遍历 state.receipts\n构造 { role: 'tool', tool_call_id: call.id, content: JSON.stringify(payload) }\n记 step(observe, node='observe')\n清空 receipts: []
    }

    observe --> plan: 回边 (messages 与 steps 通过 concat reducer 自动累加!)
```

下面把两套实现的关键差异与设计权衡一次看透：

#### 对照 1：状态如何流动？（可变数组 vs 不可变 Reducer）
- **自研 `Orchestrator`（[orchestrator.ts](../../../app/ai/runtime/orchestrator.ts#L15-L38)）**：
  在一个局部 `messages` 数组上直接 `messages.push(plan.message)` 和 `messages.push({ role: 'tool', ... })`，逻辑最直观。
- **LangGraph `AgentState`（[agent.state.ts](../../../app/ai/lc-lg-runtime/langgraph/agent.state.ts#L6-L14)）**：
  ```ts
  export const AgentState = Annotation.Root({
      messages: Annotation<LlmMessage[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
      steps: Annotation<Step[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
      pendingToolCalls: Annotation<LlmToolCall[]>(),
      receipts: Annotation<Receipt[]>(),
      output: Annotation<string>(),
      iteration: Annotation<number>(),
      limited: Annotation<boolean>()
  });
  ```
  **精髓**：`messages` 和 `steps` 定义了 `concat` 归约器，因此 `plan` / `execute` / `observe` 节点每次只需 `return { messages: [增量] }`，千万不能返回全量 `state.messages`（否则消息会翻倍重复！）；而 `receipts` 没有 reducer，是覆盖写，`observe` 消费完后 `return { receipts: [] }` 清空。

#### 对照 2：最大轮次（`maxIterations`）为什么不会多调一次大模型？
假设把 `maxIterations` 设为 `1`，用户问了一个必须调工具的问题：
1. 第 1 次进 `plan`：`state.iteration` 为 `0 < 1` → `round = 1` → 调第 1 次大模型 → 返回 `tool_calls` → 进 `execute` 跑完工具 → 进 `observe` 拼好 `tool` 消息 → 回边第 2 次进 `plan`。
2. 第 2 次进 `plan`（[agent.graph.ts#L21-L24](../../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts#L21-L24)）：入口第一行 `if (state.iteration >= deps.maxIterations)`（`1 >= 1` 成立！）→ 直接记 `final (limited)`，返回 `pendingToolCalls: []` → 条件边直接走 `END`！
3. **为什么 `recursionLimit` 设成 `this.maxIterations * 3 + 3`？（[langgraph-orchestrator.ts#L35](../../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts#L35)）**
   因为 LangGraph 自带的 `recursionLimit` 数的是**经过的节点步数（supersteps）**，而业务语义的 `maxIterations` 数的是**大模型决策轮数**！一轮完整循环要走 `plan -> execute -> observe` **3 个节点**，加上最后一次进 `plan` 判定超限退出，把 `recursionLimit` 放宽到 `3N + 3` 就能让业务自己的 `limited` 优雅收尾，而不是被 LangGraph 粗暴抛 `GraphRecursionError` 崩成 500！

#### 对照 3：单例编译图如何做到并发 100% 隔离？
看 [langgraph-orchestrator.ts](../../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts#L8-L37)：
- `private readonly graph = compileAgentGraph();` 在应用启动时**只编译一张图**。
- 三个节点函数（`plan` / `execute` / `observe`）都是模块顶层纯函数，不引用任何请求变量；每次请求进来时，把本次会话专属的 `session.execute`、`session.record`、`planner.plan` 打包进 `configurable: { deps }` 传给 `this.graph.invoke(...)`。
- 节点内通过 `config.configurable!.deps` 取出当前请求的上下文——既复用了图拓扑，又保证了高并发下两个用户的步骤、权限和取消信号绝对不串！

#### 对照 4：`Planner` vs `LangChainPlanner` 的协议取舍
- **自研 `Planner`（[runtime/planner.ts](../../../app/ai/runtime/planner.ts#L5-L53)）**：走 `LlmGateway`，因此**支持业务用 `use: 'app/llm-providers/xxx.ts'` 接入任意私有协议模型**，还自带 `fallback(content)` 兼容不支持原生 `tool_calls`、只会吐 JSON 字符串的模型。
- **`LangChainPlanner`（[langchain-planner.ts](../../../app/ai/lc-lg-runtime/langchain/langchain-planner.ts#L35-L68)）**：内部实例化 `@langchain/openai` 的 `ChatOpenAI`（设 `maxRetries: 0` 禁用隐式重试，避免超时翻倍），因此**只支持 `provider: 'openai-compatible'`**（遇到 `use` 自定义模型主动抛错提示）。流式接收时通过 `response = response ? response.concat(chunk) : chunk` 利用 `AIMessageChunk.concat` 自动拼合流式工具调用，并将 `invalid_tool_calls` 一并转交 `Executor` 生成错误观察回执，避免直接炸断对话。

---

## 六、深潜四：Multi-Agent 父子委派与前端 24 行时间线归组算法

当你向 `lab-supervisor` 提问「先查 jd 项目的首页配置，再从知识库查 homePage 的写法规范，最后合在一起告诉我」时，系统发生了一次精妙的**多级树状运行**。

### 6.1 后端四条铁律（[supervisor.ts](../../../app/ai/multi-agent/supervisor.ts) + [delegate.tool.ts](../../../app/ai/multi-agent/delegate.tool.ts)）

1. **启动期三色 DFS 防死循环**：`visiting`（当前调用栈）抓循环委派（A→B→A 直接拒绝启动），`visited`（已验无环节点）放行菱形复用（A→B, A→C, B→D, C→D 只为 D 注册一次 `delegate_to_D`）。
2. **禁止在 `tools` 里偷配 `delegate_to_*`**：[langgraph-orchestrator.ts#L18-L22](../../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts#L18-L22) 强制清洗掉 `agent.tools` 中所有 `source === 'agent'` 的项，只认 `agent.agents` 字段。
3. **深度熔断与子终态核验**：根深度 `depth = 0`，每次委派 `next = depth + 1`，超过 `maxDelegateDepth`（默认 2）直接返回受控错误观察；子任务跑完后**必须查 Trace 确认 `record?.status === 'completed'`**（如果子任务触发了 `blocked` 护栏或 `limited` 轮次超限，对父 Agent 而言算委派工具执行失败，触发 `failure('子任务未正常完成')`！）。
4. **什么跨边界、什么不跨边界？（面试/架构高频考点！）**

| 维度 | 是否跨父子边界？ | 源码依据与原因 |
| --- | --- | --- |
| **`userId` 与 `signal`（身份与取消）** | **向下继承** | 父请求取消时，正在跑的子/孙 Agent 同步 `aborted`；所有子 Trace 归属同一当前登录用户。 |
| **`memory`（Thread 会话历史）** | **严格隔离（子不读不写）** | [run-session.ts#L69](../../../app/ai/runtime/run-session.ts#L69)：子助手只需专心完成父助手交代的明确 `task` 字符串，若混入父会话上下文反而产生指代混乱，且子助手的中间回答不应污染父会话历史。 |
| **`onDelta`（流式正文增量）** | **严格隔离（子不推流）** | [delegate.tool.ts#L28-L37](../../../app/ai/multi-agent/delegate.tool.ts#L28-L37) 故意不传 `onDelta`！否则两个子助手的草稿文本会和总管的最终回答混在同一个对话框里乱成一锅粥。子回答只作为工具返回值 `{ output, subRunId }` 交给总管汇总。 |
| **`TraceRecord`（落盘轨迹文件）** | **各自独立落盘，双向指针关联** | 父 Trace 只存父自己的 steps（其中 `delegate` step 带 `meta.subRunId`），子 Trace 独立存 `subRunId.json`（带 `parentRunId`），前端 Trace 页可点击父子双向跳转回放！ |
| **`onStep`（SSE 实时步骤流）** | **向上实时透传（打上 `meta` 归属戳）** | 父工具在 `await` 子任务完成期间，UI 不能卡住白屏！子/孙每走一步都通过 `onStep` 实时冒到根 SSE 流，见下方时序图与前端归组算法！ |

### 6.2 「子步骤比父卡片先到」的时序悖论与前后端联手解法

仔细想一个异步时序问题：
在 [agent.graph.ts#L38-L49](../../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts#L38-L49) 中，父节点的 `execute` 先 `await deps.execute(call)`（里面跑完了整个子 Agent 的 `plan -> skill -> observe -> final`），**等子 Agent 全部跑完返回 `subRunId` 后，父节点才执行 `deps.recordStep({ type: 'delegate', meta: { subRunId } })`**！

也就是说，浏览器收到 SSE 事件的真实顺序是：
1. 父 `plan`（无 `meta.runId`）
2. **子 `plan`、子 `skill`、子 `observe`、子 `final`**（带着 `meta: { runId: 'sub-1', parentRunId: 'root', depth: 1 }` —— **此时浏览器根本还没收到父的 `delegate` 卡片！**）
3. 父 `delegate`（带着 `meta: { subRunId: 'sub-1' }`）
4. 父 `observe` → 父 `plan` → 父 `delta...` → 父 `final` → `done`

看看后端 [trace.service.ts](../../../app/ai/trace/trace.service.ts#L10-L35) + [delegate.tool.ts](../../../app/ai/multi-agent/delegate.tool.ts#L30-L36) 与前端 [agent-timeline.js](../../../../elpis-demo/app/pages/common/agent-timeline.js#L1-L24) 是怎么用 **24 行代码**完美配合的：

```javascript
// elpis-demo/app/pages/common/agent-timeline.js
export function acceptStep(turn, step) {
  const id = step.meta?.runId;
  if (!id) return turn.steps.push(step);          // 根步骤进 turn.steps
  if (!turn.children.has(id)) turn.children.set(id, []);
  turn.children.get(id).push(step);               // 子/孙步骤按自己的 runId 分桶进 turn.children Map
}

export function timeline(turn) {
  const rows = [];
  const displayed = new Set();
  function append(steps, runId = 'root') {
    if (!steps || displayed.has(runId)) return;
    displayed.add(runId);
    for (const [index, step] of steps.entries()) {
      rows.push({ key: runId + ':' + index, step, depth: step.meta?.depth ?? 0, first: index === 0 });
      const child = step.meta?.subRunId;
      // 一旦父级的 delegate 卡片到达（携带 meta.subRunId），立刻递归把该子桶挂载到这张卡片正下方！
      if (child) append(turn.children.get(child), child);
    }
  }
  append(turn.steps);
  // 子任务还在跑、父 delegate 卡片还没到时：把尚未认领的孤儿子桶先渲染在列表末尾，实现 0 延迟实时跳动！
  for (const [runId, steps] of turn.children) append(steps, runId);
  return rows;
}
```

> [!NOTE]
> **连 3 层委派（`root -> child -> leaf`）都无懈可击**
> - **后端**：当 `leaf`（孙级，`depth=2`）产生 step 时，`child` 的 `delegate.tool.ts` 给它打上 `{ runId: leafId, parentRunId: childId, depth: 2 }`；往上传到 `root` 的 `delegate.tool.ts` 时，第 33 行 `if (step.meta?.runId) return onStep(step)` 发现孙级已经打好标了，**原样放行不篡改**！
> - **前端**：`timeline()` 里的 `append()` 是**递归函数**——`root` 的 `delegate` 挂出 `child` 的步骤列表，`child` 列表里的 `delegate` 又自动递归挂出 `leaf` 的步骤列表，配合 `:style="{ marginLeft: (depth * 20) + 'px' }"` 自动呈现多级缩进树！

---

## 七、深潜五：零依赖手写 MCP 协议栈与事务级 RAG 管线

```mermaid
flowchart LR
    subgraph MCPStack["手写 MCP 协议栈 (app/ai/mcp/*)"]
        direction TB
        Loader["McpLoader\n服务级 try/catch 故障隔离\n监听 SIGINT/SIGTERM/SIGUSR2"]
        Client["McpClient (JSON-RPC 2.0)\n1. initialize 握手协商版本与 session\n2. notifications/initialized 通知\n3. tools/list (游标分页 + 10000上限)\n4. tools/call (pending Map 按 id 路由)"]
        Stdio["Stdio 传输 (transport.ts)\ndetached 独立进程组\nstdout 按行读 JSON / stderr 隔离\n关闭: stdin.end -> 500ms SIGTERM(-pid) -> 500ms SIGKILL(-pid)"]
        Http["Streamable HTTP 传输\nmcp-session-id / mcp-protocol-version 头\nredirect: 'error' 防重定向劫持\n自适应 JSON 或双换行 SSE 流"]
        Loader --> Client
        Client --> Stdio
        Client --> Http
    end

    subgraph RAGStack["事务级 RAG 管线 (app/ai/rag/* + embedding/* + file-vector.store.ts)"]
        direction TB
        PathGuard["1. resolveFixturesPath + within()\nfs.realpath 解析真实路径防软链越界 (442)"]
        Chunk["2. WindowChunker\nArray.from(text) 码点切分\nsize=500, overlap=80, 尾部防冗余 break"]
        Embed["3. EmbeddingGateway\nbatchSize=10 分批 + 单批重试1次\n校验有限浮点数与维度一致 + index 排序对齐"]
        Swap["4. FileVectorStore.replaceAll()\n全量向量齐备后写 .tmp 再 rename 原子替换 index.json\n内存缓存 this.records 同步刷新"]
        Query["5. retrieve 工具查询\n仅暴露 query 参数 -> 问题向量化 -> 余弦相似度 TopK(4)"]
        PathGuard --> Chunk --> Embed --> Swap --> Query
    end
```

### 这两块最值得记住的工程防御手段

1. **为什么 Stdio 子进程关闭要用 `process.kill(-pid, signal)`（负号 PID）？（[transport.ts#L35-L49](../../../app/ai/mcp/internal/transport.ts#L35-L49)）**
   - 业务配置 MCP 常写 `command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', ...]`。`npx` 是父进程，它又会拉起真正的 `node server-filesystem` 子进程！
   - 如果不加 `detached: true` 并只杀 `child.kill()`，只杀死了外壳 `npx`，真正的 MCP Server 会变成孤儿进程永久残留！开启 `detached: true` 让 `child.pid` 成为**进程组长（PGID）**，`process.kill(-pid, 'SIGTERM')` 会向**整个进程组**广播信号，500ms 还不退再补一刀 `SIGKILL(-pid)`（且定时器设 `{ ref: false }` 不阻止主进程退出）。
2. **为什么 MCP HTTP 请求要写 `redirect: 'error'`？（[mcp.client.ts#L45](../../../app/ai/mcp/mcp.client.ts#L45)）**
   - 防止远端不可信或被劫持的 MCP URL 返回 `302/307` 重定向到内网元数据地址（如 `169.254.169.254` 或内网管理端口）造成 SSRF 攻击，同时防止携带敏感 `headers`（Authorization）跨源泄露。
3. **为什么 RAG 灌库失败绝不会破坏线上检索？（[retriever.ts#L48-L55](../../../app/ai/rag/retriever.ts#L48-L55) & [files.ts#L24-L34](../../../app/ai/store/internal/files.ts#L24-L34)）**
   - 灌库采用 **Copy-on-Write 思想**：先读完所有 `.md/.txt` → 切好所有 `chunks`（若为空直接抛 `语料为空，保留现有索引`）→ 算完**全部批次**的 `vectors` → 最后一步才调用 `store.replaceAll(...)`；而 `replaceJson` 内部又是先写 `index.json.<uuid>.tmp`（权限 `0o600`）再 `fs.rename` 原子覆盖 `index.json`，最后才更新内存缓存 `this.records = records`。任何一步断网或报错，内存 `this.records` 与磁盘旧 `index.json` 纹丝不动！

---

## 八、深潜六：存储分区、会话记忆、安全护栏与防幻觉评测

把最后 4 个底座拼图合上，你就拥有了完整的企业级 Agent 安全观：

1. **多租户物理隔离存储（[files.ts](../../../app/ai/store/internal/files.ts#L6-L34)）**：
   - **ID 白名单校验**：`assertId` 限制 `threadId` 和 `runId` 必须匹配 `/^[A-Za-z0-9_-]{1,64}$/`，杜绝利用 `threadId: "../../config/secret"` 做任意文件读写。
   - **SHA-256 分区目录**：`partition('userA', 'project-assistant')` 计算 `SHA-256(JSON.stringify(['userA', 'project-assistant']))`。注意用 `JSON.stringify` 数组而不是简单字符串拼接 `'userA:project-assistant'`，彻底消除了键名含分隔符导致的哈希碰撞（Canonical Serialization）！

2. **轻量干净的会话记忆（[thread.ts](../../../app/ai/memory/thread.ts) + [checkpoint.ts](../../../app/ai/memory/checkpoint.ts)）**：
   - 跨轮历史只保存 `{ role: 'user' | 'assistant', content: string }`，**绝不持久化中间过程的 `tool_calls` 和几千字的原始工具 JSON**（那些全在 `Trace` 里供人回放，不塞进下一轮 Prompt 浪费 Token 和干扰注意力）。
   - `maxTurns` 默认 `20`（注意单位是 **消息条数**，`messages.slice(-20)` 即保留最近 10 轮一问一答）。

3. **四重安全防线（Guardrail + Sanitize + Summary + Error Boundary）**：
   - **入站前**：[guardrail.ts](../../../app/ai/guardrail/guardrail.ts#L8-L16) 大小写无关关键词匹配 + 正则匹配（每次匹配前强制 `pattern.lastIndex = 0`，防 `/g` 正则有状态漏判）。
   - **出站与落盘前**：[sanitize.ts](../../../app/ai/sanitize.ts#L2-L24) 递归把敏感字段名（`apiKey`/`password`/`token`/`cookie`/`s_sign`/`jwtsecrekey` 等）替换为 `'[redacted]'`，并正则抹除任意文本中的 `Bearer xxx` 与 `sk-xxxxxx`；[run-session.ts#L35-L40](../../../app/ai/runtime/run-session.ts#L35-L40) 的 `summary()` 再把超过 `2048` 字节的步骤出入参截断加 `…`，防止单个大列表把 Trace JSON 撑到几十 MB。
   - **HTTP 异常边界**：[controller/ai.ts#L14-L18](../../../app/controller/ai.ts#L14-L18) 的 `safeMessage()` 只放行 `AiError`、`LlmConfigError`、`LlmResponseError` 的受控提示文案，其他任何未知系统异常统一对外返回 `'模型服务暂时不可用，请稍后重试'`。

4. **只信执行轨迹、不信模型嘴硬的 Eval 断言（[assertions.ts](../../../app/ai/eval/assertions.ts#L3-L29)）**：
   - `stepsContain(steps, ['project-query'])` 只统计 `step.status === 'ok' && ['skill', 'tool', 'delegate'].includes(step.type)` 的真实成功步骤。就算模型产生幻觉在回答里写「我已调用 project-query 查到结果」，或者调用了但参数校验失败（`status === 'error'`），回归测试照样精准挂掉！

---

## 九、`app/ai` 全部 51 个文件全景字典（无死角逐一核对）

读完时可以用这张表逐个打勾，确认 51 个文件没有一个盲区：

| 子目录（文件数） | 文件清单与精准职责 |
| --- | --- |
| **根目录（6）** | • [README.md](../../../app/ai/README.md)：官方分层地图与断点思考题<br>• [index.ts](../../../app/ai/index.ts)：唯一组合根 `createAiRuntime(app)`，组装全部实例、微任务 `ready` 与 `close()`<br>• [definitions.ts](../../../app/ai/definitions.ts)：通用定义扫描器 `scanDefinitions`（名称正则校验 + 拒绝同名覆盖）<br>• [errors.ts](../../../app/ai/errors.ts)：公开业务异常类 `AiError(message, code)`<br>• [sanitize.ts](../../../app/ai/sanitize.ts)：`cleanText`、`sanitize`（键值双脱敏）、`publicSkillError`（收敛技能报错） |
| **http/（1）** | • [sse.ts](../../../app/ai/http/sse.ts)：`responseSignal`（响应流早断转 `AbortSignal`）与 `openSse`（背压写入 + 唯一终止帧） |
| **llm/（3）** | • [llm.gateway.ts](../../../app/ai/llm/llm.gateway.ts)：统一入口，按模型别名路由 `chat` 与同步校验配置的 `stream`<br>• [internal/load-llm-config.ts](../../../app/ai/llm/internal/load-llm-config.ts)：`WeakMap<XenoApp, Map>` 实例缓存、识别占位假 Key、加载 `use` 自定义 Provider<br>• [providers/openai-compatible.ts](../../../app/ai/llm/providers/openai-compatible.ts)：手写 `fetch` 普通/流式请求、`dataLines` 跨块 UTF-8 解码、按 `index` 拼装 `tool_calls` |
| **skill/（2）** | • [skill.scanner.ts](../../../app/ai/skill/skill.scanner.ts)：扫描 `app/skills/*.skill.{js,ts}` 并导出 OpenAI `LlmToolSpec`<br>• [validate-input.ts](../../../app/ai/skill/validate-input.ts)：Ajv 编译与校验，剥离 2020-12 `$schema` 兼容 MCP 工具声明 |
| **agent/（1）** | • [agent.scanner.ts](../../../app/ai/agent/agent.scanner.ts)：扫描纯声明 `app/agents/*.agent.{js,ts}`，并在 MCP 就绪后 `checkReferences` 告警缺失引用 |
| **tool/（5）** | • [tool.registry.ts](../../../app/ai/tool/tool.registry.ts)：维护全局工具表，拦截与 Skill 或已有 Tool 的重名冲突<br>• [internal/load-tool-config.ts](../../../app/ai/tool/internal/load-tool-config.ts)：读取 `ai.tool.serviceInvoke.allow` 白名单集合<br>• [builtin/index.ts](../../../app/ai/tool/builtin/index.ts)：导出常驻内置工具工厂列表 `[serviceInvokeTool]`<br>• [builtin/service-invoke.tool.ts](../../../app/ai/tool/builtin/service-invoke.tool.ts)：白名单 + 防原型链污染 + `Reflect.apply` 调用 `app.service`<br>• [builtin/retrieve.tool.ts](../../../app/ai/tool/builtin/retrieve.tool.ts)：封装 `rag.retrieve`，仅接受非空 `query` 并裁剪返回 `{ docId, text, score }` |
| **runtime/（5）** | • [runtime.types.ts](../../../app/ai/runtime/runtime.types.ts)：默认常量 `MAX_ITERATIONS = 5`、`TOOL_TIMEOUT_MS = 30000` 及 `PlanResult`<br>• [run-session.ts](../../../app/ai/runtime/run-session.ts)：两套编排共用的抽象基类 `AgentLifecycle` 与 2KB 截断函数 `summary()`<br>• [planner.ts](../../../app/ai/runtime/planner.ts)：自研流式决策器，支持原生 `toolCalls` 与正文 JSON `fallback` 兜底<br>• [executor.ts](../../../app/ai/runtime/executor.ts)：两套编排共用的唯一工具执行沙箱（授权/解析/校验/超时竞赛/脱敏）<br>• [orchestrator.ts](../../../app/ai/runtime/orchestrator.ts)：自研 26 行 ReAct `for` 循环，挂载为 `app.ai.nativeOrchestrator` 供对照 |
| **lc-lg-runtime/（6）** | • [internal/load-runtime-config.ts](../../../app/ai/lc-lg-runtime/internal/load-runtime-config.ts)：解析 `ai.runtime.maxIterations`（默认 5）与 `maxDelegateDepth`（默认 2）<br>• [langchain/skill-tool.adapter.ts](../../../app/ai/lc-lg-runtime/langchain/skill-tool.adapter.ts)：`convertToOpenAITool` 纯声明转换（不绑 `execute`）<br>• [langchain/langchain-planner.ts](../../../app/ai/lc-lg-runtime/langchain/langchain-planner.ts)：消息互转、`ChatOpenAI.bindTools().stream()`、`AIMessageChunk` 合并<br>• [langgraph/agent.state.ts](../../../app/ai/lc-lg-runtime/langgraph/agent.state.ts)：`Annotation.Root` 定义追加型（`messages`/`steps`）与覆盖型状态槽<br>• [langgraph/agent.graph.ts](../../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts)：`plan` / `execute` / `observe` 三节点与条件边 `compileAgentGraph()`<br>• [langgraph/langgraph-orchestrator.ts](../../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts)：主力编排器，清洗委派权限、`configurable` 注入请求依赖、`describe()` 导出图拓扑 |
| **multi-agent/（2）** | • [supervisor.ts](../../../app/ai/multi-agent/supervisor.ts)：启动期三色 DFS 环检测并去重注册 `delegate_to_<child>` 工具<br>• [delegate.tool.ts](../../../app/ai/multi-agent/delegate.tool.ts)：深度校验、子运行拉起、多级 `onStep` 归属标记转发、子终态校验 |
| **mcp/（4）** | • [internal/load-mcp-config.ts](../../../app/ai/mcp/internal/load-mcp-config.ts)：校验单服互斥选择 `command` 或 `url`<br>• [internal/transport.ts](../../../app/ai/mcp/internal/transport.ts)：`openStdio`、`stopStdio`（进程组阶梯回收）、`readFrames`（HTTP JSON/SSE 解码）<br>• [mcp.client.ts](../../../app/ai/mcp/mcp.client.ts)：握手、通知、请求 `id` 路由、游标分页 `listTools`、`callTool`、生命周期取消<br>• [mcp.loader.ts](../../../app/ai/mcp/mcp.loader.ts)：多服故障隔离加载、适配注册为 `source: 'mcp'` 工具、进程退出信号回收 |
| **embedding/（3）** | • [internal/load-embedding-config.ts](../../../app/ai/embedding/internal/load-embedding-config.ts)：解析向量模型、`batchSize`（默认 10）与 `use` 自定义实现<br>• [providers/openai-compatible.ts](../../../app/ai/embedding/providers/openai-compatible.ts)：调用 `/embeddings` 并严格按返回 `index` 排序对齐<br>• [embedding.gateway.ts](../../../app/ai/embedding/embedding.gateway.ts)：按批切片、单批一次重试、向量维度一致性与 `Number.isFinite` 校验 |
| **rag/（3）** | • [internal/load-rag-config.ts](../../../app/ai/rag/internal/load-rag-config.ts)：窗口参数校验（`0 <= overlap < size`）与 `within()` `realpath` 防软链越界<br>• [chunker.ts](../../../app/ai/rag/chunker.ts)：`WindowChunker` Unicode 码点滑窗切分与 `chunker.use` 扩展点<br>• [retriever.ts](../../../app/ai/rag/retriever.ts)：递归扫描 `.md/.txt`、全量算完向量后原子替换索引、问题向量 TopK 检索 |
| **store/（5）** | • [internal/load-store-config.ts](../../../app/ai/store/internal/load-store-config.ts)：按需解析 `trace`/`memory`/`vector` 的本地目录或 `use` 自定义 Store<br>• [internal/files.ts](../../../app/ai/store/internal/files.ts)：`assertId`、`partition`（SHA-256）、`readJson`、`replaceJson`（`.tmp` + `rename`）<br>• [file-trace.store.ts](../../../app/ai/store/file-trace.store.ts)：按 `partition(userId)` 读写单次运行 `runId.json`<br>• [file-memory.store.ts](../../../app/ai/store/file-memory.store.ts)：按 `partition(userId, agent)` 读写会话 `threadId.json`<br>• [file-vector.store.ts](../../../app/ai/store/file-vector.store.ts)：懒加载缓存 `index.json`、余弦相似度计算、全量替换刷新缓存 |
| **memory/（3）** | • [internal/load-memory-config.ts](../../../app/ai/memory/internal/load-memory-config.ts)：解析 `ai.store.memory.maxTurns`，非法值回落 `20`<br>• [thread.ts](../../../app/ai/memory/thread.ts)：`ensureThread`、`truncate`、`toLlmMessages`、`appendTurn`<br>• [checkpoint.ts](../../../app/ai/memory/checkpoint.ts)：在 `load` 与 `save` 双端强制执行滑动窗口裁剪 |
| **trace/（1）** | • [trace.service.ts](../../../app/ai/trace/trace.service.ts)：内存中跟踪活跃运行、`WeakMap` 绑定 `Step -> runId`、结束时脱敏落盘 |
| **guardrail/（2）** | • [internal/load-guardrail-config.ts](../../../app/ai/guardrail/internal/load-guardrail-config.ts)：启动期预编译正则（非法正则启动即失败）<br>• [guardrail.ts](../../../app/ai/guardrail/guardrail.ts)：关键词与 `lastIndex = 0` 正则安全检查 |
| **eval/（1）** | • [assertions.ts](../../../app/ai/eval/assertions.ts)：`stepsContain`、`guardrailBlocked`、`outputNotEmpty`、`outputContainsAny`、`runAssertions` |

---

## 十、AI & Agent 终极通关自检 12 问

不看源码能把下面 12 个问题讲清楚，说明你不仅吃透了 Xeno 的 Agent 架构，去面试或自己从零搭企业级 Agent Runtime 都绰绰有余：

1. **【流式开流时机】** 为什么 `LlmGateway.stream()` 不能写成 `async *stream()`？如果写成了异步生成器，当 `config.local.js` 忘填 `apiKey` 时前端会收到什么？
2. **【POST SSE 断连】** 为什么 `responseSignal(ctx)` 监听的是 `ctx.res.once('close')` 且要判断 `!ctx.res.writableFinished`，而不是监听 `ctx.req.once('close')`？
3. **【字节流黏包与半字】** 上游大模型推过来的一个 `Uint8Array` 可能包含半个中文字符 + 两条半 `data:` JSON，[openai-compatible.ts](../../../app/ai/llm/providers/openai-compatible.ts) 分别靠哪两行机制保证不乱码、不丢行？
4. **【工具错误自愈 vs 取消】** 大模型传了一个不符合 `inputSchema` 的参数，或者某工具跑了 31 秒超时，为什么 `Executor` 返回 `{ ok: false, error }` 而不是 `throw`？什么情况下 `Executor` 必须立刻 `throw`？
5. **【LangGraph 状态归约】** 在 [agent.graph.ts](../../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts) 的 `plan` 节点里为什么返回 `{ messages: [message] }` 而不是 `{ messages: [...state.messages, message] }`？为什么 `maxIterations = 1` 时 `recursionLimit` 要设为 `1 * 3 + 3 = 6`？
6. **【为何弃用 ToolNode】** 既然用了 LangChain 和 LangGraph，为什么 [skill-tool.adapter.ts](../../../app/ai/lc-lg-runtime/langchain/skill-tool.adapter.ts) 只转换 Schema 给 `bindTools`，却故意不把 `execute` 函数交给 LangGraph 的 `ToolNode`？
7. **【单例图并发安全】** `LangGraphOrchestrator` 里 `this.graph` 是全局单例，A、B 两个用户同时对话且 A 点了停止，为什么不会把 B 的运行停掉或串掉 B 的步骤？
8. **【防越权委派】** 如果业务同学在某个 Agent 的 `tools: ['delegate_to_secret-agent']` 里手写了委派工具名，但没写 `agents: ['secret-agent']`，他能调通吗？哪行代码拦住了他？
9. **【父子边界四象限】** 父 Agent 调子 Agent 时：`memory`、`onDelta`、`onStep`、`TraceRecord` 分别如何处理？如果子 Agent 内部触发了 `guardrail` 被拦截（正常返回了拒绝文本），父 Agent 会认为这次委派成功还是失败？
10. **【子步骤先到悖论】** 为什么浏览器收到子 Agent 的 `step` 一定早于父 Agent 的 `delegate` 卡片？后端的 `WeakMap<Step, string>` 和前端 [agent-timeline.js](../../../../elpis-demo/app/pages/common/agent-timeline.js) 各自做了什么才让多级嵌套卡片既能 0 延迟实时跳动、又能在完成后严丝合缝归位？
11. **【MCP 僵尸进程防治】** 用 `npx @modelcontextprotocol/server-filesystem` 启动本地 MCP 服务时，为什么普通 `child.kill()` 关不干净？`stopStdio` 是如何把整棵子进程树连根拔除的？
12. **【RAG 与存储事务性】** 管理员触发 `/api/ai/rag/ingest` 重建知识库时，如果传了软链接指向项目外的 `/etc` 会怎样？如果算到一半断网失败，为什么线上正在检索的用户不会读到空索引或损坏的 JSON？
