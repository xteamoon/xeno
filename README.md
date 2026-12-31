# Xeno

基于 TypeScript、Koa 和 Vue 的全栈应用框架，内置 AI Agent 运行时。推荐使用 Node.js 24。

从 `1.0.1` 起，Xeno 的原创部分采用 [MITNC-1.0 许可](LICENSE)。

## 在业务项目中安装

新项目直接安装并使用完整包名。

```bash
npm install @xteamoon/xeno
```

```js
const { serverStart } = require('@xteamoon/xeno');
serverStart({ name: 'my-app' });
```

已有项目和下文示例使用 `require('xeno')`，可通过 npm 别名安装，保留原有代码。

```bash
npm install xeno@npm:@xteamoon/xeno@^1.2.0
```

请勿直接安装未带作用域的 `xeno`，该名称属于其他项目。

### 从 1.1.x 更新

- 使用 Node 22.18+ 或 Node 24。业务项目自行声明使用的工具和库，例如 `nodemon`、`jsonwebtoken`、`generate-password`、`moment` 和 `echarts`。检查业务清单可避免本地安装恰好有这些包，部署时却找不到。
- 更新后重新执行业务项目的 `npm run build:prod`，将新模板与配套的带哈希资源一起部署。生产构建按入口共享依赖，旧部署脚本若指定了 `vendor` 或 `common` 文件名，改用本次生成的模板。页头复用 Koa 现有的 `/static/logo.png`。
- Element Plus 继续使用原来的 2.x 范围和全局注册方式。框架源码锁文件与业务锁文件分别决定各自的安装版本。业务项目升级时保留其锁文件。

## 源码仓库中的学习资料

专学 AI 和 Agent，先读[一天吃透 Xeno 的 AI 与 Agent](sdd/one-day/agent.md)。在同级安装了 `elpis-demo` 的工作区，用 Node 24 运行 `node sdd/one-day/agent-lab.mjs jd`，逐轮看模型请求、工具回执、SSE 和持久化结果。

前端工程师可以从[一天读懂 Xeno](sdd/one-day/README.md)开始，在同一个项目上跟踪商品页和 Agent 请求。已安装同级 `elpis-demo` 时，在本仓库运行 `node sdd/one-day/lab.mjs` 即可离线练习。

