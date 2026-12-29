# AI 运行时分层地图

从 [契约](../../types/ai.d.ts) 开始读。框架用 [扩展工厂](../extend/ai.ts) 挂载 `app.ai`，在 [组合根](index.ts) 创建实例。T1 引入生命周期，T2 加入 `llm`。启动时不需要配置模型，第一次调用才解析提供方。

## T2 · 跟踪一条消息

1. [路由](../router/ai.ts) 把两个端点交给[同一个控制器](../controller/ai.ts)。全局中间件先验签和校验参数，业务中间件确认身份，控制器再等待运行时就绪。
2. [网关](llm/llm.gateway.ts) 按别名[选择提供方](llm/internal/load-llm-config.ts)。此时还可以用 JSON 提示缺少密钥。
3. [兼容协议提供方](llm/providers/openai-compatible.ts) 读取上游的 `data:` 行并转换成文本增量。业务提供方也可以直接产生相同的增量。
4. [SSE 写入器](http/sse.ts) 把增量发给浏览器。上游的 `[DONE]` 结束模型协议，下游的 `done` 携带和普通响应相同的业务结果。浏览器提前关闭响应时，取消信号沿原路径传回提供方。

运行 `npm test -- --grep '对话 HTTP 与 SSE'`。其中一个测试让提供方发完第一帧后等待客户端确认，只有真正逐块发送才能通过。

| 位置 | 职责 | 首次实现 |
| --- | --- | --- |
| `../../types/ai.d.ts`、`../../types/public.d.ts` | 定义契约并向业务项目导出类型 | T1 |
| `index.ts`、`../extend/ai.ts` | 组装依赖，挂载运行时 | T1 |
| `http/` | 写出 SSE 事件 | T2 |
| `llm/` | 解析模型配置，通过统一网关调用模型 | T2 |
| `skill/` | 扫描业务技能，生成模型可读的工具声明 | T3 |
| `tool/` | 管理工具注册表与内置工具，T9 增加检索 | T4 |
| `agent/` | 扫描 Agent 声明 | T4 |
| `runtime/` | 实现计划、执行、观察循环，T12 起保留作对照 | T5 |
| `trace/` | 按 runId 记录步骤，供事后回放 | T5 |
| `store/` | 解析存储配置，提供轨迹、向量和记忆的文件实现，管理文件读取与索引版本 | T5、T9、T10、T23、T27–T29 |
| `mcp/` | 连接 stdio 或 HTTP 服务，将远端能力适配为工具 | T8 |
| `embedding/` | 将文本转成向量 | T9 |
| `rag/` | 切分文档、建立索引、检索片段 | T9 |
| `memory/` | 管理会话窗口、按键排队、浏览和删除 | T10、T15–T17 |
| `guardrail/` | 在循环前检查输入 | T11 |
| `eval/` | 提供可在业务侧复用的断言函数 | T11 |
| `lc-lg-runtime/` | 用 LangChain 规划、LangGraph 编排 | T12 |
| `multi-agent/` | 把子 Agent 封装成可委派的工具 | T13 |
| `blocks/` | 组织公开文字、调用、回执和人工交互块 | T31 |
| `interaction/` | 在调用前按策略暂停，核对身份后领取并恢复待办 | T32、T33 |

## 两条可以跟踪的路径

- 类型检查时，demo 的 `import type` 通过 `package.json` 的 `types` 找到 `public.d.ts`，再找到 `ai.d.ts`。类型在执行前被擦除。
- 启动时，[extend loader](../../xeno-core/loader/extend.ts) 同步挂载扩展。预测一下在工厂第一行访问 `app.logger` 会发生什么，再看[生命周期测试](../../test/ai/runtime.test.js)中给 logger 赋值的时机。

## T14 · 从一次点击反查实现

在 [业务对话逻辑](../../../elpis-demo/app/pages/widgets/agent-chat/use-agent-chat.js) 的 send 下断点，问「查询 jd 项目配置」。先展开 Network 的 POST 请求体，再看 EventStream。普通 chat 可以直接问模型，实验室页面走 agent/run/stream，因此进入图编排和工具链。想单独学模型协议时从 [T2](../../sdd/part3-agent/lessons/T2.md) 开始。

