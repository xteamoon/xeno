# Xeno 一天彻底吃透总结（AGY 梳理版）

本目录收录了面向前端工程师整理的 **Xeno 全栈与 AI Agent Runtime 架构及源码级总结文档**：

1. **[xeno_ai_agent_deep_dive.md](./xeno_ai_agent_deep_dive.md)（重点推荐 · AI & Agent 专项全解）**
   - 100% 聚焦 `xeno/app/ai` 全部 **51 个源码文件** + `elpis-demo` 前端流式消费与时间线归组闭环（`ai-stream.js` / `agent-timeline.js` / `agent-chat.vue`）。
   - 包含：七层架构依赖图、8 小时专攻路线、前后端全双工流式与取消时序图、能力层沙箱门禁、`AgentLifecycle` 与「自研 ReAct vs LangGraph」逐行对照、Multi-Agent 父子委派与前端 24 行归组算法、手写 MCP 协议栈与事务级 RAG 管线、51 文件全景字典及 **终极通关 12 问**。

2. **[xeno_mastery_guide.md](./xeno_mastery_guide.md)（全栈全局架构总览）**
   - 从前端工程师视角串联 Xeno 四代演进脉络（Elpis 基座 → Part 1 内聚 Vite 7 → Part 2 Node 24 TS 原生类型剥离 → Part 3 AI Agent Runtime）。
   - 包含：全栈架构全景图、`index.cjs` 双模入口桥与 `xeno-core` 双树 IoC 微内核、Koa `:8090` + Vite `:9002` 双进程 `.tpl` 桥接与 5 大 `$business*` 扩展槽位、`projectExtendModel` 领域继承与 `buildDtoSchema` 前端切片渲染、AI 运行时概览及 **全栈自检 10 问**。
