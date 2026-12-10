# Part2 steps · 施工单

> 每节课贴一张。开头钉三件套，正文不改，不追加口语。

---

【implement · T1 · 测试基线】
先读 sdd/part2-ts/spec.md、plan.md、tasks.md。
只做任务板 T1 这一行。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

迁移前先有可信的对照

现状：npm test 7 个用例 5 过 2 挂，原因是 xeno 仓库 model/ 下没有 model 数据（list with proj_key、model_list）。

请实现（在 xeno，不改 demo）：

1. model 测试 fixture（CJS，T5 再转）
   - model/fixture-shop/model.js：1 个 model，含 1 个 schema 菜单
   - model/fixture-shop/project/p1.js、p2.js：2 个 project，homePage 带 proj_key
   - 结构照 README「model配置」，只放测试需要的最少字段
2. test/build/vite-config.test.js（frontendBuild 配置冒烟，不起服务）
   - require app/vite/config/vite.base.js
   - 断言 allEntries 含 entry.dashboard；alias 含全部 $xeno* / $business* key；plugins 含 vite:vue、xeno-tpl-plugin、xeno-cjs-plugin
3. .npmignore 预留：排除 test/、model/fixture-*（T3 再补全）
4. sdd/part2-ts/regression.md：elpis-demo 手工回归清单
   - 登录 / 登出；dashboard schema 页增删改查；project-list 跳转
   - 未登录调 /api 返回 50000；缺签名 445；缺 proj_key 442；446 场景
   - build:dev 改 .vue 有 hmr update；build:prod 后 tpl 引用文件都存在

不要改任何业务逻辑代码，不要引入 TypeScript。

验收：
- npm test 全绿，用例数 ≥ 8
- regression.md 按清单走一遍，全部通过并记录日期

---

【implement · T2 · TS 基建】
先读 sdd/part2-ts/spec.md、plan.md、tasks.md。
只做任务板 T2 这一行。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

TypeScript 类型检查 + ESLint 9 + 首个叶子文件

请实现（在 xeno）：

一、类型检查
1. devDependencies：typescript ~5.9.3、@types/node ^24
2. 根目录 tsconfig.json（字段见 plan「运行方式」）
   - include：xeno-core/**/*.ts、app/**/*.ts、config/**/*.ts、model/**/*.ts、types/**/*.ts、xeno.ts
   - exclude：node_modules、dist、app/pages、app/public
3. scripts：typecheck = tsc -p .
4. types/app.ts（目录放 {"type":"module"}）：XenoApp（Koa 实例 + env / config / service / controller / logger 等挂载）与 XenoOptions 类型

二、首个叶子文件
1. 新建 xeno-core/utils/，放 {"type":"module"}
2. xeno-core/env.js → xeno-core/utils/env.ts（逻辑不变，补返回类型）
3. xeno-core/index.js 改为 require('./utils/env.ts').default

三、ESLint 9（迁移方式见 plan「工具链」）
1. 卸载 eslint@7、babel-eslint；安装 eslint ~9.39、typescript-eslint ^8.75、eslint-plugin-vue ^10.13、vue-eslint-parser ^10.5、globals ^17
2. 删除 .eslintrc、.eslintignore，新建 eslint.config.js（CJS）
   - 规则逐条迁移；删除 jsdoc/*；no-unused-vars 加 caughtErrors: 'none'
   - .ts 用 typescript-eslint recommended；globals 保留 $ / axios / Vue
   - ignores：node_modules、public、docs、app/public、dist
3. scripts：lint = eslint --quiet .
4. ghooks pre-commit：npm run lint && npm run typecheck

不要转换 env 以外的任何 JS，不要改 loader。

验收：
- npm run typecheck 通过；在 xeno-core/utils 临时写 enum / 无扩展名 import / 错误类型，各报一条，删掉后恢复
- npm run lint 零报错，且会检查 .ts
- npm test 全绿；elpis-demo npm run dev 启动日志 env 正确

---

【implement · T3 · 发布链路】
先读 sdd/part2-ts/spec.md、plan.md、tasks.md。
只做任务板 T3 这一行。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

入口桥 + 包根 + prepack 编译 + 打包冒烟

请实现（在 xeno）：

1. 入口
   - 原 index.js 内容移到 xeno.js（公开 API 不变）
   - 新建 index.cjs：自身路径含 node_modules → require('./dist/xeno.js')，否则 require('./xeno.js')
   - package.json main 改为 index.cjs
2. xeno-core/utils/pkg-root.ts：向上找 name === 'xeno' 的 package.json，导出 PKG_ROOT（跳过只有 type 的目录标记）
3. 按 plan「路径规则」把非代码资源路径改为 PKG_ROOT（grep 全部 __dirname 逐个判定，至少包括）：
   - app/vite/config/vite.base.js：pages 扫描、$xeno* alias、blank.js fallback
   - app/vite/config/vite.dev.js：server.fs.allow 的 xeno 根
   - app/vite/plugins/xeno-cjs-plugin.js：PAGE_DIRS 的框架 pages
   - app/vite/plugins/xeno-tpl-plugin.js：entry.tpl 母版
   - app/middleware.js：view / static 目录
   - 代码目录（config 加载、loader 扫框架目录、model）保持相对，不改
4. tsconfig.build.json：继承 tsconfig，noEmit false、outDir dist、rewriteRelativeImportExtensions；include 全部框架代码（.ts + 未迁移 .js），不含 app/pages、test
5. scripts
   - build：tsc -p tsconfig.build.json，再把各目录 {"type":"module"} 标记复制到 dist 对应位置
   - prepack：npm run build
   - verify:pack：npm pack → 在 /tmp 新建空项目安装 tgz → node -e 解构 require('xeno') 并断言 serverStart / frontendBuild 是函数 → 清理
6. .gitignore 加 dist、logs；.npmignore 补全（同 .gitignore 但不含 dist，另排除 test/、model/fixture-*、sdd/、logs/）

不要转换 env 以外的 JS，不要改 serverStart / frontendBuild 签名。

验收：
- npm run verify:pack 通过；tgz 内含 dist/xeno.js、dist/xeno-core/utils/env.js、app/pages、app/view
- elpis-demo（file: 依赖）npm run dev、build:dev、build:prod 照常
- npm test、lint、typecheck 全绿

---

【implement · T4 · xeno-core】
先读 sdd/part2-ts/spec.md、plan.md、tasks.md。
只做任务板 T4 这一行。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

启动与 loader 转 TS

请实现（在 xeno）：

1. xeno-core/utils/load-module.ts
   - loadModule(file)：.js / .ts、CJS / ESM 统一返回 mod.default ?? mod
   - 内部用 createRequire(import.meta.url)
2. xeno-core/ 整目录转 TS（index + loader/*），xeno-core/ 放 {"type":"module"}，删除 utils/ 下多余标记
   - 每个 loader 的 glob 改为 **/*.{js,ts}
   - 同一目录同名 .js 与 .ts 并存时抛错，错误信息带两个路径
   - 所有 require 业务 / 框架文件改走 loadModule
   - 框架代码目录用 import.meta.dirname 相对；类型用 types/app.ts