```mermaid
sequenceDiagram
  participant UI as Vue 对话框
  participant API as Koa 控制器
  participant Run as 生命周期与图
  participant LLM as 兼容模型
  participant Tool as 执行器
  UI->>API: POST 签名、Cookie、agent、input、threadId?
  API->>Run: 校验通过，传入用户、取消信号和流式回调
  Run->>Run: 启动 Trace、输入检查、读取历史
  Run-->>UI: step plan
  Run->>LLM: system、历史、当前输入、授权工具
  LLM-->>Run: tool_calls
  Run->>Tool: 校验名称与参数，再执行
  Tool-->>Run: 脱敏结果
  Run-->>UI: step skill 或 tool、observe
  Run->>LLM: assistant 请求和配对的 tool 消息
  LLM-->>Run: 流式正文
  Run-->>UI: delta 若干次、step final
  Run->>Run: 保存会话与 Trace
  Run-->>API: RunResult
  API-->>UI: done
```

图中 Run→UI 的事件都经控制器回调写入同一条响应。若命中输入规则，直接写 blocked 步骤、Trace 和 done。若浏览器停止读取，响应 close 会触发 signal，执行器与模型停止，收尾记录 aborted。已完成的响应随后关闭不改变状态。

## 逐文件读图

每行的末列可以用作断点问题。在 VS Code 的 Markdown 预览里点击相对链接即可跳到文件。跨仓库链接按三个项目同级摆放。

### 装配、输入和普通模型通路

| 文件 | 负责什么 | 跟踪时看什么 |
| --- | --- | --- |
| [index.ts](index.ts) | 为一次应用启动组装全部实例，异步工作归 ready，资源回收归 close | 为什么配置已经可用，logger 仍要晚一点读 |
| [definitions.ts](definitions.ts) | 递归发现业务定义并检查重复和格式 | 同名定义如何在流量进入前失败 |
| [errors.ts](errors.ts) | 定义可以公开的错误和业务码 | 控制器为何只放行受控消息 |
| [sanitize.ts](sanitize.ts) | 屏蔽敏感键、收窄技能异常、给检索摘要分配字节预算 | 四条来源怎样保留标识、分数和顺序 |
| [text-redactor.ts](text-redactor.ts) | 对完整文本与流式分片应用凭据过滤 | 字段名和值分两次到达时可以先发送哪些字 |
| [http/sse.ts](http/sse.ts) | 管理响应断开、背压、空行分帧与唯一终止事件 | 为什么观察响应 close 而非请求读完 |
| [llm/llm.gateway.ts](llm/llm.gateway.ts) | 将 chat 与 stream 分发到对应模型 | 默认别名在哪一步被替换 |
| [llm/internal/load-llm-config.ts](llm/internal/load-llm-config.ts) | 按应用缓存实例、加载 use 或校验兼容配置 | 占位密钥如何阻止外发 |
| [llm/providers/openai-compatible.ts](llm/providers/openai-compatible.ts) | 手写普通与流式 HTTP，按 index 累积调用片段 | 断在汉字中间的字节怎样保留 |

### 声明和权限

| 文件 | 负责什么 | 跟踪时看什么 |
| --- | --- | --- |
| [skill/skill.scanner.ts](skill/skill.scanner.ts) | 建立技能表并导出函数声明 | 哪些属性能发给模型 |
| [skill/validate-input.ts](skill/validate-input.ts) | 注册时复制声明、编译并复用校验器，调用前校验输入 | 错误输入何时成为 442，何时成为 observation |
| [agent/agent.scanner.ts](agent/agent.scanner.ts) | 校验纯声明并在 MCP 就绪后检查引用 | 缺可选工具与重复定义的处理有何差别 |
| [tool/tool.registry.ts](tool/tool.registry.ts) | 维护所有来源的工具，防止名称覆盖 | 注册和授权分别在哪里 |
| [tool/builtin/index.ts](tool/builtin/index.ts) | 枚举始终装配的内置工具工厂 | retrieve 为什么要单独按配置装配 |
| [tool/internal/load-tool-config.ts](tool/internal/load-tool-config.ts) | 从业务配置构造服务方法白名单 | 未配置能调用哪些服务 |
| [tool/builtin/service-invoke.tool.ts](tool/builtin/service-invoke.tool.ts) | 按 service.method 精确授权，用 Reflect.apply 保留方法的 this | project.getList 的 args 为何是数组 |
| [tool/builtin/retrieve.tool.ts](tool/builtin/retrieve.tool.ts) | 仅接受 query，裁剪检索结果 | 为什么看不到向量或 topK 参数 |
| [tool/builtin/ask-user.tool.ts](tool/builtin/ask-user.tool.ts) | 提供自由回答与选项问题的输入契约 | 为什么不能直接 execute 得到用户决定 |

