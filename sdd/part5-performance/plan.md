# Part5 · 实施方案与开源对照

[需求](spec.md) · [任务板](tasks.md) · [施工单](steps.md) · [学习路线](learn.md)

基线为 xeno `62c5220`、elpis-demo `7e8fe36`、agent-demo `0d58c5c`。Part4 已证明同一会话可串行执行、过期删除会失败。现在沿「进入请求 → 准备历史 → 模型流 → 查询历史」拆开工作量。

## 开源项目哪些做法值得借鉴

| 参考实现 | 观察到的设计 | 在 Xeno 中的选择和限制 |
| --- | --- | --- |
| [Fastify Request](https://fastify.dev/docs/latest/Reference/Request/) 和 [Ajv 的 Schema 管理](https://ajv.js.org/guide/managing-schemas.html) | Fastify 按规则对象引用缓存校验函数，文档特别提醒原地修改会让缓存失效 | 注册时准备静态声明。按对象引用复用已编译函数，外部可变输入走兼容路径。HTTP 与 MCP 仍使用不同的校验配置 |
| [GraphQL DataLoader](https://github.com/graphql/dataloader#caching-per-request) | 在单次请求生命周期内复用同一加载结果，跨身份共享会带来数据隔离问题 | 只在队首预检成功到原生命周期首次读取之间传递一份会话窗口，匹配完整三元组，用完释放 |
| [Mastra listThreads](https://mastra.ai/reference/memory/listThreads) 与 [LangGraph PostgresSaver](https://github.com/langchain-ai/langgraph/blob/main/libs/checkpoint-postgres/langgraph/checkpoint/postgres/__init__.py) | Mastra 对线程列表提供过滤、排序和分页。LangGraph 把 before、排序与条数限制交给存储查询 | 文件驱动保留排序所需的 ID、时间，按游标取候选再读取当页正文。Xeno 的窗口只保存对话，不保存图节点的执行状态 |
| [Go singleflight](https://github.com/golang/sync/blob/master/singleflight/singleflight.go) | 同键的多个调用可以等待同一项正在执行的工作 | 同一分区只共用已经在进行的目录扫描。每个等待者有独立 AbortSignal，不能把第一个请求的取消绑定到整个任务 |
| [LangChain JS 消息](https://docs.langchain.com/oss/javascript/langchain/messages) 与 [流式接口](https://docs.langchain.com/oss/javascript/langchain/streaming) | SDK 允许消息块通过 concat 合并，文本和工具片段有不同用途 | 只聚合框架实际使用的文本与工具调用，工具片段继续交给 SDK。对照项目锁定版本检查中文、工具参数和多路交错 |

以上链接于 2026-12-26 查阅，作为设计参考。具体行为以仓库锁文件及本机运行验证为准。当前使用 Ajv 6.15.0，内部已有按序列化 Schema 查找的机制。进入 compile 的次数和真正生成新代码的次数需要区分。

## 设计路径

### T20 · 先摆量具

在 sdd 下提供独立的 Node 24 脚本。使用合成的匿名会话和真实临时文件，记录目录枚举、正文读次数、完整读结果。分别测准备后的路由与技能校验、只续问的底层读取、冷/热列表和并发首次访问、SDK 模拟流。固定每批操作个数，预热并验证顺序与内容。原型探针只在独立基准进程内生效。禁止给生产对象加入统计用临时字段。

### T21 · 静态声明与每次输入分开

检查 [API 中间件](../../app/middleware/api-params-verify.ts) 和 [工具校验](../../app/ai/skill/validate-input.ts)。让稳定规则使用框架持有的快照，在校验器层复用编译结果。业务模块可以替换整份 Schema，动态、尚未登记的对象不得因原地修改继续使用旧规则。HTTP 保持 draft-07、顺序与原有错误封装，工具保留 ownProperties、拒绝异步与 2020-12 兼容分支。

### T22 · 一次运行只读一次

在 [ThreadService.schedule](../../app/ai/memory/thread.service.ts) 的队首读取一次，缺失仍返回 40404。通过 [Node 异步上下文](https://nodejs.org/api/async_context.html) 将可消费一次的值限定在该次运行中。只让匹配的 Checkpoint.load 使用，消费或异常退出即清理。保持 [共享生命周期](../../app/ai/runtime/run-session.ts) 冻结。验证嵌套调用、不同实例、取消和拦截无法带出旧值。

### T23 · 文件分区的排序索引

给 [FileMemoryStore](../../app/ai/store/file-memory.store.ts) 增加独立的内部索引。只保留每个分区的排序键，限制驻留分区数和每个分区的条数，超限仍能通过扫描读完整历史。按最近使用顺序淘汰。并发首次访问合并扫描，受限批量读取，避免一次把目录下所有文件都交给 Promise.all。已有页按游标定位，用当页原文件恢复准确内容。

同实例 save、delete 成功后才维护索引。修改与扫描交错时，防止过时扫描覆盖更新。删除或更新后的查询必须看到新状态。失败的读不能发布半份结果。自定义存储仍按 Part4 的 list 接口工作，不需要依赖文件索引。

### T24 · 只聚合需要的流字段

将 [LangChainPlanner](../../app/ai/lc-lg-runtime/langchain/langchain-planner.ts) 的流消费拆为独立、可直接测试的函数。每块只取一次文本，等待回调完成后才消费下一块。纯文本不需要构建累积的 SDK 消息。携带工具调用的块保留 concat 和 SDK 的解析规则。不要改变模型请求、消息角色、工具白名单或给浏览器的 SSE 事件。

### T25 · 用同一份基准回放

从 Git 导出基线与优化版本，复用同一个脚本，在同一环境交替执行。至少比较两种分区规模，报告额外内存上限、低频冷路径代价和边界。复跑三仓、原有实验、Chrome、打包与独立安装副本。附每课版本、复现命令和故障记录。
