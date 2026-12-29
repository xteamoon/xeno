# Part7 · 学习路线

先做 [L13](steps.md#l13--agent-demo)，再读 [设计对照](plan.md)。带着下面三个问题跑实验。

1. 在 SSE 里拼出最后一句话很容易。模型在调用前已经解释了一句时，怎样保住它和工具的先后关系？
2. 用户关掉页面去吃饭，谁保存执行位置？如果恢复时重新执行整个节点，前面已经成功的工具会怎样？
3. 如果模型生成「用户已批准」，或者两个浏览器同时确认，服务端凭什么决定这一次可以执行？

逐步画出公开的展示块、供模型观察的消息和服务端的检查点。分别标出谁能读取、谁能修改以及何时失效。

## L13 → T31 · 先后顺序与身份

在同级 agent-demo 运行 `node 13-hitl.mjs`，观察两个计数器分别得到 2 和 1。再回到 Xeno 执行 `node_modules/.bin/mocha test/ai/blocks.test.js`，对照 [块收集器](../../app/ai/blocks/run-blocks.ts) 和 [图节点](../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts)。

- `step` 记录做过的事，工具执行结束才知道耗时。要在执行前展示参数，需要在执行器完成校验时发出 `tool_use`。
- `delta` 负责低延迟，`text` 块在一轮模型调用结束时校准。正文分散在多轮，只读最后的 `output` 会漏掉前面的解释。一次模型输出有一万个 token 时，依旧只登记一个完整文字块。
- `id` 是块的更新键，`round + callId` 关联调用和结果。不要用工具名做键，同一个工具可以被并排调用两次。校验失败只展示错误结果，避免将未通过授权的参数展示为可执行请求。

试着在测试里将三次调用的工具名都换成同一个别名，再把第二轮的调用 ID 改回第一轮的值。结果条数与位置都应保持不变。

## T32 · 为什么只保存已经完成的前缀

运行 `node_modules/.bin/mocha test/ai/hitl-graph.test.js`。在 [execute](../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts) 的 for 循环和 [恢复入口](../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts) 打断点。

| 时刻 | 已有回执 | 要处理的调用 | 真实业务调用累计 |
| --- | --- | --- | --- |
| 首次等待 | first | a，等待批准 | first |
| 批准 a | first、a | b，等待批准 | first、a |
| 拒绝 b | first、a、b 的拒绝说明 | c，向用户提问 | first、a |
| 回答 c | 四个回执都齐了 | observe 按原顺序发给模型 | first、a |

调用按顺序执行，所以 `receipts.length` 就是下一项的下标。假如改成并行执行，第三项可能先于第二项完成，这个假设会失效，届时要显式记录每个位置的结果。暂停前退出图，等待过程中没有挂起的 Promise 或工具计时器。

[执行器](../../app/ai/runtime/executor.ts) 先验授权、JSON、Schema 及工具访问限制。[会话执行入口](../../app/ai/interaction/session-executor.ts) 只在匹配原轮次和原下标时使用决定，还会重新比对工具种类、来源、名称、调用 ID 与完整参数。子任务、直接调用和没有交互能力的路径不能代替人回答。

## T33 · 暂停时有哪些文件

运行 `node_modules/.bin/mocha test/ai/hitl.test.js test/ai/http.test.js`。在 [领取点](../../app/ai/interaction/hitl.service.ts) 的 `claim` 前后停住，检查三个目录。

| 存储 | 等待时 | 点击批准后 |
| --- | --- | --- |
| memory | 不写半轮对话 | 回答完成再追加一次 |
| trace | 公开输入、步骤、块、待处理请求 | 仍使用原 runId，更新卡片与结束状态 |
| interaction | 按用户、助手和线程分区。本轮模型消息、已完成的回执、原记忆版本和请求标识 | 工具开始前删除。领取失败时不能执行 |

为什么普通的「好的」无效？`run` 在队首看到待办会返回 40902。只有 `respond` 能校验动作并消费一次性的 requestId，且不接收工具参数。关闭、过期也经过同一队列。`pending` 返回公开 Trace，客户端得不到执行游标。

故障实验里，工具已经产生副作用，下一轮模型故障。旧请求再次提交得到 40903，执行次数维持 1。进程在领取后退出时也不会自动重做。外部写操作仍需业务幂等键（idempotency key）和对账机制。多进程部署前必须替换单进程队列和文件领取机制。

## T34 · 把审批放进业务

在同级 elpis-demo 阅读 `app/agents/review-assistant.agent.ts`、`app/prompts/review-assistant.prompt.ts` 和 `app/skills/project-catalog.skill.ts`。助手只声明 `ask_user` 和 `project-catalog`。范围选项由模型提出，查询范围由技能 Schema 再次限制，服务只向上返回 key 与 name。`config/config.default.js` 同时对通用的 `service-invoke` 开启审批，防止从另一个入口直接调用服务。

跑 `_ENV=local node --test test/hitl.test.mjs`，在 `getList` 计数器上核对三次 HTTP 的结果。询问时为零，回答后停在审批时仍为零，批准后等于一。同一账号开两个页面试一试，第二次响应应得到已处理提示。

## T35 · 同一个工具为什么需要四个标识

用两个窗口打开同一段会话。在 A 输入「查全部项目」，停在审批卡。在 B 输入「只查电商项目」。先预测服务器会接受哪条请求，再对照[前端归并器](../../app/pages/common/agent-turn.js)、[人工卡片](../../app/pages/widgets/agent-blocks/human-card.vue)和[服务端领取点](../../app/ai/interaction/hitl.service.ts)。

| 标识 | 负责回答的问题 | 两个窗口里观察什么 |
| --- | --- | --- |
| threadId | 在哪一段会话中 | 两个窗口相同。一个线程可容纳多次运行 |
| runId | 对应哪次提问 | A 的原问题和审批必须一起恢复。B 被拒绝的提问不能变成审批标题 |
| round + callId | 这次运行的哪次调用 | 模型可以跨轮复用调用标识。用轮次把输入和结果配对 |
| requestId | 点击可消费哪张待办 | A 处理完后发起新调用，B 再点旧按钮不能执行新调用 |

`block.id` 则是组件的更新键。用 [Map](../../app/pages/common/agent-turn.js) 保存块到数组下标的映射，流式追加时无需搜索全部块。完成帧到达后按完整块列表重建一次索引。切换到另一运行时，还要重置子任务和轮次。只读回放不显示提交操作。

## T36 · 从丢失的终帧理解提交时机

1. [首次计划](../../app/ai/blocks/run-blocks.ts) 发出的状态块携带 runId。它证明运行已经开始，尚不能证明记忆已经写入。
2. [生命周期](../../app/ai/runtime/run-session.ts) 在正常完成时先保存问答，再写 Trace，随后控制器发送 done。只丢失最后的 done 时，服务端可能已经完成这两次写入。
3. [业务恢复逻辑](../../../elpis-demo/app/pages/widgets/agent-chat/use-agent-chat.js) 先查待办。没有待办且已收到 runId 时，按该标识读取轨迹。使用同一线程继续提问，观察模型历史末尾的 user、assistant、user。断开时不要自动重放决定。

再做两个对照。把模拟的 `token=` 和示例值放到不同分片，检查 [公开文本过滤](../../app/ai/text-redactor.ts) 在浏览器收到 delta 前已经处理敏感值。把检索结果换成四条各 500 个汉字的正文，分别检查模型消息、[展示摘要](../../app/ai/sanitize.ts)和[来源组件](../../app/pages/widgets/agent-blocks/tool-call-card.vue)。四段正文仅汉字就占 6000 个 UTF-8 字节，超过 2048 字节展示预算。保留结构后，页面仍能显示来源和分数。

[复现步骤与验收结果](walkthrough.md)