### 自研循环和共用生命周期

| 文件 | 负责什么 | 跟踪时看什么 |
| --- | --- | --- |
| [runtime/runtime.types.ts](runtime/runtime.types.ts) | 自研决策结构、默认轮数、执行超时 | 工具耗时与模型轮次分别如何限制 |
| [runtime/planner.ts](runtime/planner.ts) | 自研流式决策，识别原生调用或整段 JSON 兜底 | 兜底何时生成配对 ID |
| [runtime/executor.ts](runtime/executor.ts) | 验授权、解析参数、校验、超时、清理返回值 | 单工具出错与整条链取消的分界 |
| [runtime/orchestrator.ts](runtime/orchestrator.ts) | 自研 for 循环，保留给 nativeOrchestrator | 工具回执何时回到消息数组 |
| [runtime/run-session.ts](runtime/run-session.ts) | 两种编排共用的运行边界，组消息、校验、挂钩、收尾 | finally 为什么只保存本级 Trace |
| [trace/trace.service.ts](trace/trace.service.ts) | 按 runId 跟踪活跃运行，记录步骤归属并结束时落盘 | 子 step 如何找到所属 runId |

### 人工介入和展示

| 文件 | 负责什么 | 跟踪时看什么 |
| --- | --- | --- |
| [blocks/run-blocks.ts](blocks/run-blocks.ts) | 发布本级运行的状态、文字、工具与人工交互块 | 首个状态块为何提前提供 runId |
| [interaction/policy.ts](interaction/policy.ts) | 校验策略，按工具名决定审批或询问 | 默认关闭与过期时间在哪里定义 |
| [interaction/session-executor.ts](interaction/session-executor.ts) | 在授权和参数校验后暂停，或应用本次决定 | 同名的下一次调用为何还要审批 |
| [interaction/continuation.ts](interaction/continuation.ts) | 检查恢复位置、上下文大小、卡片和原始参数 | 为什么只比较 callId 不够 |
| [interaction/hitl.service.ts](interaction/hitl.service.ts) | 排队查找、验证并领取待办，处理取消和过期 | 第二个窗口提交时为何不能再执行 |
| [store/file-interaction.store.ts](store/file-interaction.store.ts) | 按用户、助手、线程保存或删除执行位置 | 领取后进程退出为什么需要人工核查 |
| [前端归并器](../pages/common/agent-turn.js) · [时间线](../pages/common/agent-timeline.js) | 按运行、轮次和块标识组织页面 | 同线程不同运行时，哪些状态要重建 |
| [展示组件](../pages/widgets/agent-blocks/agent-blocks.vue) · [工具回执](../pages/widgets/agent-blocks/tool-call-card.vue) | 渲染正文、人工卡片与来源，支持业务插槽 | 聊天和只读回放的操作权限在哪里分开 |

### 当前 Agent 决策与编排