学习 Agent Runtime 可从 [九项实操与验收](sdd/part3-agent/walkthrough.md)、[逐文件源码地图](app/ai/README.md) 和 [配置与端点](#agent-runtime) 开始。

继续学[可靠会话](sdd/part4-threads/walkthrough.md)。用 Node 24 运行 `node sdd/part4-threads/lab.mjs`，观察应用重启后恢复、续问、拒绝过时删除和单独保留 Trace 的全过程。

学习[框架性能与架构](sdd/part5-performance/walkthrough.md)，先跑 `node sdd/part5-performance/check.mjs` 检查校验、续问、分页和流式输出的工作量，再加 `--compare` 从 Git 导出两版做同机对照。整个实验不请求外部模型。

学习[知识库精确检索](sdd/part6-retrieval/walkthrough.md)，运行 `node sdd/part6-retrieval/check.mjs`。逐项对照完整排序，观察文件共享读取、向量长度预计算和只保留前 K 名的效果。加 `--compare` 可以分别测量写入和查询。

学习[人工介入与上下文分块](sdd/part7-hitl/learn.md)，从同一线程里的两次提问开始，区分会话、运行和单次授权。见[复现与验收记录](sdd/part7-hitl/walkthrough.md)。

学习[依赖治理与页面体积](sdd/part8-deps-bundle/learn.md)，追踪一次登录页为什么下载了编辑器。用[对照实验](sdd/part8-deps-bundle/walkthrough.md)分别核实生产依赖、完整构建与实际页面请求。

## 安装与依赖

### 克隆后在本仓库安装

从 Git 拉取代码后，在 **xeno 仓库根目录** 安装依赖（`node_modules` 不会提交，需本地自行安装）：

```bash
git clone git@github.com:xteamoon/xeno.git
cd xeno
npm install
```

### 本地联调（npm link）

直接引用 `@xteamoon/xeno` 的项目可使用 **npm link**。保留 `xeno` 别名的项目可在依赖中使用 `"xeno": "file:../xeno"`。

**1. 在 xeno 仓库根目录**（需已 `npm install`）：

```bash
cd /path/to/xeno
npm install
npm link
```

会在全局注册包名 `@xteamoon/xeno`，指向当前目录。

**2. 在业务项目根目录**：

```bash
cd /path/to/your-business-app
npm link @xteamoon/xeno
```

之后业务项目 `require('@xteamoon/xeno')` 会解析到本地 xeno 目录；修改 xeno 后重启业务进程即可验证（前端构建若带缓存，必要时清缓存或重新构建）。

**取消 link，恢复 registry / lockfile 里的正式依赖：**

```bash
# 业务项目
cd /path/to/your-business-app
npm unlink @xteamoon/xeno
npm install

# xeno 仓库（可选，取消全局 link）
cd /path/to/xeno
npm unlink
```

> 注意：link 期间业务项目的 `node_modules/@xteamoon/xeno` 是指向本地的符号链接；提交代码时不要误把 link 状态当成已发布版本。

---

## 常用命令

在 xeno 仓库根目录：

| 命令 | 说明 |
|------|------|
| `npm install` | 安装依赖 |
| `npm link` | 将 `@xteamoon/xeno` 注册到全局，供其他项目 `npm link @xteamoon/xeno` |
| `npm run lint` | ESLint 9 检查 js / vue / ts（提交前 ghooks 也会跑） |
| `npm run typecheck` | TypeScript 类型检查（strict，提交前 ghooks 也会跑） |
| `npm test` | 运行 Mocha 测试（`_ENV=local`，随机端口） |
| `npm run build` | 编译到 `dist/`（`npm pack` / `npm publish` 前由 `prepack` 自动执行） |
| `npm run verify:pack` | 打包冒烟：tgz 装进临时空项目，验证 require、serverStart、frontendBuild(production) |

---

## 本地配置与忽略项

`.gitignore` 中常见忽略：

- `node_modules` — 依赖目录，用 `npm install` 生成
- `config.local.js` — 本地私有配置，可复制 `config/config.default.js` 思路自行添加
- `app/public/dist` — 前端构建产物
- `dist` — 发布编译产物（`npm run build` 生成，随 npm 包发布，不进 Git）
- `logs` — 非 local 环境的日志落盘目录

---

## TypeScript 开发说明

框架代码直接以 `.ts` 运行（Node ≥ 22.18 / 24 原生类型剥离），开发期没有编译步骤。约定（详见 `sdd/part2-ts/plan.md`）：

- **只写可擦除语法**：不能用 `enum`、`namespace`、装饰器、构造函数参数属性（`npm run typecheck` 会拦）
- **相对 import 必须带 `.ts` 扩展名**：`import env from './utils/env.ts'`
- **相对路径的动态 import** 不会被编译改写，必须用 `CODE_EXT` 拼扩展名：
  ```ts
  import { CODE_EXT } from '../../xeno-core/utils/code-ext.ts';
  const mod = await import(`./config/vite.base${CODE_EXT}`) as typeof import('./config/vite.base.ts');
  ```
- **路径规则**：代码目录用 `import.meta.dirname` 相对；非代码资源（`app/pages`、`app/view`、`app/public`、`app/vite/libs/blank.js`）用 `PKG_ROOT`（`xeno-core/utils/pkg-root.ts`），否则 `dist/` 下路径会指错
- **加载业务文件**用 `xeno-core/utils/load-module.ts`：同时支持 `.js` / `.ts`、CommonJS / ESM

### 发布与两种消费方式

| 方式 | 运行的代码 |
|------|------|
| 源码 / `file:../xeno` / `npm link` | 直接跑 `.ts` |
| npm 安装（在 `node_modules` 里） | Node 不剥离 `node_modules` 里的 `.ts`，`index.cjs` 自动改用 `dist/` |

发布前跑 `npm run verify:pack`；`prepack` 会自动编译 `dist/`。

### 业务项目用 TypeScript 写新文件

业务项目可以在 `app/controller`、`app/service`、`app/router` 等目录直接放 `.ts`，和现有 `.js` 混放，loader 会一起加载（同名 `.js` 与 `.ts` 并存会报错）。不需要改业务的 `package.json`。

- 写成 ESM：`export default (app) => ...` 工厂，约定与 `.js` 相同
- **不要用顶层 `await`**：loader 用 `require()` 加载，含顶层 await 的模块会报 `ERR_REQUIRE_ASYNC_MODULE`
- 引用 xeno：`import xeno from 'xeno'`，或 `createRequire(import.meta.url)('xeno')`

---

### model配置 
```javascript
{
  mode: 'dashboard', // 模版类型，不同模版类型对应不一样的模版数据结构
  name: '', // 名称
  desc: '', // 描述
  icon: '', // icon
  homePage: ‘’, // 首页(项目配置)
  // 头部菜单
  menu: [{
    key: '', // 菜单唯一描述，
    name: '', // 菜单名称
    menuType: '', // 枚举值：group / module

    // 当 menuType == group 时，可填
    subMenu: [{
      // 可递归 menuItem
    }, ...],

    // 当 menuType == module 时，可填
    moduleType: '', // 枚举值：sider/iframe/custom/schema

    // 当 moduleType == sider 时
    siderConfig: {
      menu: [{
        // 可递归 menuItem(除 moduleType === sider)
      }, ...]
    },

    // 当 moduleType == iframe 时
    iframeConfig: {
      path: '', // iframe 路径
    },

    // 当 moduleType == custom 时
    customConfig: {
      path: '', // 自定义路由路径
    },

    // 当 moduleType == schema 时
    schemaConfig: {
      api: '', // 数据源API（遵循 RESTFUL 规范）
      schema: { // 板块数据结构
        type: 'object',
        properties: {
          key: {
            ...schema, // 标准 schema 配置
            type: '', // 字段类型
            label: '', // 字段的中文名
            // 字段在 table 中的相关配置
            tableOption: {
              ...elTableColumnConfig, // 标准 el-table-column 配置
              toFixed: 0, // 保留小数点后几位
              visible: true, // 默认为 true（false 时，表示不在表单中显示）
            },
            // 字段在 search-bar 中的相关配置
            searchOption: {
              ...eleComponentConfig, // 标准 el-component-column 配置
              comType: '', // 配置组件类型 input/select/.....
              default: '', // 默认值

              // comType === 'select'
              enumList: [], // 下拉框可选项

              // comType === 'dynamicSelect'
              api: ''
            },
            // 字段在不同动态 component 中的相关配置，前缀对应 componentComfig 中的键值
            // 如：componentConfig.createForm，这里对应 createFormOption
            // 字段在 createForm 中相关配置
            createFormOption: {
              ...eleComponentConfig, // 标准 el-component 配置
              comType: '', // 控件类型 input/selct/input-number
              visible: true, // 是否展示 (true/false)，默认为 true
              disabled: false, // 是否禁用 (true/false)，默认为 false
              default: '', // 默认值

              // comType === 'select' 时生效
              enumList: [] // 枚举列表
            },
            // 字段在 editForm 表单中的相关配置
            editFormOption: {
              ...eleComponentConfig, // 标准 el-component 配置
              comType: '', // 控件类型 input/selct/input-number
              visible: true, // 是否展示 (true/false)，默认为 true
              disabled: false, // 是否禁用 (true/false)，默认为 false
              default: '', // 默认值

              // comType === 'select' 时生效
              enumList: [] // 枚举列表
            },
            detailPanelOption: {
              ...eleComponentConfig // 标准 el-component 配置
            }
          },
          ...
        },
        required: [], // 标记哪些字段是必填项
      },
      // table 相关配置
      tableConfig: {
        headerButtons: [{
          label: '', // 按钮中文名
          eventKey: '', // 按钮事件名
          // 按钮事件具体配置
          eventOption: {
            // 当 eventKey === 'showComponent'
            comName: '' // 组件名称
          }, 
          ...elButtonConfig // 标准 el-button 配置
        }, ...],
        rowButtons: [{
          label: '', // 按钮中文名
          eventKey: '', // 按钮事件名
          eventOption: {
            // 当 eventKey === 'showComponent'
            comName: '' // 组件名称

            // 当 eventKey === 'remove'
            params: {
              // paramKey = 参数的键值
              // rowValueKey = 参数值, 格式为 schema::tableKey，到 table 中找相应的字段
              paramKey: rowValueKey
            }
          }, // 按钮事件具体配置
          ...elButtonConfig // 标准 el-button 配置
        }, ...]
      }, 
      // search-bar 相关配置
      searchConfig: {},
      // 动态组件 相关配置
      componentConfig: {
        // create-form 表单相关配置
        createForm: {
          title: '', // 表单标题
          saveBtnText: '', // 保存按钮文案
        },
        // edit-form 表单相关配置
        editForm: {
          mainKey: '', // 表单主键，用于唯一标识要修改的数据对象
          title: '', // 表单标题
          saveBtnText: '', // 保存按钮文案
        },
        // detail-panel 相关配置
        detailPanel: {
          mainKey: '', // 表单主键，用于唯一标识要修改的数据对象
          title: '', // 表单标题
        }
        // ...支持用户动态扩展
      }
    }
  }, ...]
}
```


### 服务端启动
``` javascript
const {
  serverStart
} = require('xeno');  

// 启动 xeno 服务
const app = serverStart({});
```


### 自定义服务端
- router-schema
- router
- controller
- service
- extend
- config


### 前端构建（Vite）
```javascript
const { frontendBuild } = require('xeno');

// 编译构建前端工程：local → Vite dev server；production → vite build
frontendBuild(process.env._ENV);
```

构建器在 xeno 内部（`app/vite/`），业务项目**不装 vite、不写 vite 配置**，只调用 `frontendBuild`。

#### 本地开发：双终端

在**业务项目根目录**开两个终端（使用上文的 npm 别名安装，或在 `package.json` 里写 `"xeno": "file:../xeno"`）：

| 终端 | 命令（示例） | 作用 |
|------|------|------|
| 1 | `npm run build:dev`（`_ENV=local node build.js`） | 启动 Vite dev server **:9002**，出脚本 + HMR；启动时把 `app/public/dist/*.tpl` 写成指向 9002 的 dev 版 |
| 2 | `npm run dev`（`_ENV=local PORT=8090 nodemon ./server.js`） | 启动 Koa **:8090**，渲染 `.tpl` 页面 |

浏览器访问 8090，例如 `http://127.0.0.1:8090/view/project-list`。dashboard 需带子路由和项目参数，如 `/view/dashboard/schema?proj_key=jd&key=product`。

- 9002 被占用会直接报错退出（`strictPort`），不会换端口，避免 tpl 与实际端口不一致
- 跑过 `build:prod` 后 tpl 会变成生产版，回到开发前重启一次 `build:dev`

#### 生产构建

```bash
npm run build:prod   # _ENV=production node build.js
```

产物在业务项目 `app/public/dist/prod/{js,css,assets}/`，tpl 写到 `app/public/dist/{entryName}.tpl`，资源路径前缀 `/dist/prod/`（Koa static 直接服务 `app/public`）。

#### 与 webpack（1.0）对照

| 项 | webpack 1.0 | Vite（Part1） |
|------|------|------|
| 多入口 | glob 扫 `entry.*.js` → `entry` | 同样扫框架 + 业务两棵树 → `build.rollupOptions.input` |
| alias | `$xeno*` / `$business*`，缺失 fallback `libs/blank.js` | key 一字不差；fallback `app/vite/libs/blank.js`；新增 `dedupe: ['vue', 'element-plus']` |
| tpl | HtmlWebpackPlugin 注入 bundle | 自研 `xeno-tpl-plugin`：dev 写 9002 绝对 URL（`@vite/client` + 入口），prod 写 `/dist/prod/` 产物 |
| dev 双进程 | Express :9002 + dev/hot middleware | `vite.createServer` :9002，原生 ESM + HMR |
| 生产产物 | `js/[name]_[chunkhash].bundle.js`、`css/` | `js/[name]-[hash].js`、`css/`，Rollup 按入口依赖图自动拆分，模板依次引入静态依赖的样式 |
| CommonJS | 可混用 `require` / `module.exports` | 框架页面改为 `import`；业务扩展文件的 `module.exports = X` 由 `xeno-cjs-plugin` 转为 `export default` |
| 全局注入 | ProvidePlugin（`Vue` / `axios` / `_`） | 无，需显式 `import` |
| `frontendBuild` API | `frontendBuild(env)` | 不变 |

#### Part1 完成 checklist

- [ ] 9002：`curl http://127.0.0.1:9002/@vite/client` 返回 200，改 `.vue` 终端出现 `hmr update`
- [ ] 8090：dashboard 登录后增删改查全链路正常，控制台无报错
- [ ] `npm run build:prod` 成功，tpl 引用的文件都存在
- [ ] 业务项目 `build.js` 与业务页 `import` 路径零改
- [x] `app/webpack/` 与 webpack 依赖已删除


### 自定义页面扩展
* 在 `app/pages/` 目录下写入口 entry.xxx.js

### dashboard / custom-view 自定义页面扩展
* 在 `app/pages/dashboard/xxxx` 下写页面

### dashboard / shcema-view / components 动态组件扩展
1. 在 `app/pages/dashboard/complex-view/schema-view/components` 下写组件
2. 配置到 `app/pages/dashboard/complex-view/schema-view/components/component-config.js`

### schema-form 控件扩展
1. 在 `app/widgets/schema-form/complex-view` 下写控件
2. 配置到 `app/widgets/schema-form/form-item-config.js`

### schema-search-bar 控件扩展
1. 在 `app/widgets/schema-search-bar/complex-view` 下写控件
2. 配置到 `app/widgets/schema-search-bar/search-item-config.js`

## Agent Runtime

业务工程用 [elpis-demo](../elpis-demo/README.md)，独立原理练习见 [agent-demo](../agent-demo/README.md)。新读者从 [前端到模型的一次请求](sdd/part3-agent/lessons/T2.md) 开始，再读 [逐文件地图](app/ai/README.md)、[实操与验收记录](sdd/part3-agent/walkthrough.md) 和 [任务板](sdd/part3-agent/tasks.md)。

```mermaid
flowchart TD
  UI[业务 Vue 页面] --> API[Koa 校验和登录]
  API --> Controller[AI Controller]
  Controller --> Chat[普通聊天网关]
  Controller --> Run[输入规则、会话、Trace]
  Run --> Graph[LangGraph 编排]
  Graph --> Plan[LangChain 决策]
  Graph --> Exec[统一执行器]
  Exec --> Skill[业务技能]
  Exec --> Tools[服务调用、MCP、检索]
  Exec --> Child[子任务]
  Child --> Run
  Run --> Store[业务配置的存储]
  Tools --> Store
```

框架通过 extend 自动挂载 app.ai。调用方等待 ready，停止时用 close 释放本地资源。不使用 AI 的项目无需添加配置。开发使用 Node 24 和同级源码链接，正式安装经 [入口桥](index.cjs) 加载 dist。类型入口见 [public.d.ts](types/public.d.ts)。

### 配置速查

在业务 [默认配置](../elpis-demo/config/config.default.js) 的 ai 下设置。个人配置参考 [本地模板](../elpis-demo/config/config.local.example.js)，只在本机填密钥。普通对象递归合并，数组与正则整体替换。使用 use 时填相对于业务根的路径，模块默认导出构造函数。

| ai 下的键 | 设置内容 | 缺省行为或边界 |
| --- | --- | --- |
| access.operators | 管理账号 ID 字符串数组 | 由业务登录中间件确认，默认无人有管理权限 |
| llm | default 与 models，兼容模型填写 provider、baseURL、model、apiKey | 普通聊天可用 use，图版仅支持兼容模型 |
| tool.serviceInvoke.allow | 允许的 service.method | 空名单拒绝全部 |
| store.trace | path 或 use | 每次运行一份，按用户分区 |
| store.memory | path 或 use、maxTurns | 按用户与助手分区，默认 20 条消息 |
| hitl | requireApproval、askUser、ttlMs | 默认关闭。工具名精确匹配，等待时间默认 15 分钟 |
| store.interaction | path 或 use | 开启审批或询问时必填，保存私有执行位置，和公开 Trace 分开 |
| store.vector | path 或 use、fixturesPath | 灌库只能访问配置的语料根 |
| mcp | enabled 和 servers | 缺省不连接，单服选择 command 或 url |
| embedding | default、models、batchSize | 默认每批 10 条，未配不注册检索工具 |
| rag | chunk.size、chunk.overlap、topK、tool、chunker.use | 默认 500、80、4，配置修改后按需重建索引 |
| runtime | maxIterations、maxDelegateDepth | 默认 5 轮、2 层，根深度 0 |
| runtime | maxPendingPerThread、threadQueueTimeoutMs | 同一应用每个会话默认最多 8 人等候、等候 30000 毫秒。人数设为 0 时忙碌即拒绝 |
| guardrail | blockedKeywords、blockedPatterns | 规则来自业务侧 |
| eval | casesGlob、reportPath、apiBase | 业务命令与报告使用 |

### HTTP 合同

全部端点校验签名和登录。普通成功体为 `{ success, data, metadata }`，失败体为 `{ success: false, code, message }`。流式请求使用 POST 和 fetch，开流前错误仍返回 JSON。每次运行只产生一个 done 或 error，客户端断开时停止发送。

| 路径 | 方法 | 输入和输出 |
| --- | --- | --- |
| /api/ai/chat | POST | message → output、model |
| /api/ai/chat/stream | POST | message → delta、done |
| /api/ai/skill/:name/invoke | POST | 管理员直接调试，body 为技能输入 |
| /api/ai/tool/list | GET | 工具名、说明、Schema 和来源 |
| /api/ai/agent/list | GET | Agent 声明与提示词摘要 |
| /api/ai/agent/run | POST | agent、input、可选 threadId 和 resume → runId、output、steps、threadId。resume 为 true 时只续问已有 ID |
| /api/ai/agent/run/stream | POST | 同上，step、delta 和终帧。可选 `blocks: true` 订阅 block 事件 |
| /api/ai/agent/pending | POST | agent、threadId → 当前待办的公开运行记录或 null |
| /api/ai/agent/respond | POST | agent、threadId、requestId、action → 恢复原运行。仅 answer 动作附带 answer 字段 |
| /api/ai/agent/respond/stream | POST | 同上，可选 `blocks: true`，响应可能再次等待人工决定 |
| /api/ai/agent/graph | GET | 实际图的节点与边 |
| /api/ai/thread/list | POST | agent、可选 limit 和 before → items、可选 next、canDelete。每页默认 10，最多 20 |
| /api/ai/thread/get | POST | agent、threadId → 当前消息窗口、更新时间与 revision |
| /api/ai/thread/delete | POST | agent、threadId、revision → threadId、deleted。仅删除本人当前助手的记忆，保留 Trace |
| /api/ai/trace/:runId | GET | 只读本人记录，找不到或无权查看均返回 40403 |
| /api/ai/rag/ingest | POST | 管理员传空对象或业务根下的相对 path，返回 ingested、chunks |
| /api/eval/report | GET | 仅 demo，管理员读取最近一次报告 |

同一运行时中，公开 runner 按「用户、Agent、threadId」串行执行每次根运行。等待中断不启动模型。`app.ai.threads` 的 list、get、delete 使用服务端确认的身份。缺失或无权访问的会话返回 40404，版本冲突返回 40901，队满或等候超时返回 42901。单实例适用范围、旧存储驱动和实际用例见 [Part4](sdd/part4-threads/walkthrough.md)。

启用人工介入（HITL）时，根 LangGraph 可以返回 `status: 'waiting'`。客户端用 `pending.requestId` 提交 `approve`、`reject`、`answer` 或 `cancel`，不能替换工具参数。普通提问遇到待办返回 40902，重复或无效的请求标识返回 40903。遇到冲突先查当前待办，核对原问题与参数，切勿自动重发决定。

前端可从 `$xenoAgentBlocks` 引入通用组件，从 `$xenoCommon/agent-turn.js` 引入状态合并函数。首个状态块带有 `runId` 时，保留它以便丢失终帧后查询 Trace。实时文本按 `delta` 追加，完整块按 `id` 更新。请勿依赖模型分片和公开事件一一对应。检索摘要可能带 `truncated` 和 `omitted`，分别表示内容有省略和未显示的来源数。

Part5 在同一次明确续问内复用队首检查的窗口。默认文件驱动只缓存排序键，每个实例最近 16 个分区各最多保留 2048 条，深页超出范围时扫描目录。多个进程同时写同一目录时请换用能协调更新的业务存储。静态请求和工具规则在加载时复制，改变规则请替换声明或重建注册表。参见[逐项实验与代价](sdd/part5-performance/learn.md)。

### 四种扩展

1. **新增技能**。在业务 app/skills 下创建与 [project-query](../elpis-demo/app/skills/project-query.skill.ts) 同形的 *.skill.ts。用 SkillDefinition 标注对象，声明 inputSchema 并实现 execute。只返回完成任务必要的字段，身份取 ctx.userId。重启后核对扫描日志，再将名称加入目标 Agent 的 skills。
2. **新增 Agent**。在 app/prompts 编写提示词，在 app/agents 新建 *.agent.ts，按 [项目助手](../elpis-demo/app/agents/project-assistant.agent.ts) 声明 skills、tools。委派另填 agents 并为子助手写明确 description。页面复用 [custom 菜单](../elpis-demo/model/agent/project/lab.js) 的 agentConfig。
3. **新增 Provider**。兼容协议只新增模型别名。自定义协议可参考 [MockProvider](../elpis-demo/app/llm-providers/mock.provider.ts)，实现 chat 和 stream，将 use 指向该文件。按需处理 signal，测试普通正文与流式拼接相等。自定义协议不会自动接入 LangChain Planner。
4. **新增 MCP 服务**。在 servers 增加唯一名称、启动命令与参数或远端 URL，敏感头只在本地配置。启动后从 tool/list 检查真实工具声明，按最小权限将所需名称加入目标 Agent。先验证允许路径，再检查越界、取消和关闭。

在 xeno 运行 `npm run typecheck`、`npm run lint`、`npm test`。发布前在干净副本运行 `npm run verify:pack`，该脚本会构建、启动临时服务并清理包文件。demo 的隔离验证与真实账号联调条件见 [T14](sdd/part3-agent/walkthrough.md)。

## 许可证

本项目的原创部分采用 [MIT + NO CLAUDE 许可（MITNC-1.0）](LICENSE)。本许可不向 Anthropic, PBC 等主体授予权利，具体范围见第 2 条。第三方代码和依赖保留各自的许可。

此前发布到 npm 的 `@xteamoon/xeno@1.0.0` 标注的许可为 ISC。
