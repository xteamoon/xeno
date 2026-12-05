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
