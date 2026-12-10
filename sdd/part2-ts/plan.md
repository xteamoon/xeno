# Part2 plan · JavaScript → TypeScript

> 技术方案。回答：怎么拆层、改哪、对照怎么做。
> 需求见 spec.md，顺序见 tasks.md。

## 改哪 / 不改哪

| 改 | 不改 |
|----|------|
| `xeno-core/`（启动 + 全部 loader） | 业务项目 elpis-demo 的任何文件 |
| `app/controller` `service` `middleware` `extend` `router` `router-schema`、`app/middleware.*` | `app/pages/**`（前端页面，本 Part 不转） |
| `app/vite/**`（配置、插件、dev / prod） | `app/view/entry.tpl`、`app/public/**` |
| `config/config.default.*`、`model/index.*`、根入口 | API 路径、返回码、cookie 行为 |
| `package.json` 脚本与依赖、tsconfig、ESLint 配置 | Vite 产物目录结构、tpl 注入方式 |
| 测试补基线（测试文件本身保持 JS） | `frontendBuild` / `serverStart` 签名 |

## 已实测的前提（Node 24.22，2026-12）

| 现象 | 结论 |
|------|------|
| CJS `require('./x.ts')` | 可用；ESM 写法的 `.ts` 返回 `{ default, ...具名 }` |
| `.ts` 里 `import` CJS 包（如 md5） | 可用 |
| `enum` 等非可擦除语法 | 运行时 `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` → tsconfig 开 `erasableSyntaxOnly` 在检查期拦截 |
| `node_modules` 里的 `.ts` | `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING` → 发布包必须带编译产物 |
| `file:` / `npm link` 软链接 | Node 解析为真实路径，不算 `node_modules`，直接跑 `.ts` |
| 目录无 `type` 声明的 ESM `.ts` | Node 告警且 tsc 不拦「无扩展名 import」→ 目录放 `{"type":"module"}` 后两者都解决 |
| 无扩展名 `require('./x')` 找 `.ts` | 找不到 → JS 引用 TS 也必须写 `.ts` 扩展名 |
| `allowJs` 编译 | 旧 JS 一并输出到 `dist`，且 JS 里的 `require('./x.ts')` 被改写为 `./x.js` → `dist` 是完整可运行的代码树 |
| `prepack` 编译 + 入口桥 | `npm pack` 安装、`file:` 链接、源码直跑三种方式均通过 |
| 动态 `import('./x.ts')` | **tsc 不改写**（只改写静态 import）→ `dist` 里仍是 `.ts` 而报错；相对路径动态 import 一律用 `CODE_EXT` 拼扩展名（`xeno-core/utils/code-ext.ts`） |
| `require()` 加载含顶层 `await` 的 ESM | `ERR_REQUIRE_ASYNC_MODULE` → 被 loader 加载的框架 / 业务模块禁止顶层 await |
| 只为懒加载 Vite 改成静态 import | 业务 `serverStart` 启动多 ~270ms 且加载整个 vite → 构建层保持函数内动态加载 |
| npm 安装后 `manualChunks` 的 `/node_modules/` 判断 | 框架 pages 也在 `node_modules/xeno` 下，被整体归入 vendor（Part1 起就存在，`file:` 链接时不暴露）→ vendor 规则排除框架 pages |
| ESLint 9 flat config 迁移现有规则 | 旧代码仅多 3 条 `catch (e)` 报错，设 `caughtErrors: 'none'` 后为 0 |

## 关键决策

### 运行方式：Node 原生类型剥离

- 开发期不编译：`node server.js` 直接加载 `.ts`
- 只写可擦除语法；声明用普通对象 / 工厂函数，不用装饰器
- tsconfig：`module` / `moduleResolution` 为 `nodenext`，`strict`、`noEmit`、`allowJs`、`checkJs: false`、`allowImportingTsExtensions`、`erasableSyntaxOnly`、`skipLibCheck`
- TS 之间相对 import **必须带 `.ts` 扩展名**

### 模块格式：按目录渐进 ESM，最后整体翻转

