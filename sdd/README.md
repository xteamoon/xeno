# SDD · spec → plan → tasks → implement

每个 Part 开头把三件套放进本目录。目录名叫 **sdd**，不要叫 specs：`spec.md` 只是三份里的需求分析。**写代码只发生在 implement。** 施工单开头钉三件套和当前任务，正文不另写一份规格。

    spec   做成什么样 · 稳定面 / 禁止 / 验收
    plan   准备怎么做 · 改哪 / 不改哪 / 对照
    tasks  按什么顺序 · 一节课一条
    implement  钉三件套 + 当前任务 · 施工单正文不改 · 才改代码

| Part | 入口 |
|------|------|
| Vite | [part1-vite/](part1-vite/) |
| TypeScript | [part2-ts/](part2-ts/) |
| Agent | [需求](part3-agent/spec.md) · [方案](part3-agent/plan.md) · [任务板](part3-agent/tasks.md) |
| 可靠会话 | [需求](part4-threads/spec.md) · [方案](part4-threads/plan.md) · [任务板](part4-threads/tasks.md) · [施工单](part4-threads/steps.md) · [学习路线](part4-threads/learn.md) · [实测与复现](part4-threads/walkthrough.md) |
| 性能与架构 | [需求](part5-performance/spec.md) · [开源对照与方案](part5-performance/plan.md) · [任务板](part5-performance/tasks.md) · [施工单](part5-performance/steps.md) · [学习路线](part5-performance/learn.md) · [实测与复现](part5-performance/walkthrough.md) |
| 精确检索 | [需求](part6-retrieval/spec.md) · [开源对照与方案](part6-retrieval/plan.md) · [任务板](part6-retrieval/tasks.md) · [施工单](part6-retrieval/steps.md) · [学习路线](part6-retrieval/learn.md) · [实测与复现](part6-retrieval/walkthrough.md) |
| 人工介入与上下文分块 | [需求](part7-hitl/spec.md) · [开源对照与方案](part7-hitl/plan.md) · [任务板](part7-hitl/tasks.md) · [施工单](part7-hitl/steps.md) · [学习路线](part7-hitl/learn.md) · [实测与复现](part7-hitl/walkthrough.md) |
| 依赖治理与页面体积 | [需求](part8-deps-bundle/spec.md) · [方案](part8-deps-bundle/plan.md) · [任务板](part8-deps-bundle/tasks.md) · [施工单](part8-deps-bundle/steps.md) · [学习路线](part8-deps-bundle/learn.md) · [实测与复现](part8-deps-bundle/walkthrough.md) |

> 原「Part2 · Nest」已取消：服务端保持 Koa，Part2 改为 JavaScript → TypeScript（Node 原生类型剥离），Part3 在其之上只做 Agent。

Part3 从 [T0 环境准备](part3-agent/steps.md#t0--环境准备) 开始。先核对 [Part2 回归基线](part2-ts/regression.md) 和同级 `elpis-demo`（依赖 `file:../xeno`），再按 [L0](part3-agent/learn.md#l0--准备练习场先修-t1) 创建独立的 `agent-demo`。T0 和 T1 可离线练习，登录联调单独记录，缺少业务仓库或账号时不能标为通过。

按 [任务板](part3-agent/tasks.md) 选一个 T 编号 → 做对应的[先修练习](part3-agent/learn.md) → 按[施工单](part3-agent/steps.md)标注的仓库与分单序号逐张实现 → 对照完成标准验证。只在有变更的仓库提交。[原版 Nest 示例](part3-agent/pre-steps.md)仅作对照，不参与验收。

遇到矛盾先停在当前任务：以 spec 的合同为准，按 plan → tasks → steps 同步修订，再执行新版施工单。不要用临时 Prompt 覆盖规格。

真源在本仓库。vibe 和 spec 打架，听这些 Markdown。
