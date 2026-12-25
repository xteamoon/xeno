# Part4 · 怎么学可靠会话

[需求](spec.md) · [方案](plan.md) · [任务板](tasks.md) · [施工单](steps.md)

## 先画一条线

打开 [T10 的记忆课](../part3-agent/lessons/T10.md)，沿着 [run-session.ts](../../app/ai/runtime/run-session.ts) 找出读取历史、调用模型、保存问答、保存 Trace 四处等待。每次 await 都把执行机会交还给事件循环（event loop）。在纸上把另一条请求插在任意两处，预测最终文件内容。

| 课次 | 从已有经验出发 | 动手前先回答 |
| --- | --- | --- |
| L10 | 两个 fetch 请求交错返回 | 文件每次写入都成功，为什么结果还少了一问？ |
| T15 | 同一个输入框已有禁用按钮 | 第二个标签页或另一个调用者如何共享顺序？等待时停止会留下哪些记录？ |
| T16 | 列表翻页与版本校验 | 两条记录时间相同时怎么避免漏读？为什么删除时要带版本？ |
| T17 | 路由、身份与错误响应 | 服务端如何区分第一次创建和只想续问？有 threadId 就代表有权读取吗？ |
| T18 | Vue 组件卸载与异步回调 | 恢复后只能看到一条回答时该怎样显示？删除失败后能否清空原对话？ |
| T19 | 从界面回到持久化 | 应用重建后还剩什么？同时启动两个进程会破坏哪一条保证？ |

## 验证顺序

使用仓库指定的 Node 24，三个仓库保持同级。所有实验先用临时数据。框架用 `npm run typecheck && npm run lint && npm test`。业务侧用 `npm run typecheck && npm run test:ai`。练习场用 `npm test`。浏览器需要开发模板、对应的 Vite 和本机 Chrome。发布验证在独立副本里运行。

沿用 [Part3 逐文件地图](../../app/ai/README.md) 和[七小时专题](../one-day/agent.md)补课。完成后试着解释运行记录 Trace、模型记忆 Checkpoint、当前标签页组件状态三个对象在「刷新、追问、删除」之后分别如何改变。

## 已有教材

- [L10 · 用数组复现两个成功回复丢掉一轮](../../../agent-demo/lessons/L10.md)
- [T15 · 队列、取消与运行边界](lessons/T15.md)
- [T16 · 文件分页、窗口和版本保护](lessons/T16.md)
- [T17 · 路由、签名、身份和明确续问](lessons/T17.md) · [业务 HTTP 实验](../../../elpis-demo/docs/T17.md)
- [T18 · 刷新恢复、异步竞争与删除确认](../../../elpis-demo/docs/T18.md)
- [T19 · 三次启动实验与验收](walkthrough.md) · [实验源码](lab.mjs)