3. xeno.js 改为 import xeno-core/index.ts

不要转换 app/ 下任何目录，不要改业务目录约定。

验收：
- elpis-demo 业务 JS 零改动，npm run dev 启动日志各 loader done，regression.md 服务端部分通过
- 在 elpis-demo 临时加一个 .ts 的 controller + router 能被加载，验证完删除
- npm test、lint、typecheck、verify:pack 全绿

---

【implement · T5 · 服务端业务层】
先读 sdd/part2-ts/spec.md、plan.md、tasks.md。
只做任务板 T5 这一行。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

app 服务端目录 + config + model 转 TS

请实现（在 xeno），按顺序逐个整目录转换，每个目录转完跑一次 npm test：

1. app/extend → app/service → app/controller → app/middleware → app/router-schema → app/router
2. config/config.default → config/
3. model/index 与 model/fixture-*（fixture 改为 export default）
- 每个目录放 {"type":"module"}
- 导出形态保持 (app) => ... 工厂；Controller.Base / Service.Base 继承关系不变
- 中间件返回码 442 / 445 / 446 / 50000 与文案一字不改

不要动 app/vite、app/middleware.js、app/pages；不要改任何 API 路径或返回结构。

验收：
- regression.md 服务端部分全部通过（含 cookie token 登录 / 登出）
- npm test、lint、typecheck、verify:pack 全绿

---

【implement · T6 · 构建层 · 入口】
先读 sdd/part2-ts/spec.md、plan.md、tasks.md。
只做任务板 T6 这一行。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

app/vite + 全局中间件注册 + 源码入口转 TS

请实现（在 xeno）：

1. app/vite/** 转 TS（config / plugins / dev / prod）
   - require('vite') 等改为 import；行为与配置值一字不改
   - libs/blank.js 改为 export default {}（它会被浏览器加载，module.exports 在浏览器里不可用）
2. app/middleware.js → app/middleware.ts；app/ 根目录放 {"type":"module"}（pages 本来就是 ESM 写法，不受影响）
3. xeno.js → xeno.ts；index.cjs 源码分支改为 require('./xeno.ts')

不要改 Vite 产物结构、tpl 注入内容、9002 / 8090 端口。

验收：
- build:dev：9002 curl 200，改 .vue 有 hmr update；dashboard 可用
- build:prod：产物目录结构与迁移前一致，tpl 引用文件都存在
- 在 xeno 目录下 $businessDashboardRouterConfig 落到 blank 时，浏览器不报 module is not defined
- npm test、lint、typecheck、verify:pack 全绿

---

【implement · T7 · 收尾】
先读 sdd/part2-ts/spec.md、plan.md、tasks.md。
只做任务板 T7 这一行。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

整体翻转 ESM + 回归 + 文档

请实现（在 xeno）：

1. 根 package.json 设 "type": "module"；删除所有目录 {"type":"module"} 标记
2. 保持 CJS 的部分显式声明：test/package.json = {"type":"commonjs"}；eslint.config.js → eslint.config.cjs
3. build 脚本去掉复制目录标记的步骤
4. 检查白名单：plan「剩余 JS 白名单」之外不得有 .js
5. README：TS 开发说明（类型剥离、可擦除语法、扩展名、路径规则、发布流程）；业务项目如何用 .ts 写新文件
6. 更新本目录 regression.md 的结果

验收（即 spec 验收）：
- 白名单外无 .js；typecheck、lint 零报错；npm test 全绿且 ≥ T1 基线
- regression.md 全部通过
- verify:pack 通过；tgz 装进 elpis-demo 副本（替换 file: 依赖）后 dev / build:prod / 登录 / dashboard CRUD 正常
