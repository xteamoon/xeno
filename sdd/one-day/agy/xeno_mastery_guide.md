# Xeno 一天彻底吃透指南（前端工程师专版）

> [!IMPORTANT]
> **核心定位：用一句话看穿 Xeno**
> **Xeno 是一个「框架无状态、业务全声明」的企业级全栈内核 SDK** —— 它将 **Egg 风格双树 IoC 微内核（`xeno-core`）**、**80/20 JSON-Schema 低代码前端引擎（`model` + `app/pages`）**、**黑盒封装的 Vite 7 双进程构建器（`app/vite`）** 与 **生产级双引擎 AI Agent Runtime（`app/ai`）** 融合在同一个 npm 包中，并通过 `index.cjs` 实现「开发期 Node 24 原生直跑 `.ts`、发布期自动切换 `dist/`」。

---

## 一、全局视野：演进脉络与全景架构图

### 1.1 为什么要这样设计？（三阶段演进脉络）

站在前端工程师熟悉的视角看，Xeno 并不是凭空堆砌的大杂烩，而是沿着 [sdd/README.md](../../README.md#L1-L24) 经历了四代清晰的架构演进：

| 阶段 | 核心命题 | 解决的痛点 | 对应源码域 |
| --- | --- | --- | --- |
| **基座（Elpis 1.0）** | 约定优于配置 + 80% 页面配置化 | 中后台重复 CRUD 页面过多；通过 `model -> project` 领域继承 + 前端 Schema 切片渲染消灭 80% 样板代码，预留 20% 动态扩展槽位 | [xeno-core/](../../../xeno-core/index.ts)、[model/](../../../model/index.ts)、[app/pages/](../../../app/pages/boot.js) |
| **Part 1 · Vite 化** | 构建器内聚于框架 | 淘汰 Webpack 4/5 与 Express 热更新中间件；**业务项目不装 `vite`、不写 `vite.config`**，一行 `frontendBuild(env)` 驱动 `:8090`（Koa SSR）+ `:9002`（Vite ESM HMR）双进程协同 | [app/vite/](../../../app/vite/config/vite.base.ts) |
| **Part 2 · TS 原生剥离** | 开发零编译 + 发布零破坏 | 利用 Node 22.18+/24 原生类型擦除（`erasableSyntaxOnly`），本地 `npm link` 直接跑 `.ts`；发布 `npm pack` 编译 `dist/`，兼容老业务 `require('xeno')` 与 `.js`/`.ts` 混写 | [index.cjs](../../../index.cjs#L1-L9)、[xeno.ts](../../../xeno.ts#L1-L44)、[xeno-core/utils/](../../../xeno-core/utils/load-module.ts) |
| **Part 3 · Agent Runtime** | 企业级 Agent 工程化底座 | 将 LLM 网关、SSE 背压流、Skill/Tool 权限隔离、自研 ReAct 与 LangGraph 双编排、Multi-Agent 委派、手写 MCP 协议栈、RAG 向量检索、Trace/Memory/Guardrail/Eval 全部标准化挂载到 `app.ai` | [app/ai/](../../../app/ai/index.ts)、[types/ai.d.ts](../../../types/ai.d.ts) |

### 1.2 最高架构铁律：框架无状态（Stateless Framework） vs 业务有状态

阅读 Xeno 源码时最关键的心智模型是分清 **Xeno（框架仓库）** 与 **elpis-demo（业务消费方仓库）** 的边界：
- **Xeno 内部绝不硬编码任何业务状态**：没有用户表、没有登录校验逻辑（只读取业务中间件写入的 `ctx.state.aiUserId` 和 `ctx.state.aiCanManage`）、没有写死的模型厂商 Key、不在框架目录落盘任何运行数据（`trace` / `memory` / `vector` 路径全部由业务 `config` 指定）。
- **不用 AI 的老项目零感知**：不配 `config.ai` 时，不建目录、不连 MCP、不加载模型客户端，历史功能 100% 保持原样。

### 1.3 Xeno 全栈架构全景图

```mermaid
flowchart TB
    subgraph Browser["浏览器端 (Vue 3 + Pinia + Element Plus)"]
        Entry["多页入口 entry.*.js + boot.js"]
        Dash["Dashboard 容器 + Header/Sider 菜单树"]
        SchemaView["SchemaView 引擎 (useSchema 切片投影)"]
        CustomView["20% 自定义扩展页 (如 elpis-demo Agent 实验室)"]
        Entry --> Dash
        Dash --> SchemaView
        Dash --> CustomView
    end

    subgraph ViteEngine["前端工程层 app/vite (Dev :9002 / Prod 静态产物)"]
        ScanEntry["双树入口扫描 (框架 pages + 业务 pages)"]
        AliasSlot["5 大 $business* 扩展别名 (缺省回退 blank.js)"]
        CjsPlugin["xeno-cjs-plugin (AST 转换 module.exports)"]
        TplPlugin["xeno-tpl-plugin (注入 @vite/client 或 /dist/prod/)"]
        ScanEntry --> AliasSlot --> CjsPlugin --> TplPlugin
    end

    subgraph KoaBFF["服务端微内核 xeno-core + Koa (:8090)"]
        Bridge["入口桥 index.cjs -> xeno.ts / dist/xeno.js"]
        Loaders["7 大双树 Loader (middleware/routerSchema/controller/service/config/extend/router)"]
        Onion["洋葱圈管道: Static -> Nunjucks -> Body -> Error -> Sign(445) -> Ajv(442) -> Proj(446) -> 业务Auth"]
        ModelDSL["Model DSL 引擎 (projectExtendModel 键值数组继承)"]
        Bridge --> Loaders --> Onion --> ModelDSL
    end

    subgraph AiRuntime["AI 运行时 app.ai (app/ai 51 个 TS 模块)"]
        AiCtrl["AiController + 工业级 SSE (背压 + 断连 AbortSignal)"]
        Session["共用运行边界 AgentLifecycle (Guardrail / Memory / Auth / Trace)"]
        LG["主力编排: LangGraph StateGraph + LangChainPlanner"]
        Native["对照编排: 自研 ReAct Orchestrator + Planner"]
        Exec["统一执行器 Executor (鉴权 / Ajv 校验 / 单步超时 / Sanitize)"]
        Registry["四源合一能力层: SkillScanner + Builtin(service-invoke/retrieve) + MCP + DelegateTool"]
        Infra["基础设施: LlmGateway / Embedding + RAG / FileStore(原子写+SHA256分区) / Eval Assertions"]
        AiCtrl --> Session
        Session --> LG
        Session -. "保留对照" .-> Native
        LG --> Exec
        Native --> Exec
        Exec --> Registry
        Registry --> Infra
        Session --> Infra
    end

    Browser -- "HTTP / Fetch SSE (带 s_sign 签名)" --> Onion
    TplPlugin -. "写入 app/public/dist/*.tpl" .-> Onion
    Onion --> AiCtrl
    Registry -- "Reflect.apply 白名单调用" --> Loaders
```

---

## 二、一天（8 小时）彻底吃透作战时刻表

作为有基础的前端工程师，你在前端组件化、工程化（Vite/Rollup）、异步流（Fetch/Stream）上已有天然优势。建议按**「先打通骨架 -> 再看熟区（Vite + Schema） -> 最后重兵攻克 AI Runtime」**的节奏推进：

| 时间段 | 攻坚模块 | 必读核心源码（按阅读顺序） | 动手验证 / 断点位置 |
| --- | --- | --- | --- |
| **09:00 - 10:15**<br>（75 min） | **TS 双模桥接 + `xeno-core` 微内核** | 1. [index.cjs](../../../index.cjs#L1-L9) → [xeno.ts](../../../xeno.ts#L1-L44)<br>2. [load-module.ts](../../../xeno-core/utils/load-module.ts#L1-L31) / [pkg-root.ts](../../../xeno-core/utils/pkg-root.ts#L1-L27) / [code-ext.ts](../../../xeno-core/utils/code-ext.ts#L1-L10)<br>3. [xeno-core/index.ts](../../../xeno-core/index.ts#L25-L100) 及 `loader/*`<br>4. [app/middleware.ts](../../../app/middleware.ts#L1-L44) 及 4 个内置中间件 | 执行 `npm run typecheck && npm test -- --grep 'deepMerge'`；重点看 [config.ts](../../../xeno-core/loader/config.ts#L58-L64) 为何只对 `ai` 做深合并 |
| **10:15 - 12:00**<br>（105 min） | **Vite 内聚构建器 + DSL Schema 渲染引擎** | 1. [vite.base.ts](../../../app/vite/config/vite.base.ts#L1-L115) / [vite.dev.ts](../../../app/vite/config/vite.dev.ts#L1-L27) / [vite.prod.ts](../../../app/vite/config/vite.prod.ts#L1-L46)<br>2. [xeno-tpl-plugin.ts](../../../app/vite/plugins/xeno-tpl-plugin.ts#L1-L85) / [xeno-cjs-plugin.ts](../../../app/vite/plugins/xeno-cjs-plugin.ts#L1-L67)<br>3. [model/index.ts](../../../model/index.ts#L30-L125)<br>4. [dashboard.vue](../../../app/pages/dashboard/dashboard.vue#L1-L98) → [schema-view.vue](../../../app/pages/dashboard/complex-view/schema-view/schema-view.vue#L1-L89) → [hook/schema.js](../../../app/pages/dashboard/complex-view/schema-view/hook/schema.js#L1-L128) | 跑 `npm test -- test/controller/project.test.js`；看懂一份 `schemaConfig` 如何被 `buildDtoSchema` 切成表格、搜索栏、弹窗三份无噪音配置 |
| **13:30 - 15:15**<br>（105 min） | **AI 主干：契约、SSE 流、LLM 网关与自研 ReAct 循环** | 1. [types/ai.d.ts](../../../types/ai.d.ts#L1-L293) → [app/ai/index.ts](../../../app/ai/index.ts#L32-L81)<br>2. [controller/ai.ts](../../../app/controller/ai.ts#L14-L145) → [sse.ts](../../../app/ai/http/sse.ts#L6-L40)<br>3. [openai-compatible.ts](../../../app/ai/llm/providers/openai-compatible.ts#L13-L106)<br>4. [run-session.ts](../../../app/ai/runtime/run-session.ts#L43-L118) → [planner.ts](../../../app/ai/runtime/planner.ts#L21-L53) → [executor.ts](../../../app/ai/runtime/executor.ts#L26-L72) → [orchestrator.ts](../../../app/ai/runtime/orchestrator.ts#L13-L40) | 跑 `npm test -- test/ai/http.test.js test/ai/orchestrator.test.js`；在 `sse.ts` 和 `executor.ts` 思考「客户端关标签页」时取消信号怎么走 |
| **15:15 - 17:15**<br>（120 min） | **进阶编排：LangGraph 状态图、多 Agent 委派、MCP 与 RAG** | 1. [agent.state.ts](../../../app/ai/lc-lg-runtime/langgraph/agent.state.ts#L1-L14) → [agent.graph.ts](../../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts#L19-L73) → [langgraph-orchestrator.ts](../../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts#L7-L39) → [langchain-planner.ts](../../../app/ai/lc-lg-runtime/langchain/langchain-planner.ts#L31-L69)<br>2. [supervisor.ts](../../../app/ai/multi-agent/supervisor.ts#L4-L24) → [delegate.tool.ts](../../../app/ai/multi-agent/delegate.tool.ts#L16-L44)<br>3. [transport.ts](../../../app/ai/mcp/internal/transport.ts#L16-L78) → [mcp.client.ts](../../../app/ai/mcp/mcp.client.ts#L21-L109)<br>4. [chunker.ts](../../../app/ai/rag/chunker.ts#L6-L29) → [retriever.ts](../../../app/ai/rag/retriever.ts#L37-L64) | 跑 `npm test -- test/ai/langgraph.test.js test/ai/delegate.test.js test/ai/mcp-client.test.js test/ai/ingest.test.js` |
| **17:15 - 18:30**<br>（75 min） | **存储、安全护栏、评测与打包闭环** | 1. [files.ts](../../../app/ai/store/internal/files.ts#L6-L34) 及 3 个 `file-*.store.ts`<br>2. [trace.service.ts](../../../app/ai/trace/trace.service.ts#L8-L50) / [checkpoint.ts](../../../app/ai/memory/checkpoint.ts#L4-L23)<br>3. [sanitize.ts](../../../app/ai/sanitize.ts#L1-L24) / [guardrail.ts](../../../app/ai/guardrail/guardrail.ts#L4-L17) / [assertions.ts](../../../app/ai/eval/assertions.ts#L3-L29)<br>4. [verify-pack.sh](../../../scripts/verify-pack.sh) | 全量跑 `npm test`（55 项全绿），然后用本文第六节的 **「终极自检 10 问」** 逐题闭卷口述验证 |

---

## 三、第一支柱：TS 零编译双模运行时与 `xeno-core` 微内核

### 3.1 9 行代码解决 Node 24 TypeScript 开发与发布的矛盾

Node 22.18+ / 24 原生支持**类型剥离（Type Stripping）**直接运行 `.ts`，但它有一条硬限制：**为了性能与生态安全，Node 拒绝剥离 `node_modules` 目录下的 `.ts` 文件**。Xeno 用四个精巧设计同时拿到了「源码开发零编译」和「npm 发布标准兼容」：

1. **唯一分流入口桥 [index.cjs](../../../index.cjs#L7-L9)**：
   - 保持 CommonJS，使老业务代码 `const { serverStart } = require('xeno')` 一字不改。
   - 检查 `__dirname.split(path.sep).includes('node_modules')`：若在 `node_modules` 内（`npm install xeno`），加载 `prepack` 编译好的 `./dist/xeno.js`；若不在（本机调试、`npm link`、`file:../xeno`），直接 `require('./xeno.ts').default`（利用 Node 24 原生 `require(esm)` + 类型剥离）！
2. **只写可擦除语法（[tsconfig.json](../../../tsconfig.json#L10-L11)）**：开启 `"erasableSyntaxOnly": true` 与 `"allowImportingTsExtensions": true`，禁止 `enum`、`namespace`、参数属性（`constructor(private x)`），确保擦掉类型注解后就是合法 JS。
3. **代码路径 vs 资源路径分离（[code-ext.ts](../../../xeno-core/utils/code-ext.ts#L10) & [pkg-root.ts](../../../xeno-core/utils/pkg-root.ts#L9-L27)）**：
   - `tsc` 编译到 `dist/` 后，代码层级深了一层（`dist/app/vite/...`），但非 TS 静态资源（`app/pages`、`app/view/entry.tpl`、`app/public`、`blank.js`）仍在包根目录！
   - 因此**加载代码**用 `import.meta.dirname`（编译后同在 `dist/` 内相对关系不变），动态 `import()` 拼 `CODE_EXT`（源码为 `.ts`，`dist` 为 `.js`）；**定位静态/前端资源**一律向上查找 `name === 'xeno'` 的 `package.json` 得到 `PKG_ROOT`。
4. **CJS / ESM 与 `.js` / `.ts` 通吃加载器（[load-module.ts](../../../xeno-core/utils/load-module.ts#L10-L31) & [scan-files.ts](../../../xeno-core/utils/scan-files.ts#L8-L22)）**：
   - 使用 `createRequire(import.meta.url)` 同步加载模块，通过 `Object.prototype.toString.call(mod) === '[object Module]'` 识别 ESM 命名空间对象并自动解包 `.default`。
   - `scanFiles` 扫描 `**/*.{js,ts}`（排除 `.d.ts`），遇到同名 `foo.js` 与 `foo.ts` 并存**直接抛错**，拒绝隐式二选一。

### 3.2 `xeno-core` 七大 Loader 启动时序与洋葱圈管道

在 [xeno-core/index.ts](../../../xeno-core/index.ts#L25-L100) 中，`XenoCore.start(options)` 按严格顺序完成双树（**框架 `xeno/app/*` 先扫，业务 `cwd/app/*` 后扫**）挂载：

```mermaid
flowchart LR
    subgraph Boot["1. XenoCore.start 同步装配阶段 (双树扫描: 框架树 -> 业务树覆盖)"]
        L1["1. middlewareLoader\napp.middlewares.*"] --> L2["2. routerSchemaLoader\napp.routerSchema[path]"]
        L2 --> L3["3. controllerLoader\nnew Controller() -> app.controller.*"]
        L3 --> L4["4. serviceLoader\nnew Service() -> app.service.*"]
        L4 --> L5["5. configLoader\n浅合并顶层 + deepMerge(ai)"]
        L5 --> L6["6. extendLoader\n挂载 app.ai / database / logger"]
        L6 --> L7["7. 全局中间件 + routerLoader\napp.listen(8090)"]
    end

    subgraph RequestFlow["2. HTTP 请求进入后的洋葱圈管道"]
        M1["koa-static (框架 public + 业务 public)"] --> M2["koa-nunjucks-2 (.tpl 渲染)"]
        M2 --> M3["koa-bodyparser"]
        M3 --> M4["errorHandler (顶层兜底异常)"]
        M4 --> M5["apiSignVerify (/api 验签 s_sign + 10分钟防重放 -> 445)"]
        M5 --> M6["apiParamsVerify (Ajv 校验 headers/body/query/params -> 442)"]
        M6 --> M7["projectHandler (/api/proj/* 强校验 proj_key 头 -> 446)"]
        M7 --> M8["业务全局中间件 (如 auth-token-verify 注入 ctx.state.aiUserId)"]
        M8 --> M9["KoaRouter 分发至 Controller (未匹配 GET * 302 重定向首页)"]
    end

    Boot --> RequestFlow
```

> [!WARNING]
> **源码中极易踩坑的两个精妙细节**
> 1. **`extendLoader` 的字母序陷阱（为什么 `app/ai/index.ts` 不能同步读 `app.logger`？）**：
>    [extend.ts](../../../xeno-core/loader/extend.ts#L27-L42) 用 `glob` 扫描 `app/extend/`，按字母序先执行 [extend/ai.ts](../../../app/extend/ai.ts#L1-L4)，后执行 `extend/logger.ts`！所以在 `createAiRuntime(app)` 同步执行瞬间，`app.logger` 还是 `undefined`。因此 [app/ai/index.ts](../../../app/ai/index.ts#L58-L67) 用 `const ready = Promise.resolve().then(async () => { ... app.logger.info(...) })` 将日志和 MCP 连接推迟到下一个微任务（此时所有同步 Loader 已跑完）！
> 2. **为什么 Controller 拿 Service 要写成惰性函数 `const getProjectService = () => app.service.project`？**
>    看 `xeno-core/index.ts` 第 50~54 行：**`controllerLoader`（第 51 行）在 `serviceLoader`（第 54 行）之前执行**！Controller 工厂函数与 `new ControllerModule()` 执行时，`app.service` 还没挂载，必须在请求到达的方法体内再读取 `app.service`（见 [controller/project.ts](../../../app/controller/project.ts#L10)）。

---

## 四、第二支柱：前端工程师主场 —— 内聚 Vite 7 构建器与 80/20 Schema 引擎

### 4.1 `app/vite/`：为什么业务项目连 Vite 都不用装？

打开业务项目的 `build.js`，只有一行 `frontendBuild(process.env._ENV)`。Xeno 把构建复杂性全部封装在了 [app/vite/](../../../app/vite/config/vite.base.ts) 中，其中有 **4 个非常值得前端架构师借鉴的设计**：

#### 设计 1：双进程跨域同屏（Koa `:8090` + Vite `:9002`）

本地开发时，页面 HTML（`.tpl`）由 **Koa (`:8090`)** 经 Nunjucks 渲染（注入 `window.projKey` / `window.env` / `window.options`，见 [entry.tpl](../../../app/view/entry.tpl#L11-L24)），而模块脚本和 HMR WebSocket 由 **Vite (`:9002`)** 提供：

- **[xeno-tpl-plugin.ts](../../../app/vite/plugins/xeno-tpl-plugin.ts#L33-L46) (`configureServer`)**：Vite 启动时向业务目录 `app/public/dist/entry.*.tpl` 写入指向 `http://127.0.0.1:9002/@vite/client` 和入口模块的 `<script type="module">`。
- **跨根目录 `/@fs/` 协议（[xeno-tpl-plugin.ts](../../../app/vite/plugins/xeno-tpl-plugin.ts#L20-L26)）**：Vite 的 `root` 是业务项目根目录，但框架自带页面（如 `entry.dashboard.js`）在业务目录之外！`toModulePath()` 自动检测越出 `root` 的入口并改写为 `/@fs/绝对路径`，配合 [vite.dev.ts](../../../app/vite/config/vite.dev.ts#L11-L23) 的 `fs.allow: [process.cwd(), PKG_ROOT]`、`origin: 'http://127.0.0.1:9002'`、`cors: true` 和 `strictPort: true`（端口被占直接报错，防止 `.tpl` 写死的 9002 与实际端口脱节）。

#### 设计 2：生产构建递归收集静态依赖 CSS

在生产模式下（`frontendBuild('production')`），[xeno-tpl-plugin.ts](../../../app/vite/plugins/xeno-tpl-plugin.ts#L47-L84) 的 `generateBundle` 钩子接管了 `HtmlWebpackPlugin` 的职责：

- 从 Rollup `bundle` 中按 `c.isEntry && c.facadeModuleId === entries[entryName]` 找到当前入口 chunk。
- **关键细节**：组件库（Element Plus）和公共 widgets 的 CSS 往往挂在拆分出去的 `vendor` 或 `common` chunk 上，而不是入口 chunk 本身！因此 `collectCss` 沿着 `chunk.imports` 做 DFS 图遍历，汇总所有静态依赖 chunk 的 `chunk.viteMetadata.importedCss`，统一拼成 `<link rel="stylesheet" href="/dist/prod/...">` 注入 `.tpl`。

#### 设计 3：5 大 `$business*` 编译期扩展槽位（`blank.js` 兜底）

在 [vite.base.ts](../../../app/vite/config/vite.base.ts#L54-L74) 中，框架预留了 5 个前端编译期扩展点：
- `$businessDashboardRouterConfig` → `./app/pages/dashboard/router.js`
- `$businessComponentConfig` → `.../schema-view/components/component-config.js`
- `$businessFormItemConfig` → `.../widgets/schema-form/form-item-config.js`
- `$businessSearchItemConfig` → `.../widgets/schema-search-bar/search-item-config.js`
- `$businessHeaderConfig` → `.../widgets/header-container/header-config.js`

若业务项目创建了对应文件，alias 指向业务文件；若未创建，自动 fallback 到 [blank.js](../../../app/vite/libs/blank.js)（空对象导出）。**效果**：框架代码直接静态 `import BusinessComponentConfig from '$businessComponentConfig'` 并展开 `...BusinessComponentConfig`；`elpis-demo` 正是利用 `$businessDashboardRouterConfig` 挂载了 `agent` / `trace` / `eval` 三个 AI 页面，实现了**框架 `app/pages` 零改动**！

#### 设计 4：AST 级 CJS 兼容与 `node_modules` 拆包防坑

1. **[xeno-cjs-plugin.ts](../../../app/vite/plugins/xeno-cjs-plugin.ts#L43-L66)**：Webpack 时代业务扩展文件常写 `module.exports = { ... }`，原生 ESM 的 Vite 不认。该插件设 `enforce: 'pre'`，调用 Rollup 内置 Acorn `this.parse(code)` 解析 ESTree，精准定位唯一顶层 `module.exports =` 赋值语句并切片替换为 `export default `，不误伤字符串与注释。
2. **[vite.prod.ts](../../../app/vite/config/vite.prod.ts#L28-L36) 的 `manualChunks` 防坑**：当业务通过 `npm install xeno` 消费框架时，框架页面位于 `node_modules/xeno/app/pages/` 下！如果只写 `/node_modules/.test(id)`，整个框架页面都会被错误塞进 `vendor.js`。因此专门加上 `!id.startsWith(XENO_PAGES)`，让框架 widgets 正确归入 `common` chunk。

### 4.2 DSL 模型继承与前端 Schema 切片投影数据流

Xeno 的低代码引擎核心思想是 **「后端做 `Model -> Project` 纵向继承，前端做 `Fat Schema -> View DTO Schema` 横向切片」**：

```mermaid
flowchart TD
    subgraph BackendDSL["后端 DSL 领域模型层 (model/index.ts)"]
        M["基础领域模型\nmodel/<modelKey>/model.ts\n定义共性菜单与字段 Schema"]
        P1["具体项目 A\nmodel/<modelKey>/project/p1.ts\n重载部分字段 + 新增专属菜单"]
        P2["具体项目 B\nmodel/<modelKey>/project/p2.ts"]
        Extend["projectExtendModel (lodash.mergeWith)\n数组按 item.key 智能三态合并:\n1. 同 key -> 递归覆盖修改\n2. 仅 model 有 -> 原样继承保留\n3. 仅 project 有 -> 追加到末尾"]
        M --> Extend
        P1 --> Extend
        P2 --> Extend
    end

    subgraph FrontendRender["前端 Schema 解释渲染层 (app/pages/dashboard)"]
        API["GET /api/project?proj_key=xxx"] --> Store["Pinia menuStore 缓存完整菜单树"]
        Store --> RouteMatch["路由切换 /view/dashboard/<moduleType>?key=xxx"]
        RouteMatch -->|"moduleType = iframe"| Iframe["iframe-view.vue"]
        RouteMatch -->|"moduleType = custom"| Custom["业务自定义路由 ($businessDashboardRouterConfig)"]
        RouteMatch -->|"moduleType = sider"| Sider["sider-view.vue (递归子菜单)"]
        RouteMatch -->|"moduleType = schema"| Hook["useSchema() -> buildDtoSchema(schema, comName)"]

        Hook -->|"提取 tableOption"| Table["TablePanel -> schema-table.vue\n渲染列 + headerButtons / rowButtons"]
        Hook -->|"提取 searchOption + URL query 回填"| Search["SearchPanel -> schema-search-bar.vue\n(input / select / dynamicSelect / dateRange)"]
        Hook -->|"按 componentConfig 键名提取 <comName>Option"| DynCom["动态组件池 <component :is>\n(createForm / editForm / detailPanel / 业务扩展组件)"]
    end

    Extend --> API
```

- **后端继承算法**：见 [model/index.ts](../../../model/index.ts#L31-L63)。普通 `_.merge` 合并数组会按数组下标 `[0]`、`[1]` 粗暴覆盖，而 `projectExtendModel` 定制了数组合并器——按元素的 `key` 属性匹配，实现了面向对象式的菜单树继承与局部重载。
- **前端去噪切片算法**：见 [hook/schema.js](../../../app/pages/dashboard/complex-view/schema-view/hook/schema.js#L69-L104) 的 `buildDtoSchema(_schema, comName)`。一份总 `schema.properties` 里一个字段可能同时带有 `tableOption`、`searchOption`、`createFormOption`、`editFormOption`；`buildDtoSchema(configSchema, 'createForm')` 会剔除所有其他 `*Option` 噪音，只保留基础属性并将 `createFormOption` 归一化为统一的 `option` 字段（同时注入 `required: true`），再由 [schema-view.vue](../../../app/pages/dashboard/complex-view/schema-view/schema-view.vue#L38-L88) 通过 `provide('schemaViewData', ...)` 下发给搜索栏、表格和动态抽屉/弹窗组件。

---

## 五、第三支柱（重头戏）：生产级 AI Agent Runtime 深度拆解

> [!NOTE]
> 想看针对 `app/ai` 全部 **51 个源码文件** 的更深入逐行拆解，请继续阅读同目录下的专项手册 **[xeno_ai_agent_deep_dive.md](./xeno_ai_agent_deep_dive.md)**。

`app/ai/` 共 51 个 TypeScript 文件，代码极其精炼（绝大多数单文件仅 20~110 行），没有任何过度抽象。吃透它只需要抓住 **6 个核心切面**：

### 5.1 切面一：组合根装配（`app/ai/index.ts`）

[app/ai/index.ts](../../../app/ai/index.ts#L32-L81) 是整个 `app.ai` 的**唯一依赖注入组合根（Composition Root）**：
1. **同步扫描与静态校验（启动期 Fail-Fast）**：
   - `SkillScanner.scan('app/skills')` 扫描 `*.skill.{js,ts}`，用 Ajv 预编译每个 `inputSchema`（Schema 写错在流量进来前直接崩掉进程），拒绝重名。
   - `ToolRegistry` 注册内置工具 `service-invoke`，且在已配置 `ai.embedding` 时按需注册 `retrieve` 工具；`ToolRegistry.register` 同时检查是否与已有 Skill 重名（Skill 与 Tool 共享同一套模型 `tools` 命名空间！）。
   - `AgentScanner.scan('app/agents')` 扫描纯声明对象 `*.agent.{js,ts}`（严禁携带 `execute` 方法，强制声明与执行分离）。
   - `registerDelegateTools` 对所有 Agent 的 `agents` 子委派关系做 **DFS 环检测**，并生成 `delegate_to_<child>` 工具注册进 `ToolRegistry`。
2. **Store 全部采用工厂惰性解析（`() => resolveStore(...)`）**：构造函数里只传箭头函数，真正发生第一次 Agent 运行或 RAG 检索时才读取配置创建 `FileTraceStore` / `FileMemoryStore` / `FileVectorStore`，确保老项目零开销。
3. **异步 `ready` 与优雅关闭 `close()`**：微任务中启动 `mcp.load(tools, app.logger)` 连接外部 MCP 服务，随后 `agents.checkReferences` 核对 Agent 引用的工具是否存在；`AiController` 所有接口都在 `authorized()` 中 `await app.ai.ready` 后再放行请求。

---

### 5.2 切面二：工业级 SSE 响应器与手写流式协议解析

这是前端工程师最能体会功力的部分——打通从 **上游大模型 TCP 字节流** 到 **Koa PassThrough 背压流** 再到 **浏览器 Fetch EventStream** 的全链路：

| 关键问题 | 源码位置 | 实现机制与设计原因 |
| --- | --- | --- |
| **为什么监听 `ctx.res.once('close')` 而不是 `ctx.req.once('close')`？** | [sse.ts](../../../app/ai/http/sse.ts#L6-L13) | 流式对话使用的是 `POST /api/ai/agent/run/stream`。`ctx.req`（请求体流）在 `bodyParser` 读完 JSON 请求体后立刻结束，此时浏览器还在等回答！只有观察 `ctx.res`（响应流）在 `!ctx.res.writableFinished` 前关闭，才是真正的「用户点停止 / 关标签页」。触发后通过 `AbortController` 生成 `signal` 沿整条调用链向下取消 `fetch`、工具计时器和 MCP 请求。 |
| **为什么控制器里写 `void writeChat(...)` 而不 `await`？** | [controller/ai.ts](../../../app/controller/ai.ts#L64-L72)<br>[controller/ai.ts](../../../app/controller/ai.ts#L136-L139) | Koa 的响应机制是中间件 Promise resolve 后才真正把 `ctx.body` 管道接到 HTTP `ServerResponse` 上刷出响应头！如果 `await` 整个模型生成完才返回，SSE 就退化成了整包等待。因此 `openSse` 同步把 `ctx.body = new PassThrough()` 交给 Koa 立即刷头，后台异步往 `PassThrough` 推帧。 |
| **慢客户端背压与单次终态锁** | [sse.ts](../../../app/ai/http/sse.ts#L21-L34) | `let terminal = false` 保证无论后续是否抛错，`done` 与 `error` 全生命周期**最多只发一帧**；当 `!stream.write(frame)` 返回 `false`（缓冲区满）时，`await once(stream, 'drain', { signal })` 暂停上游读取，且一旦客户端断开立即通过 `signal` 解除等待防内存泄漏。 |
| **跨 TCP 块的半个汉字与多行 `data:` 黏包** | [openai-compatible.ts](../../../app/ai/llm/providers/openai-compatible.ts#L13-L33) | UTF-8 一个汉字占 3 字节，网络包可能恰好切在第 1~2 字节中间。`decoder.decode(value, { stream: !done })` 开启 `stream: true` 让 `TextDecoder` 自动暂存残缺字节；再用 `pending` 字符串拼接并 `lines.pop()` 留住末尾未遇到 `\n` 的半截 JSON，直到下一块拼齐。 |
| **并行 `tool_calls` 碎片按 `index` 拼装** | [openai-compatible.ts](../../../app/ai/llm/providers/openai-compatible.ts#L74-L103) | OpenAI 流式工具调用每次只吐几个字符的 `arguments` 片段（如 `'{"pro'`、`'"jd"}'`），且多工具并行时不同 `index` 交错到达。代码用 `Map<number, LlmToolCall>` 按 `part.index` 累加 `arguments` 字符串，直到收到 `[DONE]` 帧才按 `index` 排序一次性产出完整 `toolCalls`。 |

---

### 5.3 切面三：模板方法生命周期 + 双编排引擎对照（Native ReAct vs LangGraph）

Xeno 最惊艳的教学与架构设计，是把**「运行一次 Agent 的外围不变契约」**抽成了抽象基类 `AgentLifecycle`（[run-session.ts](../../../app/ai/runtime/run-session.ts#L43-L118)），而在内部同时保留了 **自研原生 `for` 循环（`Orchestrator`）** 与 **LangChain + LangGraph 状态图（`LangGraphOrchestrator`，当前 HTTP 默认引擎）**！

```mermaid
stateDiagram-v2
    [*] --> GuardrailCheck: AgentLifecycle.run() 启动 Trace
    GuardrailCheck --> Blocked: 命中关键词或正则 (status = blocked, 不调模型, 不写记忆)
    Blocked --> FinishTrace

    GuardrailCheck --> AssembleContext: 输入安全
    AssembleContext --> PlanNode: 组装 system + Thread历史(仅根任务) + cleanText(user)

    state "LangGraph StateGraph (或 Native Orchestrator.iterate)" as Loop {
        PlanNode: plan 节点\n检查 iteration >= maxIterations?\n未超限则记 step(plan) 并调用 LangChainPlanner
        ExecuteNode: execute 节点\n遍历 pendingToolCalls\n调用统一 Session.execute (Executor)\n记 step(skill / tool / delegate)
        ObserveNode: observe 节点\n将 receipts 转为 role='tool' 消息\n(携带配对 tool_call_id) 记 step(observe)

        PlanNode --> Limited: iteration >= maxIterations\n记 step(final, limited)
        PlanNode --> Completed: pendingToolCalls 为空\n流式吐出 delta, 记 step(final, ok)
        PlanNode --> ExecuteNode: 存在 tool_calls
        ExecuteNode --> ObserveNode: 收集 receipts
        ObserveNode --> PlanNode: 回边进入下一轮规划
    }

    Limited --> SaveMemory: status = limited
    Completed --> SaveMemory: status = completed
    SaveMemory --> FinishTrace: 若非子任务且未取消, Checkpoint.save 追加问答并滑窗裁剪
    Loop --> Aborted: 任意时刻 signal.aborted (用户断开连接)
    Aborted --> FinishTrace: status = aborted (不写记忆!)
    FinishTrace --> [*]: finally 落盘 TraceRecord
```

对比两套编排源码，你能一眼看懂 **「框架 SDK 到底替我们做了什么，又有哪些权力绝不能交给 SDK」**：

1. **自研原生循环（`app/ai/runtime/`）—— 剥离一切魔法的本质**
   - **[planner.ts](../../../app/ai/runtime/planner.ts#L21-L53)**：直接消费 `LlmGateway.stream()`，一边通过 `hooks.onDelta` 推流文本，一边收集 `toolCalls`；甚至带有一个 `fallback(content)` 兜底——当不支持原生 Function Calling 的小模型在正文输出 `{"action":"tool","name":"...","input":{...}}` 时，自动为其生成 `randomUUID()` 作为配对 `tool_call_id`！
   - **[orchestrator.ts](../../../app/ai/runtime/orchestrator.ts#L13-L39)**：只有 **26 行**的经典 `for (let round = 1; round <= MAX_ITERATIONS; round++)` 循环：`plan` → 若 `final` 则返回 → 否则遍历 `toolCalls` 调 `execute(call)` → 将 `{ role: 'tool', tool_call_id: call.id, content: JSON.stringify(payload) }` 推入 `messages` 数组 → 进入下一轮。
2. **LangChain + LangGraph 编排（`app/ai/lc-lg-runtime/`）—— 状态图与 Reducer**
   - **[agent.state.ts](../../../app/ai/lc-lg-runtime/langgraph/agent.state.ts#L6-L14)**：用 `Annotation.Root` 定义图状态——`messages` 和 `steps` 配置了 `reducer: (a, b) => a.concat(b)`（节点只需返回**本步增量数组**，图引擎自动追加）；`pendingToolCalls`、`receipts`、`output`、`iteration`、`limited` 为覆盖型字段。
   - **[agent.graph.ts](../../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts#L19-L73)**：拆为 `plan`、`execute`、`observe` 三个纯函数节点 + 条件边 `state.pendingToolCalls.length ? 'execute' : END`。注意第 21 行：在 `plan` 节点入口先判断 `state.iteration >= deps.maxIterations`，达到上限直接记 `limited` 走 `END`，**最后一轮工具执行完后绝不会多发一次无意义的模型请求**！
   - **单例图如何安全服务并发请求？（[langgraph-orchestrator.ts](../../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts#L8-L38)）**：`compileAgentGraph()` 在启动时只编译一次，节点函数不持有任何请求级闭包，每次运行的 `execute`、`recordStep`、`plan` 全部通过 `graph.invoke(initState, { configurable: { deps }, signal, recursionLimit: maxIterations * 3 + 3 })` 动态注入！同时 `describe()` 直接导出真实图的 `nodes` 与 `edges` 供 `/api/ai/agent/graph` 可视化。
3. **为什么故意不用 LangGraph 的 `ToolNode`？（`Executor` 权力收口）**
   - 看 [skill-tool.adapter.ts](../../../app/ai/lc-lg-runtime/langchain/skill-tool.adapter.ts#L4-L10) 和 [langchain-planner.ts](../../../app/ai/lc-lg-runtime/langchain/langchain-planner.ts#L47-L65)：Xeno 只把工具的 JSON Schema 传给 `ChatOpenAI.bindTools()`，**绝不把 `execute` 函数交给 LangChain 执行**；甚至把 LangChain 解析失败的 `response.invalid_tool_calls` 也原样收集回来交给自己的 [Executor](../../../app/ai/runtime/executor.ts#L26-L72)，统一完成白名单鉴权、Ajv 校验、用户身份安全注入、`Promise.race` 单步超时和 `sanitize` 脱敏。

---

### 5.4 切面四：四源合一的工具生态与 Multi-Agent 父子委派

在 `Executor` 眼中，天下能力只分两类：`Skill`（业务领域技能）与 `Tool`（标记了 `source: 'builtin' | 'mcp' | 'agent'` 的工具）。其中最精妙的两个内置实现是 **`service-invoke`** 与 **Multi-Agent 委派**：

1. **`service-invoke`：把 Koa `app.service` 安全暴露给大模型**（[service-invoke.tool.ts](../../../app/ai/tool/builtin/service-invoke.tool.ts#L6-L28)）：
   - 三重防注入：标识符正则 + `allow.has` 显式白名单 + `Object.hasOwn` 与 `!(method in Object.prototype)` 封死原型链污染；通过 `Reflect.apply(handler, target, args)` 保留 Service 实例 `this`。
2. **Multi-Agent Supervisor（把子 Agent 包装成受限工具）**（[supervisor.ts](../../../app/ai/multi-agent/supervisor.ts#L4-L24) & [delegate.tool.ts](../../../app/ai/multi-agent/delegate.tool.ts#L16-L44)）：
   - 启动期三色 DFS 环检测（放行菱形共享，拒绝循环委派）。
   - 父子隔离规则：**继承** `userId` 与取消 `signal`；**隔离**会话记忆 `memory` 与文本增量 `onDelta`；**独立落盘**父子 `TraceRecord`；**实时向上透传** `onStep`（依靠 [trace.service.ts](../../../app/ai/trace/trace.service.ts#L10-L35) 的 `WeakMap<Step, string>` 标记子运行归属）。

```mermaid
sequenceDiagram
    participant UI as 浏览器 EventStream
    participant Root as 父运行 (lab-supervisor, depth=0)
    participant Del as delegate_to_project-assistant
    participant Child as 子运行 (project-assistant, depth=1)
    participant Trace as TraceService (WeakMap + FileTraceStore)

    UI->>Root: POST /api/ai/agent/run/stream (input, threadId)
    Root->>Trace: trace.start(parentRunId=undefined) -> rootRunId
    Root->>Root: 加载父级 Thread 历史记忆
    Root-->>UI: event: step (plan, agent=lab-supervisor)
    Root->>Del: Executor 调用 delegate_to_project-assistant({ task })
    Note over Del: 检查 depth+1 <= maxDelegateDepth (默认2)

    Del->>Child: orchestrator.run('project-assistant', task, { depth:1, parentRunId: rootRunId, onStep })
    Note over Child: depth > 0 -> 禁用 memory (不读不写父会话历史!)
    Note over Child: 未传 onDelta -> 子模型流式文本不直接吐给浏览器!
    Child->>Trace: trace.start(parentRunId=rootRunId) -> subRunId
    Child->>Trace: addStep(subRunId, childStep) [WeakMap 记录 step -> subRunId]
    Child-->>Del: 触发子级 hooks.onStep(childStep)
    Del-->>UI: 附加 meta: { runId: subRunId, parentRunId: rootRunId, depth: 1 } 实时推给浏览器!
    Child->>Trace: finally 独立保存子 Trace (subRunId.json)
    Child-->>Del: 返回 { runId: subRunId, output: 子回答 }

    Del->>Trace: trace.load(subRunId) 校验 status === 'completed'
    Del-->>Root: 返回 { output: 子回答, subRunId }
    Root-->>UI: event: step (type='delegate', meta={ subRunId })
    Root-->>UI: event: step (observe) -> event: step (plan)
    Root-->>UI: event: delta (父模型汇总后的最终回答逐字流式输出)
    Root-->>UI: event: step (final)
    Root->>Trace: 保存父 Thread 记忆 + 父 Trace (rootRunId.json, 仅含父级自身 steps!)
    Root-->>UI: event: done (全链路唯一一次 done!)
```

---

### 5.5 切面五：零 SDK 手写 MCP 客户端与事务级安全的 RAG 管线

1. **手写 MCP 协议栈（`app/ai/mcp/`，兼容协议版本 `2025-03-26`）**
   - 双传输层 [transport.ts](../../../app/ai/mcp/internal/transport.ts#L16-L78)：Stdio 隔离 `stdout` 与 `stderr`，开启 `detached: true` 建立进程组，关闭时按 `500ms` 阶梯向 `process.kill(-pid, 'SIGTERM')` → `'SIGKILL'` 清理整棵进程树；HTTP 自适应普通 JSON 与双换行 SSE 流。
   - 状态机 [mcp.client.ts](../../../app/ai/mcp/mcp.client.ts#L21-L109) 与故障隔离 [mcp.loader.ts](../../../app/ai/mcp/mcp.loader.ts#L21-L63)：严格 `initialize` 握手、游标分页上限 10000、单服挂掉不影响全局。
2. **RAG 私有知识库检索管线（`app/ai/rag/` + `app/ai/embedding/`）**
   - [load-rag-config.ts](../../../app/ai/rag/internal/load-rag-config.ts#L32-L47) 调 `fs.realpath` 防止符号链接越界读取项目外机密文件；[chunker.ts](../../../app/ai/rag/chunker.ts#L12-L21) 用 `Array.from(text)` 按 Unicode 码点切分；[retriever.ts](../../../app/ai/rag/retriever.ts#L37-L56) 先算完全部向量再通过临时文件原子替换 `index.json`，失败绝不破坏线上旧索引。

---

### 5.6 切面六：原子分区存储、会话滑窗、安全纵深与纯函数评测

- **POSIX 原子替换与 SHA-256 租户分区（[files.ts](../../../app/ai/store/internal/files.ts#L6-L34)）**：`assertId` 防目录穿越；`Trace` 按 `SHA-256([userId])` 分区，`Memory` 按 `SHA-256([userId, agent])` 分区；`.tmp` + `rename` 保证断电不坏文件。
- **Thread 记忆滑动窗口（[checkpoint.ts](../../../app/ai/memory/checkpoint.ts#L13-L22)）**：只存纯净 `user`/`assistant` 文本问答，双端按 `maxTurns`（默认 20 条消息）裁剪，取消或失败不污染记忆。
- **护栏、脱敏与防幻觉断言**：[guardrail.ts](../../../app/ai/guardrail/guardrail.ts#L8-L16) 每次正则匹配前重置 `pattern.lastIndex = 0`；[sanitize.ts](../../../app/ai/sanitize.ts#L2-L24) 键值双脱敏；[assertions.ts](../../../app/ai/eval/assertions.ts#L3-L29) 校验真实 `step.status === 'ok'` 的执行轨迹，不信模型空口白话。

---

## 六、全仓核心源码速查地图与「一天吃透」自检 10 问

### 6.1 核心目录与必读文件速查表

| 模块域 | 核心文件 | 一句话职责定位 |
| --- | --- | --- |
| **入口与公开契约** | [index.cjs](../../../index.cjs)、[xeno.ts](../../../xeno.ts)、[public.d.ts](../../../types/public.d.ts)、[ai.d.ts](../../../types/ai.d.ts) | CJS/TS 双模切换桥；导出 `serverStart`、`frontendBuild`、`Controller.Base`、`Service.Base`、`ai.assertions` 及全部 TS 类型 |
| **微内核 IoC** | [xeno-core/index.ts](../../../xeno-core/index.ts)、[load-module.ts](../../../xeno-core/utils/load-module.ts)、[scan-files.ts](../../../xeno-core/utils/scan-files.ts)、[pkg-root.ts](../../../xeno-core/utils/pkg-root.ts) | Koa 实例初始化；7 大 Loader 双树扫描挂载；跨 `.js`/`.ts` 与 CJS/ESM 模块加载 |
| **BFF 网关管道** | [app/middleware.ts](../../../app/middleware.ts)、[api-sign-verify.ts](../../../app/middleware/api-sign-verify.ts)、[api-params-verify.ts](../../../app/middleware/api-params-verify.ts)、[project-handler.ts](../../../app/middleware/project-handler.ts) | 静态资源、Nunjucks、异常兜底、MD5 时间戳验签（445）、Ajv 参数校验（442）、`proj_key` 校验（446） |
| **领域模型与前端** | [model/index.ts](../../../model/index.ts)、[boot.js](../../../app/pages/boot.js)、[curl.js](../../../app/pages/common/curl.js)、[dashboard.vue](../../../app/pages/dashboard/dashboard.vue)、[schema-view.vue](../../../app/pages/dashboard/complex-view/schema-view/schema-view.vue)、[schema.js](../../../app/pages/dashboard/complex-view/schema-view/hook/schema.js) | `projectExtendModel` 领域继承；Vue 3 启动器与自动加签请求器；`buildDtoSchema` 单一数据源多视图切片 |
| **内聚 Vite 引擎** | [vite.base.ts](../../../app/vite/config/vite.base.ts)、[vite.dev.ts](../../../app/vite/config/vite.dev.ts)、[vite.prod.ts](../../../app/vite/config/vite.prod.ts)、[xeno-tpl-plugin.ts](../../../app/vite/plugins/xeno-tpl-plugin.ts)、[xeno-cjs-plugin.ts](../../../app/vite/plugins/xeno-cjs-plugin.ts) | 双树 `entry.*.js` 扫描；5 个 `$business*` 别名回退 `blank.js`；Koa/Vite `.tpl` 桥接；AST 级 `module.exports` 转换 |
| **AI 装配与通信** | [app/ai/index.ts](../../../app/ai/index.ts)、[controller/ai.ts](../../../app/controller/ai.ts)、[sse.ts](../../../app/ai/http/sse.ts)、[llm.gateway.ts](../../../app/ai/llm/llm.gateway.ts)、[openai-compatible.ts](../../../app/ai/llm/providers/openai-compatible.ts) | `app.ai` 组合根与 `ready`/`close`；10 个 `/api/ai/*` 端点；背压 SSE 与断连取消；流式 UTF-8 与并行 `tool_calls` 解码 |
| **AI 双编排与委派** | [run-session.ts](../../../app/ai/runtime/run-session.ts)、[executor.ts](../../../app/ai/runtime/executor.ts)、[orchestrator.ts](../../../app/ai/runtime/orchestrator.ts)、[agent.graph.ts](../../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts)、[langchain-planner.ts](../../../app/ai/lc-lg-runtime/langchain/langchain-planner.ts)、[supervisor.ts](../../../app/ai/multi-agent/supervisor.ts)、[delegate.tool.ts](../../../app/ai/multi-agent/delegate.tool.ts) | `AgentLifecycle` 模板方法；统一 `Executor`；自研 ReAct vs LangGraph 状态图；三色 DFS 环检测与跨层 `onStep` 透传 |
| **MCP / RAG / 存储** | [transport.ts](../../../app/ai/mcp/internal/transport.ts)、[mcp.client.ts](../../../app/ai/mcp/mcp.client.ts)、[retriever.ts](../../../app/ai/rag/retriever.ts)、[files.ts](../../../app/ai/store/internal/files.ts)、[trace.service.ts](../../../app/ai/trace/trace.service.ts)、[checkpoint.ts](../../../app/ai/memory/checkpoint.ts) | Stdio 进程组回收与 HTTP SSE MCP 客户端；防软链越界 RAG 灌库；SHA-256 分区与 `.tmp + rename` 原子 JSON 存储 |

### 6.2 检验你是否彻底吃透的「终极 10 问」

读完源码后，试着不翻代码回答以下 10 个问题（答案均在上面各节中）：

1. 为什么业务项目 `npm link xeno` 时直接运行 `.ts`，而 `npm install xeno.tgz` 后会自动运行 `dist/xeno.js`？如果框架里用 `import.meta.dirname` 去找 `app/view/entry.tpl` 会在什么场景下报错？
2. 为什么 `app/ai/index.ts` 里不能同步调用 `app.logger.info`，而要放进 `Promise.resolve().then(...)`？为什么 `ProjectController` 不能在工厂函数顶层写 `const projectService = app.service.project`？
3. 本地开发同时跑 `:8090` 和 `:9002` 时，浏览器访问 `:8090/view/dashboard` 是如何加载到框架目录（在业务 `root` 之外）的 `entry.dashboard.js` 并获得 HMR 热更新的？
4. `elpis-demo` 新增了「Agent 实验室」的三个自定义页面和聊天组件，为什么 `xeno/app/pages` 目录一行代码都不用改？
5. 在 `POST /api/ai/agent/run/stream` 中，如果监听 `ctx.req.on('close')` 来判断用户停止生成，会发生什么灾难？`sse.ts` 是怎么正确检测的？
6. 上游模型返回的 TCP `Uint8Array` 如果刚好把一个 3 字节汉字切成两半，或者一个块里塞了三条 `data:` 行，`openai-compatible.ts` 如何保证不乱码、不丢帧？
7. `LangGraphOrchestrator` 把 `StateGraph` 编译成了实例属性 `this.graph`（单例），两个用户同时发请求为什么不会串数据？为什么它不用 LangGraph 自带的 `ToolNode` 执行工具？
8. 单步工具超时（`TOOL_TIMEOUT_MS`）与用户点击「停止生成」（`hooks.signal`）都会触发 `AbortSignal`，`Executor.execute()` 对这两种中断的处理结果有何本质区别？
9. 父 Agent 委派子 Agent 时：**历史记忆（Memory）**、**流式文本增量（`onDelta`）**、**执行步骤（`onStep`）**、**落盘轨迹（`TraceRecord`）** 这四样东西，哪些跨过父子边界，哪些严格隔离？为什么？
10. 重新执行 RAG 灌库（`ingestFromDirectory`）时如果上游 Embedding API 在第 2 批报错断开，为什么线上正在进行的 `retrieve` 检索完全不受影响？
