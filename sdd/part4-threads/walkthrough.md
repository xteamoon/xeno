# Part4 · 两个窗口，三次启动

[任务板](tasks.md) · [学习路线](learn.md) · [规格](spec.md) · [方案](plan.md) · [源码地图](../../app/ai/README.md)

## 五分钟先做一次

三个仓库保持同级，在 xeno 使用 Node 24。以下命令不读取供应商密钥，无需开发服务器。前两行分别看最小原理和实际的登录、图、文件与 HTTP。

```sh
node ../agent-demo/10-thread-race.mjs
node sdd/part4-threads/lab.mjs
npm test -- --grep '会话|只续问'
cd ../elpis-demo
_ENV=local node --test test/threads.test.mjs
```

[实验脚本](lab.mjs) 的父进程只负责创建临时目录、依次启三个子进程和清理。子进程各自启动独立的测试应用，它们共享同一临时文件夹，没有共享应用实例、登录状态或模型内存。夹具替换账号查询和模型返回，保留真实 Koa 中间件、令牌、SDK、LangGraph、文件存储和签名请求。

| 进程 | 先预测 | 本次输出 |
| --- | --- | --- |
| 1 | 第一问前有多少历史 | 模型看到「项目 jd」，保存一份记忆和一份 Trace |
| 2 | 新应用怎样知道上次问了什么 | 模型看到「项目 jd、已记住、哪个项目？」。用第一轮版本删除返回 40901，确认新版后删除成功 |
| 3 | 删除后能否再次追问 | 列表为空，明确续问得到 40404，调用模型 0 次，原账号仍可回放第一次 Trace |

运行结束会移除本次实验的全部文件。生产中的删除只移除选择的记忆，Trace、Eval、其他窗口和备份各自独立。

## 复现并发问题

[T15](lessons/T15.md) 先把模型耗时改为人为可控的等待。旧基线两次都成功，B 没看到 A，文件只剩 A。现在用 [T17 测试](../../../elpis-demo/test/threads.test.mjs) 停住 A，再排入「离开」与 B。让「离开」断开，另一个用户仍可完成独立问答。放行 A 后，B 实际接收 A、答A、B，最终四条。比对调用数组、Trace 次数、文件内容三处证据。

## 浏览器检查

已有 9002 Vite、开发模板及 Chrome 时，在 elpis-demo 执行 `npm run test:browser`。第一条回归覆盖原有即时步骤、停止、Trace、MCP、RAG、委派、报告和 6 个隔离评测用例。第二条验证刷新、最近会话、翻页、恢复、过时删除、明确确认、换身份、网络重试与取消。使用临时端口与临时账号。操作与截图选项见 [T18](../../../elpis-demo/docs/T18.md)。

## 验收账本

2026-12-26，Node 24.19.0。以下为 Part4 的记录，后续优化另记基线。

| 检查对象 | 通过内容 |
| --- | --- |
| xeno 源码 | typecheck、lint、70 项 Mocha。T11 后冻结的 runtime 与框架页面无本期改动 |
| elpis-demo 源码 | typecheck、16 项 Node 测试、2 条 Chrome 流程。新增 HTTP 双账号与并发两项测试单独连跑 5 次 |
| agent-demo | 12 项测试通过。L10 的两组输出可独立复现 |
| 已有学习资料 | `node sdd/one-day/agent-lab.mjs all` 的 14 个场景和 `node sdd/one-day/lab.mjs` 通过 |
| Git 导出的框架 | `npm run verify:pack` 通过，dist 入口可加载、首页 302、缺签名 445，空项目构建 6 个 JS 分块 |
| 安装 tgz 的业务副本 | 检查 dist 入口和断言导出。typecheck、16 项测试、生产构建通过，生成 34 个文件，4 个模板的静态引用均存在 |
| 重建应用 | 上方的三进程实验分别对同级源码和已安装 tgz 执行，两个版本全部通过 |

打包路径参见 [T14 的隔离副本操作](../part3-agent/walkthrough.md)。用户工作区中的 dist、依赖与个人配置保持不动。npm 安装有既有依赖的弃用提示，本期没有升级依赖。实际 PostgreSQL、真实用户登录、模型与向量服务没有在此验收。

## 哪里还有成本

Part4 结束时，T16 的文件列表按分区逐个读取，候选数虽有限制，每次翻页仍会读取许多不显示的正文。T17 的 resume 先检查再读取，出于兼容保留两次读。这两项已在 [Part5 的同机对照](../part5-performance/walkthrough.md)中分别优化。单个应用中的队列不会协调另一个实例，也无法撤销已执行的工具。
