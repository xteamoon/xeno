# Part7 · 人工介入与分块验收

[需求](spec.md) · [方案](plan.md) · [施工单](steps.md) · [学习路线](learn.md) · [回归脚本](check.mjs)

## 复现条件

旧版为 Xeno 1.1.0（`9f9b297`），业务副本为 elpis-demo `e8f55ba`。四项独立复现都在旧版触发失败。另用两份同级源码归档、空依赖目录验证构建。修复只进入 Xeno。

| 问题 | 复现操作 | 验收时观察什么 |
| --- | --- | --- |
| 两个窗口混用提问 | A 申请查全部项目，B 在同一线程只查电商项目 | B 的待办回到 A 的原问题。A 处理后新发一次请求，B 的旧按钮不增加执行次数 |
| 流中先出现敏感值 | 用模拟值分别切开字段名、分隔符、引号、值和 Bearer 标识 | 检查拼接的 delta、完整文字块和最终响应。只检查终帧会漏掉先前已经发出的原文 |
| 丢失首轮终帧 | 让服务器完成写入，只从浏览器收到的响应里移除 done | 客户端按首块的 runId 查原轨迹。下一问复用 threadId，模型上下文包含上一问和上一答 |
| 检索回执变成字符串 | 模拟四篇文档，每条 500 个汉字 | 聊天和只读 Trace 都有四条来源。展示摘要序列化后不超过 2048 字节，模型仍收到完整回执 |
| 源码链接构建失败 | 两个同级仓库分别从空目录安装依赖后执行生产构建 | 业务目录没有独立安装 vue-router 和 pinia 时，框架和业务解析到同一份依赖 |

第一次修复还触发了业务 T17 回归。一次模型输出「答B」时，末尾的 B 可能是 Bearer 的开头。过滤器先发「答」，收尾再发 B，原先的单条 delta 变成两条。验收同时核对短句的事件顺序与分片凭据的脱敏结果，保留业务侧原断言。

## 在干净副本复跑

使用 Node 24 和本机 Chrome。需要相邻的 xeno 与 elpis-demo，业务副本需包含 T35 和测试助手。`npm ci` 会重建依赖目录，生产构建会写入业务的 `app/public/dist`，建议在临时副本执行。下列命令从 Xeno 根目录开始。

```sh
npm ci --ignore-scripts
npm run typecheck
npm run lint
npm test
(
  cd ../elpis-demo
  npm ci --ignore-scripts
  npm run typecheck
  npm run test:ai
  npm run build:prod
  npm run test:browser
)
node sdd/one-day/agent-lab.mjs all
node sdd/part4-threads/lab.mjs
node sdd/part5-performance/check.mjs
node sdd/part6-retrieval/check.mjs
node sdd/part7-hitl/check.mjs
npm run verify:pack
npm pack --pack-destination ..
```

若要验证 npm 包，在另一组临时副本里把同一份 tgz 放到两个项目的上一级目录。进入该组 elpis-demo 执行 `npm install --no-save --ignore-scripts xeno@file:../xteamoon-xeno-1.1.1.tgz`，确认 `require.resolve('xeno')` 指向 `node_modules/xeno/index.cjs`。重新构建业务前端并执行同样的业务验证，然后从同级 Xeno 执行 `node sdd/part7-hitl/check.mjs --installed` 和 `node sdd/one-day/agent-lab.mjs all --installed`。脚本会核对实际加载的编译入口，避免用源码结果代替安装包结果。

## 代价与边界

- 订阅 `blocks: true` 的客户端通过首个状态块得到 runId。若连接在这个块到达之前就断开，不能靠问题文本判断本轮是否提交。
- 过滤器识别已声明的常用字段和凭据形式。短文本末尾存在歧义时，交付可能延后到下个分片或本轮结束。业务工具仍应主动删除敏感内容。
- 大型检索输出只裁剪展示副本。单份超限摘要最多展示 16 条，正文和极长路径可能缩短，`omitted` 说明未展示的条数。2048 字节限制只适用于单份摘要，完整 SSE、Trace 和模型上下文另计。
- 本轮覆盖单进程文件存储、本机临时 Koa、模拟登录和模型。没有真实模型、真实业务账号、生产数据库或多实例并发的验证结论。

## 1.1.1 发布前验收

2026-12-29，Node 24.19.0、npm 11.17.0。Antigravity 在临时副本执行回归。验收时核对原始用例、构建日志、测试退出码、包内文件和两种安装入口。业务副本固定在 `e8f55ba`，测试断言与该提交一致。

| 范围 | 验收结果 |
| --- | --- |
| Xeno | lint、typecheck 通过，150 项测试通过 |
| 同级源码链接 | 业务类型检查和生产构建通过。业务测试 21 项，Chrome 3 项，原始复现 4 项，本目录回归 4 项，全部通过 |
| 本地安装包 | 同一份 tgz 在业务副本以别名安装，重新构建后同一组 21、3、4、4 项全部通过。安装入口位于 `node_modules/xeno/index.cjs`，运行时使用 `dist/xeno.js` |
| 独立空项目 | `npm run verify:pack` 通过，包含完整包名导入、首页跳转、缺签名拒绝、生产构建与静态引用 |
| 旧实验 | Agent 14 个场景分别经源码与安装包通过。Part4 创建、重启恢复并删除、再次重启核对删除通过。Part5 的 9 项与 Part6 的 5 项内容和工作量检查通过 |

业务构建仍有 Vite 大文件提示。使用本地安装包时，`vendor` 经代码压缩后约 5.78 MB，gzip 后约 1.55 MB。这是业务构建中的共享代码体积。本轮没有修改依赖版本，也没有测量线上首屏耗时。

检索实验在 2048 条向量上运行。并发四次冷查询共读一次文件，热查询不读文件，参与最终排序的候选最多 4 条。会话分页实验用 128 份文件，首次列表读 128 份，热页和下一页各读 9 份。这些是固定输入下的操作次数，无法据此推出线上延迟。

`答B` 的旧客户端收到 `step → delta → step → done`。若下个分片补成 Bearer 凭据，公开流和最终回答都只显示 `答[redacted]`。当前实现遇到疑似凭据开头时，最多额外暂存 16 个 UTF-16 代码单元的已过滤正文。更长的正文先发出安全部分。

测试使用的包共 165 个文件，SHA-1 为 `c6e0c82ec42f746d9a3c19beb1f16a55140861c5`。发布后可用 `npm view @xteamoon/xeno@1.1.1 dist.shasum` 核对。业务端采用 npm 别名时可在干净副本安装 `xeno@npm:@xteamoon/xeno@1.1.1`，重新构建静态资源，再按上文执行安装包验证。
