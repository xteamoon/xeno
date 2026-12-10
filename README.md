# xeno

## 一个企业级全栈应用框架。

包名：`xeno`。框架代码为 TypeScript（Node 原生类型剥离运行）；入口桥为根目录 `index.cjs`，公开 API 在 `xeno.ts`。业务项目仍可用 JavaScript，`require('xeno')` 写法不变。

---

## 安装与依赖

### 克隆后在本仓库安装

从 Git 拉取代码后，在 **xeno 仓库根目录** 安装依赖（`node_modules` 不会提交，需本地自行安装）：

```bash
git clone <your-repo-url>/xeno.git
cd xeno
npm install
```

### 在业务项目中安装

业务项目通过 npm 依赖本包时，在 **业务项目根目录** 执行：

```bash
npm install xeno
```

若尚未发布到 npm，可在业务项目的 `package.json` 里用 Git 地址等形式声明依赖，再执行 `npm install`。

### 本地联调（npm link）

改 xeno 源码时，希望业务项目立刻用到当前目录的版本，可以用 **npm link**：

**1. 在 xeno 仓库根目录**（需已 `npm install`）：

```bash
cd /path/to/xeno
npm install
npm link
```

会在全局注册包名 `xeno`，指向当前目录。

**2. 在业务项目根目录**：

```bash
cd /path/to/your-business-app
npm link xeno
```

之后业务项目 `require('xeno')` 会解析到本地 xeno 目录；修改 xeno 后重启业务进程即可验证（前端构建若带缓存，必要时清缓存或重新构建）。

**取消 link，恢复 registry / lockfile 里的正式依赖：**

```bash
# 业务项目
cd /path/to/your-business-app
npm unlink xeno
npm install

# xeno 仓库（可选，取消全局 link）
cd /path/to/xeno
npm unlink
```

> 注意：link 期间业务项目的 `node_modules/xeno` 是指向本地的符号链接；提交代码时不要误把 link 状态当成已发布版本。

---

## 常用命令

在 xeno 仓库根目录：

| 命令 | 说明 |
|------|------|
| `npm install` | 安装依赖 |
| `npm link` | 将 `xeno` 注册到全局，供其他项目 `npm link xeno` |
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

在**业务项目根目录**开两个终端（业务项目先按上文「本地联调（npm link）」链接 xeno，或在 `package.json` 里写 `"xeno": "file:../xeno"`）：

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
| 生产产物 | `js/[name]_[chunkhash].bundle.js`、`css/` | `js/[name]-[hash].js`、`css/`，`manualChunks` 拆 vendor / common |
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
