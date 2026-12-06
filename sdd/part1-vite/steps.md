## 升级Vite
### 1. 整体梳理
不要修改任何代码文件。

依次阅读：
sdd/part1-vite/spec.md
sdd/part1-vite/plan.md
sdd/part1-vite/tasks.md

分三块复述，不要发挥：
1. spec：目标、稳定面、禁止、验收
2. plan：改哪 / 不改哪、对照策略、目录职责
3. tasks：T1 T2 T3 各做什么

如果复述把 Dev Server 塞进 T1，指出错误。不要开始写 app/vite。
如果去 demo 里找 vite 配置，指出错误：方案在 xeno/sdd，demo 只有约束。


### 2. 
【implement · T1 · 建目录】
先读 sdd/part1-vite/spec.md、plan.md、tasks.md。
只做任务板第一行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

创建 Vite 目录骨架

请创建 app/vite/ 骨架，对照 app/webpack/ 结构，只做空壳能 require：

1. app/vite/dev.js
   - module.exports = () => { console.log('[vite] dev server placeholder'); }
2. app/vite/prod.js
   - module.exports = () => { console.log('[vite] prod build placeholder'); }
3. app/vite/config/vite.base.js
   - export { allEntries: {}, baseConfig: {} } 占位
4. app/vite/config/vite.dev.js — 空配置占位
5. app/vite/config/vite.prod.js — 空配置占位
6. app/vite/plugins/xeno-tpl-plugin.js
   - 导出最小 Vite 插件 { name: 'xeno-tpl-plugin' }
7. app/vite/libs/blank.js
   - module.exports = {}

+ 验证
node -e "require('./app/vite/dev.js')(); require('./app/vite/prod.js')()"

### 3. 处理扫描目录
![alt text](image.png)
【implement · T1 · 扫入口】
先读 sdd/part1-vite/spec.md、plan.md、tasks.md。
只做任务板第一行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

多入口扫描

对照：app/webpack/config/webpack.base.js L9-44

请实现 app/vite/config/vite.base.js：

1. scanEntries() 函数：
   - glob1: path.resolve(__dirname, '../../pages/**/entry.*.js')  // 框架
   - glob2: path.resolve(process.cwd(), './app/pages/**/entry.*.js')  // 业务
   - handleFile：entryName = basename(file, '.js')，value = 绝对路径
   - merge 两个结果到 allEntries 对象

2. 设置 vite baseConfig：
   - build.rollupOptions.input = allEntries
   - export { allEntries, baseConfig }


### 4. 处理别名
![alt text](image-1.png)

【implement · T1 · 对齐路径】
先读 sdd/part1-vite/spec.md、plan.md、tasks.md。
只做任务板第一行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

alias 与 dedupe

对照：app/webpack/config/webpack.base.js L106-152

请在 app/vite/config/vite.base.js 补充 resolve 配置：