- 迁移期：每个已转完的目录放 `package.json` = `{"type":"module"}`，未转的目录仍是 CJS
- **迁移单位是目录**：标记作用于整棵子树，目录里没转的 CJS 文件会被当成 ESM 而报错，所以一个目录必须在同一任务内一次转完
- 新增的 TS 工具函数放独立子目录 `xeno-core/utils/`（自带标记），不和未迁移的 JS 混放
- CJS → ESM：旧代码 `require('./x.ts')` 拿命名空间，默认导出取 `.default`
- ESM → CJS：用 `createRequire(import.meta.url)` 加载业务 `module.exports` 文件
- 收尾（T7）：根 `package.json` 设 `"type": "module"`，删除各目录标记
  - 保持 CJS 的部分要显式声明：`test/package.json` = `{"type":"commonjs"}`，入口桥本来就是 `.cjs`，ESLint 配置改名 `eslint.config.cjs`
  - `app/pages/**` 本来就是 ESM 写法，由 Vite 处理，不受影响

### loader 统一加载函数

- `xeno-core/load-module.ts`：`loadModule(file)` 同时支持 `.js` / `.ts`、CJS / ESM，统一返回 `mod.default ?? mod`
- 所有 loader 的 glob 从 `**.js` 改为 `**/*.{js,ts}`；同名 `.js` 与 `.ts` 并存时报错，不静默二选一
- 业务文件仍从 `process.cwd()` 下读取，约定不变

### 路径规则：代码跟着 dist 走，资源回包根

`dist/` 是代码树的镜像（TS 编译 + 旧 JS 复制），但不含页面、模板、静态资源。所以路径分两类：

| 类别 | 例子 | 写法 |
|------|------|------|
| 代码文件 / 代码目录 | import 其他模块；loader 扫 `app/controller` `app/service` 等框架代码目录；`config/config.default`；`model/index` | 相对当前文件：`import` 相对路径，或 `path.resolve(import.meta.dirname, ...)`（旧 JS 用 `__dirname`）。在 `dist` 下自动指向编译产物 |
| 非代码资源 | `app/pages/**`（Vite 入口扫描、alias）、`app/view/entry.tpl`、`app/public`、读 `package.json` | `path.resolve(PKG_ROOT, ...)` |

- `xeno-core/pkg-root.ts`：从当前文件向上找 `name === 'xeno'` 的 `package.json`，得到包根（跳过只含 `type` 的目录标记）
- 引用路径一律带扩展名：TS 之间写 `.ts`；旧 JS `require` 新 TS 也写 `.ts`（编译时改写为 `.js`）

### 发布：prepack 编译 + 入口桥

- `tsconfig.build.json`：继承 tsconfig，`noEmit: false`、`outDir: dist`、`rewriteRelativeImportExtensions`，include 全部框架代码（`.ts` + 尚未迁移的 `.js`，不含 `app/pages`、`test`）
- `build` 脚本：tsc 编译 + 复制各目录 `{"type":"module"}` 标记到 `dist` 对应位置（T7 翻转后不再需要复制）
- `prepack` = `npm run build`；`dist` 进 `.gitignore`，新建 `.npmignore`（同 `.gitignore` 但不含 `dist`，另排除 `test/`、`model/` 测试 fixture）
- 入口桥 `index.cjs`（唯一允许的判断点）：`package.json` 的 `main` 指向它；自身路径含 `node_modules` → 加载 `dist/xeno.js`，否则加载源码 `xeno.ts`（T6 之前源码入口仍是 `xeno.js`）
- 公开 API（`serverStart` / `frontendBuild` / `Controller` / `Service`）从原 `index.js` 移到 `xeno.(js→ts)`；桥导出普通对象，业务 `const { serverStart } = require('xeno')` 不变
- `verify:pack` 脚本：打包 → 装进临时项目 → `require('xeno')` 冒烟。每个迁移任务都要跑

### 工具链

