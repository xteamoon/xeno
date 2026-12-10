# Part2 regression · elpis-demo 手工回归清单

> Part2 每个任务完成后按本清单走一遍，结果追加到「记录」。
> 环境：elpis-demo 目录，终端 1 `npm run build:dev`（9002），终端 2 `npm run dev`（8090）。
> curl 签名：`s_t` = 毫秒时间戳，`s_sign` = md5(`klx05hb3n1c9ujp8uhxbs2ikkiowp212_${s_t}`)。

## 清单

| # | 项目 | 操作 | 期望 | 方式 |
|---|------|------|------|------|
| 1 | 登录 | 浏览器打开 `/view/auth/login`，输入账号密码 | 跳转成功，cookie 有 `token` | 手工 |
| 2 | 登出 | 页面登出 | cookie `token` 被清空，回到登录页 | 手工 |
| 3 | 未登录访问页面 | `GET /view/project-list` | 302 → `/view/auth/login?callback=/view/project-list` | curl |
| 4 | project-list 跳转 | 登录后点任意项目 | 打开带 `proj_key` 的 dashboard | 手工 |
| 5 | dashboard CRUD | `/view/dashboard/schema?proj_key=c1&key=user` 新增 / 查询 / 修改 / 删除，刷新后数据保持 | 每步成功，控制台无红色报错（商品管理 jd/pdd 的接口是 demo 写死的 mock，提示成功但数据不变，不能用来验证） | 手工 |
| 6 | 50000 | 带签名、不带 cookie 调 `GET /api/project/list` | `{ code: 50000, message: '请重新登录' }` | curl |
| 7 | 445 | 不带签名调 `GET /api/project/list` | `{ code: 445 }` | curl |
| 8 | 442 | 带签名调 `GET /api/project`（无 `proj_key` query） | `{ code: 442 }`，message 含 `proj_key` | curl |
| 9 | 446 | 带签名调 `GET /api/proj/product/list?page=1&size=10`（无 `proj_key` 头） | `{ code: 446, message: 'proj_key not found' }` | curl |
| 10 | 9002 | `curl http://127.0.0.1:9002/@vite/client` | 200 | curl |
| 11 | HMR | 浏览器开着 dashboard，改一个 `.vue` 保存 | 终端 1 出现 `hmr update`，页面热更新 | 手工 |
| 12 | 文件监听 | touch 已加载过的 entry 文件 | 终端 1 出现 `page reload` | curl + touch |
| 13 | build:prod | `npm run build:prod` | `✓ built`；4 个 tpl 引用的 `/dist/prod/` 文件全部存在 | 脚本 |

跑完 13 后重启一次 `build:dev`，把 tpl 写回 dev 版。

## 记录

### 2026-12-10 · T1 基线（迁移前）

| # | 结果 | 备注 |
|---|------|------|
| 1 | 待手工 | `sql/t_user.sql` 无预置账号，需用本地账号 |
| 2 | 待手工 | |
| 3 | ✅ | 302 → `/view/auth/login?callback=/view/project-list` |
| 4 | 待手工 | |
| 5 | 待手工 | 即 Part1 M7 |
| 6 | ✅ | `{"success":false,"code":50000,"message":"请重新登录"}` |
| 7 | ✅ | `{"success":false,"message":"signature not correct or api timeout!!","code":445}` |
| 8 | ✅ | `request validate fail: data should have required property 'proj_key'`，442 |
| 9 | ✅ | `proj_key not found`，446（参数不全时先返回 442） |
| 10 | ✅ | 200 |
| 11 | 待手工 | 需要浏览器连上 HMR |
| 12 | ✅ | `[vite] (client) page reload app/pages/auth/entry.auth.js` |
| 13 | ✅ | 28 个产物；auth 4 / dashboard 5 / demo 5 / project-list 5 个引用全部存在 |

xeno `npm test`：10 passing（T1 前 5 passing / 2 failing）。

### 2026-12-10 · T3–T7 完成后（TS 迁移完）

源码方式（elpis-demo `file:../xeno`）：

| # | 结果 | 备注 |
|---|------|------|
| 1 / 4 | ✅ | 用户手工验证：已登录并进入 dashboard（pdd 商品管理页） |
| 2 / 11 | 待手工 | 登出、HMR 未确认 |
| 5 | 部分 | 商品管理（pdd）提示「创建成功」，链路通；数据不变是 mock 所致，与基线一致。用户管理 c1 真实落库 CRUD 待确认 |
| 3 | ✅ | 302 → `/view/auth/login?callback=/view/project-list` |
| 6 | ✅ | 50000 `请重新登录` |
| 7 | ✅ | 445 |
| 8 | ✅ | 442 `proj_key` |
| 9 | ✅ | 446 `proj_key not found` |
| 10 | ✅ | 200；无头浏览器打开登录页正常渲染，`[vite] connected.`，控制台无报错 |
| 12 | ✅ | `page reload app/pages/auth/entry.auth.js` |
| 13 | ✅ | 28 个产物，chunk 名与 T1 基线一致；4 个 tpl 引用全部存在 |

> 经 VS Code 端口转发访问 9002 时，Vite 开发模式的大量并发模块请求会被转发隧道丢弃（ERR_EMPTY_RESPONSE / 无 CORS 头的 400）；服务器上直连全部 200。开发时用 SSH 隧道。

npm 安装方式（`npm pack` 的 tgz 装进 elpis-demo 副本，跑 `dist/`）：

- 启动日志与源码方式一致；#3 / #6–#10 结果同上
- 9002 dev：入口为 `/node_modules/xeno/app/pages/...`，登录页无头浏览器渲染正常、无报错；dashboard 入口两层依赖 15 个模块全部 200
- build:prod：28 个产物，chunk 名与源码方式一致（修复 vendor 规则前为 19 个，框架 pages 被并入 vendor）
- 业务 `.ts` controller + router 混放在 `.js` 目录中可被加载

xeno：typecheck / lint 零报错，`npm test` 10 passing，`npm run verify:pack` passed。