1. alias：迁移 webpack 全部 alias key，包括：
   - vue, @babel/runtime/* 指向 node_modules
   - $xenoPages, $xenoCommon, $xenoWidgets 等 $xeno* 路径
   - $businessDashboardRouterConfig 等 $business* 路径，用 process.cwd() 拼接
   - 不存在文件 fallback 到 app/vite/libs/blank.js
2. dedupe：['vue', 'element-plus']
3. extensions：['.js', '.vue', '.less', '.css']


### 5.
【implement · T2 · 挂 Vue】
先读 sdd/part1-vite/spec.md、plan.md、tasks.md。
只做任务板第二行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Vue / Less / CSS 插件

1. package.json 添加依赖：vite, @vitejs/plugin-vue（若未加）

2. app/vite/config/vite.base.js 补充：
   - plugins: [vue(), xenoTplPlugin()]
   - css.preprocessorOptions.less 与 webpack less-loader 行为一致

3. app/vite/plugins/xeno-tpl-plugin.js 保持最小插件：
   - name: 'xeno-tpl-plugin'
   - configureServer / generateBundle 先空实现 return

### 6.
【implement · T2 · 切到 Vite】
先读 sdd/part1-vite/spec.md、plan.md、tasks.md。
只做任务板第二行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

frontendBuild 切换到 Vite

1. 修改 index.js：
   - FEBuildDev 改为 require('./app/vite/dev.js')
   - FEBuildProd 改为 require('./app/vite/prod.js')
   - serverStart 不动

2. package.json：
   - dependencies 添加：vite, @vitejs/plugin-vue
   - webpack 依赖先留着，最后一条任务再删

3. 确保 app/vite/dev.js 和 prod.js 可被 require


### 7.
【implement · T2 · 写开发模板】
先读 sdd/part1-vite/spec.md、plan.md、tasks.md。
只做任务板第二行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

xeno-tpl-plugin dev 模式

对照：app/webpack/config/webpack.base.js handleFile + HtmlWebpackPlugin

请实现 app/vite/plugins/xeno-tpl-plugin.js：

configureServer(server) 钩子：
1. 读取 app/view/entry.tpl 作为母版
2. 遍历 allEntries（从 vite.base.js 导入）
3. 为每个 entry 写入 process.cwd()/app/public/dist/{entryName}.tpl
4. tpl 内容注入（必须使用绝对 URL，对齐 webpack dev publicPath）：
   - const DEV = 'http://127.0.0.1:9002'
   - <script type="module" src="${DEV}/@vite/client"></script>
   - <script type="module" src="${DEV}{entryModulePath}"></script>
   （entryModulePath 为 vite entry 的 module 路径，如 /app/pages/dashboard/entry.dashboard.js）
   - 禁止仅用相对路径 /@vite/client（Koa 8090 渲染时会向 8090 请求脚本导致白屏）

5. 在 vite.base.js plugins 数组注册

6. app/vite/dev.js 保持 placeholder。
   禁止 createServer / listen / close。
   禁止配 host / 端口 / HMR / cors。


### 8.
【implement · T3 · Dev Server】
先读 sdd/part1-vite/spec.md、plan.md、tasks.md。
只做任务板第三行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Vite Dev Server

对照：app/webpack/dev.js（Express :9002）

请实现：

1. app/vite/config/vite.dev.js：
   - server.host: '0.0.0.0'
   - server.port: 9002
   - server.cors: true
   - server.hmr: true

2. app/vite/dev.js：
   - mergeConfig(baseConfig, devConfig)
   - vite.createServer() 异步启动
   - listen 后 console 打印 http://127.0.0.1:9002

### 9.
【implement · T3 · 生产构建】
先读 sdd/part1-vite/spec.md、plan.md、tasks.md。
只做任务板第三行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Vite 生产构建

对照：app/webpack/config/webpack.prod.js

请实现：

1. app/vite/config/vite.prod.js：
   - build.outDir: path.resolve(process.cwd(), 'app/public/dist/prod')
   - build.rollupOptions.output.manualChunks：
     vendor: /node_modules/
     common: /common|widgets/
   - esbuild.drop: ['console', 'debugger']（production）

2. app/vite/prod.js：
   - merge vite.base.js + vite.prod.js
   - 调用 vite.build()
   - 打印构建结果

### 10.
【implement · T3 · 排错 · prod 输出目录】
先读 sdd/part1-vite/spec.md、plan.md、tasks.md。
只修这一条现象。下面是施工单。走偏对照 spec/plan，不要扩大范围。

Vite 生产产物落在 assets/，不是 webpack 的 js/、css/

现象：
npm run build:prod 成功，但
ls app/public/dist/prod/js/
报 No such file or directory
文件全在 app/public/dist/prod/assets/ 下（vendor、common、entry.* 都在）

根因：
- webpack.prod.js output.filename 是 js/[name]_[chunkhash:8].bundle.js
- MiniCssExtractPlugin chunkFilename 是 css/[name]_[contenthash:8].bundle.css
- Vite 默认打到 assets/[name]-[hash][extname]
- 上一张施工单只写了 outDir 和 manualChunks，没写文件名规则

修复（在 xeno 的 app/vite/config/vite.prod.js，不要改 demo）：
build.rollupOptions.output 增加：
- entryFileNames: 'js/[name]-[hash].js'
- chunkFileNames: 'js/[name]-[hash].js'
- assetFileNames: 以 .css 结尾的进 css/[name]-[hash][extname]，其余可留 assets/

不要改 manualChunks，不要改 outDir，不要动 xeno-tpl-plugin（generateBundle 下一张才写）




### 11.
【implement · T3 · tpl 生产态】
先读 sdd/part1-vite/spec.md、plan.md、tasks.md。
只做任务板第三行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

xeno-tpl-plugin prod 模式

请扩展 app/vite/plugins/xeno-tpl-plugin.js：

generateBundle(options, bundle) 钩子：
1. 遍历 allEntries  
2. 为每个 entry 生成 process.cwd()/app/public/dist/{entryName}.tpl
3. 注入 prod 资源：
   - <link rel="stylesheet" href="/dist/prod/css/...">（如有）
   - <script type="module" src="/dist/prod/js/{chunk}" crossorigin></script>
4. 路径与 vite build 产物 manifest 对应；不要改 configureServer


### 12. 问题修复
【implement · T3 · 排错 · CommonJS 兼容 + 生产 base】
先读 sdd/part1-vite/spec.md、plan.md、tasks.md。
只修这一条现象。下面是施工单。走偏对照 spec/plan，不要扩大范围。

dashboard 白屏 + build:prod 失败 + 生产懒加载 404

现象：
- dev：/view/dashboard 白屏，Console 报
  "does not provide an export named 'default'"（router.js）
- prod：npm run build:prod 失败
  "default" is not exported by "app/pages/dashboard/router.js"
- prod：懒加载路由的 css/js 请求 /css/xxx.css、/js/xxx.js → 404

根因：
- 业务扩展文件 app/pages/dashboard/router.js 用 module.exports；
  webpack 能混用 CJS/ESM，Vite dev（原生 ESM）和 rollup build 都不能
- plan 规定业务 pages 不改 → 只能由框架统一转换
- Vite 默认 base 是 '/'，产物实际在 /dist/prod/（webpack publicPath）

修复（在 xeno，不要改 demo）：
1. 新建 app/vite/plugins/xeno-cjs-plugin.js
   - enforce: 'pre'
   - 只处理两棵 pages 树的 .js：
     path.resolve(__dirname, '../../pages')、process.cwd()/app/pages
   - 文件里没有 import/export，且顶层恰好一句 module.exports = X
     → 改写为 export default X（用 this.parse 找节点，不要正则全局替换）
   - 其余文件原样返回 null
2. app/vite/config/vite.base.js
   - plugins: [xenoCjsPlugin(), vue(), xenoTplPlugin()]
3. app/vite/config/vite.prod.js
   - base: '/dist/prod/'（对照 webpack output.publicPath）

不要改 demo 的 router.js，不要动 tpl 插件，不要删 webpack。

验收：
- npm run build:prod 成功；dist/*.tpl 引用的文件都存在
- 产物里资源前缀是 /dist/prod/（不是 "/"+）
- 重启 build:dev 后，9002 返回的 /app/pages/dashboard/router.js 含 export default
- 8090 /view/dashboard 登录后不白屏


### 13.
【implement · T3 · 回归删 webpack】
先读 sdd/part1-vite/spec.md、plan.md、tasks.md。
只做任务板第三行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Part1 收尾：回归 + 删除 webpack

#### 一、前端工程归位（Part1 最终结构）

Vite 已完全替代 webpack，这次完成目录与依赖收尾：

1. **删除** `app/webpack/` 整个目录（含 config、dev.js、prod.js、libs/）
   - 不再保留 `webpack_bak/`（对照期已经记过，不必留备份目录）
   - `app/vite/libs/blank.js` 已存在，勿从 webpack 拷贝
2. **清理 package.json** 中仅 webpack 使用的依赖，例如：
   webpack、webpack-dev-middleware、webpack-hot-middleware、webpack-merge、
   html-webpack-plugin、html-webpack-inject-attributes-plugin、
   clean-webpack-plugin、css-minimizer-webpack-plugin、
   directory-named-webpack-plugin、terser-webpack-plugin、
   babel-loader、happypack、mini-css-extract-plugin 等
   - 保留 vite、@vitejs/plugin-vue 及业务仍需要的 loader（如 vue-loader 若 prod 仍用）
3. **确认** `index.js#frontendBuild` 仅指向 `app/vite/dev.js` / `app/vite/prod.js`，无 webpack 引用
4. **确认 xeno-tpl-plugin**：
   - dev：configureServer 写入 .tpl，script 为 http://127.0.0.1:9002/... 绝对 URL
   - prod：generateBundle 写入 /dist/prod/ 相对路径（Koa static 可服务）

#### 二、更新 README

- Vite 版双终端启动说明（build:dev + dev）
- npm link 流程
- 与 webpack 1.0 差异对照表（多入口 / tpl / dev 双进程 / frontendBuild API）
- Part1 完成 checklist