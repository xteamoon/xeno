# Part2 tasks · JavaScript → TypeScript

> 任务板。一节课只执行一条。
> implement = 先读本目录三件套，再贴当前这一条的施工单。施工单正文不改，不追加口语。

| 任务 | 完成标准 |
|------|----------|
| T1 测试基线 | `npm test` 全绿（≥7 用例）；新增 frontendBuild 配置冒烟；elpis-demo 手工回归清单记录在案 |
| T2 TS 基建 | `npm run typecheck` 通过且能拦 enum / 无扩展名 import / 类型错误；ESLint 9 检查 js+vue+ts 零报错；`xeno-core/utils/env.ts` 被旧代码加载跑通 |
| T3 发布链路 | `index.cjs` 入口桥 + `xeno.js`；`pkg-root` 就位；`npm run verify:pack` 通过（tgz 装进空项目 `require('xeno')` 成功）；elpis-demo 照常启动 |
| T4 xeno-core | `load-module.ts` + 全部 loader 与 `start` 转 TS；loader 吃 `.js` / `.ts`、CJS / ESM；业务 JS 零改动下 elpis-demo 正常；`verify:pack` 通过 |
| T5 服务端业务层 | `app/` 下 extend / service / controller / middleware / router-schema / router 与 config / model 整目录转 TS；442 / 445 / 446 / 50000 与 cookie 行为不变；`npm test` 全绿 |
| T6 构建层 · 入口 | `app/vite/**`、`app/middleware.js`（全局中间件注册）、`xeno.ts` 转 TS；`blank.js` 改为 ESM；9002 HMR、`build:prod` 产物与 tpl 与迁移前一致；`verify:pack` 通过 |
| T7 收尾 | 根 `"type": "module"`、删目录标记；白名单外无 `.js`；README 更新；spec 验收逐条通过（含 tgz 装进 elpis-demo 副本全链路） |

走偏了回到 spec.md / plan.md，不追加口语 Prompt。