| 文件 | 负责什么 | 跟踪时看什么 |
| --- | --- | --- |
| [lc-lg-runtime/internal/load-runtime-config.ts](lc-lg-runtime/internal/load-runtime-config.ts) | 解析模型轮次及委派深度上限 | 两种上限各自在哪生效 |
| [langchain/skill-tool.adapter.ts](lc-lg-runtime/langchain/skill-tool.adapter.ts) | 将授权声明转换为 SDK 可绑定的工具 | 为什么不会在这里运行 execute |
| [langchain/langchain-planner.ts](lc-lg-runtime/langchain/langchain-planner.ts) | 转换消息、绑定工具、打开模型流 | 如何选择模型和传入 signal |
| [langchain/collect-message.ts](lc-lg-runtime/langchain/collect-message.ts) | 转发文本、合并工具分片与结构化内容、检查调用 ID | 到达顺序和最终文本顺序何时不同 |
| [langgraph/agent.state.ts](lc-lg-runtime/langgraph/agent.state.ts) | 定义追加型消息与步骤、覆盖型回执与计数 | 哪些字段只返回增量 |
| [langgraph/agent.graph.ts](lc-lg-runtime/langgraph/agent.graph.ts) | 定义三个节点和条件边，记录执行与观察 | 最后一轮为何不会多发一次模型请求 |
| [langgraph/langgraph-orchestrator.ts](lc-lg-runtime/langgraph/langgraph-orchestrator.ts) | 编译图、过滤委派权限、注入本次依赖、描述图结构 | 同一张图如何服务并发请求 |
| [multi-agent/supervisor.ts](multi-agent/supervisor.ts) | 在启动时检查引用环、去重目标并注册工具 | 共享子节点与循环引用为何不同 |
| [multi-agent/delegate.tool.ts](multi-agent/delegate.tool.ts) | 调用子运行并转发步骤，检查终态 | 为什么父会话、子文本都不跨边界 |

### 外部协议与检索

| 文件 | 负责什么 | 跟踪时看什么 |
| --- | --- | --- |
| [mcp/internal/load-mcp-config.ts](mcp/internal/load-mcp-config.ts) | 区分本地命令与远程地址 | 如何处理冲突配置 |
| [mcp/internal/transport.ts](mcp/internal/transport.ts) | 标准流逐行读写、子进程收尾、HTTP 事件解码 | stderr 为什么不能并入 stdout |
| [mcp/mcp.client.ts](mcp/mcp.client.ts) | 握手、会话头、按 id 分派回复、请求取消 | 通知是否需要等答复 |
| [mcp/mcp.loader.ts](mcp/mcp.loader.ts) | 服务故障隔离、注册工具、管理信号 | 一个服务失败后其他工具能否用 |
| [embedding/internal/load-embedding-config.ts](embedding/internal/load-embedding-config.ts) | 解析向量模型和批量限制 | 为什么聊天密钥可用仍可能无法灌库 |
| [embedding/providers/openai-compatible.ts](embedding/providers/openai-compatible.ts) | 发 embeddings 请求并按返回序号对齐 | 批次响应乱序会影响哪篇文档 |
| [embedding/embedding.gateway.ts](embedding/embedding.gateway.ts) | 分批、单次重试、校验向量形状 | 失败后索引是否已写入 |
| [rag/internal/load-rag-config.ts](rag/internal/load-rag-config.ts) | 合并窗口参数和工具说明，检查语料真实路径 | 软链指到目录外会发生什么 |
| [rag/chunker.ts](rag/chunker.ts) | 按码点重叠切分，允许业务替换实现 | 最后一片如何避免重复 |
| [rag/retriever.ts](rag/retriever.ts) | 枚举文档、构建完整索引，按问题向量检索并传递取消信号 | docId 何时生成，向量化和查询分别在何处停止 |

### 文件、记忆与评测

