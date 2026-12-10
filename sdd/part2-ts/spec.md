# Part2 spec · JavaScript → TypeScript

> 需求分析。先走完 spec → plan → tasks，再贴实现 Prompt（开头钉三件套）。本文件在 **xeno** 仓库。
> 本 Part 取代原「Part2 · Nest」：**不引入 Nest**，服务端继续是 Koa。

## 目标

把 xeno 框架的**服务端与构建层**从 JavaScript 迁到 TypeScript，用 Node 原生类型剥离运行（开发期无编译步骤），发布前编译出 JS。业务项目（elpis-demo）**零改动**仍能用，且可以选择用 `.ts` 写新的业务文件。为 Part3 Agent 提供带类型的底座。

## 稳定面（合同）

- `serverStart(options)` / `frontendBuild(env)` 签名不变；业务 `require('xeno')` 解构写法照常可用
- 业务目录约定不变：`app/controller|service|middleware|router|router-schema|extend|pages`、`config/`、`model/`
- 业务 JS 文件零改动；loader 同时接受业务的 `.js` 与 `.ts`
- API 路径与返回不变：442 / 445 / 446 / 50000、cookie `token` 行为
- Part1 稳定面不变：`.tpl` 服务端渲染、9002 出脚本 / 8090 读页面、业务页 `import` 路径零改
- 两种消费方式都能跑：`file:` / `npm link`（直接跑 `.ts`）与 npm 安装（跑 `dist/` 编译产物）

## 禁止

- 引入 Nest，或任何运行时 TS 钩子（ts-node / tsx / babel register）
- 非可擦除 TS 语法：`enum`、`namespace`、装饰器、构造函数参数属性
- `@ts-ignore` / `@ts-nocheck`；`any` 必须写注释说明原因
- 非代码资源（页面、模板、静态文件）用 `__dirname` / `import.meta.dirname` 相对拼接：一律经包根工具函数，否则 `dist/` 下路径失效（规则见 plan「路径规则」）
- 要求业务项目改代码或转 TS
- 本 Part 转换前端页面（`app/pages/**`）、动 Vite 产物结构或 `.tpl` 机制
- 为了让类型检查通过而关 `strict`

## 验收（Part 结束）

- 框架服务端与构建层（`xeno-core/`、`app/` 下除 `pages/`、`public/`、`view/` 外、`index`、`config/`、`model/index`）不再有业务逻辑 `.js`；剩余 JS 只允许是入口桥与工具配置文件，且列在 plan
- `npm run typecheck`（strict）与 `npm run lint`（ESLint 9，含 `.ts`）零报错
- `npm test` 全部通过，用例数不少于 T1 基线
- elpis-demo：`npm run dev` + `build:dev`（9002 HMR）、`build:prod`、dashboard CRUD、442 / 445 / 446 均与迁移前一致
- `npm pack` 的 tgz 装进 elpis-demo 副本（替换 `file:` 依赖）后，服务启动、登录、dashboard 正常
