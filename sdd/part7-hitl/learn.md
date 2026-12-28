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
