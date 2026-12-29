# Part7 · 对照与实现计划

## 哪些经验值得带进 Xeno

| 参考实现 | 采用的约束 | Xeno 中的取舍 |
| --- | --- | --- |
| [AgentScope 消息块](https://doc.agentscope.io/tutorial/quickstart_message.html) | 文字、工具调用和结果分型，调用与结果有关联标识 | 块是面向用户的视图。原始模型 messages 只在服务端流转，私有思考不进入 UI |
| [AgentScope TUI](https://github.com/agentscope-ai/agentscope/blob/main/examples/tui/README.md) 和 [AgentTeams](https://github.com/agentscope-ai/AgentTeams/blob/main/docs/design/harness-integration-guide.md) | 审批卡与补充问题各有操作 | 服务端策略决定审批。询问来自专用工具，普通文本不可解锁工具 |
| [LangGraph 暂停与恢复](https://docs.langchain.com/oss/javascript/langgraph/interrupts) | 检查点（checkpoint）可序列化，恢复时防止重复副作用 | 在执行节点的调用边界返回，保存本轮消息、已完成的工具结果和轮次。继续从首个未执行的调用开始 |
| [AI SDK 工具交互](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-tool-usage) | 按工具状态渲染 | 保留增量文本事件，块更新只在边界发送。完成帧携带可回放的权威顺序 |

## 一次运行，两次以上 HTTP

1. 普通 run 进入现有用户、Agent、threadId 队列，先检查有无待处理交互。根计划产生文本与待调工具，执行器校验参数后生成调用块。
2. 若需人工介入，生成 requestId 和过期时间，保存私有检查点与公开 Trace。响应 waiting 和待处理卡片，连接正常结束。调用前无副作用。
3. 重新进入页面用 agent 与 threadId 查询 pending。respond 只接收标识、动作与可选答案，与普通 run 共用队列。重新核对当前授权，领取请求后至多执行该调用一次。后续每次调用独立判断。
4. 恢复原 runId，在原位置更新人工卡片，补齐工具结果并继续观察。完成时只写一次用户问题和最终回答。中断后可以从 Trace 查已发生的动作。

## 技术边界

- 私有存储与公开 Trace 分开。检查点不持久化完整历史或系统提示，限制内容体积。只允许有范围的查询，客户端只保存恢复所需标识。状态惰性过期，过期记录不能执行。
- 工具名来自服务端注册表。授权和输入校验先于人工审批。授权、参数或策略不匹配时停止。服务端不能用脱敏或截断过的参数代替用户批准的真实参数。
- 保持旧 SSE 消费者可用。新页面用块 id 合并，文字沿用 delta，完成后以服务端完整块列表校准。独立的块组件用于聊天和只读 Trace。对所有来自模型和工具的内容使用文本插值。
- 校验同一轮多个工具、重复名字、跨轮、子调用的关联。以执行次数、流事件顺序、最终记忆条数和浏览器交互为证据，耗时不作为本机强断言。

## T36 · 复查后的实现顺序

1. 复用公开文本脱敏规则，在模型轮次边界处理未完的字段，兼顾首帧、取消和写入背压。测试逐字符切分和异常退出。
2. 让过大的检索摘要按 UTF-8 和 JSON 转义后的大小分配空间。仅裁剪展示副本，覆盖长路径、超多来源、非检索工具和只读回放。
3. 首个状态块提前标记 runId。相同运行按原位恢复，其他运行从服务端原问题重建视图。复用客户端已有的待办与对应轨迹查询，不按问题文本猜测是否已提交。
4. 本轮仅交付 Xeno。让源码链接的业务缺少路由或状态库时也能使用框架依赖。用未修改的 elpis-demo 分别在干净目录验收链接、压缩包和发布后的 npm 版本。
