# AI 运行时分层地图

T1 从 [契约](../../types/ai.d.ts) 开始读。框架用 [扩展工厂](../extend/ai.ts) 挂载 `app.ai`，在 [组合根](index.ts) 创建实例。此时只有 `ready` 和 `close()`，不扫描业务文件，也不发模型请求。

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
| `store/` | 解析存储配置，提供轨迹、向量和记忆的文件实现 | T5、T9、T10 |
| `mcp/` | 连接 stdio 或 HTTP 服务，将远端能力适配为工具 | T8 |
| `embedding/` | 将文本转成向量 | T9 |
| `rag/` | 切分文档、建立索引、检索片段 | T9 |
| `memory/` | 管理会话窗口与检查点 | T10 |
| `guardrail/` | 在循环前检查输入 | T11 |
| `eval/` | 提供可在业务侧复用的断言函数 | T11 |
| `lc-lg-runtime/` | 用 LangChain 规划、LangGraph 编排 | T12 再建 |
| `multi-agent/` | 把子 Agent 封装成可委派的工具 | T13 再建 |

## 两条可以跟踪的路径

- 类型检查时，demo 的 `import type` 通过 `package.json` 的 `types` 找到 `public.d.ts`，再找到 `ai.d.ts`。类型在执行前被擦除。
- 启动时，[extend loader](../../xeno-core/loader/extend.ts) 同步挂载扩展。预测一下在工厂第一行访问 `app.logger` 会发生什么，再看[生命周期测试](../../test/ai/runtime.test.js)中给 logger 赋值的时机。
