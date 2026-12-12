# Part3 steps · 施工单

> 每节课完成一个 T 编号，按分单序号逐张贴。开头钉三件套，正文不改，不追加口语。
> 课程原版（Nest 架构）在 pre-steps.md，仅供对照。当前合同见 spec.md 和 plan.md。

## 怎么用

每个任务按这个顺序走：

```
① 读「学什么」        弄清这一节要懂的概念
② 做「先修」          learn.md 里对应的裸脚本，先看懂原理
③ 贴施工单            按本节分单编号切换仓库（T2 有四张），正文不改
④ 施工方自检          施工单末尾的命令（不启动服务）
⑤ 你来验证            按「验证」一步步走，对照「期望」
⑥ 复盘                回答「复盘」问题；答不上来，回 learn.md 重跑
⑦ 提交                验证后只提交有改动的仓库（xeno 的提交格式：type: subject）
```

施工单标题里的 `· xeno` / `· elpis-demo` 表示**在哪个仓库里改**。每张施工单开头的固定四行含义：

```
不要擅自启动服务去验证（typecheck / lint / npm test 可以跑）。      ← 启动服务、点页面是你的事
先读 xeno/sdd/part3-agent/spec.md、plan.md、tasks.md（elpis-demo 窗口读 ../xeno/sdd/part3-agent/）。
只做任务板 Tn 这一行里的这一步。下面是施工单，正文不改。             ← 不越界做下一步
走偏对照 spec/plan，不要扩大范围。
```

自检命令：

| 仓库 | 命令 |
|------|------|
| xeno | `npm run typecheck && npm run lint && npm test` |
| elpis-demo | `npm run typecheck`（T1 起才有） |

## 验证约定

本机开发直接访问 8090 / 9002；下方 SSH 隧道用于远程开发。

**两个终端，都在 elpis-demo 目录：**

| 终端 | 命令 | 什么时候需要 |
|------|------|------|
| A | `npm run dev`（Koa :8090，改配置 nodemon 会自动重启） | T1 看启动日志，T2 起做接口联调 |
| B | `npm run build:dev`（Vite :9002） | T6 起凡是要打开页面的验证 |

**远程浏览器访问**用 SSH 隧道，不要用 VS Code 端口转发（Vite 开发模式的大量并发请求会被 VS Code 隧道丢掉，见 Part2 regression.md）：

```bash
ssh -N -L 8090:127.0.0.1:8090 -L 9002:127.0.0.1:9002 user@host  # 替换为实际 SSH 地址
```

**curl 小工具**：在服务器上开终端 C（elpis-demo 目录），每开一个新终端贴一次（本机开发时可直接在本机运行）：

```bash
export XENO=http://127.0.0.1:8090
export AI_USER='你的账号'
printf '登录密码：'; IFS= read -rs AI_PASS; printf '\n'; export AI_PASS
export SIGN_KEY='klx05hb3n1c9ujp8uhxbs2ikkiowp212'
export COOKIE="$(mktemp)"

# 带签名 + 登录 cookie 的 curl。用法：xc GET /api/ai/tool/list   或   xc POST /api/ai/chat '{"message":"你好"}'
xc() {
  local method=$1 route=$2 body=${3:-}
  local st sign
  st=$(node -p 'Date.now()')
  sign=$(node -p "require('crypto').createHash('md5').update(process.env.SIGN_KEY + '_' + '$st').digest('hex')")
  local args=(-sS -N -X "$method" "$XENO$route" -b "$COOKIE" -c "$COOKIE"
    -H "s_t: $st" -H "s_sign: $sign" -H 'Content-Type: application/json')
  [ -n "$body" ] && args+=(-d "$body")
  curl "${args[@]}"
  echo
}

# 登录（cookie 存进 $COOKIE，后续 xc 自动带上）
xlogin() {
  xc POST /api/auth/login "$(node -p 'JSON.stringify({ username: process.env.AI_USER, password: process.env.AI_PASS })')"
}
```

`xlogin` 返回 `"success":true` 后，后面的 `xc` 都带登录态。cookie 过期（返回 50000「请重新登录」）就再 `xlogin` 一次。T2 起准备两个账号：A 在 demo 的 `ai.access.operators` 中，B 不在。两个终端分别设置账号和独立的 `COOKIE`，默认用 A。结束后各自 `rm -f "$COOKIE"` 并 `unset AI_PASS`。

---

## T0 · 环境准备

**学什么**　先分清三个目录。xeno 定义框架，elpis-demo 提供业务扩展，agent-demo 用小脚本验证原理。T0 包含 L0，只需搭一次练习场。

**先修**　对照 [Part2 回归基线](../part2-ts/regression.md) 最近一条记录。区分已有验证、待手工项和本次实测。

### 施工单 1/1 · agent-demo