| 文件 | 负责什么 | 跟踪时看什么 |
| --- | --- | --- |
| [store/internal/load-store-config.ts](store/internal/load-store-config.ts) | 首次使用时解析文件路径或自定义实现 | 旧项目为何可以没有 ai |
| [store/internal/files.ts](store/internal/files.ts) | ID 检查、分区摘要、临时文件与原子替换 | 哪一步后才能让读者看到新版本 |
| [store/internal/shared-load.ts](store/internal/shared-load.ts) | 合并同键读取，独立取消等待者，检查发布资格 | 最后一个人退出或写入新版本后，旧读取会怎样 |
| [store/internal/thread-index.ts](store/internal/thread-index.ts) | 有界保存会话排序键，二分定位游标 | 写入、取消或超限后谁可以发布扫描结果 |
| [store/internal/vector-index.ts](store/internal/vector-index.ts) | 保存同一版记录和长度，分批逐条计算余弦，复制命中 | 大查询在哪批响应停止，文档长度何时可以复用 |
| [store/internal/top-k.ts](store/internal/top-k.ts) | 用最小堆维护前 K 名，最后只排序入选者 | 同分时为什么要看原始序号 |
| [store/file-trace.store.ts](store/file-trace.store.ts) | 在用户分区保存每次运行 | 其他用户持有 runId 为何仍读不到 |
| [store/file-memory.store.ts](store/file-memory.store.ts) | 在用户与助手分区读写、翻页和删除 | 同一毫秒的两条记录如何排序 |
| [store/file-vector.store.ts](store/file-vector.store.ts) | 首次读取共享，按调用顺序替换，提交后切换快照 | 覆盖写入失败后能否继续用旧版回答 |
| [memory/internal/load-memory-config.ts](memory/internal/load-memory-config.ts) | 归一化消息窗口、等候人数和超时 | 允许零位等待者会如何处理第二问 |
| [memory/thread.ts](memory/thread.ts) | 确定会话 ID，追加问答并裁剪 | 两条消息能存几轮 |
| [memory/checkpoint.ts](memory/checkpoint.ts) | 投影安全字段、裁剪消息、交接一次续问窗口、生成预览与比较版本 | 拦截或异常时谁清空未消费的窗口 |
| [memory/thread-queue.ts](memory/thread-queue.ts) | 按键维护等待、超时、取消与回收 | 等待中的异常为什么要在 try 之前处理 |
| [memory/thread.service.ts](memory/thread.service.ts) | 为两个 runner 和会话读删提供共同顺序 | 为什么 resume 要在队首检查 |
| [guardrail/internal/load-guardrail-config.ts](guardrail/internal/load-guardrail-config.ts) | 启动时编译规则 | 非法正则在哪个阶段报错 |
| [guardrail/guardrail.ts](guardrail/guardrail.ts) | 执行关键词与正则检查 | 重复检查同一条输入是否稳定 |
| [eval/assertions.ts](eval/assertions.ts) | 对步骤和输出做纯函数断言 | 为什么回答里写出工具名还会失败 |

[九项演示与验收](../../sdd/part3-agent/walkthrough.md) 给出了从页面触发这些断点的顺序。

## Part4 · 恢复与续问

[业务页面](../../../elpis-demo/app/pages/widgets/agent-chat/agent-chat.vue) 从 sessionStorage 取 ID，读取当前记忆窗口。[最近会话面板](../../../elpis-demo/app/pages/widgets/agent-chat/thread-history.vue) 打开时才加载摘要。选择后发起的 [POST](../controller/ai.ts) 带有 threadId 和 resume。运行先在 [ThreadService](memory/thread.service.ts) 排队，再进入 T14 图中的生命周期。这里的 Checkpoint 用于问答历史，不能恢复执行到一半的工具。跟 [三次重启实验](../../sdd/part4-threads/lab.mjs) 追踪恢复与删除。

## Part5 · 沿数据的寿命找优化点

[路由加载](../../xeno-core/loader/router-schema.ts)与[工具注册](tool/tool.registry.ts)通过[校验器工具](../../xeno-core/utils/schema-validator.ts)复用长期稳定的规则。[中间件](../middleware/api-params-verify.ts)每次仍要核对输入。续问历史只在单次运行内交接，查询索引只保存排序键，文本增量可以立刻写到页面。运行 [9 个工作量检查](../../sdd/part5-performance/check.mjs)，再按[对照结果](../../sdd/part5-performance/walkthrough.md)逐层解释这些差别。

## Part6 · 一次检索要算多少次

从[内置工具](tool/builtin/retrieve.tool.ts)进入[检索器](rag/retriever.ts)，跟到[文件驱动](store/file-vector.store.ts)。两个问题可以共用同一版文档和长度。各自的问题向量、候选、结果和停止信号互相独立。用[取消实验](../../test/ai/retrieve-cancel.test.js)观察一批扫描结束后的调度，再跑[五个工作量检查](../../sdd/part6-retrieval/check.mjs)，对照[完整排序与前 K 名](../../sdd/part6-retrieval/walkthrough.md)的正确性和读写成本。

## Part7 · 等待与恢复

从同一次工具调用出发，沿[执行前检查](interaction/session-executor.ts)、[领取与恢复](interaction/hitl.service.ts)和[页面卡片](../pages/widgets/agent-blocks/human-card.vue)追踪 `requestId`。对照[学习记录](../../sdd/part7-hitl/learn.md)区分记忆、轨迹和执行位置，再看[验收记录](../../sdd/part7-hitl/walkthrough.md)。