- typescript ~5.9.3（typescript-eslint 8 支持到 <6.1）、@types/node ^24
- ESLint 9 flat config：eslint ~9.39、typescript-eslint ^8.75、eslint-plugin-vue ^10.13、vue-eslint-parser ^10.5、globals ^17；删除 eslint 7、babel-eslint、`.eslintrc`、`.eslintignore`
- 规则逐条迁移；删除未安装插件的 `jsdoc/*`；`no-unused-vars` 加 `caughtErrors: 'none'`
- pre-commit：`npm run lint && npm run typecheck`（simple-git-hooks，见「实施记录」）
- 测试文件保持 JS（mocha 直接 require 迁移后的 `.ts`）

## 迁移顺序（叶子 → 核心）

    T1 测试基线      先有可信的对照，再动代码
    T2 TS 基建       tsconfig / ESLint 9 / 首个叶子文件 env
    T3 发布链路      pkg-root / 入口桥 / prepack / verify:pack
    T4 xeno-core     load-module + 全部 loader + start（loader 先能吃 .ts / ESM，后面才能转业务层）
    T5 服务端业务层  extend → service → controller → middleware → router-schema → router → config → model（每个都是整目录）
    T6 构建层        app/vite 整目录 + app/middleware.js 全局注册 + 源码入口 xeno.ts（app/ 根目录加标记）
    T7 收尾          根 type:module、删目录标记、README、全量回归

## 剩余 JS 白名单（Part 结束时）

| 文件 | 原因 |
|------|------|
| `index.cjs`（或 package.json `exports` 指向的入口桥） | 唯一的 `dist` / 源码判断点，必须能被 CJS 业务 `require` |
| `eslint.config.cjs` | 工具配置（T7 起改名 `.cjs`） |
| `bin/*.cjs`（Part3 起） | CLI 入口桥，规则同 `index.cjs` |
| `test/**/*.js` | 测试保持 JS |
| `app/pages/**/*.js`、`*.vue` | 前端页面，本 Part 不转 |
| `app/vite/libs/blank.js` | 被浏览器加载的 alias 兜底模块（ESM），属非代码资源 |

## 风险

| 风险 | 对策 |
|------|------|
| 迁移中途 CJS / ESM 互相加载出错 | 统一走 `loadModule`；每个任务跑 `npm test` + `verify:pack` |
| `dist/` 下资源路径失效 | 按「路径规则」区分代码与资源，T3 先落 `pkg-root`，`verify:pack` 覆盖 |
| loader 先于业务层迁移前，`.ts` 被旧 loader 当函数调用 | T4 先迁 loader，T5 才转业务层 |
| 测试覆盖薄（目前 7 个用例） | T1 先补基线；每个任务的验收包含 elpis-demo 手工回归 |
| 业务 `require('xeno')` 拿到 ESM 命名空间 | 入口桥保持 CJS，导出普通对象 |

## 实施记录

- 2026-12-10：T3–T7 一次完成，直接落到 T7 最终状态（根 `"type": "module"`，未经过各目录 `{"type":"module"}` 标记的中间态）。最终结构与本方案一致。
- 新增约束见「已实测的前提」最后四行：`CODE_EXT`、禁止顶层 await、构建层懒加载、vendor 拆包排除框架 pages。
- `app/middleware` 中 bodyParser 原写 `formList: '1000mb'`（拼写错误，从未生效），迁移时按「行为不变」去掉该无效项并加注释；是否改为 `formLimit` 放开表单大小另行决定。
- `ViewController` 日志里的 params 原取 `ctx.request.params`（恒为 undefined），迁移后改为 `ctx.params`，只影响日志内容。
- 根目录翻转为 `"type": "module"` 后，ghooks 生成的 `.git/hooks/*`（无扩展名的 node 脚本，用 `require`）被当成 ESM 执行而失效，提交时静默跳过 lint / typecheck / 提交信息校验。改用 simple-git-hooks（生成 shell 脚本，配置仍在 `package.json`，`prepare` 时安装）；validate-commit-msg 不传参数，默认读 `.git/COMMIT_EDITMSG`。