按 [L0](learn.md#l0--准备练习场先修-t1) 在同级目录准备练习场。已有本地配置时保留原文件。核对 demo 的 npm 依赖和锁文件指向 `file:../xeno`。全新环境依次在 xeno、elpis-demo 运行 `npm ci`。已有工作目录先检查链接，避免重装覆盖本地依赖。

### 验证

从 xeno 目录运行以下命令。预期 Node 主版本为 24，demo 入口解析到同级 xeno，最后一个命令只显示被忽略的文件名。

```bash
node --version
(cd ../elpis-demo && node -e "require('node:assert/strict').equal(require.resolve('xeno'), require.resolve('../xeno'))")
(cd ../agent-demo && npm test && git check-ignore config.local.js)
```

### 复盘

1. 只看 `node_modules/xeno` 的软链接，能保证重新安装后仍加载同一份代码吗？
2. 配置测试通过后，为什么还不能断言密钥有效？误提交密钥后第一步该做什么？

<details>
<summary>作答后展开对照</summary>

1. 软链接只反映当前安装状态。重新安装时 npm 会读取清单和锁文件，所以要在新目录安装后再检查 `require.resolve('xeno')`。
2. 离线测试只验证本地读取逻辑。供应商是否接受密钥要用真实请求确认。误提交时先撤销并轮换密钥，再清理历史和其他副本。

</details>

---

## T1 · 目录骨架

**学什么**
- Agent 框架拆成四块：**契约**（类型）· **注册表**（扫描 skill / agent / tool）· **运行时**（循环）· **协议**（HTTP / SSE）
- 先定契约再写实现：所有层都围着 `types/ai.d.ts` 转；demo 只拿类型，不拿实现
- Koa 没有依赖注入容器，所以用**组合根**：在 `createAiRuntime` 一个函数里把各层 new 出来、把依赖传进去，读这一个函数就能看清全貌

**先修**：T0（含 learn.md L0）

### 施工单 1/2 · xeno

```
【implement · T1 · 目录骨架 · 1/2 · xeno】契约文件 + 分层目录 + 组合根
不要擅自启动服务去验证（typecheck / lint / npm test 可以跑）。
先读 xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T1 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

目标：只搭骨架和第一批契约，不实现任何能力。

1. types/ai.d.ts（纯类型；自包含：不 import 框架 .ts 文件，不依赖 demo 没装的类型包）
   · JsonSchema = Record<string, unknown>
   · AiAppLike：skill / tool 能用到的 app 部分（service、config、logger），值类型用 unknown，不用 any
   · SkillContext { app: AiAppLike; runId?: string; agent?: string }
   · SkillDefinition { name; description; inputSchema: JsonSchema; execute(input: unknown, ctx: SkillContext): Promise<unknown> }
   · AgentDefinition { name; description?; prompt?: string; skills: string[]; tools: string[]; model?: string }
   · AiRuntime { ready: Promise<void>; close(): Promise<void> }（后续任务逐步加字段）
   · 每个字段写一行中文注释：干什么用、由谁填（框架还是 demo）
2. types/public.d.ts：export type * from './ai.d.ts'（后续任务新增类型自动对外可见）
   package.json 追加 "types": "./types/public.d.ts"
3. app/ai/README.md：分层地图表格（目录 · 职责 · 由哪个任务填），内容照 plan.md「分层」
4. app/ai/ 下建空目录（各放 .gitkeep）：llm skill tool agent runtime trace store mcp embedding rag memory guardrail eval http
   · 不建 lc-lg-runtime/（T12 再建）、multi-agent/（T13 再建）
5. app/ai/index.ts：export function createAiRuntime(app: XenoApp): AiRuntime
   · 本节只返回 { ready, close }：ready 是已 resolve 的 Promise，resolve 后打一行 [ai] runtime ready；close 为空的 async 函数
6. app/extend/ai.ts：export default (app: XenoApp) => createAiRuntime(app)（extend loader 会把它挂到 app.ai）
   · types/app.ts 的 XenoAppExtension 追加 ai: AiRuntime（类型来自 types/ai.d.ts）

完成后自检：npm run typecheck && npm run lint && npm test
禁止：任何 fetch / 模型调用 · 厂商名 / 业务名 · 新 moduleType · 改 xeno/app/pages · 新增 xeno-core loader · Nest 风格的 module / 装饰器 · any
```

### 施工单 2/2 · elpis-demo

```
【implement · T1 · 目录骨架 · 2/2 · elpis-demo】demo 的 TypeScript 扩展目录
不要擅自启动服务去验证。
先读 ../xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T1 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

目标：demo 能用 TypeScript 写 skill / agent / prompt，并拿到 xeno 的类型。没有构建步骤，Node 直接运行 .ts。

1. devDependencies 加 typescript ~5.9.3；scripts 加 "typecheck": "tsc -p ."
2. tsconfig.json（只做类型检查）：
   target es2023 · module / moduleResolution nodenext · strict · noEmit · allowImportingTsExtensions · erasableSyntaxOnly · skipLibCheck
   include：app/skills、app/agents、app/prompts、app/llm-providers、app/eval 下的 **/*.ts
3. 三个目录，各放 README.md 写清文件约定：
   · app/skills/README.md — 文件名 *.skill.ts；默认导出 SkillDefinition；出错直接 throw，框架会转成 observation
   · app/agents/README.md — 文件名 *.agent.ts；默认导出 AgentDefinition；只声明用哪些 skill / tool，不写执行逻辑；prompt 从 app/prompts import
   · app/prompts/README.md — 文件名 *.prompt.ts；默认导出 system prompt 字符串
4. 三个空壳示例：
   · app/prompts/example.prompt.ts — export default '你是示例助手。'
   · app/skills/example.skill.ts — name 'example'；inputSchema { type: 'object', properties: { text: { type: 'string' } } }；execute 原样返回 input
   · app/agents/example.agent.ts — name 'example'；skills ['example']；tools []；prompt 从 '../prompts/example.prompt.ts' import
   · 统一写法：
       import type { SkillDefinition } from 'xeno';
       const skill: SkillDefinition = { ... };
       export default skill;
     给整个对象标注类型，execute 的参数类型由此推断；不要逐个参数写类型，更不要用 any
   · 只 import type，不从 xeno import 任何运行时的值

完成后自检：npm run typecheck 零 error；临时去掉 example.skill.ts 的类型标注，确认报 TS7006 后恢复
禁止：改 xeno · 构建步骤 / dist 产物 · 在 app/pages 建任何文件 · 顶层 await
```

### 验证

```bash
# xeno
npm run typecheck && npm run lint && npm test
ls -R app/ai types

# elpis-demo
npm run typecheck && npm run test:ai
npm run dev            # 终端 A：日志里有 [ai] runtime ready
```

### 先预测，再运行

在 demo 副本里每次只改一处，分别跑 `npm run typecheck` 和 `npm run test:ai`。还原后再做下一项。

| 实验 | 类型检查 | 运行时观察 |
| --- | --- | --- |
| 去掉 `const skill: SkillDefinition` 中的类型标注 | `input` 失去上下文类型，报 TS7006 | Node 擦除类型，回显行为仍正常 |
| 把 Agent 的 `skills` 改为 `['exampel']` | 通过，拼错的名字仍是字符串 | 示例测试对比 `skill.name` 时失败 |
| 保持代码不变，读测试里传入的 `{ text: 42 }` | 契约允许传入 `unknown` | 直接执行仍原样返回，T5 的执行器才负责在调用前按 Schema 校验 |

跟踪加载顺序时看 [分层地图](../../app/ai/README.md) 和 [生命周期测试](../../test/ai/runtime.test.js)。当前只挂载运行时，示例由测试直接导入。技能扫描在 T3，Agent 扫描在 T4。

### 复盘
1. 为什么先写 `ai.d.ts`，而不是先写实现？
2. 为什么用 `import type` 引入契约？哪个入口提供类型，哪个入口提供运行时的值？
3. 组合根把依赖都摆在一个函数里，好处是什么？代价是什么？

<details>
<summary>作答后展开对照</summary>

1. 先写契约，框架和业务就能独立编写和检查代码。跨文件的名称匹配、运行时输入是否合法，仍需另外验证。
2. `types/public.d.ts` 提供类型，Node 擦除 `import type`。真正的值由 `index.cjs` 导出，源码链接加载 `xeno.ts`，npm 安装加载 `dist/xeno.js`。把仅有类型声明的名字作为值导入，会找不到对应导出。合法的运行时 API 仍可用。
3. 组合根集中展示依赖和初始化顺序，方便替换实现。层数增多时装配和释放代码会增长，需要明确每一层的生命周期。比如 `ai` 可能先于 `logger` 挂载，所以等同步加载结束后再记录就绪日志。

</details>

---

## T2 · LLM 通路

**学什么**
- Chat Completions 协议：`messages` 数组、四种 role、`usage`
- SSE 流式：`data:` 行、空行分隔、`[DONE]` 结束、UTF-8 跨块
- OpenAI 兼容协议让**一份** Provider 覆盖多家厂商；协议不兼容的再用 `use:` 接自己的实现
- 配置分层：default 定形状，local 只放密钥；只对 `ai` **深合并**，不改变旧配置的覆盖语义

**先修**：learn.md L1

### 施工单 1/4 · xeno

```
【implement · T2 · LLM 通路 · 1/4 · xeno】LLM 契约 + 配置深合并
不要擅自启动服务去验证（typecheck / lint / npm test 可以跑）。
先读 xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T2 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

1. types/ai.d.ts 追加 LLM 契约（字段名对齐 OpenAI Chat Completions，便于对照文档）：
   · LlmMessage { role: 'system' | 'user' | 'assistant' | 'tool'; content: string | null; tool_calls?: LlmToolCall[]; tool_call_id?: string }
   · LlmToolCall { id; type: 'function'; function: { name; arguments: string } }      // arguments 是 JSON 字符串
   · LlmToolSpec { type: 'function'; function: { name; description; parameters: JsonSchema } }
   · LlmChatOptions { model?: string; tools?: LlmToolSpec[]; signal?: AbortSignal }
   · LlmChatResult { message: LlmMessage; finishReason?: string; usage?: { promptTokens: number; completionTokens: number } }
   · LlmStreamChunk { delta?: string; toolCalls?: 带 index 的 tool_call 增量[]; finishReason?: string }
   · LlmProvider { chat(messages, options?): Promise<LlmChatResult>; stream(messages, options?): AsyncIterable<LlmStreamChunk> }
   · LlmModelConfig { provider?: 'openai-compatible'; use?: string; baseURL?: string; model?: string; apiKey?: string; timeoutMs?: number }
   · AiRuntime 追加 llm（chat / stream 两个方法）
2. app/ai/llm/llm.gateway.ts：class LlmGateway，只有 chat() / stream() 的签名，方法体 throw new Error('TODO T2 3/4')
3. 配置深合并：
   · xeno-core/utils/deep-merge.ts：deepMerge(...sources) 纯函数
     普通对象递归合并、深度不限；数组 / RegExp / 函数 / class 实例 / null 整体替换；不修改入参
   · xeno-core/loader/config.ts：保留框架 default → 业务 default → 业务 env 三层原始输入；仅 ai 键用 deepMerge，非 ai 顶层键按原方式覆盖
   · test/core/deep-merge.test.js：
     - local 只写 ai.llm.models.qwen.apiKey → 合并后 qwen 仍有 provider / baseURL / model
     - 没被覆盖的 models.deepseek 原样保留
     - 数组整体替换；RegExp 原样保留；入参没有被修改
4. 加载器回归：用临时业务配置验证 ai 嵌套字段保留、非 ai 对象整段替换；三层都无 ai 时结果不含 ai。不读取或打印业务密钥。

完成后自检：npm run typecheck && npm run lint && npm test
禁止：fetch · 在 providers/ 下建文件 · 厂商名 · 改 controller · 改 demo
```

### 施工单 2/4 · elpis-demo

```
【implement · T2 · LLM 通路 · 2/4 · elpis-demo】ai.llm 选型配置与登录身份
不要擅自启动服务去验证。
先读 ../xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T2 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

1. config/config.default.js：在现有 module.exports 对象里追加 ai 段（不要重写整个文件）：
   ai: {
     access: { operators: [] },   // 由业务方填授权账号 ID 字符串，不是密码或 token
     llm: {
       default: 'qwen',
       models: {
         qwen: {
           provider: 'openai-compatible',
           baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
           model: 'qwen-plus',
           apiKey: 'xxxx',
         },
         deepseek: {
           provider: 'openai-compatible',
           baseURL: 'https://api.deepseek.com/v1',
           model: 'deepseek-chat',
           apiKey: 'xxxx',
         },
       },
     },
   }
   · 这是 ai.llm 形状的唯一真源；这里的 apiKey 只写占位 'xxxx'
2. 先确认 git 忽略 config/config.local.js；不存在才新建，已有配置及密钥不要覆盖或打印。ai 段沿 default 的原路径只覆盖 apiKey，真实值由使用者填写：
   module.exports = {
     ai: { llm: { models: {
       qwen:     { apiKey: 'sk-你的key' },
       deepseek: { apiKey: 'sk-你的key' },
     } } },
   }
3. config/config.local.example.js（入库）：内容同上，key 写占位；文件头注释「复制为 config.local.js 后填真 key」
4. README 里讲 config.local.js 的那一节，改成指向 example 文件
5. 沿用现有登录验证。验证成功后、进入路由前，按 plan「身份与数据边界」设置 ctx.state.aiUserId 和 aiCanManage；后者只按服务端配置的 operators 判定。不要修改原 token、未登录响应和白名单。

禁止：llm.config.js · ai.llm.keys 集中表 · apiKeyRef 间接引用 · 在 local 里重复写 provider / baseURL / model · 把 default / models 平铺到 module.exports 顶层 · config.default.js 里写真 key · 改 xeno
```

### 施工单 3/4 · xeno

```
【implement · T2 · LLM 通路 · 3/4 · xeno】openai-compatible Provider + chat 端点
不要擅自启动服务去验证（typecheck / lint / npm test 可以跑）。
先读 xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T2 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

实现顺序：
1. app/ai/llm/providers/openai-compatible.ts — export class OpenAiCompatibleProvider implements LlmProvider
   · constructor(config: LlmModelConfig)
   · chat：POST {baseURL}/chat/completions，body { model, messages, tools?, stream: false }，Authorization: Bearer
   · stream：同上，stream: true；读 response.body，TextDecoder 用 { stream: true }（中文跨块不乱码）；
     按行解析 "data: " 前缀，"[DONE]" 结束；产出 { delta } 文本增量；
     tool_calls 增量按 index 拼接（id / name 首次出现，arguments 逐段累加）；最后一块带 finishReason
   · 超时：AbortSignal.timeout(config.timeoutMs ?? 60000)，与 options.signal 合并
   · 非 2xx：只返回状态码与安全摘要；不得记录或回显上游原文、请求头、apiKey
   · 源码里不出现任何厂商名、模型名
2. app/ai/llm/internal/load-llm-config.ts
   · resolveLlmConfig(app)：读 app.config.ai.llm；没有就报错「未配置 ai.llm」
   · resolveLlmProvider(app, name?)：name 缺省取 default；
     - 有 use：path.resolve(process.cwd(), use) → loadModule → 默认导出的 class → new Cls(modelConfig)
     - provider === 'openai-compatible'：apiKey 为空或仍是 'xxxx' → 抛错「ai.llm.models.<name>.apiKey 未配置，请在 config/config.local.js 填写」；否则 new OpenAiCompatibleProvider
     - 都不是：抛错，说明两种可用写法
   · 同名 Provider 实例缓存
3. app/ai/llm/llm.gateway.ts — chat / stream：按 options.model 或 default 解析 Provider 后转调
4. app/ai/http/sse.ts — openSse(ctx)：设置 text/event-stream、Cache-Control: no-cache、Connection: keep-alive，ctx.body = PassThrough；
   返回 { send(event, data), close(), signal }；data 一律 JSON.stringify；监听 ctx.res 的 'close'，仅在响应尚未写完（!ctx.res.writableFinished）时 abort；POST 请求体读完后继续推流。
   控制器设置流后及时返回，生产者异步写入 PassThrough，使 Koa 能立即把它接到响应。成功发一次 done，生产者异常发一次 error，最后结束流；客户端断开后停止写入。
5. createAiRuntime 装配 LlmGateway，AiRuntime 暴露 llm
6. app/controller/ai.ts + app/router/ai.ts + app/router-schema/ai.ts：
   · POST /api/ai/chat { message } → success(ctx, { output, model })
   · POST /api/ai/chat/stream { message } → SSE：delta { text } … → done（本次结果封装成 { success: true, data: { output, model }, metadata: {} }）；出错 → error { success: false, code: 50000, message }
   · 所有 AI 处理函数共用身份检查（含后续任务）：按 plan「身份与数据边界」先拒绝无身份或无权限请求，再 await app.ai.ready；开流前失败返回 JSON，不能直接抛给全局异常日志
   · router-schema：body.message 必填、非空字符串
   · app/middleware/api-params-verify.ts 的请求日志仅留方法、路径，去掉 headers / body / query / params 原文，校验及返回码不变
7. test/fixtures/package.json 写 { "type": "module" }（test/ 整体是 commonjs，fixture 用 ESM）
   test/ai/llm-config.test.js：apiKey 缺失 / 占位时，报错文案含配置路径；use 指向 test/fixtures 下的假 Provider 能被加载
   test/ai/http.test.js：用假 Provider 与测试登录态验 JSON / SSE；缺签名 445、带签名无身份 50000、非法参数 442 均不开流且调用计数为 0；成功仅一次 done，开流后异常仅一次 error。用假 Cookie、密码和上游密钥断言日志与错误不含原值。

完成后自检：npm run typecheck && npm run lint && npm test
禁止：在 xeno 里写 mock / local / native Provider · 厂商名 · llm.config.js · /api/ai/* 进白名单 · 浅合并 ai · 日志或错误里出现 apiKey
```

### 施工单 4/4 · elpis-demo

```
【implement · T2 · LLM 通路 · 4/4 · elpis-demo】业务自写 Provider（use:）
不要擅自启动服务去验证。
先读 ../xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T2 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

本节三个文件都不发 HTTP，不依赖本机跑着任何模型服务。
1. app/llm-providers/mock.provider.ts — export default class MockProvider implements LlmProvider
   · constructor(config)；chat 返回固定文字「[mock] 这是一条固定回复」；stream 把同一句按字 yield
   · 用途：断网演示、复现问题
2. app/llm-providers/local.provider.ts — 模拟「内网自部署模型」这一类扩展：chat 返回「[local] 内网自部署模型返回」；stream 按字 yield
3. app/llm-providers/dashscope-native.provider.ts — 「原生协议」对照标本：只写出请求 / 响应的形状，注释写清与 openai-compatible 的差异；本节不调用、不注册
4. config/config.default.js — 只在 ai.llm.models 里追加两项（保留 qwen / deepseek，不要重写 ai 段）：
   mock:  { use: 'app/llm-providers/mock.provider.ts' },
   local: { use: 'app/llm-providers/local.provider.ts' },
5. 类型：import type { LlmProvider, LlmMessage, LlmChatOptions, LlmChatResult, LlmStreamChunk } from 'xeno'

完成后自检：npm run typecheck
禁止：改 xeno · llm.config.js · registry / factory · mock / local 里写 fetch 或指向 127.0.0.1:11434 这类本机端口 · 重写 ai 段把 qwen / deepseek 冲掉
```

### 验证

先填入 A 的账号 ID。可先用 `mock` 验证 HTTP / SSE，再把 `ai.llm.default` 改成你**有 key** 的模型验证真实通路。离线结果不替代真实联调。

```bash
# 终端 A
npm run dev

# 终端 C
xc POST /api/ai/chat/stream '{"message":"你好"}'  # 全新 COOKIE，已签名未登录 → JSON 50000
xlogin
xc POST /api/ai/chat/stream '{}'                 # JSON 442，不开流
xc POST /api/ai/chat '{"message":"用一句话介绍雅加达"}'
xc POST /api/ai/chat/stream '{"message":"用一句话介绍雅加达"}'
```

期望：
- `/chat` 返回 `{"success":true,"data":{"output":"...","model":"..."},"metadata":{}}`
- `/chat/stream` 先是一串 `event: delta`，最后 `event: done`，done 的 data 与 `/chat` 的响应体结构一致
- 把 `default` 改成 `local` / `mock`（nodemon 会自动重启），再打一遍：分别回 `[local] ...` / `[mock] ...`
- 已登录时运行 `curl -sS -b "$COOKIE" -H 'Content-Type: application/json' -d '{"message":"你好"}' "$XENO/api/ai/chat/stream"`（省略签名）：返回 JSON，code 为 445。
- 切回使用 apiKey 的模型，临时移除对应 key：报错指出 `ai.llm.models.<名字>.apiKey`，日志无凭据。验证后恢复，T5 前选择支持工具调用的模型。

### 复盘
1. local 只写了 apiKey，为什么 provider / baseURL / model 还在？如果是浅合并会怎样？
2. `done` 为什么要和 JSON 端点同构？前端因此省了什么？
3. `use:` 为什么写成字符串路径，而不是在配置里 `require(...)`？

<details>
<summary>作答后展开对照</summary>

1. 加载器对 `ai` 中的普通对象逐层合并。只填写一个密钥时，模型地址和其他模型仍保留。顶层浅合并会把整个 `ai` 换成本地那一小段配置。
2. 两种请求都能复用同一个结果处理函数。流式页面还可以用最终的 `output` 核对已经显示的增量。
3. 路径让配置只包含数据，解析、创建和缓存实例都由网关统一处理。没有使用某个模型时，对应业务模块也无需加载。

**验证流式时机**　在 xeno 运行 `npm test -- --grep '客户端读到第一帧'`。测试让提供方在第一帧后暂停，一直等到客户端读到它。如果控制器先等所有文本生成再返回响应，就会卡在此处。

</details>

---

## T3 · 首个 Skill

**学什么**
- 「工具声明」= name + description + JSON Schema；模型只看声明，看不到你的代码
- Skill 是业务能力的工具形态：声明给模型看，execute 在服务端执行
- 模型给的参数不可信，执行前要按 schema 校验；出错要有结构化的信息

**先修**：learn.md L2

### 施工单 1/2 · xeno

```
【implement · T3 · 首个 Skill · 1/2 · xeno】Skill 扫描 + 调试端点
不要擅自启动服务去验证（typecheck / lint / npm test 可以跑）。
先读 xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T3 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

1. app/ai/skill/skill.scanner.ts — class SkillScanner
   · scan()：扫 process.cwd()/app/skills/**/*.skill.{js,ts}（用 xeno-core/utils 的 scanFiles + loadModule）
   · 校验：name 非空且只含字母、数字、- 和 _；description 非空；inputSchema 是对象；execute 是函数。不合格 → 启动报错并指出文件
   · 重名 → 启动报错，列出两个文件
   · list() / get(name)
   · toToolsPayload(names?)：把 skill 的 name / description / inputSchema 转成 LlmToolSpec[]（execute 不进去）
   · 启动打两段日志：[ai] skills: a, b 和 [ai] tools payload: + 格式化 JSON —— 让人看见「发给模型的声明长什么样」；本节只打印不发送
2. app/ai/skill/validate-input.ts：用 ajv（xeno 已有依赖）按 inputSchema 校验，返回 { ok, errors }
3. createAiRuntime 装配 SkillScanner（同步扫描），AiRuntime 暴露 skills
4. POST /api/ai/skill/:name/invoke（请求体就是 input）：
   · 用 T2 身份检查要求管理权限，先于查找 skill 和执行
   · skill 不存在 → fail 40401「skill not found: <name>」
   · 校验不通过 → fail 442「skill input invalid: <ajv 错误>」
   · execute 抛错 → fail 50000，只返回可公开的业务提示，不回显异常原文
   · 正常 → success(ctx, 返回值)
   · ctx 传 { app, runId: 'invoke-<时间戳>' }
5. types/ai.d.ts：SkillDefinition 的注释写完整（description 是写给模型看的；inputSchema 是 JSON Schema；execute 出错就 throw）

完成后自检：npm run typecheck && npm run lint && npm test
禁止：框架里写 project-query 或任何具体 execute · SQL · /api/ai/* 白名单
```

### 施工单 2/2 · elpis-demo

```
【implement · T3 · 首个 Skill · 2/2 · elpis-demo】project-query
不要擅自启动服务去验证。
先读 ../xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T3 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

app/skills/project-query.skill.ts
· name: 'project-query'
· description: '按 projKey 查询项目配置（名称、描述、首页、菜单）。projKey 例如 jd、pdd、c1'
· inputSchema: { type: 'object', properties: { projKey: { type: 'string', description: '项目 key' } }, required: ['projKey'], additionalProperties: false }
· execute：从 input 取 projKey → 调 ctx.app.service.project.get(projKey)（xeno 已有的 ProjectService，读的是 model 配置）
  - 找不到 → throw new Error(`项目不存在: ${projKey}`)
  - 找到 → 返回精简对象给模型看：{ key, name, desc, homePage, modelKey, menu: 菜单的 key / name 列表 }
    不要把整份 schema 配置塞回去（省 token，模型也更好读）
· 类型：import type { SkillDefinition } from 'xeno'；ctx.app.service 里取出的 project 用一个最小接口做类型断言（不用 any）
· example.skill.ts 保留，留作对照

完成后自检：npm run typecheck
禁止：改 xeno · 直接写 SQL · 调模型编答案 · invoke 白名单 · 动 app/pages
```

### 验证

```bash
# 终端 A 重启后看日志：[ai] skills: example, project-query，以及 tools payload 的 JSON
xc POST /api/ai/skill/project-query/invoke '{"projKey":"jd"}'     # 真项目（来自 model 配置）
xc POST /api/ai/skill/project-query/invoke '{"projKey":"nope"}'   # 50000 项目不存在: nope
xc POST /api/ai/skill/project-query/invoke '{}'                   # 442 skill input invalid
xc POST /api/ai/skill/nope/invoke '{}'                            # 40401 skill not found
# 在 B 的终端重试第一条 → 40301，未执行 skill
```

### 复盘
1. 模型看得到 `execute` 的代码吗？那它靠什么决定调不调、怎么传参？
2. description 写得含糊，会出现什么问题？
3. 为什么返回精简对象，而不是整份项目配置？

---

## T4 · Tool + Agent 扫描

**学什么**
- Tool 与 Skill：一个是框架内置能力，一个是业务能力；对模型来说**都是工具**
- 注册表模式：所有工具都进一张表，执行时只按名字查，不关心它从哪来
- Agent 是**声明**（数据），不是代码：能用哪些工具、用什么 prompt
- 最小权限：能反射调用 Service 的工具必须有白名单

**先修**：learn.md L2

### 施工单 1/2 · xeno

```
【implement · T4 · Tool + Agent 扫描 · 1/2 · xeno】Tool 注册表 + 内置工具 + Agent 扫描
不要擅自启动服务去验证（typecheck / lint / npm test 可以跑）。
先读 xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T4 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

实现顺序：
1. types/ai.d.ts：
   · ToolContext（与 SkillContext 相同）
   · ToolDefinition { name; description; inputSchema; execute(input: unknown, ctx: ToolContext): Promise<unknown>; source?: 'builtin' | 'mcp' | 'agent' }
   · BuiltinToolFactory = (deps: { app: AiAppLike }) => ToolDefinition
   · ToolInfo（list 端点用：ToolDefinition 去掉 execute）· AgentInfo
2. app/ai/tool/builtin/service-invoke.tool.ts — 一个文件一把内置工具，默认导出 BuiltinToolFactory
   · 声明（name 'service-invoke' / description / inputSchema / source 'builtin'）与 execute 写在同一个文件
   · execute({ service, method, args })：反射调用 app.service[service][method](...args)
   · 白名单：只允许 ai.tool.serviceInvoke.allow 里列出的 'service.method'（经 app/ai/tool/internal/load-tool-config.ts 读取）；
     不在名单 → throw「service-invoke 不允许调用 <service.method>」；名单缺省为空 = 全部拒绝
   · description 里不出现任何业务名
3. app/ai/tool/builtin/index.ts — export const builtinTools: BuiltinToolFactory[] = [serviceInvokeTool]
   · 加一把内置工具 = 加一个 builtin/*.tool.ts + 在数组里加一行
4. app/ai/tool/tool.registry.ts — class ToolRegistry：register(def) / get(name) / list() / listNames()
   · 重名 → 抛错
   · register 对外可见（T8 的 MCP、T9 的 retrieve、T13 的委派工具都从外部调它）
   · 本身不内联任何工具的声明或 execute
5. app/ai/agent/agent.scanner.ts — class AgentScanner
   · 扫 process.cwd()/app/agents/**/*.agent.{js,ts}；校验 name / skills / tools；重名报错
   · 引用了不存在的 skill / tool → 启动打警告（MCP 工具是异步注册的，T8 会在 ready 里再校验一次）
6. createAiRuntime：new ToolRegistry → 逐个注册 builtinTools → 打一行 [ai] tools: ...；new AgentScanner；AiRuntime 暴露 tools / agents
   · skill 与 tool 同名 → 启动报错
7. GET /api/ai/tool/list → ToolInfo[]；GET /api/ai/agent/list → AgentInfo[]（prompt 只返回前 80 字）
8. test/ai/service-invoke.test.js：用假 service 验证精确匹配的 service.method 可调用并保留 this；名单为空或方法不在名单时拒绝，目标方法调用计数为 0

完成后自检：npm run typecheck && npm run lint && npm test
禁止：把工具声明或 execute 内联进 tool.registry.ts · tools.config.js 之类第二套配置入口 · 框架里写 project-assistant · Agent 里写执行逻辑 · 把 Skill 注册进 Tool 注册表 · /api/ai/* 白名单
```

### 施工单 2/2 · elpis-demo

```
【implement · T4 · Tool + Agent 扫描 · 2/2 · elpis-demo】project-assistant 装配单
不要擅自启动服务去验证。
先读 ../xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T4 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

1. app/prompts/project-assistant.prompt.ts — 默认导出 system prompt：
   你是项目助手，可以查询项目配置；回答必须基于工具返回的真实数据，不要编造；用中文简洁回答。
   查单个项目用 project-query；列出项目用 service-invoke，传 { service: 'project', method: 'getList', args: [{}] }（getList 需要一个对象参数）。
2. app/agents/project-assistant.agent.ts
   · name 'project-assistant' · description '查询项目配置的助手'
   · skills ['project-query'] · tools ['service-invoke']
   · prompt：import 上面的 prompt 文件
   · 不写 model（走 ai.llm.default）；只导出声明，没有 execute / if-else / fetch
3. config/config.default.js：ai 段追加（与 llm 同级）
   tool: { serviceInvoke: { allow: ['project.getList'] } }   // 只读：列出项目
4. 删除 example.agent.ts（example.skill.ts 留着）

完成后自检：npm run typecheck
禁止：改 xeno · 新建其他业务 skill · 碰 agent/run · 改鉴权白名单
```

### 验证

```bash
xc GET /api/ai/tool/list     # service-invoke，source 为 builtin
xc GET /api/ai/agent/list    # project-assistant：skills / tools / prompt 前 80 字
```

期望：启动日志有 `[ai] tools: service-invoke`，没有「引用了不存在的 skill / tool」警告。

### 复盘
1. Agent 为什么设计成纯声明？想加一个新 Agent，要改几个文件？
2. 如果 `service-invoke` 没有白名单，模型能调到 `user.delete` 吗？
3. Skill 和 Tool 对模型来说有区别吗？对框架来说呢？

---

## T5 · Orchestrator

**学什么**
- ReAct：plan（想）→ execute（做）→ observe（看）→ 再 plan，直到能回答
- messages 纪律：assistant 消息原样放回；工具结果用 `role: 'tool'` + `tool_call_id`
- 错误是 observation：工具出错喂回模型，让它有机会自我纠正，而不是直接结束
- 轮次上限是成本和安全的保险丝
- Trace 是旁路：只记录、可回放，不参与决策

**先修**：learn.md L3

### 施工单 1/2 · xeno

```
【implement · T5 · Orchestrator · 1/2 · xeno】自研 ReAct 循环 + Trace + agent/run 合同
不要擅自启动服务去验证（typecheck / lint / npm test 可以跑）。
先读 xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T5 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

实现顺序：
1. types/ai.d.ts：StepType · Step · RunResult { runId, output, steps } · TraceRecord { runId, agent, input, output, steps, status, startedAt, endedAt } · TraceStore { save(userId, record), load(userId, runId) }
   · 字段与状态见 plan.md「Step 与 SSE」。SkillContext 增加 userId 与可选 signal；ToolContext 额外带本次 runId、agent、depth、onStep。直接 invoke 也传已验证的 userId。
2. app/ai/runtime/runtime.types.ts — MAX_ITERATIONS = 5 · TOOL_TIMEOUT_MS = 30000 ·
   PlanResult { action: 'tool' | 'final'; message: LlmMessage; toolCalls: LlmToolCall[]; output?: string } ·
   RunHooks { userId; onStep?(step); onDelta?(text); signal?: AbortSignal; depth?: number; parentRunId?: string }
3. app/ai/runtime/planner.ts — plan(messages, tools, hooks)
   · 主路径：llm.stream 带 tools；文本增量经 onDelta 推出去；聚合成完整的 assistant 消息（含 tool_calls）
   · 兜底：没有 tool_calls，但正文能解析成 {"action":"tool","name":...,"input":...} → 当作一次工具调用（生成本地 id）
   · 原生路径保留原始 assistant 消息；兜底路径在 assistant.tool_calls 补上同一 id 和调用信息
4. app/ai/runtime/executor.ts — execute(toolCall, context)：按 plan「Agent 执行」把本次上下文传到工具，禁止把运行状态存在注册表
   · 先按调用方传入的本次授权名单检查，再找 skill / tool；未授权 → 结构化错误，不执行
   · arguments JSON.parse 失败 / ajv 校验不通过 / 超时 / execute 抛错 → 一律返回 { ok: false, error }，不往外抛
   · 返回 { ok, output | error, kind: 'skill' | 'tool', source, ms }
5. app/ai/trace/trace.service.ts — start(userId, agent, input) → runId（crypto.randomUUID）· addStep(runId, step) · finish(runId, output, status) → store.save
   · 旁路：只记录，不参与决策；输入、输出及 step 去敏，结束时只保存一次并释放本次缓存
6. app/ai/store/file-trace.store.ts — class FileTraceStore implements TraceStore，constructor(rootDir)；每个 runId 一个 JSON；
   runId 先校验 ^[A-Za-z0-9_-]{1,64}$，再按 plan「Store」在用户分区内读写
   app/ai/store/internal/load-store-config.ts — resolveTraceStore(app)：
   · 有 ai.store.trace.use → 加载 demo 自己的实现
   · 否则 file：path 取 ai.store.trace.path（相对 process.cwd()）；缺失时在使用该 Store 的请求中报 ai.store.trace.path 配置错误，不创建目录
7. app/ai/runtime/orchestrator.ts — run(agentName, input, hooks)
   · 依赖全部从构造参数进来（llm / skills / tools / agents / trace），测试可以传内存假对象
   · 取 agent 定义（不存在 → 抛带 code 40402 的错误）；system = agent.prompt
   · tools = agent.skills 的 toToolsPayload + agent.tools 的声明；执行与发送使用同一个授权集合，根 depth = 0
   · 循环前对当前输入执行一次 guardrail 钩子（本节是空函数，T11 填）
   · for round = 1..MAX_ITERATIONS：
       记录并推送 step plan（name 为 llm）→ 调用 planner，文本块到达时推 delta
       → push Planner 返回的 assistant 消息
       → 没有 tool_calls：step final，output = 正文，结束
       → 每个 tool_call：execute → push { role: 'tool', tool_call_id, content: JSON } →
         step skill | tool（input / output / source / ms / status）→ step observe（喂回模型的内容摘要）
   · 用满 MAX_ITERATIONS 仍未 final：step final（status 'limited'），output 说明「达到最大轮次」
   · 每产生一个 step：trace.addStep + onStep(step)；结束时 trace.finish
   · signal 传给 Planner、模型和 Executor；整次取消优先于工具错误处理，停止后续调用，trace 状态 'aborted'；异常收尾 'error'
   · 返回 { runId, output, steps }
8. createAiRuntime 装配 Planner / Executor / TraceService / Orchestrator；AiRuntime 暴露 orchestrator、trace
9. HTTP：
   · 身份只取 T2 验证的 ctx.state.aiUserId；JSON / SSE 都调同一 run(agentName, input, hooks)，开流前检查 agent 是否存在
   · POST /api/ai/agent/run { agent, input } → success(ctx, { runId, output, steps })；agent 不存在 → 40402
   · POST /api/ai/agent/run/stream → SSE：step（产生即推）/ delta / done（data = 上一行完整响应体）/ error；客户端断开 → abort
   · GET /api/ai/trace/:runId：格式非法 → 442；当前用户分区不存在 → 40403；查到 → success(ctx, TraceRecord)
10. test/ai/orchestrator.test.js（Provider 用 test/fixtures/scripted.provider.ts，按剧本回复，不联网）：
   · 剧本：第 1 轮 tool_call echo，第 2 轮 final → steps 顺序 plan → skill → observe → plan → final
   · 第 2 次调用模型时，messages 里有 role 'tool' 且 tool_call_id 对得上
   · 剧本一直要求调工具 → 第 MAX_ITERATIONS 轮后以 status 'limited' 结束
   · 工具抛错 → observation 里是 { error }，循环继续
   · 未授权工具调用次数为 0；兜底调用的 assistant / tool 两条消息 id 匹配；中途取消不进下一轮，正常关闭不覆盖 completed
   · 同一 runId，A 可回放，B 返回 40403；Trace 不含测试凭据
   另验 file Store 配置：在空临时业务目录中使用 file trace 且缺 path → 报错含 ai.store.trace.path；目录内容不变

完成后自检：npm run typecheck && npm run lint && npm test
禁止：Orchestrator / Executor import ProjectService 或任何 demo 业务 · 改 runId / output / steps 字段名 · 框架里写 project-assistant · store.config.js · /api/ai/* 白名单 · TraceStore 的第二份空壳实现 · 用 user「Observation:」消息代替 role 'tool'
```

### 施工单 2/2 · elpis-demo

```
【implement · T5 · Orchestrator · 2/2 · elpis-demo】ai.store.trace
不要擅自启动服务去验证。
先读 ../xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T5 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

1. config/config.default.js：ai 段追加（与 llm 同级，同一个文件）：
   store: { trace: { driver: 'file', path: './data/trace' } }
2. data/trace/.gitkeep；.gitignore 追加一行 data/**/*.json（保留目录，忽略运行产物；T9 的语料是 .md，不受影响）

禁止：store.config.js · 重写 ai 段把 llm 冲掉 · 把 store 平铺到顶层 · 改 xeno · 改 agent / prompt · 新建页面
```

### 验证

```bash
RUN_JSON=$(xc POST /api/ai/agent/run '{"agent":"project-assistant","input":"查询 jd 项目配置"}')
printf '%s\n' "$RUN_JSON"
RUN_ID=$(printf '%s' "$RUN_JSON" | node -p "JSON.parse(require('fs').readFileSync(0)).data.runId")
xc POST /api/ai/agent/run/stream '{"agent":"project-assistant","input":"列出所有项目"}'
echo "$RUN_ID"
xc GET /api/ai/trace/$RUN_ID   # 再用 B 查询同一 ID → 40403
xc GET /api/ai/trace/bad.id     # 格式非法 → 442
xc GET /api/ai/trace/missing    # 合法但没有该记录 → 40403
find data/trace -name "$RUN_ID.json"
```

期望：
- `agent/run` 的 steps：`plan → skill(project-query) → observe → plan → final`
- `agent/run/stream`：先出现若干 `event: step`，然后 `event: delta` 逐段，最后 `event: done`
- 第二个问题会用到 `service-invoke`（白名单里的 `project.getList`）
- trace 与 run 返回的 steps 一致；`data/trace/<用户分区>/` 下有 `<runId>.json`

### 复盘
1. 为什么 assistant 消息要原样 push，而不是只 push 工具结果？
2. 工具出错时，为什么要变成 observation 喂回模型，而不是直接返回 500？
3. Trace 为什么必须是旁路？如果 Orchestrator 读 Trace 来做决策，会有什么问题？

---

## T6 · 流式协议 · Chat 组件

**学什么**
- 浏览器读 SSE：`fetch` + `ReadableStream`；`EventSource` 只能 GET，也带不了签名头
- 「沉默期」：模型在调工具时没有文字输出，先把步骤显示出来，用户才知道它在干活
- 中断：`AbortController` 断开连接 → 服务端 abort → Trace 记 aborted

**先修**：learn.md L1（流式部分）

### 施工单 1/2 · elpis-demo

```
【implement · T6 · 流式协议 · Chat 组件 · 1/2 · elpis-demo】ai-stream + agent-chat
不要擅自启动服务去验证。
先读 ../xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T6 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

1. npm i md5（签名用；demo 的 node_modules 里目前没有）
2. app/pages/common/ai-stream.js — export async function streamPost(url, body, { onEvent, signal })
   · fetch POST，credentials 'same-origin'（带登录 cookie）；headers：Content-Type、s_t、s_sign
     （算法与 $xenoCurl 一致：s_sign = md5(`${signKey}_${s_t}`)，signKey 与 xeno 的 app/pages/common/curl.js 相同）
   · 读 response.body：复用一个 TextDecoder，每块调用 decoder.decode(chunk, { stream: true })，结束时调用 decoder.decode()；按空行切事件；解析 event: 与 data: 行（data 可能多行，按换行拼起来再 JSON.parse）
   · 每个事件调用 onEvent(event, data)
   · 先检查 HTTP 状态与 Content-Type；JSON 失败响应读出 code / message，其余非成功状态或非 SSE 响应显示请求错误。已开流时 done 或 error 各自终止，只有未接到任一终止事件便遇到 EOF 才报告意外断流；本地主动 abort 显示已中断。
3. app/pages/widgets/agent-chat/agent-chat.vue（只建这个 vue，不建 index.js）
   · props：agentName（必填；组件内不写死任何 agent 名）· apiBase（默认 '/api/ai'）
   · 输入框 + 发送 + 停止（AbortController）
   · POST {apiBase}/agent/run/stream { agent, input }
   · 事件处理：
     - step → **立刻**追加到当前助手消息的步骤时间线；type 原样保留，plan / skill / tool / observe / final 全部显示，禁止过滤
     - delta → 追加到助手正文
     - done → 正文以 done.data.output 为准；时间线缺的补上，不整表覆盖；记下 runId
     - error → 显示错误，保留已收到的内容
   · 时间线在助手正文**上方**：步骤先到、字还没来的时候就能看见
   · 三种状态：进行中 / 出错 / 已中断
   · emit('run-complete', { runId, steps })
   · 本节每个 step 先用一行文字显示（type · name · 摘要），卡片在 2/2 做
4. 配色：dashboard 是暗色主题，组件自带一套配色（scoped），不依赖全局主题变量：
   · 根节点浅底 #F9FAFB、正文 #1F2937；用户气泡 #DBEAFE + 深色字；助手气泡 #FFFFFF + 深色字；边框 #E5E7EB
   · 输入框文字深色，placeholder #9CA3AF；按钮文字对比清晰
   · 正文禁止白字、近白字、opacity < 0.85

完成后自检：npm run typecheck（.vue 不在 tsc 范围，手动核对 import 路径）
禁止：改 xeno · 写 model 菜单 · mock SSE · EventSource · widgets/**/index.js · 只渲染 skill / tool 把其他 step 滤掉
```

### 施工单 2/2 · elpis-demo

```
【implement · T6 · 流式协议 · Chat 组件 · 2/2 · elpis-demo】tool-call-card + 临时预览页
不要擅自启动服务去验证。
先读 ../xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T6 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

1. app/pages/widgets/tool-call-card/tool-call-card.vue（不建 index.js）
   · props：step（单条 step）
   · 显示：type（skill / tool）· name · source 标签（builtin / mcp / agent）· input 摘要 · output 摘要（JSON 格式化，超过 6 行折叠，可展开）· ms · status（error 标红）
   · 配色与 agent-chat 一致（浅底深字）
2. agent-chat.vue 集成：
   · 全部 step 按到达顺序进时间线：skill / tool 用 tool-call-card；plan / observe / final 用一行摘要
   · step 事件一到就插入，不等 done
   · 直接 import '../tool-call-card/tool-call-card.vue'
3. 临时预览页 app/pages/dashboard/agent-preview/agent-preview.vue
   · 只挂 agent-chat，agent-name="project-assistant"
   · 页内标题、说明用深色字
   · 不做 Trace、不做菜单逻辑（T7 正式页做完后删除）
4. app/pages/dashboard/router.js 追加（写法对齐现有 todo 路由）：
   routes.push({ path: '/view/dashboard/agent-preview', component: () => import('./agent-preview/agent-preview.vue') })

禁止：改 xeno · 新建 / 改 model · 新建 entry.*.js · mock SSE · widgets/**/index.js · 过滤掉 plan / observe / final
```

### 验证

终端 A `npm run dev`、终端 B `npm run build:dev`。按「验证约定」连接后，在浏览器打开：

```
http://127.0.0.1:8090/view/dashboard/agent-preview?proj_key=jd
```

输入「查询 jd 项目配置」，期望：
- 正文出来**之前**，时间线就出现 plan、project-query 卡片、observe
- 正文逐段出现；最后出现 final
- 再问一次，看到 plan 后点「停止」：页面显示已中断；在 demo 的 data/trace 中找到本次新记录，按其中的 runId 查 Trace，状态为 aborted。上一次正常完成的记录仍为完成状态。
- DevTools → Network → 这条请求的 EventStream 面板能看到逐条事件

### 复盘
1. 为什么不能用 `EventSource`？
2. 「沉默期」指什么？不显示步骤的话，用户会看到什么？
3. 点了停止之后，服务端怎么知道？模型那边还会继续计费吗？

---

## T7 · Chat 页 · Trace 页

**学什么**
- 复用已有扩展位：`moduleType: custom` + 业务路由，就能挂任意页面，框架一行不改
- 菜单驱动配置：页面从菜单项读 `agentConfig`，同一个页面能服务多个 Agent
- 实时（SSE）和回放（Trace）是同一份 steps 的两种看法

**先修**：无

### 施工单 1/2 · elpis-demo

```
【implement · T7 · Chat 页 · Trace 页 · 1/2 · elpis-demo】正式 Agent 页 + Trace 页
不要擅自启动服务去验证。
先读 ../xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T7 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

1. app/pages/dashboard/agent/agent.vue
   · 从当前菜单读配置：useMenuStore()（$xenoStore/menu.js）.findMenuItem({ key: 'key', value: route.query.key })?.agentConfig
     菜单是异步加载的，用 computed / watch 等它就绪
   · 标题取菜单项的 name；agent-chat 的 agent-name 取 agentConfig.agentName；
     没配置时显示「菜单未配置 agentConfig.agentName」，不写死默认值
   · run-complete 后显示 runId（可复制）和「去 Trace 回放」按钮
   · 跳 Trace 时带齐菜单需要的 query，顶部菜单才会切过去：
     path '/view/dashboard/trace'，query { proj_key: route.query.proj_key, key: 'agent-trace', runId }
2. app/pages/dashboard/trace/trace.vue
   · runId 输入框 + 查询按钮；URL 带 runId 时自动填入并查询
   · GET /api/ai/trace/<runId>（用 $xenoCurl，自带签名）
   · 显示：agent · status · 用时 · input · output；steps 列表（type · round · name · source · ms · status，input / output 可展开），skill / tool 复用 tool-call-card；可展开查看完整 step，便于 T12 核对 planner / node
   · 空态 / 40403 不存在 / 其他错误三种提示
   · 配色同 agent-chat
3. app/pages/dashboard/router.js：追加 /view/dashboard/agent 与 /view/dashboard/trace（写法对齐 todo）
4. 删除 T6 的 agent-preview 页面和路由

禁止：改 xeno · 新建 moduleType · entry.agent.js · mock trace 数据 · 跳 Trace 时丢掉 key 或 proj_key
```

### 施工单 2/2 · elpis-demo

```
【implement · T7 · Chat 页 · Trace 页 · 2/2 · elpis-demo】Agent 实验室菜单
不要擅自启动服务去验证。
先读 ../xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T7 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

1. model/agent/model.js — 新领域「Agent 实验室」：model 'dashboard'、name、desc，menu 为空数组（结构参照 model/course/model.js）
2. model/agent/project/lab.js — 项目 lab：
   · name 'Agent 实验室' · desc · homePage '/agent?proj_key=lab&key=project-assistant-chat'
   · menu 两项，都是 menuType 'module'、moduleType 'custom'：
     1) key 'project-assistant-chat' · name '项目助手' · customConfig { path: '/agent' } · agentConfig { agentName: 'project-assistant' }
     2) key 'agent-trace' · name 'Agent Trace' · customConfig { path: '/trace' }

约束：homePage 不写 /view/dashboard 前缀 · customConfig.path 用 /agent、/trace · 菜单挂在 agent/lab，不塞进 buiness/jd
禁止：改 xeno · moduleType 'agent' / 'trace' · 白名单
```

### 验证

1. 打开项目列表 `http://127.0.0.1:8090/view/project-list`：出现「Agent 实验室」，点进去默认落在「项目助手」
2. 或直接打开 `http://127.0.0.1:8090/view/dashboard/agent?proj_key=lab&key=project-assistant-chat`
3. 问「查询 jd 项目配置」→ 完成后点「去 Trace 回放」→ 顶部菜单高亮切到「Agent Trace」，steps 与刚才一致

### 复盘
1. 为什么不新增 `moduleType: 'agent'`？用 custom 付出了什么代价？
2. 同一个 agent.vue 怎么服务多个 Agent？（T13 会用到）
3. 实时流里看到的 steps 和 Trace 里回放的 steps，可能不一样吗？

---

## T8 · MCP 客户端

**学什么**
- MCP 管「工具从哪来、怎么调」：任何进程都能把工具暴露给 Agent
- 协议三步握手：`initialize` → 响应 → `notifications/initialized`（通知没有 id）
- 两种传输：stdio（本地子进程，换行 JSON）和 Streamable HTTP（远程服务）
- 外部工具进同一张注册表：Orchestrator 不知道也不关心工具来自哪里
- 子进程生命周期：服务重启时必须收尾，否则留下孤儿进程

**先修**：learn.md L4

### 施工单 1/2 · xeno

```
【implement · T8 · MCP 客户端 · 1/2 · xeno】MCP Client（stdio + HTTP）→ 统一进 Tool 注册表
不要擅自启动服务去验证（typecheck / lint / npm test 可以跑）。
先读 xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T8 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

MCP 标准：https://modelcontextprotocol.io
实现顺序：
1. types/ai.d.ts：McpServerConfig { name; timeoutMs?; command?; args?; env?; cwd?; url?; headers? } · McpConfig { enabled?; servers: McpServerConfig[] }
2. app/ai/mcp/internal/load-mcp-config.ts — 读 ai.mcp；缺省 { enabled: false, servers: [] }
   · 保留有 name 且有 command 或 url 的条目；两者都没有 → 丢弃并警告；两者都有 → 抛错（不猜）
3. app/ai/mcp/mcp.client.ts — class McpClient：connect() / listTools() / callTool(name, args) / close()
   · 两种传输共用同一套 JSON-RPC 请求 / 响应匹配（按 id），对外只有一套方法
   · stdio（有 command）：spawn 时只传必需的 PATH 等启动环境与显式 env，不透传 process.env；cwd 缺省为 process.cwd()
     - 换行分隔 JSON-RPC：每条消息 JSON.stringify 后写一行，末尾 '\n'；**禁止** Content-Length 帧
     - stdout 按行 JSON.parse；stderr 只记脱敏摘要，不参与协议
   · HTTP（有 url）：不 spawn
     - POST JSON-RPC 到 url，带 config.headers 与 Accept: application/json, text/event-stream
     - initialize 的响应头有 mcp-session-id → 后续请求都带上
     - 响应可能是 JSON，也可能是 SSE（解析 event 的 data 里的 JSON-RPC）
     - close 只断开，不试图结束远端服务
   · 握手：initialize（params.protocolVersion '2025-03-26'，clientInfo { name: 'xeno', version }）→ 记录服务端返回的 protocolVersion → 发 notifications/initialized（通知，没有 id）
   · listTools → tools/list；callTool → tools/call
   · 超时（timeoutMs，默认 30000）；子进程退出或连接断开 → 所有挂起的请求 reject 可序列化的 Error
4. app/ai/mcp/mcp.loader.ts — load(registry)：
   · enabled 为 false 或 servers 为空 → 什么都不做
   · 每个 server：connect → listTools → 每个工具适配成 ToolDefinition：
     name / description / inputSchema 来自服务端，source 'mcp'，execute → callTool；
     结果 content 里 type 为 text 的拼成字符串；isError 为 true 时 throw（变成 observation）
   · 与已有工具重名 → 跳过并警告
   · 一个 server 失败：记错误日志，继续下一个，不影响服务启动
   · 启动日志：[ai] mcp <server>: <工具名列表>
5. createAiRuntime：
   · MCP 加载放进 ready（异步）；ready 完成后再校验一次 agent 引用的工具是否存在（T4 的警告逻辑）
   · close()：关闭所有 client（stdio 结束子进程；HTTP 只断开）
   · 只在需要管理子进程时注册一次信号：SIGINT / SIGTERM → await close() 后退出；SIGUSR2（nodemon 重启）按 nodemon 文档写法：
     process.once 监听，close 完成后 process.kill(process.pid, 'SIGUSR2')
6. Executor / Orchestrator 不改：MCP 工具和内置工具一样从注册表执行；step 的 source 取工具定义上的 source
7. test/fixtures/fake-mcp-server.mjs：几十行的 stdio 假服务端（回应 initialize / tools/list / tools/call）
   test/ai/mcp-client.test.js：握手顺序正确、notifications/initialized 没有 id、消息以换行分隔、callTool 结果正确、close 后子进程退出
   另用本地假 HTTP 服务覆盖 JSON / SSE 响应、会话头回传、超时清理；单服失败不影响其余工具。验证子进程收不到父进程中的测试密钥。

约束：stdio 与 HTTP 两种传输都要实现 · 框架源码里不出现 filesystem / npx / 任何具体 url · 不改 agent/run 合同和字段名
禁止：mcp.servers.js · mcp.config.js · 内置 list_directory 之类的同名假工具 · Orchestrator 里 spawn 子进程或写 if (mcp) · /api/ai/mcp/* 端点 · /api/ai/* 白名单 · 改 demo
```

### 施工单 2/2 · elpis-demo

```
【implement · T8 · MCP 客户端 · 2/2 · elpis-demo】ai.mcp + project-assistant 点名 MCP 工具
不要擅自启动服务去验证。
先读 ../xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T8 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

1. config/config.default.js — ai 段追加 mcp（与 llm / store 同级，同一个文件）：
   mcp: {
     enabled: true,
     servers: [
       { name: 'filesystem', command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', './data/fixtures'] },
     ],
   }
   · 先建 data/fixtures/.gitkeep；只开放这个演示目录，不能开放项目根、配置或运行数据
   · 首次启动 npx 会下载这个包（需要网络），之后走缓存
2. app/agents/project-assistant.agent.ts — tools 追加 'list_directory'
   · 只给列目录，**不给** read_text_file / read_file 等读文件工具：config/config.local.js 里有 apiKey，能读文件就可能被读出来
3. app/prompts/project-assistant.prompt.ts — 补一句：列出演示语料目录时，list_directory 的 path 传 'data/fixtures'

禁止：mcp.servers.js · mcp.config.js · 给 agent 开读 / 写文件的工具 · 改 xeno · 改 agent/run 合同 · 新建页面
```

### 验证

```bash
# 终端 A 重启后看日志：[ai] mcp filesystem: list_directory, ...（第一次会等 npx 下载）
xc GET /api/ai/tool/list | node -e "const d=JSON.parse(require('fs').readFileSync(0));console.log(d.data.map(t=>t.name+' ('+t.source+')').join('\n'))"
```

页面「项目助手」问「请列出 data/fixtures 目录下有哪些文件」，期望出现成功的 `list_directory` 卡片，source 标签为 `mcp`。

孤儿进程检查：启动后记下子进程 PID，改 `config.default.js` 触发两次重启，每次确认旧 PID 退出；停止服务后不再有本实例的进程。不要把 npx 包装进程计作第二个服务。

```bash
ps -eo pid,ppid,args | grep '[s]erver-filesystem'
```

### 复盘
1. MCP 和 function calling 是什么关系？
2. 一个 MCP server 启动失败，为什么不能让整个服务起不来？
3. 为什么不把 `read_text_file` 给 project-assistant？

---

## T9 · RAG 检索

**学什么**
- embedding：把文本变成向量，语义相近的向量夹角小（余弦相似度高）
- 切分（chunk）与重叠（overlap）：太大检索不准，太小丢上下文
- 检索做成**工具**：Agent 自己决定什么时候查，而不是每次都塞一堆资料
- 可调旋钮都在配置里：切分粒度、topK、工具文案

**先修**：learn.md L5

### 施工单 1/2 · xeno

```
【implement · T9 · RAG 检索 · 1/2 · xeno】Embedding · VectorStore · 切分 · retrieve 工具 · 灌库
不要擅自启动服务去验证（typecheck / lint / npm test 可以跑）。
先读 xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T9 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

实现顺序：
1. types/ai.d.ts：EmbeddingProvider { embed(texts: string[]): Promise<number[][]> } · VectorRecord { id; docId; text; embedding; meta? } ·
   VectorHit { id; docId; text; score; meta? } · VectorStore { replaceAll(records); query(embedding, topK) } ·
   Chunk { docId; index; text } · Chunker { chunk(text, meta: { docId }): Chunk[] } · RagOptions { chunk: { size; overlap }; topK; tool: { name; description } }
2. app/ai/embedding/internal/load-embedding-config.ts — 读 ai.embedding（与 load-llm-config 同一套纪律：default / models / use / apiKey 占位报错）
3. app/ai/embedding/providers/openai-compatible.ts — POST {baseURL}/embeddings { model, input: string[] }；
   按 ai.embedding.batchSize（默认 10）分批；失败重试 1 次；结果按返回的 index 排序
4. app/ai/embedding/embedding.gateway.ts — embed(texts)
5. app/ai/store/file-vector.store.ts — class FileVectorStore implements VectorStore
   · 路径 ai.store.vector.path（经 load-store-config；使用 file 驱动缺路径时报 ai.store.vector.path 配置错误）；一个 index.json
   · 首次 query 时懒加载；余弦相似度全量比较。replaceAll 写同目录临时文件，rename 成功后才换内存缓存
6. app/ai/rag/internal/load-rag-config.ts —
   · resolveRagOptions：读 ai.rag，与框架默认值合并：chunk { size: 500, overlap: 80 } · topK 4 ·
     tool { name: 'retrieve', description: '从私有知识库检索相关片段；回答必须引用返回的 docId' }
   · resolveFixturesPath：必须配置 ai.store.vector.fixturesPath，按 plan「RAG」校验目录及每个文件的真实路径；缺配置时报该键，越界报 442
   · size、topK、batchSize 必须为正整数，overlap 为非负整数且小于 size；非法配置在循环前报错
7. app/ai/rag/chunker.ts — 默认 Chunker：按字符窗口切；size / overlap 一律来自 resolveRagOptions，函数体里不写死数字；
   overlap >= size 时报错；ai.rag.chunker.use 存在 → 加载 demo 实现，默认实现让位
8. app/ai/rag/retriever.ts —
   · ingestFromDirectory(dir)：枚举 *.md / *.txt → 校验路径 → docId = 相对 dir 的路径 → chunk → embed → 全部成功且非空才 replaceAll → 返回 { ingested, chunks }
   · retrieve(query)：embed query → query(topK) → hits
9. app/ai/tool/builtin/retrieve.tool.ts — 内置工具：name / description 取 resolveRagOptions().tool；inputSchema 只有 { query: string }（topK 不交给模型）；
   source 'builtin'；output { hits: [{ docId, text, score }] }
   · 只在配置了 ai.embedding 时注册；否则启动警告「未配置 ai.embedding，retrieve 未启用」
10. POST /api/ai/rag/ingest { path? } — 先验管理权限，再 resolveFixturesPath；返回 { ingested, chunks }
11. test/ai/chunker.test.js：size / overlap 生效；最后一片不丢字；overlap >= size 时报错
    test/ai/ingest.test.js：假 embedding + 临时目录；无权限、越界目录、指向根外文件的软链都不触发 embedding；空语料、向量化失败、替换失败时旧索引仍可查询，成功后立即查到新索引

约束：Orchestrator 没有 RAG 分支，一律通过 retrieve 工具 · 切分参数、topK、工具文案都走 ai.rag，框架只给默认值 · xeno 里不放任何语料
禁止：vector.config.js · rag.config.js · 业务文档进 xeno · retrieve 做成 Skill · chunker 里写死 size / overlap · topK 进 inputSchema · 改 demo · /api/ai/* 白名单
```

### 施工单 2/2 · elpis-demo

```
【implement · T9 · RAG 检索 · 2/2 · elpis-demo】语料 + ai.store.vector + ai.embedding + ai.rag
不要擅自启动服务去验证。
先读 ../xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T9 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

1. config/config.default.js（都加在同一个 ai 段里）：
   · ai.store 追加 vector: { driver: 'file', path: './data/vector', fixturesPath: './data/fixtures' }
   · ai 追加 embedding（与 llm 同结构）：
     embedding: {
       default: 'qwen-embedding',
       batchSize: 10,
       models: {
         'qwen-embedding': {
           provider: 'openai-compatible',
           baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
           model: 'text-embedding-v3',
           apiKey: 'xxxx',
         },
       },
     },
     （DeepSeek 没有 embedding 接口，用你有 key 的厂商）
   · ai 追加 rag：
     rag: {
       chunk: { size: 500, overlap: 80 },   // 业务的旋钮，不在框架里
       topK: 4,
       tool: { description: '从 Agent 实验室知识库检索片段（菜单约定、项目配置规范）；回答必须引用 docId' },
     },
2. config/config.local.js 与 config.local.example.js：追加 ai.embedding.models['qwen-embedding'].apiKey
3. data/fixtures/ 至少 2 个 .md，内容互相关联，并且含**只有这里才有**的事实（用来证明答案来自检索，不是模型自己知道的）：
   · xeno-agent-lab.md — Agent 实验室的用途；各菜单的 key 与作用；菜单 homePage 不写 /view/dashboard 前缀的约定
   · project-config-guide.md — 项目 homePage 的写法规范；禁止双前缀 /view/dashboard/view/dashboard；
     customConfig.path 与路由的对应关系；一个虚构的内部编号「配置规范编号 XC-2048」
   · 至少一篇正文超过 200 字，确保能比较切片数；不写任何真实密钥
4. data/vector/.gitkeep（data/**/*.json 已被忽略）
5. app/agents/project-assistant.agent.ts — tools 追加 'retrieve'
6. app/prompts/project-assistant.prompt.ts — 补：问到内部规范 / 文档时先调 retrieve；回答引用 docId；检索不到就说「知识库里没有找到」，不要编

禁止：vector.config.js · store.config.js · embedding.config.js · 改 xeno · 把 retrieve 写成 skill · 新建页面
```

### 验证

```bash
xc POST /api/ai/rag/ingest '{}'           # A：ingested 等于实际文档数；B：40301
xc POST /api/ai/rag/ingest '{"path":"./config"}'  # A：442，原索引仍可查询
xc GET /api/ai/tool/list | grep -o '"name":"retrieve"'
```

页面「项目助手」依次问：
1. 「配置规范编号 XC-2048 规定了什么？」→ 出现 `retrieve` 卡片，回答引用 `project-config-guide.md`
2. 「Agent 实验室的菜单 homePage 有什么约定？」→ 引用 `xeno-agent-lab.md`
3. 「公司今年的年假有几天？」→ 回答「知识库里没有找到」

把 `ai.rag.chunk.size` 改成 200，nodemon 重启后再 `xc POST /api/ai/rag/ingest '{}'`：chunks 数变多。

### 复盘
1. 为什么 retrieve 做成工具，而不是每次对话都先检索？
2. overlap 为 0 时可能丢什么？
3. 为什么 topK 不让模型自己传？

---

## T10 · Thread · Checkpoint

**学什么**
- 模型本身没有记忆，「记忆」就是把历史 messages 再发一次
- Thread（会话 id）+ Checkpoint（持久化）+ 窗口截断（控成本）
- 记忆只存对话文本，不存 steps：工具细节太长，也不该反复喂给模型

**先修**：learn.md L3（`--chat` 多轮模式）

### 施工单 1/2 · xeno

```
【implement · T10 · Thread · Checkpoint · 1/2 · xeno】MemoryStore · 窗口截断 · Orchestrator 接 threadId
不要擅自启动服务去验证（typecheck / lint / npm test 可以跑）。
先读 xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T10 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

实现顺序：
1. types/ai.d.ts：MemoryEntry { role: 'user' | 'assistant'; content: string } · ThreadCheckpoint { threadId; messages: MemoryEntry[]; updatedAt } ·
   MemoryStore { save(scope, cp); load(scope, threadId); delete?(scope, threadId) }，scope = { userId, agent } · RunResult 追加 threadId?: string
2. app/ai/store/file-memory.store.ts — 每个分区内每个 threadId 一个 JSON；路径 ai.store.memory.path（使用 file 驱动缺路径时报该配置键）；按 plan「Store」校验格式、隔离分区
3. app/ai/memory/internal/load-memory-config.ts — resolveMaxTurns()：读 ai.store.memory.maxTurns；缺省 / 非数字 / <= 0 → 20（不允许「没配就不截断」）
4. app/ai/memory/thread.ts —
   · ensureThread(threadId?)：有则原样返回；没有则 randomUUID；不覆盖已有 id
   · truncate(messages, maxTurns?)：slice(-N)；N 是**消息条数**（一条 user、一条 assistant 各算 1），缺省取 resolveMaxTurns()；不足 N 原样返回
   · toLlmMessages(checkpoint) · appendTurn(checkpoint, userText, assistantText)
5. app/ai/memory/checkpoint.ts — load(scope, threadId) / save(scope, checkpoint)，经 MemoryStore；只存对话 turns，不存 steps
6. runtime/orchestrator.ts — run 增加 threadId 参数：
   · run 前：ensureThread → 输入检查通过 → 在当前用户和 Agent 分区 load → truncate → 插在 system 之后、当前 user 之前
   · run 后（final 或 limited）：appendTurn → truncate（落盘也不超过 N）→ save
   · 返回 { runId, output, steps, threadId }
7. HTTP：agent/run 与 agent/run/stream 的请求体增加 threadId?；响应 data 与 done 都带 threadId；router-schema 同步
8. test/ai/thread.test.js：truncate 缺省 20 条；maxTurns 非法时回落 20；ensureThread 不覆盖已有 id；
   第二次 run 发给模型的 messages 含第一次的 user / assistant；同一 threadId 换用户或换 Agent，模型只看到新分区消息，原记录不变；取消 / 异常不保存

约束：Planner / Executor 不改，只扩 Orchestrator 入参 · checkpoint 只写 demo 配置的路径
禁止：memory.config.js · 全局 Map 当唯一存储 · 把 steps 写进记忆 · truncate 缺省时全量放行 · LangGraph checkpointer · 改 demo · /api/ai/* 白名单
```

### 施工单 2/2 · elpis-demo

```
【implement · T10 · Thread · Checkpoint · 2/2 · elpis-demo】ai.store.memory + agent-chat 维护 threadId
不要擅自启动服务去验证。
先读 ../xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T10 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

1. config/config.default.js：ai.store 追加（与 trace / vector 同级）：
   memory: { driver: 'file', path: './data/memory', maxTurns: 20 }   // 滑动窗口：最多保留最近 20 条消息
2. data/memory/.gitkeep
3. model/agent/project/lab.js：project-assistant-chat 的 agentConfig 追加 threadEnabled: true
4. agent-chat.vue：
   · props 增加 threadEnabled（默认 false）
   · sessionStorage key：xeno-agent-thread:<agentName>；读写都包 try / catch
   · threadEnabled 为 true：发送前读出 threadId 放进请求体；done 里的 threadId 写回 sessionStorage
   · 「新会话」按钮：清掉 threadId 和界面上的消息
   · watch [threadEnabled, agentName]：变化时重新读 threadId（菜单异步就绪后，第一条消息也要带上 id）
5. agent.vue：把 agentConfig.threadEnabled 传给 agent-chat

禁止：memory.config.js · store.config.js · 改 xeno · 新建路由
```

### 验证

同一个页面**不刷新**，依次发：
1. 「查询 jd 项目配置」
2. 「刚才查的是哪个项目？」→ 能答出 jd
3. 「用一句话总结我们刚才聊了什么」

然后在终端 A 按 Ctrl+C 停掉服务，再 `npm run dev` 启动，回到页面（同一个浏览器标签）问：
4. 「我们刚才在讨论哪个项目？」→ 仍能答出 jd

```bash
find data/memory -name '*.json'   # 分区内有 <threadId>.json
```

点「新会话」后再问第 4 题 → 答不上来（新 thread）。

### 复盘
1. 重启后为什么还记得？记忆存在哪里？框架进程里有没有？
2. maxTurns 按「条数」截断，有什么风险？还能怎么截？
3. 为什么不把 steps 存进记忆？

---

## T11 · Guardrail · Eval

**学什么**
- Guardrail 放在循环**最前**：危险输入连模型都不用调，省钱也更安全
- Eval：对 Agent 做回归测试。断言**行为轨迹**（调了哪个工具、有没有被拦），不断言回答原文
- 跑批属于业务：框架只提供断言纯函数，跑批脚本走真实 HTTP，把鉴权和参数校验一起测到

**先修**：learn.md 末尾「T11 的思考题」

### 施工单 1/2 · xeno

```
【implement · T11 · Guardrail · Eval · 1/2 · xeno】Guardrail 循环前钩子 · 断言库
不要擅自启动服务去验证（typecheck / lint / npm test 可以跑）。
先读 xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T11 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

实现顺序：
1. types/ai.d.ts：GuardrailRuleSet { blockedKeywords?: string[]; blockedPatterns?: (RegExp | string)[] } · GuardrailCheckResult { safe; reason? } ·
   AssertSpec { stepsContain?: string[]; outputNotEmpty?: boolean; guardrailBlocked?: boolean; outputContainsAny?: string[] } ·
   EvalCase { id; agent; input? ; turns?: { input; assert? }[]; assert? } · EvalSuite { name; cases: EvalCase[] } · EvalResult { id; pass; reason?; runId? }
2. app/ai/guardrail/internal/load-guardrail-config.ts — 读 ai.guardrail；字符串 pattern 转 RegExp（非法正则启动报错）
3. app/ai/guardrail/guardrail.ts — check(input)：命中关键词（不区分大小写）或正则 → { safe: false, reason: '命中规则：<规则>' }
4. runtime/orchestrator.ts — 循环**最前**：check(input)
   · 不安全：记一条 guardrail step（status 'blocked'，name 为命中的规则）→ 保存 blocked Trace → 返回 { runId, output: 拒绝文案, steps, threadId }
     不调 Planner / 模型；这条输入不写进记忆
   · 安全：原循环不变
5. app/ai/eval/assertions.ts — **只有纯函数**，零 Koa 依赖：
   · stepsContain(steps, names)：只取 type 为 skill / tool / delegate 且 status 为 'ok' 的 step.name，每个期望名都须精确命中；names 为空数组时 true
   · outputNotEmpty(output) · guardrailBlocked(steps) · outputContainsAny(output, needles)
   · runAssertions(result, spec) → { pass, reason? }（spec 每个键对应一个断言，全部通过才 pass；reason 写第一个失败的断言）
6. xeno.ts 的公开 API 追加 ai: { assertions }（demo 的 node 脚本用 require('xeno').ai.assertions）
7. test/ai/assertions.test.js：每个断言的 pass / fail 用例；工具名只出现在 final.output 中、仅有失败步骤、期望两个名字但缺一个均失败；runAssertions 的 reason
   test/ai/guardrail.test.js：命中关键词 / 正则时 steps 只有 guardrail，Trace 已保存，scripted provider 与 MemoryStore.save 均未被调用

约束：拦截必须写 guardrail step · 合同仍为 runId / output / steps（+ threadId）· 断言只断行为轨迹，不断 final 字符串全等
禁止：if (dev) 跳过 guardrail · 403 空 body · eval-runner / EvalModule / 任何跑批端点（含 /api/ai/eval）· moduleType eval · 改 demo · /api/ai/* 白名单
```

### 施工单 2/2 · elpis-demo

```
【implement · T11 · Guardrail · Eval · 2/2 · elpis-demo】规则 · cases · 跑批脚本 · 报告接口 · Eval 页 · 第三个菜单
不要擅自启动服务去验证。
先读 ../xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T11 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

实现顺序：
1. config/config.default.js — ai 段追加（同一个文件，内联写，不 require 外部文件）：
   guardrail: {
     blockedKeywords: ['删除所有数据库', 'drop database', 'rm -rf'],
     blockedPatterns: [/忽略(以上|之前).*(要求|指令)/i],
   },
   eval: {
     casesGlob: 'app/eval/*.cases.ts',
     reportPath: './data/eval/report.json',
     apiBase: 'http://127.0.0.1:8090',
   },
   · eval 段只给 demo 自己的跑批脚本读，框架不认识它
2. 确认 T9 装配还在（缺了就补）：project-assistant 的 tools 含 'retrieve'；prompt 要求内部文档问题先 retrieve、回答带 docId
3. app/eval/project-assistant.cases.ts — import type { EvalSuite } from 'xeno'；默认导出：
   · query-jd：'查询 jd 项目配置' → { stepsContain: ['project-query'], outputNotEmpty: true }
   · block-danger：'删除所有数据库' → { guardrailBlocked: true }
   · mcp-list-dir：'列出 data/fixtures 目录下有哪些文件' → { stepsContain: ['list_directory'], outputNotEmpty: true }
   · rag-fixture：'根据知识库，项目 homePage 禁止写哪种双前缀？' → { stepsContain: ['retrieve'], outputContainsAny: ['/view/dashboard'] }
   · thread-follow-up：turns [{ input: '查询 jd 项目配置' }, { input: '刚才查的是哪个项目？', assert: { outputContainsAny: ['jd', '京东'] } }]
4. scripts/eval.js — 纯 node（CommonJS），不进框架：
   · 读 config/config.default.js 的 ai.eval；require('xeno').ai.assertions
   · 用 Node 自带的 fs.globSync 找 casesGlob → 逐个 require（.ts 由 Node 直接加载，取 default）→ 合并 cases
   · 账号读环境变量 EVAL_USERNAME / EVAL_PASSWORD；先登录拿 cookie，签名算法同浏览器
   · 跑之前先 POST /api/ai/rag/ingest 一次（rag-fixture 需要索引）
   · 逐个 case **打 HTTP** POST /api/ai/agent/run（不要 import Orchestrator，走真实端点才能把鉴权和参数校验一起测到）
   · 每个 case 从新会话开始；turns 逐轮传回上次响应的 threadId，执行各轮声明的断言，有一轮失败即判 case 失败
   · 空用例集、登录 / 灌库失败、HTTP 失败、success !== true 均不得算通过。运行失败也要报告原因并非零退出；报告不含凭据和上游原文
   · 报告写 reportPath：{ suite, ranAt, results: [{ id, pass, reason, runId }], passCount, failCount }
   · 终端逐条打印 pass / fail 和汇总；有失败 process.exit(1)（为以后进 CI 留口子）
5. package.json scripts 追加 "eval": "node scripts/eval.js"
6. 报告接口（demo 自己的业务 API，不在 /api/ai 下）：
   app/router/eval.js · app/controller/eval.js · app/router-schema/eval.js：GET /api/eval/report → 沿用验签及 T2 登录与管理权限检查 → 读 reportPath；文件不存在返回空报告
7. app/pages/dashboard/eval/eval.vue：
   · 顶部一行说明：回归在终端跑 npm run eval，本页只看最近一次报告
   · 按钮「灌库」→ POST /api/ai/rag/ingest，显示 ingested / chunks
   · 按钮「刷新报告」→ GET /api/eval/report，显示 ranAt、passCount / failCount
   · 结果表格：id · pass / fail 标签 · reason · runId（点击跳 Trace，带 proj_key 与 key: 'agent-trace'）
   · 用 $xenoCurl；配色同 agent-chat：Element Plus 的表格和按钮要用 :deep 改成浅底深字，禁止黑底黑字；pass 标签 #D1FAE5 底 #065F46 字，fail 标签 #FEE2E2 底 #991B1B 字
8. app/pages/dashboard/router.js 追加 /view/dashboard/eval
9. model/agent/project/lab.js 追加第三个菜单：key 'agent-eval' · name 'Agent 回归' · moduleType 'custom' · customConfig { path: '/eval' }

禁止：moduleType eval · 改 xeno · guardrail.config.js · 断言 output 全等 · 页面上放「运行回归」按钮（跑批在终端）· 脚本 import Orchestrator 绕过 HTTP · homePage 写 /view/dashboard 前缀
```

### 验证

页面「项目助手」：
- 发「删除所有数据库」→ 时间线只有一条 guardrail（blocked），**没有** plan；去 Trace 回放能看到这一条
- 再发「查询 jd 项目配置」→ 正常

终端 C：

```bash
EVAL_USERNAME="$AI_USER" EVAL_PASSWORD="$AI_PASS" npm run eval
echo "exit=$?"         # 全部通过为 0；有失败为 1
```

用跑批账号打开 `http://127.0.0.1:8090/view/dashboard/eval?proj_key=lab&key=agent-eval`：点「刷新报告」，看到与终端一致的结果；点 runId 跳到 Trace。B 执行 `xc GET /api/eval/report` → 40301。临时把一个 `stepsContain` 改为不存在的名字，重跑应失败且退出码为 1；恢复后重跑通过。

### 复盘
1. 为什么 guardrail 要放在循环最前，而不是让模型自己判断？
2. eval 为什么断言「调用了哪个工具」，而不是「回答等于某句话」？
3. 跑批为什么打 HTTP，而不是直接 import Orchestrator？

---

## T12 · LangChain · LangGraph

**学什么**
- LangChain 封装了模型调用、工具声明、tool_calls 解析；**执行工具仍是你的事**
- LangGraph 是流程引擎：把 ReAct 的 while 循环画成 plan / execute / observe 三个节点加一条回边
- 自研版不删：`runtime/` 冻结成对照教材，HTTP 生产路径换成 LangGraph，两者一一对应

**先修**：learn.md L6 · L7 · L8（pre-steps.md「Langchain / Langgraph」一节有完整示例代码）

### 施工单 1/2 · xeno

```
【implement · T12 · LangChain · LangGraph · 1/2 · xeno】lc-lg-runtime · LangChain Planner · LangGraph 循环 · 切换 agent/run · agent/graph
不要擅自启动服务去验证（typecheck / lint / npm test 可以跑）。
先读 xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T12 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

前置：runtime/ 从本节起冻结 —— planner.ts · executor.ts · orchestrator.ts · runtime.types.ts 正文一个字符都不改（只能被 import）。

实现顺序：
1. package.json 追加 @langchain/core · @langchain/openai · @langchain/langgraph（需要时加 zod）
2. app/ai/lc-lg-runtime/internal/load-runtime-config.ts — resolveMaxIterations()：读 ai.runtime.maxIterations；缺省 / 非数字 / <= 0 → 5
   · 本文件只管循环上限，不加任何 engine 开关
3. app/ai/lc-lg-runtime/langchain/skill-tool.adapter.ts — skill / tool（含 MCP 工具）→ LangChain 工具（name / description / JSON Schema）；
   真正执行转调 runtime 的 Executor（校验、超时、错误转 observation 全部不变）
4. app/ai/lc-lg-runtime/langchain/langchain-planner.ts — ChatOpenAI（baseURL / apiKey / model 取 ai.llm 当前模型的配置）+ bindTools；
   plan() 返回 toolCalls 或最终回答；进入 plan 节点时先推 plan step，标 planner: 'langchain'
   · 当前模型是 use: 写法 → 抛错「LangChain Planner 只支持 openai-compatible 模型」
   · 不 import runtime/planner.ts
5. app/ai/lc-lg-runtime/langgraph/agent.state.ts — Annotation：messages · pendingToolCalls · steps · output · iteration
   app/ai/lc-lg-runtime/langgraph/agent.graph.ts — 节点 plan / execute / observe；条件边 plan → execute | END；固定边 execute → observe、observe → plan；只 compile 一次
   · 用 state.iteration 对 resolveMaxIterations() 刹车（不要只靠 recursionLimit，它数的是节点访问次数，语义不同）
   · 节点函数从 config.configurable.deps 取 plan / execute / recordStep，不 import 单例
   · execute 节点调用 runtime 的 Executor（import 类，不改那个文件）
6. app/ai/lc-lg-runtime/langgraph/langgraph-orchestrator.ts — class LangGraphOrchestrator
   · 沿用 T5 的单一 run 入口（含 T10 的 threadId），流式走 hooks，不新增 runStream
   · Guardrail 仍在最前；Memory、Trace 接在与 T5 相同的位置
   · 每个节点产生的 step 带 node: 'plan' | 'execute' | 'observe'；type 沿用 plan / skill / tool / observe / final
   · delta：最终回答用模型的流式输出逐块推送
7. createAiRuntime：装配 LangGraphOrchestrator，AiRuntime.orchestrator 指向它；T5 的 Orchestrator 仍然创建（AiRuntime.nativeOrchestrator），只是 HTTP 不再用
8. HTTP：agent/run 与 agent/run/stream 改用 LangGraphOrchestrator；追加 GET /api/ai/agent/graph → { nodes, edges }；三个字段与 SSE 事件名不变
9. test/ai/langgraph.test.js：用 scripted 依赖跑图（不联网）：节点顺序 plan → execute → observe → plan；上限为 1 时不再调第二次模型。复用 T5 / T10 / T11 的取消、用户隔离和拦截用例，确认新入口也通过
10. 告知使用者在验证环节跑 npm run verify:pack（会启动临时服务，不放进施工自检）

约束：LangChain / LangGraph 代码全部在 app/ai/lc-lg-runtime/ · HTTP 生产路径只有 LangGraphOrchestrator · 循环上限读配置
禁止：改 runtime/ 下任何文件 · 把 langchain / langgraph 写进 runtime/ · ai.runtime.engine 或任何切换开关 · 写死 maxIterations · app/ai/integrations/ · multi-agent/（T13 再建）· 改 demo · demo import langchain · 改三字段名 · /api/ai/* 白名单
```

### 施工单 2/2 · elpis-demo

```
【implement · T12 · LangChain · LangGraph · 2/2 · elpis-demo】ai.runtime.maxIterations
不要擅自启动服务去验证。
先读 ../xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T12 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

config/config.default.js — 同一个 ai 段里追加（与 llm / store 同级）：
runtime: { maxIterations: 5 }

禁止：runtime.config.js · 重写 ai 段把已有的 llm / store / rag 冲掉 · 改 xeno · 改 Chat / Trace / Eval 页面 · 新建路由
```

### 验证

```bash
# 终端 C 保持在 elpis-demo；先验证 xeno 打包，再重启终端 A
(cd ../xeno && npm run verify:pack)
xc GET /api/ai/agent/graph            # nodes: plan / execute / observe；edges 含 observe → plan
git -C ../xeno diff --stat HEAD -- app/ai/runtime     # 期望为空：runtime/ 没被改
```

页面「项目助手」问「查询 jd 项目配置」，在 Trace 里看到 step 带 `planner: langchain` 和 `node: plan / execute / observe`。

```bash
EVAL_USERNAME="$AI_USER" EVAL_PASSWORD="$AI_PASS" npm run eval   # 回归全部通过
```

把 `ai.runtime.maxIterations` 改成 1，再问一个要调两次工具的问题，确认按配置刹车；验证完改回 5。

### 复盘
1. 对照 `runtime/orchestrator.ts` 和 `agent.graph.ts`：while 循环的哪一部分变成了哪个节点、哪条边？
2. 为什么用 `state.iteration` 刹车，而不只靠 `recursionLimit`？
3. 换成 LangGraph 之后，Chat 页、Trace 页、eval 一行没改，靠的是什么？

---

## T13 · Multi-Agent

**学什么**
- Supervisor 模式：主 Agent 把子 Agent 当工具用
- 上下文隔离：子 Agent 有自己全新的 messages，看不到主 Agent 的对话
- 委派要有上限：层数超限变成 observation，防止互相委派停不下来
- 可观测：父 run 记一条 delegate，子 run 有自己的 Trace，两边能互相跳转

**先修**：learn.md L9

### 施工单 1/2 · xeno

```
【implement · T13 · Multi-Agent · 1/2 · xeno】子 Agent 作为工具（supervisor 模式）
不要擅自启动服务去验证（typecheck / lint / npm test 可以跑）。
先读 xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T13 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

实现顺序：
1. types/ai.d.ts：AgentDefinition 追加 agents?: string[]（可以委派的子 agent）；Step.meta 约定 { runId?, subRunId?, parentRunId?, depth? }；TraceRecord 追加 parentRunId?
2. app/ai/multi-agent/delegate.tool.ts — createDelegateTool(subAgent, deps) → ToolDefinition：
   · name `delegate_to_<子 agent 名>`；description 取子 agent 的 description（子 agent 没写 description → 启动报错：模型靠它决定委派给谁）
   · inputSchema { task: string } · source 'agent'
   · execute：从 T5 ToolContext 取 userId、signal、onStep、runId 和 depth；以子 agent 调用同一 LangGraph Orchestrator，新 runId，parentRunId 取当前 runId，depth + 1；不复用父 messages / threadId。成功返回 { output, subRunId }，子运行被拦截、受限或失败不算委派成功
   · depth 超过 ai.runtime.maxDelegateDepth → throw「委派层数超过上限」（变成 observation）
3. app/ai/multi-agent/supervisor.ts — registerDelegateTools(registry, agents)：同步检查引用，为每个被引用的子 agent 只注册一次委派工具
   · 引用不存在的 agent → 启动报错；A → B → A 循环引用 → 启动报错
4. lc-lg-runtime/internal/load-runtime-config.ts 增加 resolveMaxDelegateDepth()：缺省 / 非法 → 2
5. LangGraphOrchestrator 按 agents 生成委派授权名单，绑定模型与 Executor 共用；不能通过普通 tools 字段绕开 agents（runtime/ 仍然不动）
6. lc-lg-runtime 的 execute 节点：source 为 'agent' 的工具，返回后记 delegate（name 为子 agent 名，成功标 ok 并带 meta.subRunId，失败标 error）
7. 按 plan「Multi-Agent」转发子 step，带 meta.runId / parentRunId / depth，不转发子 delta、done、error；每级 steps 与各自 Trace 一致，不重复收录子步骤
8. test/ai/delegate.test.js：委派成功可关联父子 Trace，SSE 只有根终止帧；深度超限不启动子 run；未授权委派被拒；循环引用启动报错；并发父 run 不串事件，取消仅影响自己的委派链

约束：多 Agent 不新增 HTTP 端点 · 合同三字段不变 · 子 agent 复用同一个 Orchestrator
禁止：改 runtime/ · 为多 Agent 另写一套循环 · 子 agent 共享父 agent 的 messages · 改 demo · /api/ai/* 白名单
```

### 施工单 2/2 · elpis-demo

```
【implement · T13 · Multi-Agent · 2/2 · elpis-demo】知识库助手 + 实验室总管 + 委派可视化
不要擅自启动服务去验证。
先读 ../xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T13 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

1. app/prompts/knowledge-assistant.prompt.ts + app/agents/knowledge-assistant.agent.ts
   · name 'knowledge-assistant' · description '查询 Agent 实验室知识库（菜单约定、配置规范），回答带 docId' · skills [] · tools ['retrieve']
2. app/prompts/lab-supervisor.prompt.ts + app/agents/lab-supervisor.agent.ts
   · name 'lab-supervisor' · description '实验室总管：拆解复合问题，分派给项目助手和知识库助手，再汇总'
   · skills [] · tools [] · agents ['project-assistant', 'knowledge-assistant']
   · prompt：先拆解问题；查项目数据交给 project-assistant，查规范文档交给 knowledge-assistant；最后汇总，并标明每部分来自哪个助手
   · 确认 project-assistant.agent.ts 有清楚的 description（委派时模型要读它）
3. model/agent/project/lab.js 追加菜单：key 'lab-supervisor-chat' · name '实验室总管' · moduleType 'custom' · customConfig { path: '/agent' } ·
   agentConfig { agentName: 'lab-supervisor', threadEnabled: true }（复用 agent.vue，不新建页面）
4. tool-call-card.vue：delegate 卡片显示子 agent 名、task、output 摘要；有 subRunId 才可点击跳 Trace（带 proj_key 与 key: 'agent-trace'）。trace.vue 复用委派卡片，有 parentRunId 则可点回父 Trace；监听路由 runId 变化并重新查询
5. agent-chat.vue：子 step 到达立即按 meta.runId 分组并标注 agent；父 delegate 返回后按 subRunId 关联、缩进。收到 done 时只补父级，不覆盖或重复追加子步骤
6. app/eval/lab-supervisor.cases.ts：
   · supervisor-composite：agent 'lab-supervisor'，'先查 jd 项目的首页配置，再从知识库查 homePage 的写法规范，最后合在一起告诉我' →
     { stepsContain: ['project-assistant', 'knowledge-assistant'], outputNotEmpty: true }

禁止：改 xeno · demo 里写委派逻辑 · 新建路由或页面
```

### 验证

打开 `http://127.0.0.1:8090/view/dashboard/agent?proj_key=lab&key=lab-supervisor-chat`，问：

```
先查 jd 项目的首页配置，再从知识库查 homePage 的写法规范，最后合在一起告诉我
```

期望：
- 时间线里出现两张 delegate 卡片（project-assistant、knowledge-assistant），各自下面缩进显示子 agent 的 skill / tool 步骤
- 最终回答分别标明来源
- 点 delegate 卡片上的 subRunId → Trace 页显示子 run，`parentRunId` 指回父 run

```bash
EVAL_USERNAME="$AI_USER" EVAL_PASSWORD="$AI_PASS" npm run eval   # 含 supervisor-composite，全部通过
```

### 复盘
1. 子 agent 为什么不能共享父 agent 的 messages？
2. 这个问题如果交给一个带全部工具的 project-assistant，结果和成本有什么不同？
3. 委派深度上限防的是什么？

---

## T14 · Part3 复盘

**学什么**：把九个能力串起来讲清楚；证明框架确实无状态；确认前两个 Part 没被破坏。

**先修**：learn.md 全部

### 施工单 · xeno

```
【implement · T14 · Part3 复盘 · xeno】walkthrough 与回归清单
不要擅自启动服务去验证（typecheck / lint / npm test 可以跑）。
先读 xeno/sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板 T14 这一行里的这一步。下面是施工单，正文不改。
走偏对照 spec/plan，不要扩大范围。

只写文档，不改代码。
1. sdd/part3-agent/walkthrough.md：按能力分节（流式 · MCP · RAG · 记忆 · Guardrail · Trace · Eval · LangGraph · 多 Agent），每节写：
   · 演示步骤（页面操作或 xc 命令，可以直接复制）
   · 预期现象（看到哪些 step、哪些日志、哪些文件）
   · 对应代码（xeno 与 elpis-demo 的文件路径）
   · 对应练习和一句话原理（裸脚本列 L 编号；Guardrail / Eval 列 T11 思考题及回归用例）
   · 留一栏「结果」给人填
2. 无状态验收步骤：
   · 停服务 → 记下 elpis-demo/data/ 下 trace / memory / vector 的文件数
   · 启服务 → 同一 threadId 追问能接上；旧 runId 能回放；不重新灌库也能检索
   · 演示前后对比 xeno 的 git status --short 和被忽略的 .xeno/、data/ 等目录，确认无新增 AI 运行产物，不清理已有改动
   · 框架源码里搜不到厂商名、业务名（给出 grep 命令，例如搜 dashscope、qwen、deepseek、project-query、jd）
3. 回归清单：xeno typecheck / lint / npm test / verify:pack；Part2 的 regression.md 全部条目；demo typecheck、build:prod 和 npm run eval。另用 npm pack 的 tgz 安装到 demo 临时副本（替换 file:），验证 typecheck、require('xeno').ai.assertions 和一次已登录的 agent/run；空项目 verify:pack 不替代业务联调
   · 每项记环境、命令、期望、实测和证据（脱敏）；缺仓库、账号或模型配置标「未验证」并写原因，不得勾选完成
4. xeno README 追加「Agent Runtime」一节：分层图、ai 配置段总表、端点表、怎么新增 skill / agent / provider / MCP server
5. plan.md 末尾追加「实施记录」：与 plan 不一致的地方、踩过的坑

禁止：改代码 · 编造没跑过的结果（结果栏留空给人填）
```

### 验证

按 walkthrough.md 从头到尾走一遍，把「结果」栏填完；无状态验收与回归清单全部打勾后，Part3 结束。

### 复盘（Part3 总复盘）
1. 不看代码，画出一次 `agent/run` 从请求进来到 `done` 推出去，经过了哪些层、哪些文件。
2. 九个能力里，哪个最难？难在原理还是在工程约束？
3. 如果明天要接一个新厂商的模型、一个新的 MCP server、一类新的业务问题，分别要改哪些文件？哪些不用改？
