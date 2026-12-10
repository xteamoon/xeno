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
| 5 | dashboard CRUD | `/view/dashboard/schema?proj_key=jd&key=product` 新增 / 查询 / 修改 / 删除 | 每步成功，控制台无红色报错 | 手工 |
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
