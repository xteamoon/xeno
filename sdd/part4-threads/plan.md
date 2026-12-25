# Part4 · 实施方案

[需求](spec.md) · [任务板](tasks.md) · [施工单](steps.md) · [学习路线](learn.md)

## 基线与取舍

起点为 xeno `ac5a832`、elpis-demo `06f23bf`、agent-demo `e5cb1a7`。先看 [T10 会话测试](../../test/ai/thread.test.js)、[共享生命周期](../../app/ai/runtime/run-session.ts) 和 [T13 委派](../../app/ai/multi-agent/delegate.tool.ts)。当前隔离验证的是不同用户和不同运行。把两条流对准同一份 Checkpoint 才能暴露丢失更新（lost update）。

`replaceJson` 只保护单次替换。仅给 save 排队时两个请求已读到相同历史。把第二问自动重跑又可能重复执行工具。选择在[组合根](../../app/ai/index.ts)给两个公开 runner 接入同一队列。实例持有队列，键由三元组编码，不使用全局互斥。根运行独占该键直到生命周期结束。第一次未指定 ID 则先生成 ID。子调用不读写根记忆，沿用现有路径。

```mermaid
sequenceDiagram
  participant A as 标签页 A
  participant B as 标签页 B
  participant Q as 按会话排队
  participant R as 原有 Agent 生命周期
  participant M as MemoryStore
  A->>Q: 追问 1
  Q->>R: 进入
  R->>M: 读取 H
  B->>Q: 追问 2，等候
  R->>M: 保存 H + 第一问答
  R-->>Q: Trace 已收尾
  Q-->>A: 完整结果
  Q->>R: 进入
  R->>M: 读取 H + 第一问答
  R->>M: 保存两轮结果
  R-->>Q: Trace 已收尾
  Q-->>B: 完整结果
```

### T15 · 准入与退出

为每个键保存运行槽与先进先出（FIFO）等待者。被取消的等待者必须立即摘除，清除监听器与计时器。队首释放时接力，在最后一个请求退出时删键。运行中的取消交还原生命周期处理，不与任意提前返回的 Promise 竞争释放。`ai.runtime.maxPendingPerThread` 默认 8，0 表示不允许等候。`ai.runtime.threadQueueTimeoutMs` 默认 30000，正整数，最大 2147483647。非法值回退默认值。两个值只限制排队。复用 AiError，SSE 保持受控业务码。

### T16 · 存储和记忆窗口

- 使用现有 `partition(userId, agent)` 确定目录，沿用 ID 校验。文件驱动只枚举当前分区的合法普通 JSON 文件，忽略临时文件和链接。目录缺失可读为空。读写校验标识，不能让旧文件或损坏记录带出额外字段。删除限定单文件。
- 为 MemoryStore 增加可选的分页读取能力，沿用可选 delete。文件驱动扫描当前分区，按 `(updatedAt, threadId)` 取早于游标的前 `limit + 1` 条。最多保留一页加一份候选，避免全表装入内存。默认 10 条，上限 20。实时列表更新后刷新第一页，游标不承诺冻结变化中的数据。
- Checkpoint 负责同一窗口规则与安全字段投影。新一轮保存分配新的 revision。旧记录从已有字段给出稳定的兼容版本，不在读取时重写。只在展示时从窗口内首条用户消息取不超过 40 个码点的预览，逐条做已有敏感文本过滤。没有用户消息时使用固定占位。
- 读详情、续问存在性检查、比较版本并删除均与写运行共用队列。列表允许看到各文件最近一次已完整提交的版本。保留 load 和 save 型自定义存储的原有对话路径，独立判断 list 和 delete 能力。

### T17 · 对外合同

在 `app.ai.threads` 暴露 list、get、delete。HTTP 统一用 POST，参数走静态路由 Schema 和 `AiController.authorized`，便于复用登录、验签和业务错误处理。三个路径都在 `/api/ai/thread/` 下，响应禁止缓存。

| 路径 | 请求字段 | 成功 data |
| --- | --- | --- |
| `list` | `agent, limit?, before?: { updatedAt, threadId }` | `{ items, next?, canDelete }`，条目含 `threadId, updatedAt, revision, messageCount, preview` |
| `get` | `agent, threadId` | `{ threadId, updatedAt, revision, messages }`，messages 只含 role、content |
| `delete` | `agent, threadId, revision` | `{ threadId, deleted: true }` |

两条运行端点增加可选 `resume`。必须在读取前检查线程是否仍存在，避免等待期间发生删除。当 resume 为真时按需在队首多读一次，不让老客户端额外查库。禁止 UI 在收到 40404 时自动重发原问题。所有身份均取自登录态。路径参数、底层异常与正文不写日志。

### T18 · 业务体验

在 elpis-demo 的 agent-chat 旁加入最近会话面板，复用现有样式、签名和停止入口。恢复窗口与当前页面实时运行分区渲染。切换时清理旧的回放入口，错误不清空有效数据。显式确认删除所选版本。列表和详情可被取消或忽略迟到响应，停止按钮只取消本次推理。首次被拦截的运行没有记忆，避免存下失效 ID。组件只在启用会话时加载历史。

### T19 · 验收与交付

从空临时目录重建运行时，验证本人续问、换人隔离、删后恢复失败、Trace 可读。运行既有浏览器场景和新增的恢复、版本冲突、删除流程。源码与包分别核对类型与运行入口，`verify:pack` 只在导出的副本执行。更新源码地图、README、任务板和每步的故障记录，保留 T14 的历史验收原文。

## 本地操作约束

只用临时文件、受控本机模型回复和隔离账号。沿用已有 9002 时先确认项目归属。不要启动或停止个人开发服务。保留本机配置、未跟踪文件与既有依赖。用户另行确认真实凭据后再做外部接口及真实账号验收。只在有变化的仓库按步提交。
