# 一天读懂 Xeno

**专攻 AI 与 Agent**　直接进入[七小时专题](agent.md)。从一次模型调用读到多助手委派，配有 14 个本地实验，可独立学习。

**从商品页到 Agent，用同一个项目查两次「京东」。** 你熟悉 Vue、路由、状态管理和浏览器调试。今天把时间花在它们和服务端交接的地方。第一遍按时间读，第二遍遇到问题直接查[定位表](#lookup)。

源码基线为 `xeno@6116fe2`（`part3-agent`）与同级 `elpis-demo@06f23bf`。下文用 **X** 指框架，用 **E** 指业务。文件名链接能回到源码，原示例保留上述基线，相关跳转已按 [Part4 会话](../part4-threads/walkthrough.md) 和 [Part5 性能](../part5-performance/walkthrough.md) 更新。源码练习与安装包模式的入口检查见[实验运行环境](lab-runtime.mjs)。`agent-demo` 是[独立练习场](../../../agent-demo/README.md)，不在本次请求链上。

<a id="start"></a>

## 00　先跑起来，再猜结果

在 `xeno` 根目录，选用 [.node-version](../../.node-version) 指定的 Node 24。两个仓库当前已安装依赖，E 的 `xeno` 链接指向 X。换机器时先在 X、E 依次执行 `npm install`，在 E 用 `node -p "require.resolve('xeno')"` 确认指向同级 `xeno/index.cjs`。

```sh
node -v
node sdd/one-day/lab.mjs
```

[学习脚本](lab.mjs) 会自动切到 E，借用[业务测试夹具](../../../elpis-demo/test/helpers/application.mjs#L15)在本机随机端口运行。它替换查用户、模型回复与向量生成，禁用 MCP，复用真实登录路由、Koa、LangGraph、业务 Skill、项目配置、SSE 解析器和临时文件。无需数据库账号、模型密钥或 Vite。启动时出现 `list_directory` 引用警告符合预期。**终端里看三个现象**。

1. 项目配置打印 `buiness jd [ 'product', 'order', 'client', 'shop-setting' ]`。打开 [E · jd.js](../../../elpis-demo/model/buiness/project/jd.js#L1) 却只有最后一项。前三项从哪来？
2. 第一次查询得到 `plan → skill → observe → plan → delta 京东 → final → done`。为什么调用两次模型，执行一次技能，却落了五个步骤？
3. 追问和拦截复用同一 `threadId`，三份 Trace 只留下四条历史消息。哪一次没写入？

### 想在浏览器里走一遍

```sh
# 终端 A，在 elpis-demo。已有该项目的 9002 服务和开发模板时跳过
npm run build:dev

# 终端 B，在 xeno。调试服务端可在 VS Code 的 JavaScript Debug Terminal 运行
node sdd/one-day/lab.mjs --ui
```

用单独的隐私窗口打开终端打印的本机登录页，填测试名 `reader` 和密码 `fixture`。夹具接受测试身份，请勿输入真实凭据。进入「京东」看商品表，再从项目列表进入「Agent 实验室」。试发 `查询 jd 项目`、`追问`、`错参`、`XC-2048`、`慢一点`（点停止）。切到「实验室总管」发送任意问题，点子任务的回放。按 Ctrl+C 结束 B 并清理临时记录。

这里的[模型剧本](lab.mjs#L20)决定工具选择，默认查询固定为 jd，特殊词按上面的文字输入。它让你能稳定停在同一个断点。普通对话、真实账号、用户管理和外部模型效果另行验证。真实联调使用 E 的 `npm run dev`，默认 8090，另需数据库、账号和相应模型配置，见[原联调说明](../part3-agent/walkthrough.md#L41)。

### 八小时路线

| 时间 | 顺序 | 离开这一节前做一次验证 |
|---|---|---|
| 09:00–09:30 | [跑实验、画边界](#map) | 指出菜单、项目数据和模型决定各来自哪里 |
| 09:30–10:20 | [入口和装配](#core) | 关掉源码，写出 app 上每个对象何时可用 |
| 10:20–11:10 | [Vite 和页面](#page) | 从一个 URL 反推模板、入口、组件和两次请求 |
| 11:10–12:00 | [配置驱动 CRUD](#schema) | 跟商品名走一遍搜索、编辑和刷新 |
| 13:00–13:45 | [Koa 和身份](#http) | 用 442、446、40301 区分三道检查 |
| 13:45–15:00 | [Agent 决策与执行](#graph) | 在第二次 plan 里找到第一轮工具回执 |
| 15:00–16:00 | [流式交互](#stream)与[存储](#store) | 解释刷新、追问、停止对页面和文件的不同影响 |
| 16:00–17:00 | [检索、委派和评测](#advanced) | 找到父子运行，说明为什么只出现一份正文 |
| 17:00–18:00 | [改需求、复盘和自测](#practice) | 完成一个带测试的小改动，闭卷画图 |

中午留一小时。每段先预测变量值，再跟一次代码，最后用自己的话复述。卡住十分钟就先看这一段的验证点。

<a id="map"></a>

## 01　两条路，共用一个项目服务

```mermaid
flowchart TB
  subgraph browser["浏览器 · Vue 3 + Pinia"]
    A["Dashboard 商品页"]
    B["业务 AgentChat"]
  end
  subgraph koa["Koa · 一个 app，多个 ctx"]
    C["ProjectController"]
    D["AiController"]
    G["运行生命周期 + LangGraph"]
    K["Executor → project-query"]
    S["ProjectService.get('jd')"]
    P["启动时合并好的 modelList"]
  end
  A -->|"GET /api/project"| C
  B -->|"POST run/stream"| D
  D --> G
  G <-->|"消息 / 调用意图"| L["兼容模型"]
  G --> K
  K --> S
  C --> S
  S --> P
  G --> T["Trace 和 Memory"]
  D -.->|"SSE"| B
  M["业务 model 和 project 配置"] --> P
```

**先做一个预测。** 如果把 E 的 `jd.js` 中的 `name` 改成「京东测试」再重启，商品页的项目名、技能返回值都会变。真实模型最终怎么表达由模型决定。若只改提示词，普通页面的数据不会变。这就是服务复用的边界。

| 前端熟悉的概念 | 在 Xeno 里怎么读 | 容易误判的地方 |
|---|---|---|
| `createApp` 加插件 | `serverStart` 建立 Koa，loader 依次往同一 `app` 挂对象 | controller 和 service 实例跨请求共享，用户信息随 `ctx` 走 |
| `import.meta.glob` 加组件表 | 扫文件、加载默认导出、按名称注册 | 前端由 Vite 扫入口，后端由 Node 在启动时扫目录 |
| Pinia 状态及 action | 图状态、节点返回的局部更新、reducer | 一个 run 使用一份临时状态，不能当全局 store |
| Fetch 流和组件事件 | 服务端 `onStep/onDelta` → SSE → `onEvent` | 消息、执行步骤和网络帧的数量各自独立 |
| 页面回放和缓存 | Trace 解释一次运行，Memory 供后续提问 | 回放读取已存记录，不重放副作用 |

### 把架构理解成四个设计选择

| 设计选择 | 省下的工作 | 需要承担的代价 |
|---|---|---|
| 框架提供默认实现，业务工程补描述和扩展 | 新项目复用启动、构建、菜单和登录接入点 | 阅读一个功能常要在两个仓库中来回定位。先判断代码运行在浏览器、Koa 还是构建进程 |
| 配置驱动通用页面，特殊交互交给 custom | 字段、表格和表单能复用一套组件 | 配置的拼写、字段名、合并优先级都成为契约。流式聊天用独立组件更自然 |
| 声明和执行分开 | 新 Agent 可重用 Skill，更换模型时业务函数保持稳定 | 模型请求的参数仍需校验，声明存在也不能保证模型做出预期选择 |
| 运行时将计划、执行、存储分开 | 两套编排共用生命周期，存储实现可替换 | 排错时先判断问题属于决策、工具、传输还是落盘，避免只改提示词 |

**分清三个 model。** `E/model` 存页面与项目元数据，`ai.llm.models` 存模型提供方配置，`ai.embedding.models` 把文本变成向量。查项目名称不需要用向量库。

<a id="core"></a>

## 02　启动时，谁给 app 装上能力

读 [E · server.js](../../../elpis-demo/server.js#L6) 和 [E · build.js](../../../elpis-demo/build.js#L4)。同一个 `require('xeno')` 经 [X · index.cjs](../../index.cjs#L7) 进入 [xeno.ts](../../xeno.ts#L12)。`serverStart` 创建后端，`frontendBuild` 选开发或生产构建。另有 `Controller.Base`、`Service.Base` 和 `ai.assertions` 给业务使用。两个入口在不同进程中运行。

```mermaid
flowchart TD
  A["XenoCore.start · new Koa"] --> B["options / cwd / businessPath / env"]
  B --> C["挂载 middleware 函数和 routerSchema 表"]
  C --> D["实例化 controller → service"]
  D --> E["合并 config → 执行 extend 工厂"]
  E --> F["app.use 框架中间件 → 业务中间件"]
  F --> G["注册 router → listen → 返回 app"]
  E -.-> H["ai 的 ready 微任务"]
  H --> I["MCP 发现和引用检查"]
```

沿 [X · xeno-core/index.ts:25–99](../../xeno-core/index.ts#L25) 自上而下读，分清**挂载**和**执行**。比如扫描 `app/middleware/*.ts` 只得到 `app.middlewares`，实际请求顺序由 `app/middleware.ts` 中的 `app.use` 决定。目录存在也不会自动让中间件生效。

### 目录约定就是一部分 API

| 代码位置 | 发生了什么 | 改动后怎么验证 |
|---|---|---|
| [scan-files.ts](../../xeno-core/utils/scan-files.ts#L8)、[load-module.ts](../../xeno-core/utils/load-module.ts#L10) | 扫 js/ts，去掉声明文件，同目录同基名冲突报错。用 `createRequire` 兼容 CJS 和 ESM 默认导出 | `order-center/bill-item.ts` 映射为 `orderCenter.billItem`。同步加载的业务模块避免顶层 await |
| [controller.ts](../../xeno-core/loader/controller.ts#L24)、[service.ts](../../xeno-core/loader/service.ts#L24) | 框架先、业务后。`factory(app)` 返回类，loader 实例化后挂到对象树 | 同一路径赋值以后者为准。请求级数据放函数局部变量或 `ctx.state` |
| [config.ts](../../xeno-core/loader/config.ts#L32)、[deep-merge.ts](../../xeno-core/utils/deep-merge.ts#L8) | 框架默认 → 业务默认 → `_ENV` 选出的 local/beta/prod。通常顶层覆盖，仅 `ai` 递归合并普通对象 | 本地只覆盖某模型的 apiKey，保留 baseURL。数组、正则、null 整体替换 |
| [extend.ts](../../xeno-core/loader/extend.ts#L20)、[ai.ts](../../app/extend/ai.ts#L4) | 把工厂的返回值直接挂到 `app`，已存在的可枚举同名键会跳过 | `app.ai`、`app.logger`、`app.database` 来自这里。数据库在缺少 db 配置时为 undefined |
| [router-schema.ts](../../xeno-core/loader/router-schema.ts#L22)、[router.ts](../../xeno-core/loader/router.ts#L15) | Schema 按路径展开合并，路由逐个向同一个 Router 注册，最后补 GET 重定向兜底 | 不要把同名 service 的覆盖规则套给 router |

**断点实验**　在 [BaseController 构造器](../../app/controller/base.ts#L12) 看 `app.config`，再到 [ProjectController.get](../../app/controller/project.ts#L16) 比较 `this.config` 和 `this.app.config`。此版本先实例化再组装配置，构造时复制的值可为 `undefined`。闭包里保存 `app`，请求时再读属性，就能看到后来装上的配置或服务。`getProjectService()` 用的正是这个时机。[BaseService](../../app/service/base.ts#L13) 也值得同样检查。

### TypeScript 与发布边界

- 链接到同级源码时入口桥加载 `xeno.ts`。发布包物理路径包含 `node_modules` 时加载 `dist/xeno.js`。看 [tsconfig.json](../../tsconfig.json#L2) 的 `erasableSyntaxOnly` 和 [tsconfig.build.json](../../tsconfig.build.json#L2) 的 `rewriteRelativeImportExtensions`。`npm run typecheck` 做静态检查，`npm run build` 生成发布代码。
- 定位业务目录用 `process.cwd()`，定位框架代码用 `import.meta.dirname`，找页面、模板等资源用 [PKG_ROOT](../../xeno-core/utils/pkg-root.ts#L9)。[动态加载 Vite](../../app/vite/dev.ts#L6) 用 [CODE_EXT](../../xeno-core/utils/code-ext.ts#L10) 跨源码和 dist。
- [types/app.ts](../../types/app.ts) 描述挂载后的对象，[types/public.d.ts](../../types/public.d.ts) 导出 AI 类型。类型擦除后，HTTP 参数和工具参数仍要靠运行时校验。`npm run verify:pack` 的目标见[打包冒烟脚本](../../scripts/verify-pack.sh)，和网页生产构建是两件事。

<a id="page"></a>

## 03　从地址栏倒推前端工程

在浏览器打开 `/view/dashboard/agent?proj_key=lab&key=project-assistant-chat`。**一个 URL 有四个读者**。

| 片段 | 谁解析 | 得到什么 |
|---|---|---|
| `/view/dashboard/...` | [X · view 路由](../../app/router/view.ts#L10) 和 [renderPage](../../app/controller/view.ts#L10) | `page=dashboard`，由 Nunjucks 渲染业务目录的 `app/public/dist/entry.dashboard.tpl` |
| `/view/dashboard/agent` | [X · entry.dashboard.js](../../app/pages/dashboard/entry.dashboard.js#L31) 调 [E · router.js](../../../elpis-demo/app/pages/dashboard/router.js#L1) | Vue Router 懒加载 `agent.vue`。直接刷新也要先经过上一行 |
| `proj_key=lab` | [X · dashboard.vue](../../app/pages/dashboard/dashboard.vue#L25) | 拉同模型项目列表和 lab 的项目配置，分别写 projectStore、menuStore |
| `key=project-assistant-chat` | [E · agent.vue](../../../elpis-demo/app/pages/dashboard/agent/agent.vue#L25) | 递归查菜单，读 [lab.js](../../../elpis-demo/model/agent/project/lab.js#L7) 的 `agentConfig.agentName`，传 `project-assistant` 给 AgentChat |

```mermaid
sequenceDiagram
  participant B as 浏览器
  participant K as Koa
  participant V as Vite
  participant D as Dashboard
  participant S as Pinia
  V->>K: 开发启动时写入共享目录中的 tpl
  B->>K: GET /view/dashboard/agent?...
  K-->>B: HTML、root 和窗口变量
  B->>V: 请求 9002 的入口模块和 HMR
  V-->>B: entry.dashboard.js 与依赖
  B->>D: boot 等待 router.isReady 后挂载
  par 项目切换器
    D->>K: GET /api/project/list?proj_key=lab
    K-->>D: 同模型项目摘要
    D->>S: setProjectList
  and 页面配置
    D->>K: GET /api/project?proj_key=lab
    K-->>D: 名字和 menu 等
    D->>S: setMenuList
  end
  S-->>D: computed 取到 agentConfig，渲染 AgentChat
```

第一根箭头表示**文件交接**，没有 Vite 调 Koa 的 HTTP 请求。浏览器访问 Koa 端口，9002 只提供开发模块。生产时脚本和 CSS 引用 `/dist/prod/`，由 Koa 静态中间件提供。

### Vite 在这套框架里多做了哪些事

1. [vite.base.ts:23–42](../../app/vite/config/vite.base.ts#L23) 扫两棵 `app/pages/**/entry.*.js`，业务同名入口覆盖框架。由此形成多页入口。dashboard 内部再用 History 路由，见 [boot.js](../../app/pages/boot.js#L20)。
2. [别名表](../../app/vite/config/vite.base.ts#L49) 把 `$xenoStore` 指到框架，`$businessDashboardRouterConfig` 等扩展优先指业务文件，缺失时用 `blank.js`。旧业务的单个顶层 `module.exports = ...` 由 [CJS 插件](../../app/vite/plugins/xeno-cjs-plugin.ts#L43) 在 pages 目录内转换。它只覆盖这种写法。
3. [模板插件](../../app/vite/plugins/xeno-tpl-plugin.ts#L31) 的 `configureServer` 注入开发脚本，`generateBundle` 找入口和静态依赖的 CSS。[模板](../../app/view/entry.tpl#L10) 还把服务端传入的 `projKey`、`env`、`options` 交给 window。[开发配置](../../app/vite/config/vite.dev.ts#L7) 的 `strictPort` 防止端口漂移，[生产配置](../../app/vite/config/vite.prod.ts#L12) 控制公共路径、哈希和拆包。
4. [E · 项目列表](../../../elpis-demo/app/pages/project-list/project-list.vue#L53) 取 `/api/project/model_list`，进入时拼接 `/view/dashboard` 与 `homePage`。这解释了为什么 `homePage` 只写 `/agent?...`。两个助手共享同一路由，以 `:key="item.key"` 重建聊天组件，旧请求随组件卸载取消。

**验证**　刷新页面，Network 依次找 Document、入口 JS、两个项目 API 和 `run/stream`。最后一个要发送问题才出现。若上方菜单已显示、正文为空，先区分 `route.matched`、`menuList` 和 `config.agentName`，还有一个[生产构建的真实案例](#production)。

<a id="schema"></a>

## 04　商品名如何同时变成列、搜索项和输入框

先开 `/view/dashboard/schema?proj_key=jd&key=product`。在 [E · buiness/model.js:27–47](../../../elpis-demo/model/buiness/model.js#L27) 上找到 `product_name`。目录确实拼作 `buiness`。框架从目录名推断 `modelKey`，从 `project/jd.js` 文件名推断项目 key。

### 第一次转换发生在 Node 启动时

[X · model/index.ts](../../model/index.ts#L75) 扫业务的 `model` 目录，组织成 `[{ model, project: { jd, pdd, ... } }]`。[projectExtendModel](../../model/index.ts#L31) 用 `mergeWith` 递归合并。两个数组都有值时，按元素的 `key` 原位覆盖同名项，保留基类独有项，最后追加项目独有项。

```text
电商模板    product     order     client
京东项目                                      shop-setting
合并菜单    product     order     client      shop-setting
```

[ProjectService](../../app/service/project.ts#L6) 在工厂执行时把合并结果保存在闭包里。`get('jd')` 返回单个配置，`getList({projKey:'jd'})` 返回含 jd 的整个模型下的项目，`getModelList()` 返回分组结构。后两者经 [controller](../../app/controller/project.ts#L32) 挑字段给页面。**三处数组各有规则。** 项目菜单按 key 合并，`ai` 配置数组整体替换，图中的消息数组追加。菜单合并器对普通数组也尝试读 `.key`，覆盖不带 key 的枚举或 required 数组前要测合并结果。

### 第二次转换发生在 Vue 响应式更新时

```mermaid
flowchart TD
  M["menuStore.findMenuItem · sider_key 优先于 key"] --> H["useSchema → buildDtoSchema"]
  H --> T["有 tableOption → tableSchema"]
  H --> S["有 searchOption → searchSchema"]
  H --> F["有 editFormOption → 编辑字段"]
  T --> W["SchemaTable · 列宽 200"]
  S --> Q["dynamicSelect · 查询枚举"]
  F --> I["SchemaForm · input"]
  Q -->|"search → apiParmas"| W
  W -->|"showComponent"| I
  I -->|"保存后 loadTableData"| W
```

[useSchema](../../app/pages/dashboard/complex-view/schema-view/hook/schema.js#L17) 监听菜单和路由 key，深拷贝配置，清空旧状态，`nextTick` 后构建新结果。[buildDtoSchema](../../app/pages/dashboard/complex-view/schema-view/hook/schema.js#L69) 只挑有对应 Option 的字段，把当前 Option 归一为 `option`，透传类型、label 等字段，再把必填信息写进 `option.required`。查询串可以覆盖搜索控件初值。

```js
// 同一个 product_name 在两个消费者眼中长这样，省略其他公共属性
tableSchema.properties.product_name  // { label: '商品名称', option: { width: 200, required: true }, ... }
searchSchema.properties.product_name // { label: '商品名称', option: { comType: 'dynamicSelect',
                                     //   api: '/api/proj/product_enum/list', required: true }, ... }
```

| 用户动作 | 断点和数据变化 |
|---|---|
| 进页或搜索 | [schema-view.vue](../../app/pages/dashboard/complex-view/schema-view/schema-view.vue#L37) 提供 `schemaViewData`，`onSearch` 改 `apiParmas`（源码拼法）。[schema-table.vue](../../app/pages/widgets/schema-table/schema-table.vue#L118) watch 后重置到第 1 页，每页 50 条，100ms 防抖，`fetchTabelData` 请求 `GET /api/proj/product/list`，把 `metadata.total` 交给分页 |
| 点「修改」 | [按钮声明](../../../elpis-demo/model/buiness/model.js#L137) 的 `showComponent + editForm` 经 [table-panel](../../app/pages/dashboard/complex-view/schema-view/complex-view/table-panel/table-panel.vue#L47) 上抛，[schema-view](../../app/pages/dashboard/complex-view/schema-view/schema-view.vue#L59) 找注册组件的 `show(rowData)` |
| 回填和保存 | [edit-form.vue](../../app/pages/dashboard/complex-view/schema-view/components/edit-form/edit-form.vue#L52) 读 `mainKey=product_id`，GET 详情。调用 [schema-form.vue](../../app/pages/widgets/schema-form/schema-form.vue#L61) 的 `validate/getValue`，PUT 后发 `loadTableData` |
| 新增或删除 | [create-form](../../app/pages/dashboard/complex-view/schema-view/components/create-form/create-form.vue#L64) 发 POST。[removeData](../../app/pages/dashboard/complex-view/schema-view/complex-view/table-panel/table-panel.vue#L55) 从 `schema::product_id` 取行值，确认后发 DELETE。对照 [E · business 路由](../../../elpis-demo/app/router/business.js#L1) |

**为什么点击修改成功，刷新又变回去了？** [E · BusinessController](../../../elpis-demo/app/controller/business.js#L27) 的写接口延时后回显，请求列表时 [getProductList](../../../elpis-demo/app/controller/business.js#L94) 重新造三条数据。列表只按商品名过滤且 total 固定为 3。真实用户管理另有 [UserService + Knex](../../../elpis-demo/app/service/user.js#L6)。先核对 Network 的第二个 GET，再决定要查 Vue 还是持久化。

**动手题**　只把京东商品名的编辑框改成多行。答案是在 [jd.js](../../../elpis-demo/model/buiness/project/jd.js#L5) 的 `menu` 里加一个同 key 的局部覆盖，保留原来的 `shop-setting`。重启 B 后验证编辑框变成 textarea，搜索仍是 dynamicSelect，其他项目不受影响。

```js
{ key: 'product', schemaConfig: { schema: { properties: {
  product_name: { editFormOption: { comType: 'textarea' } }
} } } }
```

能这样改，是因为 [X · 控件注册表](../../app/pages/widgets/schema-form/form-item-config.js#L20) 已合入 [E · textarea](../../../elpis-demo/app/pages/widgets/schema-form/form-item-config.js#L1)。要做全新的控件，照着该组件的 props、`validate` 和 `getValue` 契约实现。

<a id="http"></a>

## 05　请求进来后，在哪一层被拦下

以 `POST /api/ai/agent/run/stream` 为例。按 [X · app/middleware.ts](../../app/middleware.ts#L9)、[E · app/middleware.js](../../../elpis-demo/app/middleware.js#L1)、[X · router/ai.ts](../../app/router/ai.ts#L7) 排断点。Koa 的 `await next()` 像嵌套函数调用，外层先进入，内层返回后再退出。某层直接返回，后面就不会运行。

```text
静态资源 → Nunjucks → bodyParser → errorHandler
  → apiSignVerify → apiParamsVerify → projectHandler
  → 业务 authTokenVerify → Router → AiController.authorized → run 的回调
```

1. 页面先经 [E · 登录组件](../../../elpis-demo/app/pages/auth/complex-view/login/login.vue#L37) 发登录请求。[AuthController](../../../elpis-demo/app/controller/auth.js#L5) 查用户，用 user_id 签发 token 并写 HttpOnly Cookie。浏览器保存的 nickname 仅用于显示。
2. [X · curl.js](../../app/pages/common/curl.js#L19) 和 [E · streamPost](../../../elpis-demo/app/pages/common/ai-stream.js#L77) 都带 `s_t`、`s_sign`。服务端 [apiSignVerify](../../app/middleware/api-sign-verify.ts#L12) 检查签名和时间。用户身份来自后续登录校验，这两个头本身没有给出用户。
3. [apiParamsVerify](../../app/middleware/api-params-verify.ts#L27) 以实际 `path + method` 查表，缺项时放行。[Agent 的 HTTP Schema](../../app/router-schema/ai.ts#L9) 禁止额外字段。`{agent,input,userId}` 会被拒绝。动态 `:name` 的技能参数另由控制器取定义校验。
4. [projectHandler](../../app/middleware/project-handler.ts#L8) 仅对 `/api/proj/` 读 `proj_key` 请求头赋给 `ctx.projKey`。`/api/project` 用 query，`/api/ai` 没有这个项目头要求。Skill 的 `projKey` 是业务参数。
5. [E · auth-token-verify.js](../../../elpis-demo/app/middleware/auth-token-verify.js#L17) 读 Cookie，校验 JWT，写 `ctx.state.aiUserId`，用 `ai.access.operators` 确定 `aiCanManage`。[AiController.authorized](../../app/controller/ai.ts#L38) 再检查身份、必要时检查管理权限、等待 `app.ai.ready`。

**前端排错先看响应体和 Content-Type。** 这里许多业务失败沿用 HTTP 200。普通接口通常由 [BaseController](../../app/controller/base.ts#L23) 生成 `{ success, data, metadata }` 或 `{ success:false, code, message }`。全局 [error-handler](../../app/middleware/error-handler.ts#L33) 兜底字段实际拼成 `succes`，排障时不要假设每个失败体完全一致。

| 业务码 | 首先排查 | 复现实验 |
|---|---|---|
| 445 / 442 | 签名时间 / 参数结构 | [X · HTTP 测试](../../test/ai/http.test.js#L125)，或观察学习脚本的 `bad.id` |
| 446 | `/api/proj/` 缺少项目头 | 对比 [curl.js](../../app/pages/common/curl.js#L28) 和 [product/list 参数](../../../elpis-demo/app/router-schema/business.js#L1)。必填 query 先过，才走项目头检查 |
| 40301 / 40401 | 管理操作权限 / 技能不存在 | [E · skill.test.mjs](../../../elpis-demo/test/skill.test.mjs#L11) 里普通用户查不存在的技能仍先收到 40301 |
| 40402 / 40403 | 找不到 Agent / 读不到这条 Trace | [E · agent.test.mjs](../../../elpis-demo/test/agent.test.mjs#L17) 里另一个用户读取同一 runId 得 40403 |
| 50000 | 登录失效、配置、模型或应用异常等 | 根据返回 message、响应阶段与服务日志判断，单凭数字无法定位 |

### 三个入口要分着调试

| 调用 | 请求与职责 | 适合验证什么 |
|---|---|---|
| [chat 和 chat/stream](../../app/controller/ai.ts#L147) | `{message}` → `app.ai.llm` → provider | 上游连通性、增量文本，不经过 Agent 的循环、会话和 Trace |
| [skill/:name/invoke](../../app/controller/ai.ts#L130) | 管理员直接传技能参数 → 校验 → `skill.execute` → 清洗 | 单独验证业务函数，绕过 Planner 和统一 Executor |
| [agent/run 和 run/stream](../../app/controller/ai.ts#L50) | `{agent,input,threadId?}` → `app.ai.orchestrator.run`，前者等 JSON，后者用 hooks 发事件 | 整条链，实验室页面走后者 |

普通 chat 通过 [LlmGateway](../../app/ai/llm/llm.gateway.ts#L12) 调 [resolveLlmProvider](../../app/ai/llm/internal/load-llm-config.ts#L25)，按 app 与 alias 缓存，支持业务 `use`。内置 [兼容 Provider](../../app/ai/llm/providers/openai-compatible.ts#L71) 在上游读 `data:`，按 index 拼接参数片段，以 `[DONE]` 结束。Agent 的 HTTP 主路另用 LangChain。**chat 的 mock 成功，无法推出图版也支持同一个 use。**

<a id="graph"></a>

## 06　读懂 Agent，只跟一次「查询 jd 项目」

先读 [types/ai.d.ts:67–120](../../types/ai.d.ts#L67)。**Agent 声明谁能做什么，Planner 提出下一步，图决定流向，Executor 负责检查和执行。** 业务数据依然由原有服务提供。

### 读图前的术语

把大模型当作一个接收消息数组、返回文本或函数调用请求的远程依赖。这里的 Agent 是一段能多次调用它的程序。LangChain 负责消息和模型协议适配，LangGraph 按节点和条件边组织循环。RAG 是回答前从资料里检索相关片段，MCP 是连接外部工具服务的协议。它们都可以沿同一个“工具请求 → 执行 → 回执”过程读懂。

### 装配时与运行时

[createAiRuntime](../../app/ai/index.ts#L34) 在一处把依赖组好。启动时扫描 [E · project-assistant.agent.ts](../../../elpis-demo/app/agents/project-assistant.agent.ts#L4) 和 [project-query.skill.ts](../../../elpis-demo/app/skills/project-query.skill.ts#L16)，两者都用 [scanDefinitions](../../app/ai/definitions.ts#L10)，文件后缀决定发现范围，导出对象的 name 决定查找键。

- **Agent** 提供 [prompt](../../../elpis-demo/app/prompts/project-assistant.prompt.ts)、`skills`、`tools` 和可选的 `agents`，没有 execute。
- **Skill** 是带 `inputSchema` 和 `execute` 的业务模块。[toToolSpec](../../app/ai/skill/skill.scanner.ts#L5) 只给模型名称、描述和参数结构。`project-query` 在 SkillScanner 内，`GET /api/ai/tool/list` 列的是 ToolRegistry，两份名单不同。
- **Tool** 有 builtin、mcp、agent 等来源。[ToolRegistry](../../app/ai/tool/tool.registry.ts#L12) 禁止与已有工具或技能重名。[service-invoke](../../app/ai/tool/builtin/service-invoke.tool.ts#L16) 还检查服务方法白名单。当前 E 默认只允许 `project.getList`。`project-query` 自己直接调用 `project.get`，两条调用路径各有边界。
- [ready](../../app/ai/index.ts#L60) 放在微任务里，在同步扩展都挂好后再读 logger、发现 MCP、检查声明。缺失普通技能或工具引用发警告。重复定义、委派环等会导致初始化失败。收到请求才真正解析存储和模型。`close()` 释放 MCP。

### 先看短循环，再对照实际执行的图

先花三分钟看 [native · orchestrator.ts](../../app/ai/runtime/orchestrator.ts#L13)，它用 for 循环表达「问模型 → 执行 → 加回执 → 再问」。再回 [index.ts:54–59](../../app/ai/index.ts#L54)，HTTP 使用 `orchestrator` 即 `LangGraphOrchestrator`，`nativeOrchestrator` 留作对照。两者继承同一个 [AgentLifecycle](../../app/ai/runtime/run-session.ts#L43)，公共部分集中在 `run`，循环差异放到 `iterate`。

```mermaid
flowchart TD
  A["run · 解析身份、会话，启动 Trace"] --> B{"命中输入规则？"}
  B -->|"是"| C["记录 guardrail · blocked"]
  B -->|"否"| D["系统提示 + 历史 + 当前输入 + 本轮可用工具"]
  D --> P{"plan"}
  P -->|"有 tool_calls"| E["execute · 按顺序逐个执行"]
  E --> O["observe · 生成配对的 tool 消息"]
  O --> P
  P -->|"无调用 / 已达轮次上限"| F["记录 final · ok 或 limited"]
  F --> M["根运行保存 Memory"]
  M --> T["finally · trace.finish"]
  C --> T
  T --> R["控制器回复 JSON 或 done"]
```

图上画的是正常返回的分支。异常和取消也会在已进入 try 的运行中执行 finally。LangGraph 实际只有 `plan / execute / observe` 三个业务节点，`final` 是 plan 写出的**事件类型**。`GET /api/ai/agent/graph` 返回 [编译图的节点和边](../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts#L24)。

### 八个断点跟完一次请求

| 次序 | 代码位置 | 停下时看什么 |
|---|---|---|
| 1 | [E · AgentChat.send](../../../elpis-demo/app/pages/widgets/agent-chat/agent-chat.vue#L163) → [X · controller.run](../../app/controller/ai.ts#L50) | 输入来自 draft，agent 来自菜单，首次 threadId 可省略，用户来自 ctx.state |
| 2 | [run-session.ts:62–100](../../app/ai/runtime/run-session.ts#L62) | `scope={userId,agent}`，`trace.start` 在 guard 前。`messages` 依次放 system、历史、user，`allowed` 是该助手声明且可解析的名称集合 |
| 3 | [LangGraphOrchestrator.iterate](../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts#L29) → [plan](../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts#L19) | 图实例复用，`configurable.deps` 随本次 invoke 注入，`iteration` 从 0 开始。先写 plan 步骤，再请求模型 |
| 4 | [LangChainPlanner.plan](../../app/ai/lc-lg-runtime/langchain/langchain-planner.ts#L36) | `agent.model ?? config.default`，只收 openai-compatible。`bindTools` 带声明，`stream` 打开流，[收集器](../../app/ai/lc-lg-runtime/langchain/collect-message.ts#L20)转发文本、整理 tool_calls，校验 id 和名称 |
| 5 | [execute](../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts#L33) → [Executor.execute](../../app/ai/runtime/executor.ts#L26) | `call.function.arguments` 仍是 JSON 字符串。先查 allowed、找定义，再解析、校验、执行。`project-query` 对应 kind=skill |
| 6 | [E · project-query.execute](../../../elpis-demo/app/skills/project-query.skill.ts#L25) → [X · ProjectService.get](../../app/service/project.ts#L13) | `ctx.app.service.project.get('jd')` 命中早晨读过的合并结果。只返回项目摘要和菜单 key/name |
| 7 | [observe](../../app/ai/lc-lg-runtime/langgraph/agent.graph.ts#L54) → 回到 plan | `tool_call_id` 必须与 assistant 提出的 id 一致。下一轮看到真实结果，才能回答「京东」 |
| 8 | [run-session.ts:107–117](../../app/ai/runtime/run-session.ts#L107) → [控制器](../../app/controller/ai.ts#L65) | 保存会话，等待 Trace 收尾，再发 done。页面修正最终正文、保存会话 ID、允许回放 |

第二次进 plan 时展开 `state.messages`。下方摘取学习脚本中的关键字段，参数在传输中是字符串。

```js
[
  { role: 'system', content: '你是项目助手…' },
  { role: 'user', content: '查询 jd 项目' },
  { role: 'assistant', content: null, tool_calls: [
    { id: 'call-0', type: 'function',
      function: { name: 'project-query', arguments: '{"projKey":"jd"}' } }
  ] },
  { role: 'tool', tool_call_id: 'call-0', content: '{"key":"jd","name":"京东", ...}' }
]
```

[agent.state.ts](../../app/ai/lc-lg-runtime/langgraph/agent.state.ts#L6) 的 `messages` 和 `steps` 用 concat reducer，节点每次只返回新增项。`pendingToolCalls` 和 `receipts` 等按新值更新。把完整历史再返回一遍会重复拼接。外层 `record` 同时维护返回给 HTTP 的 steps、Trace 副本和即时通知。模型看 messages，用户看步骤，两者用途不同。

### 三个反事实

- **让模型提出坏参数**　在实验页发 `错参`。HTTP 的 input 是合法字符串。执行器收到 `{projKey:123}`，工具校验失败，业务函数没被调用。`observe` 把 `{error:...}` 交回下一轮。此时 skill 和 observe 都是 error，模型仍能给出说明，最终 Trace 可为 completed。
- **把最大轮次设成 1**　首轮若请求工具，仍会执行、观察。第二次进入 plan 先检查上限，直接写 `final/limited`，没有第二次模型请求。配置默认 5，另有图递归保护 `maxIterations * 3 + 3`。见 [X · langgraph.test.js:53](../../test/ai/langgraph.test.js#L53)。
- **让工具变慢**　[默认 30 秒](../../app/ai/runtime/runtime.types.ts#L5) 到期时 [Executor](../../app/ai/runtime/executor.ts#L51) 合并超时与请求信号，用 Promise.race 停止等待。单工具超时产生失败回执，整次请求取消则向外抛。底层实现仍需主动响应 signal，已产生的外部副作用不会自动回滚。

<a id="stream"></a>

## 07　为什么回答之前就能看到步骤

前端用带 JSON、签名头和 Cookie 的 POST fetch 读取 SSE。分清两段独立的流，**模型 → 服务端**传供应商协议，**服务端 → 浏览器**传项目协议。Agent 接口即使选普通 JSON 返回，内部的 LangChainPlanner 仍通过 stream 读模型。

```mermaid
sequenceDiagram
  participant U as AgentChat
  participant C as Controller 和 SSE
  participant G as run 和图
  participant L as 模型
  participant S as 业务服务
  U->>C: POST agent、input、可选 threadId
  C->>G: openSse 后启动 run，传 signal 和 hooks
  G-->>C: step · plan 1
  C-->>U: 立即显示 plan 1
  G->>L: system、历史、当前问题、工具声明
  L-->>G: 请求 project-query
  G->>S: get jd
  S-->>G: 京东项目配置
  G-->>C: step · skill、observe、plan 2
  C-->>U: 每个 step 到达即写出
  G->>L: 加上 assistant 请求和 tool 回执
  L-->>G: 京东
  G-->>C: delta
  C-->>U: 追加文字
  G-->>C: step · final
  C-->>U: 展示 final
  G->>G: 保存会话和 Trace
  G-->>C: RunResult
  C-->>U: done · 完整结果
```

图中合并画出的 step 都是单独写出的帧。首次查询的学习样例为 **2 次 plan 调模型、1 次业务查询、5 个 step、1 个 delta、1 个 done**。真实模型可能直接回答，也可能在工具前先吐文字，delta 数目不固定。

- **服务端**　[openSse](../../app/ai/http/sse.ts#L15) 把 PassThrough 交给 `ctx.body`。[控制器](../../app/controller/ai.ts#L65) 用 `void ...then().catch().finally()` 启动任务并尽早归还 Koa 控制权。`send` 写 `event: ...`、`data: ...` 和空行，写缓冲区满时等待 drain。terminal 阻止重复终止事件。
- **客户端**　[readEvents](../../../elpis-demo/app/pages/common/ai-stream.js#L18) 先按 Content-Type 区分 JSON 与 SSE，用 TextDecoder 实例的 `decode(value, { stream: true })` 增量解码，防止汉字被拆坏。pending 保留跨 chunk 的半帧，空行分帧，多行 data 合并。缺少终止帧就断开会抛错。
- **渲染**　[AgentChat](../../../elpis-demo/app/pages/widgets/agent-chat/agent-chat.vue#L169) 每次发送创建 reactive turn，step 进时间线，delta 追加文本，done 用完整 output 覆盖并补齐根步骤。若把 done 再追加，正文会重复。`error` 置 failed。`final` 只代表某次决策结束，此后写文件仍可能失败。
- **停止**　按钮或组件卸载调用 `AbortController.abort()`。[responseSignal](../../app/ai/http/sse.ts#L6) 看响应 close 且未 writableFinished 才取消。信号沿 graph、planner、executor 传递。断开的客户端通常收不到终止帧，前端本地置 stopped。用 [E · agent.test.mjs](../../../elpis-demo/test/agent.test.mjs#L56) 看客户端断开与服务端写完 aborted 之间的时间差。

**预测**　同样点发送，未知 Agent 在开流前返回 JSON。已存在的 Agent 在 plan 时遇到模型错误，则可能先看到 step、再收到 SSE error。输入命中业务拦截时正常收到 guardrail 和 done。三条路径不能用同一个 `response.ok` 处理。逐字节、CRLF 和提前断开见 [stream.test.mjs](../../../elpis-demo/test/stream.test.mjs#L15)。

<a id="store"></a>

## 08　五个文件讲清校验和存储

读存储先问「下一次谁会读它」。图中的文件路径以 E 默认配置为例，学习脚本把根目录改到临时目录。`H` 表示 [partition](../../app/ai/store/internal/files.ts#L14) 对键数组序列化后生成的目录名。

```mermaid
flowchart TD
  R1["第一次查询 · run A"] -->|"done 带回 threadId"| T["浏览器 sessionStorage"]
  T -->|"携带同一 threadId"| R2
  T -->|"携带同一 threadId"| R3
  R1 --> TA["Trace A · 5 步"]
  R1 --> M["同一会话文件 · 用户 + Agent + threadId"]
  M -->|"读历史"| R2["追问 · run B"]
  R2 --> TB["Trace B · 2 步"]
  R2 -->|"追加一组问答"| M
  R3["同线程的拦截 · run C"] --> TC["Trace C · 1 步"]
  V["共享向量索引 · index.json"] -->|"仅调用 retrieve 时读取"| Q["工具回执"]
```

| 数据 | 粒度与文件 | 保存内容与下一位读者 |
|---|---|---|
| Trace | `data/trace/H(userId)/runId.json` | 每次运行一份。输入、步骤、输出、时间、状态，可能带 parentRunId。回放页按本人身份读取 |
| Memory | `data/memory/H(userId,agent)/threadId.json` | 最近若干条 user/assistant 文本。下次运行把历史放在 system 后面。前端刷新不会自动重绘旧气泡 |
| Vector | `data/vector/index.json` | 配置根下共用的文档片段与向量，检索返回片段和分数。当前文件实现没有按用户分区 |

### 五个断点，各自回答一个问题

1. [load-store-config.ts:9–22](../../app/ai/store/internal/load-store-config.ts#L9)　**换存储要改图吗？** `resolveStore<T>` 接收默认构造器。先看 `ai.store[kind].use`，有就相对 cwd 加载自定义类并传整份配置。否则必须有 `path`，传绝对路径给文件类。`driver` 在这里没有参加选择。工厂由 TraceService、Checkpoint、Retriever 各自惰性调用并缓存。
2. [files.ts:6–38](../../app/ai/store/internal/files.ts#L6)　**为什么要临时文件？** id 仅允许 1–64 位英数字、下划线、短横线。`readJson` 仅把 ENOENT 当缺失。`replaceJson` 建目录、独占创建随机临时文件、写完 rename 替换，失败清理。读者不易碰到半写 JSON。单实例的两个公开 runner 现在用会话队列串起整轮读写。跨进程仍需存储协调。分区名的哈希不会加密文件内容。
3. [file-trace.store.ts:10–19](../../app/ai/store/file-trace.store.ts#L10)　**为什么刚看到 step 时未必查得到回放？** [trace.service.ts](../../app/ai/trace/trace.service.ts#L25) 开始时用 Map 维护 active，步骤先在内存积累，finish 才调用 save。`load` 只查存储。跨用户和不存在统一返回 40403。控制器的 `done` 要等 finally 完成。
4. [file-memory.store.ts:24–57](../../app/ai/store/file-memory.store.ts#L24)　**为什么记忆没有工具参数？** [thread.ts](../../app/ai/memory/thread.ts#L12) 的 appendTurn 只添加本轮用户文本、最终回答。[Checkpoint](../../app/ai/memory/checkpoint.ts#L64) 在加载和保存时截断。`maxTurns=20` 实际是 20 条消息，通常约十问十答。奇数截断甚至可能从 assistant 开始。
5. [validate-input.ts:9–31](../../app/ai/skill/validate-input.ts#L9)　**HTTP 已验过，为何再验？** HTTP 只看 `{agent,input}`。模型生成的 `{projKey}` 是另一个输入边界。`validSchema` 注册时检查定义可否同步编译，`validateInput` 运行时验证实例。标记 2020-12 的 MCP 声明会复制、去掉版本标记并按当前 Ajv 支持的关键字严格编译，不能据此推断完整支持该版本。

### 三种 ID 和五种运行结果

`threadId` 串联问答，`runId` 标识一次执行，`tool_call_id` 关联同一轮中的模型请求与回执。前端另有 turn.id，只用于组件列表。`sessionStorage` 键是 `xeno-agent-thread:<agentName>`，只存会话指针。点新会话会删指针和页面 turns，旧文件仍在。

| 场景 | UI | Trace.status | 本轮根会话写入 |
|---|---|---|---|
| 普通完成，含工具报错后正常回答 | done | completed | 写入 |
| 轮次耗尽 | done | limited | 写入「达到最大轮次」 |
| 输入规则命中 | done | blocked | 不加载也不写入 |
| 生成期间用户停止 | stopped | aborted | 正常在保存前中断，不写入 |
| 模型抛错且未产生最终结果 | failed | error | 不写入 |

上表假设成功启动 Trace 且文件系统正常。若尚未启动 run 就被 HTTP 校验拦下，没有该次 Trace。若 Memory 已保存而 trace.finish 写入失败，客户端仍可能收到 error。两份文件之间没有事务。

**动手验证**　在 [lab.mjs](lab.mjs#L108) 第一条查询后设断点。比较第一次和追问的 runId、threadId。运行到 `saved.messages` 看四条消息，再看 `/api/ai/trace/:runId` 的返回。浏览器 [trace.vue](../../../elpis-demo/app/pages/dashboard/trace/trace.vue#L66) 用递增 version 避免慢请求覆盖新查询，这个模式也适用于普通搜索页。

<a id="advanced"></a>

## 09　把检索、MCP 和子助手放回同一张图

先记住工具被调用前的三个问题。注册表里有没有？当前 Agent 能不能用？参数和具体业务权限过不过？`GET /api/ai/agent/list` 展示声明，`tool/list` 展示已注册工具，`agent/graph` 展示控制流。它们都不能证明某次运行真的调用了工具。最后看步骤和 Trace。

### RAG 分为写索引与查索引

```mermaid
flowchart LR
  A["管理员 ingest"] --> B["md / txt"]
  B --> C["窗口切片"]
  C --> D["批量 embedding"]
  D --> I["索引 index.json"]
  Q["用户问题"] --> T["模型请求 retrieve"]
  T --> E["问题向量"]
  E --> R["逐条计算余弦，保留前 K 名"]
  I --> R
  R --> O["topK 片段 → observe"]
```

1. [路径检查](../../app/ai/rag/internal/load-rag-config.ts#L32) 用真实路径限制在 fixtures 根内。[Retriever](../../app/ai/rag/retriever.ts#L37) 递归读 md/txt。[WindowChunker](../../app/ai/rag/chunker.ts#L12) 按码点切，默认窗口 500，重叠 80，步长 420。若正文 950 个码点，起点为 0、420、840。
2. [EmbeddingGateway](../../app/ai/embedding/embedding.gateway.ts#L10) 默认每批 10 条，每批最多尝试两次，校验数量、维度和有限数值。全部准备好才整批 `replaceAll`，空语料保留旧索引。
3. [FileVectorStore](../../app/ai/store/file-vector.store.ts#L30) 首次按需加载，[准备文档向量长度](../../app/ai/store/internal/vector-index.ts#L83)。查询时仍逐条计算余弦相似度，只排序[入选的前 K 条](../../app/ai/store/internal/top-k.ts#L17)，默认 K 为 4。[retrieve 工具](../../app/ai/tool/builtin/retrieve.tool.ts#L10) 交回 `docId/text/score`。引用要求来自提示词，是否真的引用要额外断言。
4. [E · 测试向量](../../../elpis-demo/test/helpers/embedding.cjs#L3) 只表示几个词是否出现。输入 `XC-2048` 可以复现命中文档 [project-config-guide.md](../../../elpis-demo/data/fixtures/project-config-guide.md)。换 embedding 模型后要重建索引。本地实现适合读算法，小数据全量排序的成本随语料增长。

### MCP 把外部能力带进 ToolRegistry

[E · 默认配置](../../../elpis-demo/config/config.default.js#L13) 使用本地 filesystem 服务。[McpClient](../../app/ai/mcp/mcp.client.ts#L21) 负责 initialize → notifications/initialized → 分页 tools/list → tools/call，按 JSON-RPC id 配对。[transport](../../app/ai/mcp/internal/transport.ts#L16) 处理子进程 stdio、关闭和响应帧。[McpLoader](../../app/ai/mcp/mcp.loader.ts#L21) 把远端定义适配成工具，只合并文本结果。服务连接失败会记录并跳过，缺失的引用会告警，ready 完成也可能少工具。

比如服务公布很多文件工具，但项目助手只声明其中的 `list_directory`。学习脚本禁用 MCP，想读这一层优先跑 [X · mcp-client.test.js](../../test/ai/mcp-client.test.js)。E 的完整浏览器测试会另行启动本机 filesystem 服务。

### 委派相当于一次嵌套的 run

```mermaid
sequenceDiagram
  participant U as 根 SSE
  participant P as lab-supervisor
  participant C as project-assistant
  participant K as knowledge-assistant
  P-->>U: 根 plan
  P->>C: delegate_to_project-assistant
  C-->>U: 子步骤携带 runId、parentRunId、depth
  C-->>P: output 和 subRunId
  P-->>U: delegate 步骤关联子任务
  P->>K: delegate_to_knowledge-assistant
  K-->>U: 检索等子步骤
  K-->>P: output 和 subRunId
  P-->>U: delegate、两个 observe、下一轮 plan
  P-->>U: 根 delta、final、done
```

- [总管声明](../../../elpis-demo/app/agents/lab-supervisor.agent.ts#L4) 通过 `agents` 指定两个子助手。[supervisor.ts](../../app/ai/multi-agent/supervisor.ts#L4) 启动时 DFS 查找环和缺失节点。[图编排器](../../app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts#L18) 过滤普通 tools 中的委派能力，再按 agents 加回。
- [delegate.tool.ts](../../app/ai/multi-agent/delegate.tool.ts#L24) 运行时检查深度，根为 0，默认最大 2。子运行收到任务、用户、signal、新深度和父 runId，不继承父历史，不写根 Memory，有单独的 Trace。子状态需为 completed 才返回成功。
- 子步骤通过 onStep 转发，子正文没有接入根 onDelta。[TraceService 的 WeakMap](../../app/ai/trace/trace.service.ts#L10) 根据原 step 对象找所属 run。业务 [agent-timeline.js](../../../elpis-demo/app/pages/common/agent-timeline.js#L1) 先按子 runId 分组，父 delegate 完成时才拿到 subRunId，再把组放到父卡片下。`done.data.steps` 只有根步骤。
- 这个剧本中两个委派在同一轮被提出。`execute` 中的 `for ... of` 逐个 await，全部做完再进入 observe。可在 [E · delegate.test.mjs](../../../elpis-demo/test/delegate.test.mjs#L26) 找到根文本和父子关联的断言。

### 评测检查的是哪些行为

[Guardrail](../../app/ai/guardrail/guardrail.ts#L8) 先匹配忽略大小写的关键词，再测试正则，规则来自 E。它在模型决策前处理本次输入。[sanitize.ts](../../app/ai/sanitize.ts#L4) 按常见字段和文本模式清洗。`summary` 还会缩短较大的步骤载荷。原始模型增量直接进 onDelta，不能把最终输出的清洗推断为逐帧都已清洗。业务技能应主动缩小返回字段。

[E · scripts/eval.js](../../../elpis-demo/scripts/eval.js#L57) 加载[业务用例](../../../elpis-demo/app/eval/project-assistant.cases.ts)，从环境读测试账号，登录、重建索引、逐条调用 HTTP，跨轮复用 threadId。[X · assertions.ts](../../app/ai/eval/assertions.ts#L3) 检查成功步骤、非空输出、关键词和拦截。[E · 回归页](../../../elpis-demo/app/pages/dashboard/eval/eval.vue#L53) 读取上次报告，可点 runId 回放。`stepsContain` 只看成功的 skill/tool/delegate 名称，无法证明步骤顺序或回答事实正确。`npm run eval` 会对配置的服务真正发请求并重建索引，学习时用隔离测试。

<a id="production"></a>

## 10　菜单正常、正文空白时如何排障

本次在临时业务副本上用同一份依赖做了对照。开发服务下浏览器测试通过。用默认生产配置构建后，商品表能打开，Agent 页菜单正常却找不到输入框。只看 `build done` 会漏掉这个问题。

| 观察顺序 | 实际证据 | 排除了什么 |
|---|---|---|
| 资源 | 入口、懒加载 agent chunk、`/api/project` 都是 200，菜单出现 | 入口缺失、项目配置请求失败 |
| 路由 | `router.currentRoute.value.matched` 有 Agent 组件，正文只剩注释节点 | 路由表没注册 |
| 组件 | 临时加 `app.config.errorHandler` 后，[agent.vue](../../../elpis-demo/app/pages/dashboard/agent/agent.vue#L27) 的 watch 和 computed 读不到 `route.query`，`useRoute()` 得到 undefined | 尚未发送问题，模型与 SSE 未参与 |
| 模块 | 临时打印 Rollup 模块 ID，X 和 E 的 node_modules 各带一份 `vue-router.mjs` | 框架装 Router 和业务调用 useRoute 来源不同，注入键不共享 |
| 对照 | 仅在临时构建把 [resolve.dedupe](../../app/vite/config/vite.base.ts#L51) 扩成 `['vue','element-plus','vue-router']`，只剩一个路由模块，同一 Chrome 测试通过 | 在当前目录和依赖布局下验证了修复方向 |

这次只做隔离对照，仓库原配置未更改。若换机器遇到类似问题，先从两边分别用 `require.resolve('vue-router')` 查物理路径，再检查最终 bundle 的模块 ID。相同版本也可能有两份实例。

<a id="practice"></a>

## 11　最后一小时，亲手加一个能力

**需求**　项目助手能回答「jd 有多少个一级菜单？」。数字必须来自合并后的项目配置。先自己做 20 分钟，再看下面参考实现。建议在 E 的练习副本中操作，随附脚本不会替你更改业务文件。

### 第一步　只返回需要的数据

在 E 新建 `app/skills/project-menu-count.skill.ts`。`input` 在契约里是 unknown，边界处先由框架检查 Schema，再在实现里收窄。业务标识与登录身份分开。

```ts
import type { SkillDefinition } from 'xeno';

type Project = { key: string; menu?: unknown[] };
type ProjectService = { get(key: string): Project | undefined };

const skill: SkillDefinition = {
  name: 'project-menu-count',
  description: '按 projKey 统计合并后项目的一级菜单数量，不含子菜单',
  inputSchema: {
    type: 'object', additionalProperties: false, required: ['projKey'],
    properties: { projKey: { type: 'string', minLength: 1 } }
  },
  async execute(input, ctx) {
    const { projKey } = input as { projKey: string };
    const service = ctx.app.service.project as ProjectService;
    const project = service.get(projKey);
    if (!project || project.key !== projKey) {
      throw Object.assign(new Error(), { publicMessage: '项目不存在' });
    }
    return { projKey, count: project.menu?.length ?? 0 };
  }
};
export default skill;
```

### 第二步　先测函数，再测 Agent 真能调用它

在 [E · project-assistant.agent.ts](../../../elpis-demo/app/agents/project-assistant.agent.ts#L7) 的 skills **追加** `'project-menu-count'`。在 [prompt](../../../elpis-demo/app/prompts/project-assistant.prompt.ts) 补一句「统计一级菜单数量时用 project-menu-count」。重新启动后，按下方内容创建 E 的 `test/menu-count.test.mjs`。

```js
import assert from 'node:assert/strict';
import test from 'node:test';
import { application } from './helpers/application.mjs';

test('jd 继承三项，自己新增一项', async t => {
  const { login, fixture } = await application(t);
  const admin = await login('operator');
  const reader = await login('reader');
  const name = 'project-menu-count';
  const path = '/api/ai/skill/' + name + '/invoke';
  const query = { projKey: 'jd' };
  assert.equal((await (await reader(path, query)).json()).code, 40301);
  assert.equal((await (await admin(path, {})).json()).code, 442);
  assert.deepEqual((await (await admin(path, query)).json()).data, { ...query, count: 4 });

  fixture.stream = async function* (messages) {
    const last = messages.at(-1);
    if (last.role === 'tool') yield { delta: String(JSON.parse(last.content).count) };
    else yield { toolCalls: [{ index: 0, id: 'count',
      function: { name, arguments: JSON.stringify(query) } }] };
  };
  const reply = await reader('/api/ai/agent/run', {
    agent: 'project-assistant', input: 'jd 有多少个一级菜单？'
  });
  const { data } = await reply.json();
  assert.equal(data.output, '4');
  assert.ok(data.steps.some(s => s.type === 'skill' && s.name === name && s.status === 'ok'));
});
```

```sh
# 在 elpis-demo 练习副本
npm run typecheck
_ENV=local node --test test/menu-count.test.mjs
```

**反向验证**　临时从 Agent 的 skills 移除新名字。管理员直调仍应成功，Agent 路径的成功步骤断言会失败。恢复后再跑。上面的模型剧本固定选择该工具，验证的是调用链与授权。要验证真实模型能否选中，还要在 E 的 eval 用例中新增 `stepsContain: ['project-menu-count']` 并检查输出，不能用剧本代替选择能力的评估。

<a id="lookup"></a>

## 12　复盘和快速定位

| 想改什么或哪里不对 | 第一处落点 | 交叉验证 |
|---|---|---|
| 加独立页面和入口 | [E · entry.project-list.js](../../../elpis-demo/app/pages/project-list/entry.project-list.js)、[X · scanEntries](../../app/vite/config/vite.base.ts#L23) | 检查 `entry.xxx.tpl` 和 `/view/xxx` |
| 加已有 dashboard 的业务页 | [E · router.js](../../../elpis-demo/app/pages/dashboard/router.js)、[lab 菜单](../../../elpis-demo/model/agent/project/lab.js) | `customConfig.path` 与 route 是否匹配，`key` 是否唯一 |
| 搜索字段、动态表单 | [useSchema](../../app/pages/dashboard/complex-view/schema-view/hook/schema.js#L69)、[搜索控件表](../../app/pages/widgets/schema-search-bar/search-item-config.js) | 对照字段 Option、控件 comType 与请求 query |
| 加 API | [E · router](../../../elpis-demo/app/router/business.js)、[router-schema](../../../elpis-demo/app/router-schema/business.js)、[controller](../../../elpis-demo/app/controller/business.js)、[service](../../../elpis-demo/app/service/user.js) | 确认签名、登录、项目头、GET query 与 POST body |
| 工具没有出现 | [定义扫描](../../app/ai/definitions.ts#L10)、[引用检查](../../app/ai/agent/agent.scanner.ts#L23)、[声明](../../app/ai/runtime/run-session.ts#L52) | 对比 agent/list、tool/list、Planner 的 tools 和实际 step |
| 聊天可以，Agent 失败 | [模型解析](../../app/ai/llm/internal/load-llm-config.ts#L25)、[LangChainPlanner](../../app/ai/lc-lg-runtime/langchain/langchain-planner.ts#L36) | 查 alias、use、兼容协议、trace/memory 路径 |
| 回答重复或流中断 | [SSE 写入](../../app/ai/http/sse.ts#L24)、[解析](../../../elpis-demo/app/pages/common/ai-stream.js#L18)、[渲染](../../../elpis-demo/app/pages/widgets/agent-chat/agent-chat.vue#L182) | 将 SSE 的 delta 和 done 与 turn.text 逐项比较 |
| 续问失忆、回放丢失 | [前端会话键](../../../elpis-demo/app/pages/widgets/agent-chat/agent-chat.vue#L82)、[Checkpoint](../../app/ai/memory/checkpoint.ts#L64)、[TraceService](../../app/ai/trace/trace.service.ts#L37) | 分别核对 userId、agent、threadId 与 runId |
| 自定义存储 | [存储接口](../../types/ai.d.ts#L279)、[resolveStore](../../app/ai/store/internal/load-store-config.ts#L9) | 指定业务相对路径 use，确保自定义类也落实分区和并发语义 |

### 测试按问题选

```sh
# xeno
npm test -- --grep '配置合并|测试 project 相关接口'
npm test -- --grep '对话 HTTP 与 SSE|LangGraph 编排|会话'
npm run typecheck && npm run lint && npm test

# elpis-demo
npm run typecheck && npm run test:ai
_ENV=local node --test test/agent.test.mjs test/stream.test.mjs test/delegate.test.mjs
# 已启动本项目 Vite 9002，且本机有 Chrome 和可用的 filesystem MCP 时
npm run test:browser
```

### 闭卷自测

先关掉代码画出「浏览器 → Koa → 图 → 业务服务 → SSE → UI」，再画出每次运行和跨次会话的两条存储线。每题能给出依据和一个可观察的变量才算答出。

<details>
<summary>1　进入项目助手，为什么只有框架里一个 dashboard 入口？</summary>

Koa 先按 page 找 tpl。dashboard 入口通过业务别名插入路由，Vue Router 匹配 agent。menuStore 再根据 query.key 找到 agentConfig。检查 `routes` 和 `item.value`。

</details>

<details>
<summary>2　页面收到 442 和技能步骤报参数错，应该分别改哪里？</summary>

前者先核对 HTTP body 与 router-schema，后者检查模型产生的 arguments 和 Skill.inputSchema。请求可能完全合法，模型却传错类型。看 `call.function.arguments`。

</details>

<details>
<summary>3　为什么看见工具声明也不能断定它被模型调用了？</summary>

注册、向特定 Agent 暴露、模型选择、执行器放行、执行成功是不同阶段。查 `allowed`、`tool_calls`、`step.status`。工具被请求也不等于调用成功。

</details>

<details>
<summary>4　为什么只看 done 不能判定业务成功？</summary>

blocked、limited 和正常完成都可能走 done。工具失败后也可继续回答。结合最后的步骤、指定工具的状态与 Trace.status 判断。

</details>

<details>
<summary>5　刷新后气泡消失，追问却还能答。两个标签页同时发问会怎样？</summary>

turns 是组件内存，sessionStorage 只存 id。服务端从用户、助手和会话组合键读历史。若两次请求使用相同组合键，可能从同一旧版本开始，最后写入者覆盖前者。要处理这种冲突可按会话串行或在自定义存储中做版本检查。

</details>

<details>
<summary>6　总管为什么能展示两个子任务，根 Trace 却没有复制两份详细步骤？</summary>

直播中通过 meta.runId 分组并按 meta.subRunId 归位。持久化时子运行各自写 Trace，父记录保存委派关系。分别核对 child.parentRunId 和 parent 的 delegate 步骤。

</details>

还想深入某一层时，回到 [X · 逐文件地图](../../app/ai/README.md)、[原始设计与任务板](../README.md)、[验收记录](../part3-agent/walkthrough.md)、[E · 流式组件](../../../elpis-demo/docs/T6.md) 和 [Trace 页面](../../../elpis-demo/docs/T7.md)。
