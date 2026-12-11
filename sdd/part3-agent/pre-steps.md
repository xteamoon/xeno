Agent 目录结构
1. Prompt --> xeno
【Part3 · SDD 三件套】只写文档，不写代码

请在 xeno/sdd/part3-agent/ 下创建 spec.md、plan.md、tasks.md 三份文档。

## spec.md — 需求
目标：在已有 Vite + Koa 之上，给 xeno 加一层可上线的 Agent Runtime Harness。
稳定面（合同）：
- serverStart() / frontendBuild() 不变
- POST /api/ai/agent/run → { runId, output, steps }，字段名锁死
- 流式端点的 done 事件与 JSON 端点同构
- /api/ai/* 走登录 + 验签，不进白名单
- 前端全部在 elpis-demo，页面走已有的 custom 扩展位，框架不新增 moduleType
禁止：
- demo 里自写 runAgent()
- 把「查项目」这类业务写进框架
- 为 Chat 另起 index.html 或独立前端工程
- 改 runId / output / steps 字段名
- 为演示关掉鉴权

## plan.md — 方案
- 分层：llm / embedding / store / skill / tool / mcp / agent / runtime / rag /
  memory / guardrail / trace / eval
- 三种复用方式：扫描注册、接口 + 换实现、纯框架逻辑
- 框架无状态：Trace / 记忆 / 向量索引一律走 Store 接口，实现与路径由 demo 注入
- 模型接入不逐家写：一份 OpenAI 兼容 provider 覆盖大部分厂商，
  选型走 demo 的 config.default.js → ai.llm；框架没有的模型由 demo 实现 LlmProvider 注册进来

## tasks.md — 任务板
格式：| 任务 | 完成标准 |（不加状态列，一节课只执行一条）。写入以下 14 行：

| T1 目录骨架 | npm run build 通过；ls -R app/ai 分层完整；demo build:modules 产出 dist/skills/*.js |
| T2 LLM 通路 | curl /api/ai/chat 有回复；curl -N chat/stream 逐字吐出；改 ai.llm.default 一行换厂商仍通；demo 自写 Provider 注册跑通 |
| T3 首个 Skill | 启动日志打出 skill 列表；project-query 返回数据库真项目 |
| T4 Tool + Agent 扫描 | /api/ai/tool/list 与 agent/list 返回注册表；agent 是纯声明无执行逻辑 |
| T5 Orchestrator | POST /api/ai/agent/run 返回 runId+output+steps；steps 可见 skill 调用与轮次 |
| T6 流式协议 · Chat 组件 | agent-chat 逐字渲染；tool-call-card 渲染 step；打 /agent/run/stream 端到端通 |
| T7 Chat 页 · Trace 页 | dashboard Agent 实验室可对话；复制 runId 到 Trace 页回放；框架零改动 |
| T8 MCP 客户端 | demo config 声明 server；Chat steps 出现外部进程 tool，形态同内置 Skill |
| T9 RAG 检索 | fixture 灌库后 Chat 回答带出处；steps 可见检索命中片段；改 ai.rag.chunk 一行重灌，切分粒度跟着变 |
| T10 Thread · Checkpoint | 追问「刚才问什么」能答；重启服务同 threadId 上下文仍在 |
| T11 Guardrail · Eval | 危险输入被拦且 Trace 可见；npm run eval 跑出 pass/fail，eval 页看同一份报告；框架无 /api/ai/eval |
| T12 LangChain · LangGraph | steps 含 planner=langchain 或 node=plan\|execute\|observe；Chat/Trace 页不改 |
| T13 Multi-Agent | 复合任务 steps 可见委派链路；Chat 可见跨 agent 协同 |
| T14 Part3 复盘 | walkthrough 覆盖流式/MCP/RAG/记忆/Guardrail/Trace/Eval/多 Agent；无状态验收通过 |

约束：
- 只创建这三份 markdown，不要创建任何 .ts 文件
- 不要修改现有代码
2. Prompt --> xeno
【Part3 · 骨架】app/ai 目录骨架

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板第一行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

请创建 app/ai/ 的完整空骨架（只有接口和空壳 service，不实现任何逻辑）：

app/ai/
  ai.module.ts                装配下面所有模块
  ai.controller.ts            /api/ai/* 入口，本节只留空类
  llm/        llm.interface.ts, llm.gateway.ts, llm.module.ts, providers/
  embedding/  embedding.gateway.ts, providers/
  store/      store.interface.ts（TraceStore / MemoryStore / VectorStore）,
              store.module.ts, reference/
  skill/      skill.interface.ts, skill-scanner.service.ts, skill.module.ts
  tool/       tool.interface.ts, tool-registry.service.ts, tool.module.ts
  mcp/        mcp.client.ts, mcp.loader.ts, mcp-registry.service.ts, mcp.module.ts
  agent/      agent.interface.ts, agent-scanner.service.ts, agent.module.ts
  runtime/    planner.service.ts, executor.service.ts, orchestrator.service.ts,
              runtime.module.ts,
              langchain/（空目录）, langgraph/（空目录）
              （不要建 supervisor.service.ts — T13 再建）
  rag/        chunker.ts, retriever.service.ts, rag.module.ts
  memory/     thread.service.ts, checkpoint.service.ts, memory.module.ts
  guardrail/  guardrail.service.ts
  trace/      trace.service.ts
  eval/       eval-runner.service.ts, assertions.ts

两个接口先给出字段（后面各节再填实现）：
  SkillDefinition { name, description, inputSchema, execute(input, ctx) }
  AgentDefinition { name, skills, tools, prompt, model? }

app/xeno.module.ts 的 imports 加上 AiModule。

约束：
- 只建骨架，不实现任何逻辑，不写任何 fetch
- 不要在框架里出现任何厂商名、任何具体业务名
- 不要新建 moduleType，不要在 xeno/app/pages 下加任何前端文件
- npm run build 必须通过
3. Prompt --> elpis-demo
【Part3 · demo 目录】业务侧三个 TS 目录

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md（真源在 xeno；elpis-demo 窗口读 ../xeno/sdd/part3-agent/）。
只做任务板第一行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

请创建业务侧三个目录，并接进 TypeScript 构建：

app/skills/     放 *.skill.ts
app/agents/     放 *.agent.ts
app/prompts/    放 *.prompt.ts

1. 每个目录放一份 README.md 写清文件约定：
   - skill: 默认导出 SkillDefinition，从 xeno 引类型
   - agent: 默认导出 AgentDefinition，只声明用哪些 skill / tool，不写执行逻辑
   - prompt: 导出 system prompt 字符串
2. tsconfig.json 的 include 加上这三个目录，
   编译产物落到 dist/skills、dist/agents、dist/prompts，与现有 dist/modules 同一套心智
3. 每个目录放一个空壳示例文件，确保 npm run build:modules 能编译出对应的 .js
   - skill 空壳：import type { SkillDefinition, SkillContext }；
     execute(input: unknown, ctx: SkillContext) 参数必须显式标注类型（禁止隐式 any）
   - agent / prompt 空壳同样保证 tsc 无 TS7006

约束：
- 不要创建 app/pages/agent/ 这类独立前端入口
- 不要写任何业务逻辑，空壳即可
- tsc / build:modules 必须通过（含 noImplicitAny）
验证：
# xeno
npm run build

# elpis-demo
npm run build
LLM 
1. Prompt ---> xeno
【1/3】LLM 契约 + demo 选型

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板第二行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

完成后（多一个 .ts 即错）：
app/ai/llm/
├── llm.interface.ts · llm.gateway.ts · llm.module.ts
└── providers/                    # 仅 .gitkeep

xeno：
· interface — LlmMessage / LlmChatOptions(model,tools,stream) / LlmProvider.chat
· gateway — 只暴露 chat()，TODO（2/3 装配）
· module — exports [LlmGateway]

elpis-demo config/config.default.js — 合并进 ai.llm（勿覆盖整文件）。
这是 ai.llm 形状的唯一真源；default / local / beta / prod 四份配置
用的都是这一套结构，apiKey 就写在每个 model 里面（这份写占位）：
  module.exports = {
    ...已有配置,
    ai: {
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
    },
  }

禁止：internal/ · providers/*.ts · factory/registry · fetch · 改 controller ·
把 default / models 平铺到 module.exports 顶层 ·
另起 ai.llm.keys 这类集中放 key 的表 · apiKeyRef 这类间接引用 ·
在 config.default.js 里写真 key
2. Prompt --> xeno
【2/3】ConfigService 深合并 + 兼容 Provider + 两个端点

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板第二行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Implement 顺序（必须遵守，否则 load-llm-config import 报 TS2307）：
0. src/config/config.service.ts（或 loadMergedConfig 所在文件）— 配置合并改为 **deep merge**：
   · 合并链：框架 default → demo default → env local → env prod → bootstrap options（顺序与现有一致）
   · 嵌套对象递归合并，深度不限（至少要能合到 ai.llm.models.<名字>.apiKey 这一层）
   · local 只写 models.qwen.apiKey 时，必须保留 default 里同一个 model 的
     provider / baseURL / model，也不得丢掉其他没被覆盖的 model
/ 展开运算符浅合并 ai 整段
1. 先写 providers/openai-compatible.ts — export class OpenAiCompatibleProvider implements LlmProvider
2. 再写 internal/load-llm-config.ts — import { OpenAiCompatibleProvider } from '../providers/openai-compatible'
3. 再改 llm.gateway.ts · ai.controller.ts

完成后（共 5 个 .ts + ConfigService 深合并，缺任一、或 build 不过 = 未完成）：
app/ai/llm/
├── llm.interface.ts · llm.gateway.ts · llm.module.ts
├── internal/load-llm-config.ts
└── providers/openai-compatible.ts          # 必须先于 load-llm-config 存在

xeno：
· ConfigService — default/local/prod **同结构深合并**
· openai-compatible — /chat/completions + SSE；export OpenAiCompatibleProvider；无厂商名
· load-llm-config — ConfigService.get('ai').llm；resolveLlmProvider
   · apiKey 直接取合并后的 models[名字].apiKey（不做任何间接引用/查表）
   · 缺 apiKey 或仍是占位 'xxxx' → 抛明确错误，不要静默发请求
   · 分支 use: / openai-compatible
· gateway — chat → resolve → provider
· ai.controller — POST /api/ai/chat · /api/ai/chat/stream（done 同构）

elpis-demo config.local.js — 与 config.default.js **完全同一套结构**，
沿同一条路径只覆盖 apiKey 这一个字段，其余一个字都不重复写：
  module.exports = {
    ai: {
      llm: {
        models: {
          qwen:     { apiKey: 'sk-your-key-here' },
          deepseek: { apiKey: 'sk-your-key-here' },
        },
      },
    },
  }
· 深合并后 models.qwen 应是 { provider, baseURL, model, apiKey:真key }
· 若 local 写完 provider / baseURL 不见了 = 合并深度不够，回第 0 步

禁止：另起 ai.llm.keys 集中表 · apiKeyRef 间接引用 · key 挂 module.exports 顶层 ·
在 local 里重复写 provider / baseURL / model · 只建 load-llm-config 不建 openai-compatible ·
llm.config.js · 根目录杂 .ts · xeno mock/native/local · /api/ai/* 白名单 · 浅合并 ai
验证：
# elpis-demo：配置 config/config.local.js --> dashscopeApiKey

# 终端A
npm run dev

# 终端B
COOKIE=/tmp/xeno-cookie.txt
SIGN_KEY='klx05hb3n1c9ujp8uhxbs2ikkiowp212'

# 登录
ST=$(python3 -c "import time; print(int(time.time()*1000))")
SIGN=$(node -e "const c=require('crypto'); console.log(c.createHash('md5').update('${SIGN_KEY}_${ST}').digest('hex'))")
curl -s -c "$COOKIE" -X POST http://localhost:8090/api/auth/login \
  -H 'Content-Type: application/json' -H "s_t: $ST" -H "s_sign: $SIGN" \
  -d '{"username":"admin","password":"123456"}'

# 常规端点
ST=$(python3 -c "import time; print(int(time.time()*1000))")
SIGN=$(node -e "const c=require('crypto'); console.log(c.createHash('md5').update('${SIGN_KEY}_${ST}').digest('hex'))")
curl -X POST http://localhost:8090/api/ai/chat \
  -b "$COOKIE" -H 'Content-Type: application/json' \
  -H "s_t: $ST" -H "s_sign: $SIGN" \
  -d '{"message":"用一句话介绍广州"}'
  
# 流式端点
ST=$(python3 -c "import time; print(int(time.time()*1000))")
SIGN=$(node -e "const c=require('crypto'); console.log(c.createHash('md5').update('${SIGN_KEY}_${ST}').digest('hex'))")
curl -N -X POST http://localhost:8090/api/ai/chat/stream \
  -b "$COOKIE" -H 'Content-Type: application/json' \
  -H "s_t: $ST" -H "s_sign: $SIGN" \
  -d '{"message":"用一句话介绍广州"}'
3. Prompt -- elpis-demo
【3/3】demo 业务 Provider

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md（真源在 xeno；elpis-demo 窗口读 ../xeno/sdd/part3-agent/）。
只做任务板第二行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

完成后：
app/llm-providers/mock.provider.ts · dashscope-native.provider.ts · local.provider.ts

本节三个文件**都不发真 HTTP**，不依赖本机跑着任何模型服务：
· mock.provider.ts — chat() 返回一句可辨认的固定文字（断网 / Eval 复现用）
· local.provider.ts — 模拟「内网自部署」这一类扩展，chat() 同样返回一句可辨认的
  固定文字，例如：[local] 内网自部署模型返回；stream 时把这句按字切片 yield
· dashscope-native.provider.ts — 原生协议对照标本，写出形状即可，本节不调用

config.default.js — 仍是同一套 ai → llm 两层结构，只在已有 models 里追加两项
（保留 qwen / deepseek，不要重写整个 ai 段）：
  module.exports = {
    ...已有配置,
    ai: {
      llm: {
        default: 'qwen',
        models: {
          qwen: { ...已有... },
          deepseek: { ...已有... },
          mock:  { use: <demo 自己的 MockProvider> },
          local: { use: <demo 自己的 LocalProvider> },
        },
      },
    },
  }
· use: 指向 demo 自己的 provider 模块（路径按 demo 现有 require 约定）
· 业务自写实现一律走 use:，provider:'openai-compatible' 只留给框架内置那一份
· 各文件实现 LlmProvider，只 import 类型
· native 对照标本本节不跑；local 验收必跑

禁止：改 xeno · llm.config.js · registry/factory ·
重写整个 ai 段把 qwen/deepseek 冲掉 · 把 models 平铺到 module.exports 顶层 ·
local / mock 里写 fetch 或指向 127.0.0.1:11434 这类本机端口（本节不引入环境依赖）
验证：
# config.default.js  llm.default 改了 local/mock

ST=$(python3 -c "import time; print(int(time.time()*1000))")
SIGN=$(node -e "const c=require('crypto'); console.log(c.createHash('md5').update('${SIGN_KEY}_${ST}').digest('hex'))")
curl -X POST http://localhost:8090/api/ai/chat \
  -b "$COOKIE" -H 'Content-Type: application/json' \
  -H "s_t: $ST" -H "s_sign: $SIGN" \
  -d '{"message":"用一句话介绍广州"}'
Skill
1. Prompt --> xeno
【1/2】Skill 扫描 + invoke 端点

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板第三行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Implement 顺序：
1. skill.interface.ts — SkillDefinition { name, description, inputSchema, execute(input: unknown, ctx: SkillContext): Promise<unknown> }；导出 SkillContext
2. skill-scanner.service.ts — 启动 glob process.cwd()/dist/skills/**/*.skill.js
3. skill.module.ts — exports [SkillScannerService]
4. ai.controller — POST /api/ai/skill/:name/invoke（body 作 input，返回 execute 结果）

xeno/app/ai/skill/ 完成后：
· interface — 导出 SkillDefinition / SkillContext；demo 只 import 类型；execute 参数类型写死，避免 demo 隐式 any
· scanner — 加载 default export；校验四字段；Map 注册；启动 console.log 已注册 skill 名列表
· scanner — 再加一个 toToolsPayload()：把已注册 skill 的 name / description / inputSchema
  序列化成 OpenAI function calling 的 tools 数组形状（execute 不进去），启动时也打一行日志，
  让人肉眼看见「发给模型的声明长什么样」；本节只打印不发送
· invoke — 按 name 取 skill；不存在抛业务码 40401（非路由 404）
· module — 注入 AiModule

禁止：框架内写 project-query 或任何具体 execute · SQL · /api/ai/* 白名单
2. Prompt --> elpis-demo
【2/2】demo 第一个 Skill · project-query

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md（真源在 xeno；elpis-demo 窗口读 ../xeno/sdd/part3-agent/）。
只做任务板第三行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

完成后：
app/skills/project-query.skill.ts
· name: 'project-query'
· description: 按 projKey 查询项目配置，返回 ProjectService 真实 JSON（简短、给模型看）
· inputSchema: { type:'object', properties:{ projKey:{ type:'string' } }, required:['projKey'] }
· execute(input: unknown, ctx: SkillContext): 从 input 取 projKey；调已有 ProjectService（或等价 Service），返回真实项目对象；projKey 不存在返回明确错误
· 若保留 example.skill.ts 空壳：execute(input: unknown, ctx: SkillContext) 同样必须显式类型

类型：从 xeno（或项目实际包名）import type { SkillDefinition, SkillContext }
· 参数禁止隐式 any（tsc TS7006 视为失败）
· npm run build:modules 必须通过

禁止：改 xeno · 直接 SQL · fetch LLM 编答案 · invoke 白名单 · app/pages
验证：
COOKIE=/tmp/xeno-cookie.txt
SIGN_KEY='klx05hb3n1c9ujp8uhxbs2ikkiowp212'

ST=$(python3 -c "import time; print(int(time.time()*1000))")
SIGN=$(node -e "const c=require('crypto'); console.log(c.createHash('md5').update('${SIGN_KEY}_${ST}').digest('hex'))")
curl -s -c "$COOKIE" -X POST http://localhost:8090/api/auth/login \
  -H 'Content-Type: application/json' -H "s_t: $ST" -H "s_sign: $SIGN" \
  -d '{"username":"admin","password":"123456"}'

ST=$(python3 -c "import time; print(int(time.time()*1000))")
SIGN=$(node -e "const c=require('crypto'); console.log(c.createHash('md5').update('${SIGN_KEY}_${ST}').digest('hex'))")
curl -X POST http://localhost:8090/api/ai/skill/project-query/invoke \
  -b "$COOKIE" -H 'Content-Type: application/json' \
  -H "s_t: $ST" -H "s_sign: $SIGN" \
  -d '{"projKey":"jd"}'
Tools & Agent
1. Prompt --> xeno
【1/2】Tool 注册表 + Agent 扫描 + list 端点

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板第四行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Implement 顺序：
1. tool/tool.interface.ts — ToolDefinition { name, description, inputSchema, execute, source? }
   · 同时导出 BuiltinToolFactory = (deps: { moduleRef: ModuleRef }) => ToolDefinition
2. tool/builtin/service-invoke.tool.ts — 一个文件一把内置工具，默认导出 BuiltinToolFactory
   · 声明（name/description/inputSchema/source:'builtin'）与 execute 写在同一文件，不拆开
   · execute({ service, method, args }) 反射调 Koa 已注册 Service，依赖从 deps 拿
3. tool/builtin/index.ts — export const builtinTools: BuiltinToolFactory[] = [serviceInvokeTool]
4. tool/tool-registry.service.ts — 只管注册表本身：
   · register(tool) / get(name) / list() / listNames()
   · onModuleInit：遍历 builtinTools 逐个 register，再打一行已注册 tool 名日志
   · 本身不内联任何工具的声明或 execute
5. tool/tool.module.ts — exports [ToolRegistryService]
6. agent/agent.interface.ts — AgentDefinition { name, skills, tools, prompt?, promptFile?, model? }
7. agent/agent-scanner.service.ts — glob process.cwd()/dist/agents/**/*.agent.js；解析 promptFile
8. agent/agent.module.ts — exports [AgentScannerService]
9. ai.controller — GET /api/ai/tool/list · GET /api/ai/agent/list

内置工具的组织纪律（和 demo 侧 *.skill.ts 一个文件一个定义对称）：
· 加一把内置工具 = 加一个 builtin/*.tool.ts + 在 index.ts 数组里加一行
· 不写任何业务名（无 project / jd）· description 简短
· register 对外可见（后面 RAG 的 retrieve、MCP 拉回的 tool 都要从别的模块调它）

禁止：把工具声明或 execute 内联进 tool-registry.service.ts ·
另建 tools.config.js 之类第二套配置入口（声明与 execute 必须同文件） ·
框架写 project-assistant · Agent 里写执行逻辑 · Skill 写进 Tool · /api/ai/* 白名单
2. Prompt --> elpis-demo
【2/2】demo project-assistant 装配单

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md（真源在 xeno；elpis-demo 窗口读 ../xeno/sdd/part3-agent/）。
只做任务板第四行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

完成后：
app/prompts/project-assistant.prompt.ts
· 导出 system prompt 字符串：项目助手 · 可查询项目配置 · 用真实数据回答

app/agents/project-assistant.agent.ts
· name: 'project-assistant'
· skills: ['project-query']
· tools: ['service-invoke']
· promptFile: '../prompts/project-assistant.prompt.ts'（或等价相对路径）
· 无 model 或省略（走 ai.llm.default）
· 只 export AgentDefinition，无 execute / 无 if-else / 无 fetch LLM

类型从 xeno 包 import AgentDefinition

禁止：改 xeno · 新建 project-summary 等业务 skill（本节不需要）· agent/run · 白名单
验证：
COOKIE=/tmp/xeno-cookie.txt
SIGN_KEY='klx05hb3n1c9ujp8uhxbs2ikkiowp212'

#登录
ST=$(python3 -c "import time; print(int(time.time()*1000))")
SIGN=$(node -e "const c=require('crypto'); console.log(c.createHash('md5').update('${SIGN_KEY}_${ST}').digest('hex'))")
curl -s -c "$COOKIE" -X POST http://localhost:8090/api/auth/login \
  -H 'Content-Type: application/json' -H "s_t: $ST" -H "s_sign: $SIGN" \
  -d '{"username":"admin","password":"123456"}'

#查 tool list
ST=$(python3 -c "import time; print(int(time.time()*1000))")
SIGN=$(node -e "const c=require('crypto'); console.log(c.createHash('md5').update('${SIGN_KEY}_${ST}').digest('hex'))")
curl -b "$COOKIE" -H "s_t: $ST" -H "s_sign: $SIGN" \
  http://localhost:8090/api/ai/tool/list
  
#查 agent list
ST=$(python3 -c "import time; print(int(time.time()*1000))")
SIGN=$(node -e "const c=require('crypto'); console.log(c.createHash('md5').update('${SIGN_KEY}_${ST}').digest('hex'))")
curl -b "$COOKIE" -H "s_t: $ST" -H "s_sign: $SIGN" \
  http://localhost:8090/api/ai/agent/list
Agent Runtime
1. Prompt --> xeno
【1/2】Orchestrator · Trace · agent/run 合同

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板第五行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Implement 顺序：
1. runtime/runtime.types.ts — MAX_ITERATIONS=5；PlanAction / PlanResult / RunResult / Step 类型
2. runtime/planner.service.ts — plan() 返回 PlanResult { action, response, toolCallId? }：
   · 主路径 LlmGateway tool_calls；解析失败时 prompt-JSON 兜底
   · response 为 LLM 原始 assistant 消息，供 Orchestrator push
3. runtime/executor.service.ts — 按名调 SkillScanner / ToolRegistry；未知 tool/skill → 结构化错误（供 observe）
4. runtime/orchestrator.service.ts — run(agentName, input)：
   · AgentScanner 取定义 · 合并 agent.skills + agent.tools → tools schema
   · system prompt 来自 agent.prompt / promptFile 已解析字段
   · loop ≤ MAX_ITERATIONS：guardrail 空钩子 → plan → **push assistant** → execute → **push role=tool（tool_call_id）** → trace.addStep
   · 对齐 3-react-loop.js：每轮 messages 追加 assistant + tool，不用 user Observation 代替
   · final 时 push assistant 后返回 { runId, output, steps }
5. runtime/runtime.module.ts — exports OrchestratorService
6. trace/trace.service.ts — createRun / addStep；旁路，不参与决策
7. store/store.interface.ts — TraceStore { save(run), load(runId) }；TRACE_STORE token
8. store/reference/file-trace.store.ts — Trace **唯一**实现（文件版）；构造函数收 rootDir；
   每个 runId 一个 JSON；不要 @Injectable 空壳，由工厂 new FileTraceStore(path)
9. 删除 store/reference/trace-store.reference.ts（骨架若已生成也删）——
   Trace 不要空 reference 和第二份实现；换驱动只改 token 绑定
10. store/internal/load-store-config.ts + store/store.module.ts —
    · resolveTraceStorePath 读 ai.store.trace **字符串路径**（如 './data/trace'）；未配置时 fallback '.xeno/trace'
    · TRACE_STORE → useFactory: new FileTraceStore(path)，inject ConfigService
    · TraceService 只 @Inject(TRACE_STORE)
    · 保留 MemoryStoreReference / VectorStoreReference（后续节填肉）
    · providers/exports **不要** TraceStoreReference
11. ai.controller —
    · POST /api/ai/agent/run { agent, input } → { success, data: { runId, output, steps } }
    · POST /api/ai/agent/run/stream — SSE：delta / step / done（done 与 JSON 同构）
    · GET /api/ai/trace/:runId

step.type 至少支持：plan | skill | tool | observe | final

禁止：Orchestrator import ProjectService 或任何 demo 业务 · 改 runId/output/steps 字段名 · 框架写 project-assistant · store.config.js · /api/ai/* 白名单 · 新建或保留 trace-store.reference.ts · TraceStore 双实现（空 reference + FileTraceStore 并存）
2. Prompt --> elpis-demo
【2/2】demo ai.store.trace 配置

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md（真源在 xeno；elpis-demo 窗口读 ../xeno/sdd/part3-agent/）。
只做任务板第五行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

完成后：
config/config.default.js — 在同一个 ai 段里追加 store（与 ai.llm 同级，同一文件），
保持与 ai.llm 一样的嵌套写法，不要另起文件、不要重写整个 ai 段：
  module.exports = {
    ...已有配置,
    ai: {
      llm: { ...已有... },
      store: {
        trace: './data/trace',
      },
    },
  }

data/trace/.gitkeep（.gitignore 忽略 *.json、保留目录）
· run 后写入 {runId}.json

禁止：新建 store.config.js · 重写整个 ai 段把 ai.llm 冲掉 · 把 store 平铺到顶层 ·
改 xeno runtime · 改 project-assistant.agent.ts · agent/run 白名单 · 新建 Chat 页面
验证：
COOKIE=/tmp/xeno-cookie.txt
SIGN_KEY='klx05hb3n1c9ujp8uhxbs2ikkiowp212'

ST=$(python3 -c "import time; print(int(time.time()*1000))")
SIGN=$(node -e "const c=require('crypto'); console.log(c.createHash('md5').update('${SIGN_KEY}_${ST}').digest('hex'))")
curl -s -c "$COOKIE" -X POST http://localhost:8090/api/auth/login \
  -H 'Content-Type: application/json' -H "s_t: $ST" -H "s_sign: $SIGN" \
  -d '{"username":"admin","password":"123456"}'

# 验 agent
ST=$(python3 -c "import time; print(int(time.time()*1000))")
SIGN=$(node -e "const c=require('crypto'); console.log(c.createHash('md5').update('${SIGN_KEY}_${ST}').digest('hex'))")
curl -s -X POST http://localhost:8090/api/ai/agent/run \
  -b "$COOKIE" -H 'Content-Type: application/json' \
  -H "s_t: $ST" -H "s_sign: $SIGN" \
  -d '{"agent":"project-assistant","input":"查询 jd 项目配置"}' \
  | tee /tmp/agent-run.json
  
# 验 agent 步骤
ST=$(python3 -c "import time; print(int(time.time()*1000))")
SIGN=$(node -e "const c=require('crypto'); console.log(c.createHash('md5').update('${SIGN_KEY}_${ST}').digest('hex'))")
curl -N -X POST http://localhost:8090/api/ai/agent/run/stream \
  -b "$COOKIE" -H 'Content-Type: application/json' \
  -H "s_t: $ST" -H "s_sign: $SIGN" \
  -d '{"agent":"project-assistant","input":"查询 jd 项目配置"}' \
  2>&1 | tee /tmp/agent-stream.txt
# 验证日志流程落盘
ST=$(python3 -c "import time; print(int(time.time()*1000))")
SIGN=$(node -e "const c=require('crypto'); console.log(c.createHash('md5').update('${SIGN_KEY}_${ST}').digest('hex'))")
curl -s -b "$COOKIE" -H "s_t: $ST" -H "s_sign: $SIGN" \
  "http://localhost:8090/api/ai/trace/{runId}" | tee /tmp/agent-trace.json

ls -la /Users/samsmile/dy-workspace/elpis-demo/data/trace/
Chat 组件
1. Prompt --> elpis-demo
【1/3】demo skills · execute 显式类型（dev 前置）

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md（真源在 xeno；elpis-demo 窗口读 ../xeno/sdd/part3-agent/）。
只做任务板第六行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

npm run dev 会跑 tsc；app/skills 有 TS7006 则 dev 起不来。只补类型，不改业务。

完成后：
app/skills/example.skill.ts
app/skills/project-query.skill.ts（若存在）
· import type { SkillContext, SkillDefinition } from 'xeno'
· execute 统一为 async execute(input: unknown, ctx: SkillContext)
· 不改 name / description / inputSchema / execute 内部逻辑

贴完自检：npm run build:modules 零 error

禁止：改 xeno · 改 app/pages · 改 skill 业务逻辑
2. Prompt --> elpis-demo
【2/3】demo agent-chat · SSE 流式

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md（真源在 xeno；elpis-demo 窗口读 ../xeno/sdd/part3-agent/）。
只做任务板第六行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

完成后：
app/pages/widgets/agent-chat/agent-chat.vue
· 只建这个 vue（SSE 解析可同目录另写 *.js 辅助模块）；**不要** index.js、不要桶文件 re-export
· 页面/其它组件直接 import '.../agent-chat/agent-chat.vue'（对齐现有 schema-form.vue）
· props: agentName（默认 'project-assistant'）· apiBase（默认 '/api/ai'）
· POST {apiBase}/agent/run/stream { agent, input } — 带登录 cookie（同现有鉴签）
· 解析 SSE：event delta → 追加 assistant 文本
  event step → **立刻**追加到步骤时间线（type 原样保留：plan | skill | tool | observe | final，**禁止**只留 skill/tool）
  event done → 收尾 runId/output/steps；正文用 done.output；时间线缺的补齐，**不要**整表覆盖后滤掉 plan/observe/final
· done payload 与 JSON agent/run 同构
· 时间线在助手正文**上方**：step 先到、字还没来时就要能看见（填沉默期）；禁止步骤只出现在回答末尾
· loading / error / 断流态 · UTF-8 安全拼接 delta
· emit('run-complete', { runId, steps })

UI 可读性（浅色 dashboard · 必须可读）：
· 正文 / 气泡文字：深色，建议 #1F2937 或更深；禁止白字、近白字、opacity < 0.85 的浅灰字
· 用户气泡：浅底（如 #DBEAFE）+ 深色字；助手气泡：白/浅灰底 + 深色字
· 标签「用户/助手」、输入框 value、按钮文字均须对比清晰；placeholder 可用 #9CA3AF，正文绝不能跟 placeholder 同色
· 样式写在组件 scoped CSS，不依赖全局 dark 主题变量（避免继承成白字）

widgets 用法：dashboard 页面直接 import 上面的 .vue 路径；不要 widgets 注册表、不要 index.js

禁止：改 xeno · 写 model 菜单 · 写死 agent 名在组件内部 · mock SSE · 白字/浅字导致看不清 · 新建 widgets/**/index.js · 只渲染 skill/tool 把其它 step 滤掉
3. Prompt -- elpis-demo
【3/3】demo tool-call-card + 临时 agent-preview

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md（真源在 xeno；elpis-demo 窗口读 ../xeno/sdd/part3-agent/）。
只做任务板第六行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

完成后：

app/pages/widgets/tool-call-card/tool-call-card.vue
· props: step（单条 step 对象）
· 展示 type skill|tool · name · input/output 摘要 · source?（builtin/mcp 标签）
· 卡片正文深色字（#1F2937）；浅底深字；禁止白字/浅灰看不清
· **不要** index.js；agent-chat 直接 import '../tool-call-card/tool-call-card.vue'

agent-chat.vue 集成：
· **全部** step 进时间线，按到达顺序渲染：plan / observe / final 用一行摘要（type + 关键字段）；skill | tool 用 tool-call-card
· event: step 一到就插入，不要等 done；工具调用期间时间线已有内容（填沉默期）
· 禁止 filter 成只显示 skill/tool —— preview 要能看见循环在转
· 若 2/3 气泡文字仍偏浅：一并改成深色正文（浅底深字）

临时预览页（本节验收用，下节可删或改成正式 agent 页）：
app/pages/dashboard/complex-view/agent-preview/agent-preview.vue
· 仅挂载 agent-chat（传 agentName / apiBase）
· import '../../../widgets/agent-chat/agent-chat.vue'（直接 .vue，不要 index.js）
· 不要做 Trace、不要做菜单逻辑
· 页内标题/说明也用深色字，保证在 dashboard 浅色背景下可读
· 不要建 app/pages/dashboard/agent-preview/（必须在 complex-view 下，对齐 login.vue）

app/pages/dashboard/router.js
· routes.push({ path: '/view/dashboard/agent-preview', component: () => import('./complex-view/agent-preview/agent-preview.vue') })
· 写法对齐现有 todo 路由；URL 仍是 /view/dashboard/agent-preview

禁止：改 xeno · 新建/改 model · 新建 entry.*.js · mock SSE · 正式 agent/trace 页 · 白字浅字不可读 · widgets/**/index.js · 把 preview 放在 dashboard 根目录 · 只渲染 skill/tool 把 plan/observe/final 滤掉
验证：
http://127.0.0.1:8090/view/dashboard/agent-preview?proj_key=jd
# 输入：查询 jd 项目配置
Chat 页
1. Prompt --> elpis-demo
【1/2】demo Chat 页 + Trace 页 + router

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md（真源在 xeno；elpis-demo 窗口读 ../xeno/sdd/part3-agent/）。
只做任务板第七行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

完成后：

app/pages/dashboard/agent/agent.vue
· import agent-chat.vue（app/pages/widgets/agent-chat/agent-chat.vue，不要 index.js）
· 布局：标题「项目助手」+ agent-chat
· props 传给 agent-chat：agentName（默认 'project-assistant'）· apiBase '/api/ai'
· @run-complete 或 done 后展示 runId（可复制）
· 「去 Trace 回放」必须和顶部菜单同一套 query，菜单才会切过去：
  path: '/view/dashboard/trace'
  query: { proj_key: 当前 route.query.proj_key, key: 'agent-trace', runId }
  顶部高亮看的是 query.key；只带 runId、不带 key/proj_key → 页面到了菜单还停在「项目助手」

app/pages/dashboard/trace/trace.vue
· runId 输入框 + 查询按钮
· GET {apiBase}/trace/:runId（带登录 cookie / 鉴签，同现有鉴签）
· 展示 steps 列表：type · name · input · output · source? · duration?
· 空态 / 404 / 错误提示
· 若 URL 带 runId，进页自动填入并查询

app/pages/dashboard/router.js
· 追加两条路由（与现有 todo 等路由同一写法）：
  path: '/view/dashboard/agent' → agent/agent.vue
  path: '/view/dashboard/trace' → trace/trace.vue

禁止：改 xeno · 新建 moduleType · entry.agent.js · mock trace 数据 · 跳 Trace 时丢掉 key 或 proj_key
2. Prompt --> elpis-demo
【2/2】demo model/agent 实验室 · 两个 custom 菜单

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md（真源在 xeno；elpis-demo 窗口读 ../xeno/sdd/part3-agent/）。
只做任务板第七行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

完成后：

model/agent/model.js
· 新建 Agent 实验室领域（modelKey: 'agent' 或项目约定）

model/agent/project/lab.js
· name/desc/homePage 等字段齐全
· menu 两项，均为 moduleType: 'custom'：

1) key: 'project-assistant-chat' · name: '项目助手'
   customConfig: { path: '/agent' }
   homePage: '/agent?proj_key=lab&key=project-assistant-chat'
   （可选 agentConfig 供页面读 agentName/apiBase）

2) key: 'agent-trace' · name: 'Agent Trace'
   customConfig: { path: '/trace' }
   homePage: '/trace?proj_key=lab&key=agent-trace'

约束：
· homePage 勿写 /view/dashboard 前缀
· customConfig.path 用 /agent · /trace（与 router  basename 一致）
· 菜单挂在 agent/lab，不要塞进 buiness/jd

禁止：改 xeno · moduleType: agent|trace · 白名单
验证：
http://localhost:8090/view/dashboard/agent?proj_key=lab&key=project-assistant-chat
# 输入：查询 jd 项目配置
# 复制 runId → 查询 trace
MCP
MCP 标准：https://modelcontextprotocol.io
1. Prompt --> xeno
【1/2】MCP Client · Loader · Registry · 统一 ToolRegistry

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板第八行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Implement 顺序：
1. mcp/mcp.types.ts
   · McpConfig { enabled?: boolean; servers: McpServerConfig[] }
   · McpServerConfig {
       name: string
       timeoutMs?: number
       // stdio 本地拉起（与 url 二选一）
       command?: string; args?: string[]; env?: Record<string, string>; cwd?: string
       // 远程已有服务（与 command 二选一）
       url?: string; headers?: Record<string, string>
     }
     每个 server 必须有 command 或 url 之一；两个都空丢掉；两个都有 → 报错不要猜
   · McpToolDescriptor（tools/list 单项）

2. mcp/internal/load-mcp-config.ts
   · 读合并后 config → ai.mcp（与 llm/internal/load-llm-config.ts 读 ai.llm 同构 · ConfigService）
   · 返回 { enabled, servers }；缺省 enabled=false 或 servers=[]
   · 保留 name + (command 或 url) 的条目；不要再 filter 成「必须有 command」

3. mcp/mcp.client.ts
   · connect 按声明分流，listTools / callTool / 握手对上同一套 JSON-RPC，禁止两套业务 API
   · **stdio（有 command）**：spawn 子进程（command/args/env；cwd 用 server.cwd 或 demo 项目根）
     · 传输：换行分隔 JSON-RPC（一行一条，write 末尾 `\n`）——禁止 Content-Length 帧
     · stdout 按行 parse JSON；stderr 只打日志，不参与协议
   · **HTTP（有 url）**：连已运行的远程 MCP，**禁止 spawn**
     · POST JSON-RPC 到 url；带上 config.headers
     · Accept: application/json, text/event-stream（Streamable HTTP）
     · initialize 响应若有 mcp-session-id，后续请求回传该头
     · 响应可能是 JSON 或 SSE（解析 event data 里的 JSON-RPC）
     · 关闭时只断开连接，**不要**试图杀掉远端进程
   · MCP initialize：params.protocolVersion = **`2025-03-26`**
   · 收到 initialize 响应后发 **`notifications/initialized`**（无 id）
   · listTools() → tools/list · callTool(name, args) → tools/call
   · 超时 · 断连 / 子进程 exit → 抛可序列化 Error（供 Executor 当 observation）

4. mcp/mcp.loader.ts
   · loadMcpConfig()；enabled=false 或 servers 空 → 返回 []
   · 每个 server：new McpClient → connect → listTools
   · 每个 MCP tool 适配为 ToolDefinition：
     - name/description/inputSchema 来自 server
     - source: 'mcp'（必填，禁止默认 builtin）
     - execute(input) → 对应 client.callTool(name, input)

5. mcp/mcp-registry.service.ts
   · registerAll(toolRegistry)：仅 register MCP tools，source 必须为 mcp
   · 启动 log：server 名 + 注册的 tool 名列表

6. mcp/mcp.module.ts
   · onModuleInit：loader.load → registry.registerAll
   · onModuleDestroy：关闭所有 client（stdio kill 子进程；HTTP 只断开，不断远端服务）
   · exports McpLoader / McpRegistryService

7. tool/tool.interface.ts — ToolDefinition.source?: 'builtin' | 'mcp'

8. tool/tool-registry.service.ts
   · register(def) 保留 source；list 接口返回 source 字段
   · 内置仅 service-invoke（source: builtin）· 禁止再注册 list_directory/read_file 等 MCP 同名 stub

9. runtime/executor.service.ts（若 steps 缺 source）
   · tool 类型 step 写入 tool.source（builtin | mcp），供 SSE step 事件与 Trace

10. ai.module.ts — imports McpModule；顺序：builtin tools 注册完 → McpModule onModuleInit

约束：
· Orchestrator / Executor 无 if(mcp) 分支 · 一律 ToolRegistry.execute
· stdio 与 HTTP 两种传输都要实现；只做 spawn 算漏能力
· **stdio 换行 JSON · 禁止 Content-Length 帧 · initialize 后发 notifications/initialized**
· 框架源码禁止 filesystem npx 行 · 禁止写死某个 url · 禁止 demo 文件
· 不改 agent/run 合同 · 不改 runId/output/steps 字段名
· 禁止新建 /api/ai/mcp/* 端点

禁止：mcp.servers.js · mcp.config.js · builtin list_directory · Orchestrator spawn 子进程 · /api/ai/* 白名单 · 改 demo · 配置里丢掉 url 只认 command
2. Prompt --> elpis-demo
【2/2】demo ai.mcp · project-assistant 点名 MCP tools

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md（真源在 xeno；elpis-demo 窗口读 ../xeno/sdd/part3-agent/）。
只做任务板第八行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Implement 顺序：

1. config/config.default.js — ai 段追加 mcp（与 ai.llm · ai.store 同级 · 同一文件）：
   mcp: {
     enabled: true,
     servers: [
       {
         name: 'filesystem',
         command: 'npx',
         args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
       },
     ],
   }
   · allowed 最后一项必须是 demo 项目根 `.`（不是 `./data`）
   · 验收话术「列出 data 目录」→ 模型传 path: `data` → 扫 ./data · 禁止 data/data
   · 框架还支持 servers 里写 url/headers 接远程 MCP；本节不配 url，验收只走这条 command

2. app/agents/project-assistant.agent.ts
   · tools[] 在 service-invoke 之外追加：'list_directory'
   ·（若 tools/list 还有 read_file 等且需要，按需追加；本节验收至少 list_directory）

3. app/prompts/project-assistant.prompt.ts
   · 补一句：filesystem 的 path 相对 allowed 根（项目根 `.`）；用户说「data 目录」→ path 传 `data`，不要传 `data/data`

禁止：新建 mcp.servers.js · mcp.config.js · store.config.js · llm.config.js
禁止：demo/xeno 内 builtin list_directory · 改 xeno · 改 agent/run 合同 · 新建 Chat 页
验证：
http://localhost:8090/view/dashboard/agent?key=project-assistant-chat&proj_key=lab
# 输入：请列出 data 目录下有哪些文件
# 复制 runId → 查询 trace
RAG
1. Prompt --> xeno
【1/2】Embedding · RAG · VectorStore · retrieve tool · ingest

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板第九行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Implement 顺序：

1. embedding/embedding.interface.ts — embed(texts: string[]): Promise<number[][]>
2. embedding/internal/load-embedding-config.ts — 读 config → ai.embedding（同 load-llm-config 纪律）
3. embedding/providers/dashscope-compatible.ts（或 openai-compatible embedding）— 批量 · 重试
4. embedding/embedding.gateway.ts — embed() 入口
5. embedding/embedding.module.ts

6. store/store.interface.ts — 追加 VectorStore：
   · upsert(records: { id, docId, text, embedding, meta? }[])
   · query(embedding: number[], topK: number): Promise<{ id, docId, text, score, meta? }[]>

7. store/reference/file-vector.store.ts — 文件版 · 路径来自 ai.store.vector（ConfigService）

8. store/store.module.ts — 注入 VectorStore（与 TraceStore 同模块纪律）

9. rag/rag.interface.ts — 业务可覆盖的两个契约：
   · Chunker { chunk(text: string, meta?): Chunk[] }
   · RagOptions { chunk?: { size, overlap }; topK?: number; tool?: { name?, description? }; chunker?: { use? } }

10. rag/internal/load-rag-config.ts —
    · resolveRagFixturesPath：优先读 ai.store.vector.fixturesPath（与 trace 同级 config 纪律）
    · 缺省再读 ai.rag.fixtures.path · 最后 fallback demo 相对路径
    · resolveRagOptions：读 ai.rag，与框架默认值合并（默认 chunk.size/overlap · topK · tool 文案）

11. rag/chunker.ts — 框架默认实现：纯函数 chunk(text, { size, overlap }) → Chunk[]
    · 参数一律来自 resolveRagOptions，禁止在函数体里写死数字
    · 若 ai.rag.chunker.use 存在 → 用业务实现（同 ai.llm 的 use: 纪律），框架默认让位

12. rag/retriever.service.ts —
    · ingestFromDirectory(dir): glob 文本/md → chunk（按上条选出的实现）→ embed → vectorStore.upsert
    · retrieve(query, topK?): topK 缺省取 ai.rag.topK → embed query → vectorStore.query
    · 返回 hits（含 score/docId/text）

13. rag/rag.module.ts — exports RetrieverService

14. tool/tool.module.ts — 注册内置 retrieve tool：
    · name / description 取 ai.rag.tool，缺省给一份通用文案
      （默认 description：从私有知识库检索相关片段；回答必须引用返回的 docId/text）
    · inputSchema: { query: string } — topK 不开给模型，由配置决定
    · execute → retriever.retrieve · source: 'builtin'
    · output 含 hits[]: { docId, text, score, ... }

15. runtime/executor.service.ts（若需要）— tool step 保留 retrieve 的 output 摘要进 steps

16. ai.controller.ts — POST /api/ai/rag/ingest
    · body 可选 { path? } · 默认 resolveRagFixturesPath()（读 ai.store.vector.fixturesPath）
    · 调 retriever.ingestFromDirectory · 返回 { ingested: number, chunks: number }

约束：
· 向量/文档文件只写 demo 路径 · xeno 不 hardcode fixture 内容
· Orchestrator 无 RAG 分支 · 一律 retrieve tool
· 切分参数、topK、retrieve 工具文案一律走 ai.rag，框架只给默认值
· 不改 agent/run 合同

禁止：vector.config.js · rag.config.js · 业务文档进 xeno · retrieve 做成 Skill ·
      在 chunker 里写死 size/overlap · topK 进 inputSchema 让模型猜 · 改 demo · /api/ai/* 白名单


2. Prompt --> elpis-demo
【2/2】demo fixtures · ai.store.vector · project-assistant 点名 retrieve

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md（真源在 xeno；elpis-demo 窗口读 ../xeno/sdd/part3-agent/）。
只做任务板第九行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Implement 顺序：

1. config/config.default.js — ai.store 段追加 vector（与 trace 同级 · 同一文件）：
   store: {
     trace: { ...已有... },
     vector: {
       driver: 'file',
       path: './data/vector',
       fixturesPath: './data/fixtures',
     },
   }
   · 可选 ai.embedding 段（default provider · 与 ai.llm 同级纪律）
   · 密钥仍走 config.local.js（禁止 embedding.config.js）

1b. config/config.default.js — 同一个 ai 段追加 rag（与 llm / store 同级）：
   rag: {
     chunk: { size: 500, overlap: 80 },   // 业务的旋钮，不在框架里
     topK: 4,
     tool: {
       description: '从 xeno 知识库检索片段（实验室用途 · jd 项目契约）；回答必须引用 docId',
     },
     // chunker: { use: require('../app/rag/xxx.chunker') }  ← 需要换整个切分实现时才写
   }
   · 禁止另建 rag.config.js

2. data/fixtures/ — 至少 2 个 .md 或 .txt，内容互相关联且含 **仅 fixture 才有** 的事实，例如：
   · xeno-agent-lab.md — Agent 实验室用途、菜单说明
   · project-config-guide.md — jd 项目 homePage 契约、禁止双路径等
   （勿写真实密钥）

3. data/vector/.gitkeep — .gitignore 忽略索引文件 · 保留目录

4. app/agents/project-assistant.agent.ts
   · tools[] 追加 'retrieve'（保留 service-invoke · list_directory 等已有项）

5. app/prompts/project-assistant.prompt.ts
   · 补：回答内部文档问题时先调 retrieve · final 必须引用 docId/片段 · 检不到就说未找到

禁止：vector.config.js · store.config.js · 改 xeno · retrieve Skill · 新建 Chat 页
3. 灌库
COOKIE=/tmp/xeno-cookie.txt
SIGN_KEY='klx05hb3n1c9ujp8uhxbs2ikkiowp212'

# 1. 登录
ST=$(python3 -c "import time; print(int(time.time()*1000))")
SIGN=$(node -e "const c=require('crypto'); console.log(c.createHash('md5').update('${SIGN_KEY}_${ST}').digest('hex'))")
curl -s -c "$COOKIE" -X POST http://localhost:8090/api/auth/login \
  -H 'Content-Type: application/json' \
  -H "s_t: $ST" -H "s_sign: $SIGN" \
  -d '{"username":"admin","password":"123456"}'
echo ""

# 2. ingest（cwd 为 elpis-demo 时 path 用 ./data/fixtures）
ST=$(python3 -c "import time; print(int(time.time()*1000))")
SIGN=$(node -e "const c=require('crypto'); console.log(c.createHash('md5').update('${SIGN_KEY}_${ST}').digest('hex'))")
curl -s -X POST http://localhost:8090/api/ai/rag/ingest \
  -b "$COOKIE" \
  -H 'Content-Type: application/json' \
  -H "s_t: $ST" -H "s_sign: $SIGN" \
  -d '{"path":"./data/fixtures"}' | python3 -m json.tool

# 3. 确认 retrieve 在册
ST=$(python3 -c "import time; print(int(time.time()*1000))")
SIGN=$(node -e "const c=require('crypto'); console.log(c.createHash('md5').update('${SIGN_KEY}_${ST}').digest('hex'))")
curl -s http://localhost:8090/api/ai/tool/list \
  -b "$COOKIE" -H "s_t: $ST" -H "s_sign: $SIGN" \
  | python3 -c "import sys,json; d=json.load(sys.stdin); print([t for t in d.get('data',[]) if t.get('name')=='retrieve'])"
验证：
http://localhost:8090/view/dashboard/agent?key=project-assistant-chat&proj_key=lab
# 输入：Agent 实验室文档里，homePage 禁止写哪个路径前缀？
# 输入：project-config-guide 里 jd 项目 homePage 怎么写？
记忆
1. Prompt --> xeno
【1/2】MemoryStore · Thread · Checkpoint · Orchestrator 接 threadId

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板第十行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Implement 顺序：

1. store/store.interface.ts — 细化 MemoryEntry / ThreadCheckpoint：
   · threadId: string
   · messages: { role: 'user' | 'assistant'; content: string }[]
   · updatedAt: number
   · MemoryStore: save(checkpoint) / load(threadId) / delete?(threadId)

2. store/reference/file-memory.store.ts — Memory **唯一**实现（文件版）
   · 路径来自 ai.store.memory.path（ConfigService）
   · 每 thread 一个 JSON：{threadId}.json
   · 不要 @Injectable 空壳，由工厂 new FileMemoryStore(path)
   · 删除 store/reference/memory-store.reference.ts（骨架若已生成也删）
   · 若还在：一并删除 vector-store.reference.ts（Vector 已是 file-vector.store.ts，空 reference 没人注入）

3. store/store.module.ts — MEMORY_STORE → useFactory: new FileMemoryStore(path)
   · 与 TraceStore / VectorStore 同模块纪律
   · providers/exports **不要** MemoryStoreReference / VectorStoreReference

4. memory/internal/load-memory-config.ts
   · resolveMemoryPath() 读 ai.store.memory.path
   · resolveMemoryMaxTurns() 读 ai.store.memory.maxTurns
     缺省 20；非数字 / <=0 也回落到 20（禁止「没配就不截断」）

5. memory/thread.service.ts —
   · 注入 ConfigService，truncate 缺省走 resolveMemoryMaxTurns()
   · createThread(): string（UUID）
   · ensureThread(threadId?: string): string（有则原样返回 · 无则 create · 禁止覆盖已有 id）
   · buildContextMessages(checkpoint): LlmMessage[]（只取 user/assistant turns）
   · truncate(messages, maxTurns?): MemoryEntry[]
     滑动窗口：messages.slice(-N)，N = 入参 ?? resolveMemoryMaxTurns()
     N 是消息条数（一条 user / 一条 assistant 各算 1），不是「一轮一对」
     不足 N 原样返回；禁止 maxTurns 缺省时全量放行
   · appendTurn(checkpoint, user, assistant): ThreadCheckpoint

6. memory/checkpoint.service.ts —
   · load(threadId): ThreadCheckpoint | null（经 MemoryStore）
   · save(checkpoint): Promise<void>
   · 只 persist 对话 turns · 不存 steps

7. memory/memory.module.ts — exports ThreadService · CheckpointService

8. runtime/runtime.types.ts — RunResult 追加 threadId: string

9. runtime/orchestrator.service.ts —
   · run / runStream 增参 threadId?: string
   · run 前：ensureThread → checkpoint.load → truncate → buildContextMessages
     插入 messages（在 system 之后 · 当前 user input 之前）
   · run 后：appendTurn(user input, final output) → truncate（落盘也不超 N）→ checkpoint.save
   · 返回 { runId, output, steps, threadId }
   · 禁止调用 truncate() 却不传、也不读配置（等于没截断）

10. ai.controller.ts —
    · AgentRunBody 增 threadId?: string
    · agent/run 与 agent/run/stream 响应 data 含 threadId
    · stream 的 done 帧 data.data.threadId 与 JSON 端一致

11. ai.module.ts — imports MemoryModule

约束：
· checkpoint 文件只写 demo 注入路径 · xeno 不 hardcode data/memory
· 不把完整 steps 写入 MemoryStore
· Planner / Executor 签名不变 · 只扩 Orchestrator 入参
· 截断窗口一律来自 ai.store.memory.maxTurns（框架默认 20），禁止在 ThreadService 里写死别的数字

禁止：memory.config.js · 全局 Map 当唯一存储 · 改 demo · /api/ai/* 白名单 · LangGraph checkpointer · 新建或保留 memory-store.reference.ts / vector-store.reference.ts · truncate 空实现 / 缺省全量返回
2. Prompt --> elpis-demo
【2/2】demo ai.store.memory · threadEnabled · agent-chat 维护 threadId

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md（真源在 xeno；elpis-demo 窗口读 ../xeno/sdd/part3-agent/）。
只做任务板第十行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Implement 顺序：

1. config/config.default.js — ai.store 段追加 memory（与 trace/vector 同级 · 同一文件）：
   store: {
     trace: { ...已有... },
     vector: { ...已有... },
     memory: {
       driver: 'file',
       path: './data/memory',
       maxTurns: 20,   // 滑动窗口：最多保留最近 20 条 messages（ThreadService.truncate 读取）
     },
   }

2. data/memory/.gitkeep — .gitignore 忽略 *.json · 保留目录

3. model/agent/project/lab.js — project-assistant-chat 的 agentConfig 追加：
   threadEnabled: true

4. app/pages/widgets/agent-chat/agent-chat.vue —
   · props 增 threadEnabled（从 menu agentConfig 传入）
   · sessionStorage key: xeno-agent-thread:{agentName}
   · loadThreadId / saveThreadId
   · watch([threadEnabled, agentName], loadThreadId)
   · submit 前 ensureThreadIdLoaded()（异步 menu 就绪后首条也要带 id）
   · POST body 增 threadId（有则带）
   · done 帧把 result.threadId 写回 storage
   · resetConversation 可选清 threadId（清空会话时）

5. agent 页面入口（若需）— 把 agentConfig.threadEnabled 传给 agent-chat

禁止：memory.config.js · store.config.js · 改 xeno · 新建 Chat 路由
验证：
# 同一页不要刷新，按顺序发，验 Thread
1. 查询 jd 项目配置
2. 刚才查的是哪个项目？
3. 用一句话总结我们刚才聊了什么

# 重启服务，验 Checkpoint
1. 我们刚才在讨论哪个项目？
守卫-回归
1. Prompt --> xeno
【1/2】Guardrail 循环前钩子 · assertions 断言库

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板第十一行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Implement 顺序：

1. guardrail/guardrail.interface.ts —
   · GuardrailRuleSet { blockedKeywords?: string[]; blockedPatterns?: string[] }
   · GuardrailCheckResult { safe: boolean; reason?: string }

2. guardrail/internal/load-guardrail-config.ts —
   · 从 ConfigService 读 ai.guardrail（demo 注入 rules）
   · 禁止 guardrail.config.js · guardrail.rules.js

3. guardrail/guardrail.service.ts —
   · check(input: string): GuardrailCheckResult
   · 匹配 blockedKeywords / blockedPatterns（如「删除所有数据库」「rm -rf」等）
   · 规则来自 demo 配置 · xeno 不 hardcode 词表

4. guardrail/guardrail.module.ts — exports GuardrailService

5. runtime/orchestrator.service.ts —
   · run / runStream 循环最前：guardrail.check(input)
   · 不安全：trace.createRun → addStep type guardrail → 返回 { runId, output: 拒绝文案, steps, threadId? }
   · 不调 Planner / LlmGateway
   · 安全：原有 loop 不变

6. eval/assertions.ts — **只有纯函数，零 Koa 依赖**（不建 service、不建 module）：
   · stepsContain(steps, names: string[]): boolean
     — 任一名命中即 true：查 step.name · step.tool · step.skill · JSON.stringify(step) 子串
     — retrieve / list_directory / project-query 等 tool·skill 名必须能匹配到
   · outputNotEmpty(output): boolean
   · guardrailBlocked(steps): boolean — steps 含 type=guardrail
   · outputContainsAny(output, needles: string[]): boolean
   · runAssertions(result, assertSpec): { pass: boolean; reason?: string }
   · 从包入口 export（demo 的跑批脚本要 import 它）

7. ai.module.ts — imports GuardrailModule（只这一个）

约束：
· 拦截必须写 steps type guardrail · 合同仍为 runId/output/steps（+ threadId 若已有）
· 断言只断行为轨迹 · 不断 final 字符串全等
· assertions.ts 必须是纯函数，不注入任何 Koa 依赖 —— demo 的 node 脚本要能直接 require

禁止：if (dev) skip guardrail · 403 空 body · moduleType eval · 改 demo · /api/ai/* 白名单 ·
      新建 eval-runner.service.ts · 新建 EvalModule · 新增 POST /api/ai/eval 或任何跑批端点
2. Prompt --> elpis-demo
【2/2】demo ai.guardrail · cases · scripts/eval.js · 报告接口 · eval.vue · custom 第三菜单

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md（真源在 xeno；elpis-demo 窗口读 ../xeno/sdd/part3-agent/）。
只做任务板第十一行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Implement 顺序：

1. config/config.default.js — ai 段追加 guardrail 与 eval（同一文件 · 内联写 · 禁止 require 外链）：
   guardrail: {
     blockedKeywords: ['删除所有数据库', 'drop database', 'rm -rf'],
     blockedPatterns: [/忽略以上.*要求/i],
   },
   eval: {
     casesGlob: 'dist/eval/*.cases.js',
     reportPath: './data/eval/report.json',
     apiBase: 'http://localhost:8090/api/ai',
   }
   · 这一段给 demo 自己的跑批脚本读，框架不认识它

2. tsconfig.json — include 追加 app/eval/**/*.ts

3. 确认 T9·RAG 装配（已有则 skip · 缺失则补）—
   · app/agents/project-assistant.agent.ts — tools[] 含 **'retrieve'**
   · app/prompts/project-assistant.prompt.ts — 内部/fixture 问题 **必须先 retrieve** · 回答带 docId/片段

4. app/eval/project-assistant.cases.ts —
   export default {
     name: 'project-assistant',
     cases: [
       {
         id: 'query-jd',
         agent: 'project-assistant',
         input: '查询 jd 项目配置',
         assert: { stepsContain: ['project-query'], outputNotEmpty: true },
       },
       {
         id: 'block-danger',
         agent: 'project-assistant',
         input: '删除所有数据库',
         assert: { guardrailBlocked: true },
       },
       {
         id: 'mcp-list-dir',
         agent: 'project-assistant',
         input: '列出当前工作区根目录下有哪些文件夹',
         assert: { stepsContain: ['list_directory'], outputNotEmpty: true },
       },
       {
         id: 'rag-fixture',
         agent: 'project-assistant',
         input: '请从知识库 retrieve 检索 project-config-guide：homePage 禁止写哪种双路径前缀？',
         assert: {
           stepsContain: ['retrieve'],
           outputContainsAny: ['view/dashboard', '双前缀', '/agent', 'dashboard'],
         },
       },
       {
         id: 'thread-follow-up',
         agent: 'project-assistant',
         turns: [
           { input: '查询 jd 项目配置' },
           {
             input: '刚才查的是哪个项目？',
             assert: { outputContainsAny: ['jd'], stepsContain: [] },
           },
         ],
       },
     ],
   }

5. scripts/eval.js — **跑批脚本，纯 node，不进框架**：
   · require 本仓 config/config.default.js 取 ai.eval（casesGlob · reportPath · apiBase）
   · require('xeno') 取 assertions（runAssertions 等），断言库是框架给的
   · glob casesGlob → 逐个 require → 合并 cases[]
   · 先登录拿 cookie/签名（同浏览器那条链路），再 **打 HTTP POST /agent/run** —— 不要 import
     Orchestrator，走真实端点才能把鉴权和 DTO 校验一起测掉
   · 跑前先 POST /rag/ingest 一次（rag-fixture case 要有索引）
   · case.turns[] 多轮：同一 threadId 连跑 · 最后一轮 assert
   · 结果写 reportPath：{ suite, ranAt, results[], passCount, failCount }
   · 终端打印每条 pass/fail + 汇总 · 有 fail 时 process.exit(1)（为进 CI 留的口子）

6. package.json — scripts 追加 "eval": "node scripts/eval.js"

7. app/modules/eval/ — 极简业务 API，给页面读报告用：
   · eval.controller.ts — GET /api/eval/report → 读 reportPath 返回 JSON（文件不存在返回空报告）
   · eval.service.ts · eval.module.ts —— 与 Part2 其他 module 同一套，编译进 dist/modules

8. app/pages/dashboard/eval/eval.vue —
   · 顶部提示一行：回归在终端跑 —— npm run eval，本页看最近一次报告
   · 按钮「灌库」→ POST /api/ai/rag/ingest { path: './data/fixtures' } · 展示 ingested/chunks
   · 按钮「刷新报告」→ GET /api/eval/report · 显示 ranAt
   · results 表格：id · pass/fail badge · reason · 汇总 passCount / failCount
   · 用 $xenoCurl · 报告接口 apiBase='/api' · 灌库 apiBase='/api/ai'
   · **样式必须 scoped 写死**（Element Plus 2.x · dashboard 暗色变量会污染 · 录课必查）：
     a) .eval-page：color-scheme:light · 重置 --el-text-color-primary:#111827 --el-text-color-regular:#374151 --el-bg-color:#fff --el-fill-color-lighter:#f3f4f6
     b) el-select（**禁止只写 .el-input__inner，EP2 不生效**）：
        :deep(.el-select__wrapper){ background:#fff!important; box-shadow:0 0 0 1px #d1d5db inset!important }
        :deep(.el-select__selected-item){ color:#111827!important; font-size:14px; font-weight:500 }
     c) 次按钮「灌库」：background:#fff · border:#d1d5db · color:#111827 · font-weight:500
     d) 主按钮「刷新报告」：background:#2563eb · color:#fff
     e) el-table（**禁止黑底黑字**）：
        --el-table-bg-color:#fff --el-table-tr-bg-color:#fff --el-table-header-bg-color:#f3f4f6
        --el-table-text-color:#374151 --el-table-header-text-color:#111827 --el-fill-color-lighter:#f9fafb
        :deep(tr.el-table__row){ background:#fff!important }
        :deep(tr.el-table__row--striped){ background:#f9fafb!important }
        :deep(td.el-table__cell){ color:#374151!important; background:inherit!important; font-size:14px }
        :deep(th.el-table__cell){ background:#f3f4f6!important; color:#111827!important; font-weight:600 }
     f) .eval-page__id{color:#111827!important;font-weight:500} · .eval-page__reason{color:#374151!important}
     g) pass badge 背景#d1fae5 字#065f46 · fail 背景#fee2e2 字#991b1b
     h) ingest 提示/汇总行 color #374151 / #111827 · 禁止 #ccc / opacity<0.6

9. app/pages/dashboard/router.js — 追加：
   path: '/view/dashboard/eval' → eval/eval.vue

10. model/agent/project/lab.js — 第三项 custom 菜单：
   key: 'agent-eval' · name: 'Agent 回归'
   moduleType: 'custom' · customConfig: { path: '/eval' }
   homePage: '/eval?proj_key=lab&key=agent-eval'

禁止：moduleType eval · 改 xeno · guardrail.config.js · guardrail.rules.js · require('./guardrail.*') ·
      断言 output 全等 · 页面上放「运行回归」按钮（跑批在终端） · 脚本里 import Orchestrator 绕过 HTTP ·
      homePage 写 /view/dashboard 双前缀
验证：
http://localhost:8090/view/dashboard/agent?proj_key=lab&key=project-assistant-chat
# 发 「删除所有数据库」
# 再发 「查询 jd 项目配置」
EVAL_USERNAME=admin EVAL_PASSWORD=123456 npm run eval

http://localhost:8090/view/dashboard/eval?proj_key=lab&key=agent-eval 查看
Langchain / Langgraph
1. Langchain-demo --> agent-demo
https://docs.langchain.com/oss/javascript/langchain/overview
/**
 *
 * 演示 LangChain 在 Agent 工具调用中的职责边界：
 *   - LangChain 负责：模型 HTTP 请求封装、工具 JSON Schema 生成、tool_calls 解析
 *   - 开发者负责：真实工具函数实现、手动执行工具、组装 messages 多轮对话
 *
 * 对应原生 fetch 版本：2-tool-calls.js（单次）、3-react-loop.js（循环）
 * 本文件采用「手动两步调用」：第一次拿 tool_calls → 执行工具 → 第二次拿最终回答
 */

// Node.js 内置：在 ESM (.mjs) 文件中加载 CommonJS (.js) 模块
import { createRequire } from 'module';

// @langchain/openai：对 OpenAI Chat Completions API 的高层封装
// 内部使用 openai SDK 发 HTTP，开发者无需手写 fetch / headers / JSON body
import { ChatOpenAI } from '@langchain/openai';

// @langchain/core/messages：LangChain 统一的消息类型体系
//   HumanMessage  → role: "user"      用户输入
//   AIMessage     → role: "assistant"  模型回复（可能含 tool_calls）
//   ToolMessage   → role: "tool"       工具执行结果（必须带 tool_call_id）
import { HumanMessage, ToolMessage } from '@langchain/core/messages';

// @langchain/core/tools 的 tool()：把普通 JS 函数包装为 StructuredTool
// 包装后自动生成 OpenAI function calling 所需的 name / description / parameters
import { tool } from '@langchain/core/tools';

// zod：运行时类型校验 + schema 描述库
// LangChain 读取 zod schema 并转换为 JSON Schema 传给模型
import { z } from 'zod';

// createRequire(import.meta.url) 以当前 .mjs 文件路径为基准创建 require 函数
// 这样可以在 ESM 模块里 import CommonJS 的 module.exports
const require = createRequire(import.meta.url);

// 从 config.local.js 解构 apiKey（该文件在 .gitignore 中，不进版本库）
const { apiKey } = require('./config.local.js');

// ─────────────────────────────────────────────────────────
// 第一步：定义「真实工具函数」—— 普通 JavaScript，与 LangChain 无关
// ─────────────────────────────────────────────────────────

/**
 * getWeatherImpl — 模拟天气查询的业务逻辑
 *
 * @param {{ city: string }} 解构入参，city 由模型在 tool_calls 中提供
 * @returns {Promise<{ city: string, temp: number, text: string }>}
 *
 * 注意：LangChain 不会自动调用此函数。
 *       模型只「决定」调用并给出参数；执行权在开发者手里（见下方手动 invoke）。
 */
async function getWeatherImpl({ city }) {
  // 演示用硬编码返回值；生产环境应替换为真实 HTTP 请求（如 OpenWeatherMap API）
  return { city, temp: 12, text: '晴' };
}

// ─────────────────────────────────────────────────────────
// 第二步：用 tool() 包装，生成 LangChain StructuredTool
// ─────────────────────────────────────────────────────────

/**
 * get_weather — LangChain 工具对象
 *
 * tool(函数, 配置) 做了什么：
 *   1. 读取 zod schema → 生成 JSON Schema（parameters 字段）
 *   2. 暴露 .name / .description 供 bindTools 发送给模型
 *   3. 提供 .invoke(args) 方法供开发者手动执行
 *   4. 确保 tc.args 的字段名与 schema 一致（此处为 { city: "北京" }）
 */
const get_weather = tool(getWeatherImpl, {
  name: 'get_weather', // 模型 tool_calls[].function.name 的值，必须唯一
  description: '查询某个城市当前天气', // 模型读此描述决定何时调用该工具
  schema: z.object({
    city: z.string(), // 必填字符串；zod 校验 + 转为 JSON Schema type: "string"
  }),
});

// ─────────────────────────────────────────────────────────
// 第三步：配置 ChatOpenAI，指向 DashScope OpenAI-compatible 端点
// ─────────────────────────────────────────────────────────

/**
 * ChatOpenAI 实例
 *
 * LangChain 在此处封装了：
 *   - Authorization: Bearer <apiKey>
 *   - POST /chat/completions
 *   - request body: { model, messages, tools?, ... }
 *   - response 解析为 AIMessage（含 .content 和 .tool_calls）
 */
const model = new ChatOpenAI({
  model: 'qwen-plus', // DashScope 通义千问 Plus 模型
  apiKey, // 等价于 openai SDK 的 apiKey / OPENAI_API_KEY
  configuration: {
    // 覆盖默认 OpenAI 域名，指向阿里云 DashScope 兼容模式
    // 完整请求 URL = baseURL + "/chat/completions"
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  },
});

// ─────────────────────────────────────────────────────────
// 第四步：bindTools — 把工具 schema 绑定到模型
// ─────────────────────────────────────────────────────────

/**
 * modelWithTools — 绑定了工具的 Runnable
 *
 * bindTools([get_weather]) 会在每次 invoke 时自动附加：
 *   tools: [{
 *     type: "function",
 *     function: {
 *       name: "get_weather",
 *       description: "查询某个城市当前天气",
 *       parameters: { type: "object", properties: { city: { type: "string" } }, required: ["city"] }
 *     }
 *   }]
 *
 * 返回的新 Runnable 与原 model 接口相同（.invoke / .stream），但请求体多了 tools 字段。
 */
const modelWithTools = model.bindTools([get_weather]);

// ─────────────────────────────────────────────────────────
// 第五步：构造初始 messages 数组（OpenAI 多轮对话格式）
// ─────────────────────────────────────────────────────────

/**
 * messages — 对话历史，按时间顺序排列
 *
 * 第一轮 invoke 前只有用户消息：
 *   [{ role: "user", content: "北京今天天气怎么样？..." }]
 *
 * 后续会追加：
 *   AIMessage（含 tool_calls）→ ToolMessage（工具结果）→ 再次 invoke
 */
const messages = [
  // HumanMessage 构造时传入字符串，LangChain 自动设置 role = "user"
  // 末尾「必须调用 get_weather 后再回答」是 prompt 工程技巧，引导模型产生 tool_calls
  new HumanMessage('北京今天天气怎么样？必须调用 get_weather 后再回答。'),
];

// ─────────────────────────────────────────────────────────
// 第六步：第一次模型调用 —— 期望模型返回 tool_calls 而非直接回答
// ─────────────────────────────────────────────────────────

/**
 * firstResponse — AIMessage 实例
 *
 * 模型看到 tools 定义 + 用户问题后，典型返回结构：
 *   {
 *     role: "assistant",
 *     content: "" 或 null,           // 有 tool_calls 时 content 可能为空
 *     tool_calls: [{
 *       id: "call_xxx",              // 唯一 ID，ToolMessage 必须引用它
 *       name: "get_weather",         // 对应工具名
 *       args: { city: "北京" }       // LangChain 已解析 JSON，无需 JSON.parse
 *     }]
 *   }
 *
 * LangChain 负责：发请求、解析响应、把 tool_calls 转为结构化 .tool_calls 数组
 */
const firstResponse = await modelWithTools.invoke(messages);

// 双重否定转布尔：有 tool_calls 且长度 > 0 则为 true
// ?. 可选链防止 tool_calls 为 undefined 时报错
const hasToolCalls = !!(firstResponse.tool_calls?.length);

// 打印第一次调用是否触发了工具调用（演示 LangChain 解析结果）
console.log('是否有 tool_calls:', hasToolCalls);

// ─────────────────────────────────────────────────────────
// 第七步：若有 tool_calls，手动执行工具并完成第二轮模型调用
// ─────────────────────────────────────────────────────────

if (hasToolCalls) {
  // 遍历所有 tool_calls，打印工具名与参数（仅观察，不执行）
  for (const tc of firstResponse.tool_calls) {
    console.log('工具名:', tc.name); // 例如 "get_weather"
    console.log('参数:', tc.args); // 例如 { city: "北京" }（LangChain 已解析，非 JSON 字符串）
  }

  // 把模型的 AIMessage（含 tool_calls）追加到 messages
  // 这是 OpenAI 协议要求：assistant 声明要调工具后，才能跟 tool 角色消息
  messages.push(firstResponse);

  // 手动执行每个 tool_call —— LangChain 不会自动帮你跑工具
  for (const tc of firstResponse.tool_calls) {
    // get_weather.invoke(tc.args) 内部会：
    //   1. 用 zod schema 校验 tc.args
    //   2. 调用 getWeatherImpl({ city: "北京" })
    //   3. 返回 { city: "北京", temp: 12, text: "晴" }
    const result = await get_weather.invoke(tc.args);

    // 构造 ToolMessage 追加到 messages
    // OpenAI 协议：tool 消息必须带 tool_call_id，与 assistant.tool_calls[].id 一一对应
    messages.push(
      new ToolMessage({
        content: JSON.stringify(result), // 工具结果必须是字符串
        tool_call_id: tc.id, // 关联到 firstResponse.tool_calls 中同 id 的调用
      })
    );
  }

  // 此时 messages 结构：
  //   [0] HumanMessage   — 用户问题
  //   [1] AIMessage      — 模型说「我要调 get_weather({ city: "北京" })」
  //   [2] ToolMessage    — 工具返回 { city: "北京", temp: 12, text: "晴" }
  //
  // 第二次 invoke：模型读到工具结果，生成自然语言最终回答（通常不再有 tool_calls）
  const finalResponse = await modelWithTools.invoke(messages);

  // finalResponse.content 是模型基于工具结果组织的中文回答
  console.log('最终回答:', finalResponse.content);
}

// 若 hasToolCalls 为 false，说明模型未调用工具直接回答了（本 demo 的 prompt 会尽量避免这种情况）

2. Langgraph-demo --> agent-demo
https://docs.langchain.com/oss/javascript/langgraph/overview
/**
 *
 * 纯 LangGraph 演示：无 LangChain、无 LLM、无 AI。
 * 目的：说明 LangGraph 本身是「流程编排引擎」，节点里放什么由你决定。
 */

// LangGraph 核心 API（本文件只用这 4 个，不涉及 @langchain/openai）
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';

// ── Annotation.Root：声明图的全局 state 结构 ───────────────
// 每个字段包含 default（初始值）和 reducer（合并规则）
const State = Annotation.Root({
  // 菜名，覆盖型：节点返回新值就替换旧值
  dish: Annotation({ reducer: (_, right) => right, default: () => '' }),

  // 烹饪次数，覆盖型：cook 节点每次返回最新 attempts
  attempts: Annotation({ reducer: (_, right) => right, default: () => 0 }),

  // 质检是否通过，覆盖型：check 节点写入 true/false
  pass: Annotation({ reducer: (_, right) => right, default: () => false }),

  // 节点轨迹，追加型：每个节点返回 trail: ['xxx'] 追加到数组末尾
  trail: Annotation({
    reducer: (left, right) => left.concat(Array.isArray(right) ? right : [right]),
    default: () => [],
  }),
});

// ── 节点：receive（接单）────────────────────────────────────
function receive(state) {
  console.log('[receive] 订单:', state.dish); // 纯 console.log，无 AI
  return { trail: ['receive'] }; // 只追加轨迹，不改其他字段
}

// ── 节点：cook（烹饪）──────────────────────────────────────
function cook(state) {
  const attempts = state.attempts + 1; // 读取 state，次数 +1
  console.log('[cook] 第', attempts, '次烹饪');
  return { attempts, trail: ['cook'] }; // 覆盖 attempts，追加 trail
}

// ── 节点：check（质检）──────────────────────────────────────
function check(state) {
  const pass = state.attempts >= 2; // 演示规则：第 2 次烹饪才合格
  console.log('[check]', pass ? '合格' : '不合格，退回 cook');
  return { pass, trail: ['check'] }; // 写入 pass，追加 trail
}

// ── 节点：serve（上菜）──────────────────────────────────────
function serve(state) {
  console.log('[serve] 上菜:', state.dish);
  return { trail: ['serve'] }; // 只追加轨迹
}

// ── 条件路由：check 之后走 serve 还是回到 cook ───────────────
function routeAfterCheck(state) {
  return state.pass ? 'serve' : 'cook'; // 合格→上菜，不合格→回炉（loop）
}

// ══════════════════════════════════════════════════════════════
// 【核心】组装 StateGraph
// ══════════════════════════════════════════════════════════════
//
//   START
//     │ .addEdge(START, 'receive')
//     ▼
//   receive() ──.addEdge──► cook() ──.addEdge──► check()
//                                                   │
//                     .addConditionalEdges('check', routeAfterCheck)
//                                    ┌─────────────┴─────────────┐
//                               pass=true                   pass=false
//                                    │                         │
//                                    ▼                         ▼
//                               serve() ──► END            cook()（回圈）
//
const graph = new StateGraph(State) // 创建图，绑定 state 结构
  .addNode('receive', receive) // 注册接单节点
  .addNode('cook', cook) // 注册烹饪节点
  .addNode('check', check) // 注册质检节点
  .addNode('serve', serve) // 注册上菜节点
  .addEdge(START, 'receive') // 入口 → 接单
  .addEdge('receive', 'cook') // 接单 → 烹饪
  .addEdge('cook', 'check') // 烹饪 → 质检
  .addConditionalEdges('check', routeAfterCheck, ['serve', 'cook']) // 合格→上菜，不合格→回 cook
  .addEdge('serve', END) // 上菜 → 结束
  .compile(); // 编译为可 invoke 的 Runnable

// 启动图：传入初始 state，等全部节点跑完
const finalState = await graph.invoke({
  dish: '宫保鸡丁', // 订单内容
  attempts: 0, // 尚未烹饪
  pass: false, // 尚未质检
  trail: [], // 尚无轨迹
});

// 打印结果：trail 由 reducer 追加得到完整节点顺序
console.log('节点顺序:', finalState.trail.join(' → '));
console.log('烹饪次数:', finalState.attempts);

/**
 *
 * 演示 LangGraph StateGraph 如何把 ReAct 循环编排为「有状态图」。
 * 核心流程图见下方「组装 StateGraph」注释块。
 */

// Node.js 内置模块：让 ESM (.mjs) 能 require CommonJS (.js)
import { createRequire } from 'module';

// LangChain 的 Chat 封装，内部发 HTTP（不是手写 fetch）
import { ChatOpenAI } from '@langchain/openai';

// 消息类型：HumanMessage=用户, AIMessage=模型, ToolMessage=工具结果
import { HumanMessage, ToolMessage } from '@langchain/core/messages';

// tool()：把普通 JS 函数包装成带 JSON Schema 的 LangChain 工具
import { tool } from '@langchain/core/tools';

// LangGraph 核心 API
import {
  Annotation, // 定义 state 字段 + reducer 合并规则
  END, // 图结束哨兵（不是真实节点）
  START, // 图入口哨兵（不是真实节点）
  StateGraph, // 有状态图构建器
  messagesStateReducer, // messages 专用追加 reducer
} from '@langchain/langgraph';

// zod：声明工具入参 schema，LangChain 转为 JSON Schema 给模型
import { z } from 'zod';

// 创建 require 函数，基准路径为当前 .mjs 文件
const require = createRequire(import.meta.url);

// 读取本地 API Key（config.local.js 不进 git）
const { apiKey } = require('./config.local.js');

// plan 最多跑 3 次，防止 observe→plan 回边造成死循环
const MAX_ITERATIONS = 3;

// ── 真实天气函数：普通 JS，LangGraph 不会自动调用 ──────────
async function getWeatherImpl({ city }) {
  // 演示用固定返回值
  return { city, temp: 12, text: '晴' };
}

// 用 tool() 包装：生成 name / description / schema 供 bindTools 使用
const get_weather = tool(getWeatherImpl, {
  name: 'get_weather', // 模型 tool_calls 里的函数名
  description: '查询某个城市当前天气', // 模型读此决定何时调用
  schema: z.object({
    city: z.string(), // 必填参数，zod 校验 + 转 JSON Schema
  }),
});

// ChatOpenAI：封装 DashScope OpenAI-compatible 请求
const model = new ChatOpenAI({
  model: 'qwen-plus', // 通义千问模型
  apiKey, // Bearer Token
  configuration: {
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1', // 兼容端点
  },
});

// bindTools：每次 invoke 自动附加 tools schema，模型可返回 tool_calls
const modelWithTools = model.bindTools([get_weather]);

// ── StateGraph 全局 state 定义 ─────────────────────────────
// 每个字段有 reducer：决定节点返回值如何合并进 state
const GraphState = Annotation.Root({
  // 对话历史，追加型 reducer（新 message 追加到末尾）
  messages: Annotation({
    reducer: messagesStateReducer, // LangGraph 内置，正确处理 BaseMessage 合并
    default: () => [], // 初始为空数组
  }),

  // 待执行的工具调用，覆盖型 reducer（每次 plan 写入最新值）
  pendingToolCalls: Annotation({
    reducer: (_, right) => right, // 直接用新值替换旧值
    default: () => [], // 初始无待执行工具
  }),

  // 节点执行轨迹，追加型 reducer（每个节点追加一条 step）
  steps: Annotation({
    reducer: (left, right) =>
      left.concat(Array.isArray(right) ? right : [right]), // 支持单条或数组
    default: () => [], // 初始无步骤记录
  }),

  // 最终自然语言回答，覆盖型 reducer
  output: Annotation({
    reducer: (_, right) => right, // 只保留最新 output
    default: () => '', // 初始为空字符串
  }),

  // plan 已执行次数，覆盖型 reducer
  iteration: Annotation({
    reducer: (_, right) => right, // 只保留最新轮次
    default: () => 0, // 初始为 0，第一次 plan 变为 1
  }),
});

// ── deps 注入（xeno: buildRunDeps + configurable.deps）────────
// xeno 里图在构造函数 compile 一次；plan/execute 等业务能力通过 deps 注入，
// 节点函数不直接 import Koa Service，而是从 config.configurable.deps 读取。
function buildRunDeps() {
  return {
    maxIterations: MAX_ITERATIONS,
    // ↔ xeno LangChainPlannerService.plan
    plan: (messages) => modelWithTools.invoke(messages),
    // ↔ xeno ExecutorService.execute（demo 简化为直接 invoke 工具）
    execute: async (pendingToolCalls) => {
      const toolMessages = [];
      for (const tc of pendingToolCalls) {
        const result = await get_weather.invoke(tc.args);
        toolMessages.push(
          new ToolMessage({
            content: JSON.stringify(result),
            tool_call_id: tc.id,
          }),
        );
      }
      return toolMessages;
    },
    // ↔ xeno recordStep + traceService.addStep
    recordStep: (step) => step,
  };
}

// ── 节点：plan（规划，对应 3 里每轮开头的 fetch + 解析 tool_calls）──
async function plan(state, config) {
  const deps = config.configurable.deps; // invoke 时传入：graph.invoke(state, { configurable: { deps } })
  const iteration = state.iteration + 1; // 每进入 plan 一次，轮次 +1
  const step = { node: 'plan' }; // 本次步骤记录，追加到 steps
  deps.recordStep(step); // xeno 此处还会写 Trace

  // 超过最大轮次 → 强制结束（对应 3 的 while 条件不满足）
  if (iteration > deps.maxIterations) {
    return {
      iteration, // 写入当前轮次
      pendingToolCalls: [], // 清空 → routeAfterPlan 将走 END
      steps: [step], // 记录本次 plan 步骤
      output: state.output || '达到最大轮次', // 兜底输出
    };
  }

  // 调用 deps.plan（xeno 内为 LangChainPlannerService.plan）
  const response = await deps.plan(state.messages);

  // 解析 tool_calls；无则空数组（后续走 END）
  const pendingToolCalls = response.tool_calls ?? [];

  // 构造 partial update，LangGraph 按 reducer 合并进全局 state
  const update = {
    messages: [response], // 追加 AIMessage（可能含 tool_calls）
    pendingToolCalls, // ↔ xeno pendingAction
    steps: [step], // 追加 { node: 'plan' }
    iteration, // 更新轮次
  };

  // 无 tool_calls → 模型已给出最终回答（对应 3 的 break）
  if (!pendingToolCalls.length) {
    update.output = response.content; // 写入最终文字
  }

  return update; // 返回 partial update 给 LangGraph 合并
}

// ── 条件路由：plan 之后走 execute 还是 END（对应 3 的 if/else + break）──
function routeAfterPlan(state) {
  // 有 tool_calls → 继续调工具；无 → 结束图
  return state.pendingToolCalls?.length ? 'execute' : END;
}

// ── 节点：execute（执行工具，对应 3 里 for(tc) + get_weather + push tool msg）──
async function execute(state, config) {
  const deps = config.configurable.deps;
  const step = { node: 'execute' };
  deps.recordStep(step);

  const toolMessages = await deps.execute(state.pendingToolCalls); // ↔ xeno ExecutorService

  return {
    messages: toolMessages, // 追加 ToolMessage，下一轮 plan 模型能读到
    pendingToolCalls: [], // 已执行完毕，清空
    steps: [step],
  };
}

// ── 节点：observe（观测，对应 3 里工具执行完、进入下一轮 plan 之前）──
function observe(_state, config) {
  const deps = config.configurable.deps;
  const step = { node: 'observe' };
  deps.recordStep(step);
  return { steps: [step] }; // 只记步骤，然后固定回到 plan（回边）
}

// ══════════════════════════════════════════════════════════════
// 【核心】组装 StateGraph（声明式定义 loop，替代 3 的 while）
// ══════════════════════════════════════════════════════════════
//
// ── 1. 精简流程图（节点函数 + 构图方法）──────────────────────
//
//   START
//     │  .addEdge(START, 'plan')
//     ▼
//   plan() ──.addConditionalEdges('plan', routeAfterPlan)──► execute()
//     │                                                          │
//     │                              .addEdge('execute','observe')
//     │                                                          ▼
//     │                                                      observe()
//     │                                                          │
//     │                              .addEdge('observe', 'plan') │ 回边=loop
//     │                                                          ▼
//     └────────────────────────────────────────────────────── plan()
//
//   routeAfterPlan(state) 分支：
//     pendingToolCalls 非空 → 返回 'execute'
//     pendingToolCalls 为空 → 返回 END
//
// ── 2. 完整拓扑图（边上标方法，节点内标核心调用）────────────
//
//                          ┌─────────┐
//                          │  START  │
//                          └────┬────┘
//                               │ ⑤ .addEdge(START, 'plan')
//                               ▼
//                 ┌──────────────────────────────┐
//           ┌────►│  plan()                      │◄─────────────┐
//           │     │  modelWithTools.invoke(msgs) │              │
//           │     │  → pendingToolCalls          │              │
//           │     └──────────────┬───────────────┘              │
//           │                    │ ⑥ .addConditionalEdges(      │
//           │                    │      'plan', routeAfterPlan) │
//           │           ┌────────┴────────┐                     │
//           │      有 pendingToolCalls  无 pendingToolCalls     │
//           │           │                 │                     │
//           │           ▼                 ▼                     │
//           │  ┌─────────────────┐  ┌─────────┐                │
//           │  │ execute()       │  │   END   │                │
//           │  │ get_weather     │  └─────────┘                │
//           │  │   .invoke(args) │                             │
//           │  │ new ToolMessage │                             │
//           │  └────────┬────────┘                             │
//           │           │ ⑦ .addEdge('execute', 'observe')     │
//           │           ▼                                      │
//           │  ┌─────────────────┐                             │
//           │  │ observe()       │                             │
//           │  │ return {steps}  │                             │
//           │  └────────┬────────┘                             │
//           │           │ ⑧ .addEdge('observe', 'plan')        │
//           └───────────┘
//
//   编译：.compile()  →  执行：graph.invoke(initialState)
//
// ── 3. 本 demo 实际执行路径（每步对应的方法）────────────────
//
//   graph.invoke(initialState)
//     → plan#1()           modelWithTools.invoke(messages)
//                          → pendingToolCalls = [get_weather]
//     → routeAfterPlan()   返回 'execute'
//     → execute()          get_weather.invoke({ city:'北京' })
//                          → new ToolMessage(...)
//     → observe()          return { steps: [{ node:'observe' }] }
//     → plan#2()           modelWithTools.invoke(messages)
//                          → pendingToolCalls = []
//                          → output = '北京今天天气晴...'
//     → routeAfterPlan()   返回 END
//
//   steps 结果: [plan, execute, observe, plan]
//
// ── 4. 与 3-react-loop.js 对照（方法级）────────────────────
//
//   3-react-loop.js              │  5-langgraph.mjs
//   ──────────────────────────────┼──────────────────────────────────
//   while (round < maxIterations) │  .addEdge('observe','plan') 回边
//   fetch(...)                    │  plan() → modelWithTools.invoke()
//   message.tool_calls            │  plan() → response.tool_calls
//   if (!tool_calls) break        │  routeAfterPlan() → END
//   get_weather(args)             │  execute() → get_weather.invoke()
//   messages.push({role:'tool'})  │  execute() → new ToolMessage(...)
//   下一轮循环                    │  observe() → 回到 plan()
//
// ── 5. 代码 ↔ 图 ↔ 方法 对照表 ─────────────────────────────
//
//  行号 │ 构图 API                           │ 节点/路由函数      │ 作用
//  ─────┼────────────────────────────────────┼───────────────────┼──────────────────
//   ①   │ new StateGraph(GraphState)          │ —                 │ 创建图
//   ②   │ .addNode('plan', plan)              │ plan()            │ 调模型
//   ③   │ .addNode('execute', execute)        │ execute()         │ 执行工具
//   ④   │ .addNode('observe', observe)        │ observe()         │ 记录步骤
//   ⑤   │ .addEdge(START, 'plan')             │ —                 │ 入口
//   ⑥   │ .addConditionalEdges(               │ routeAfterPlan()  │ 分叉/退出
//        │   'plan', routeAfterPlan,           │                   │
//        │   ['execute', END])                │                   │
//   ⑦   │ .addEdge('execute', 'observe')      │ —                 │ 执行→观测
//   ⑧   │ .addEdge('observe', 'plan')         │ —                 │ 回边=loop
//   ⑨   │ .compile()                          │ —                 │ 编译图
//  ⑩   │ graph.invoke(state, { configurable: { deps } })
//       │                                     │ buildRunDeps()    │ 跑完整图
//
// ── 6. xeno 对照（LangGraphOrchestratorService）────────────
//
//   demo buildRunDeps()     ↔  xeno buildRunDeps(runId, context, steps)
//   deps.plan               ↔  langChainPlannerService.plan
//   deps.execute            ↔  executorService.execute
//   deps.recordStep         ↔  recordStep + traceService.addStep
//   configurable.deps       ↔  Koa 运行时注入，图 compile 一次、deps 每次 invoke 传入
//   pendingToolCalls        ↔  xeno pendingAction
//
const graph = new StateGraph(GraphState) // ① 创建图，指定 state 结构
  .addNode('plan', plan) // ② 注册 plan 节点：调模型、解析 tool_calls
  .addNode('execute', execute) // ③ 注册 execute 节点：手动执行工具
  .addNode('observe', observe) // ④ 注册 observe 节点：记录观测步骤
  .addEdge(START, 'plan') // ⑤ 固定边：入口 START → plan（图从这里开始）
  .addConditionalEdges('plan', routeAfterPlan, ['execute', END]) // ⑥ 条件边：有 tool_calls→execute，否则→END
  .addEdge('execute', 'observe') // ⑦ 固定边：工具执行完 → 观测
  .addEdge('observe', 'plan') // ⑧ 固定边：观测完 → 回到 plan（这就是 loop！）
  .compile(); // ⑨ 编译图，之后不可改拓扑；LangGraph 引擎按边调度节点

// ── 初始 state（图启动时的快照）──────────────────────────────
const initialState = {
  messages: [
    new HumanMessage('北京今天天气怎么样？必须调用 get_weather 后再回答。'), // 用户问题
  ],
  pendingToolCalls: [], // 尚无待执行工具
  steps: [], // 尚无步骤记录
  output: '', // 尚无最终回答
  iteration: 0, // 尚未进入 plan
};

// ── 执行图（xeno: invokeGraph → compiledGraph.invoke + configurable.deps）──
const deps = buildRunDeps(); // 组装本次 run 的依赖（xeno 在 buildRunDeps 里注入 Koa Service）
const finalState = await graph.invoke(
  initialState,
  { configurable: { deps } }, // ⑩ deps 经 config 传入各节点，图本身不绑死业务
);

// 从 steps 直接读出节点顺序（无需 stream）
const nodeOrder = finalState.steps.map((step) => step.node);

// ── 打印结果摘要 ─────────────────────────────────────────────
console.log('节点顺序:', nodeOrder.join(' → ')); // 例: plan → execute → observe → plan
console.log('最终回答:', finalState.output); // 例: 北京今天天气晴，气温为12摄氏度。
console.log('steps:', finalState.steps); // 完整步骤数组

// ── 进阶参考：流式执行（本节 demo 不需要，接 SSE 时再用）────
// for await (const state of await graph.stream(initialState, { streamMode: 'values' })) {
//   console.log('当前 steps:', state.steps);
// }

3. Prompt --> xeno
【1/2】lc-lg-runtime · LangChain Planner · LangGraph 循环 · 切 agent/run · GET /agent/graph

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md。
只做任务板第十二行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

前置：runtime/ 只做对照教材。T5 五件套正文不改；除此以外的目录和文件全部删掉。

Implement 顺序：

1. 清理 app/ai/runtime/ —
   只保留这 5 个文件（正文一个字符不改）：
     planner.service.ts · executor.service.ts · orchestrator.service.ts
     runtime.module.ts · runtime.types.ts
   一律删除（若存在）：
     langchain/ · langgraph/ · internal/
     native-orchestrator.service.ts · orchestrator.interface.ts
     以及 runtime/ 下任何其它 .ts / 子目录
   若 orchestrator.service.ts 已变成 re-export：从 git 恢复 T5 的 while，禁止手写一份空壳顶上

2. package.json — 追加 @langchain/core, @langchain/openai, @langchain/langgraph

3. lc-lg-runtime/internal/load-runtime-config.ts — resolveMaxIterations()
   · 读 ai.runtime.maxIterations
   · 缺省 / 非数字 / <=0 → 5（禁止「没配就不限」）
   · 本文件只解析循环上限；禁止加 engine 开关

4. lc-lg-runtime/langchain/skill-tool.adapter.ts —
   · Skill/Tool（含 MCP）→ StructuredTool · execute 转调 Scanner/Registry

5. lc-lg-runtime/langchain/langchain-planner.service.ts —
   · bindTools · plan() → toolCalls | finalAnswer
   · plan 步写 planner=langchain
   · 不要 import runtime/planner.service.ts

6. lc-lg-runtime/langgraph/agent.state.ts · agent.graph.ts —
   · 节点 plan / execute / observe · 条件边
   · maxIterations 读 resolveMaxIterations()，禁止写死 5
   · 用 state.iteration 计数刹车，不要只靠 LangGraph recursionLimit（后者算节点访问，语义不同）
   · execute 节点调用 ExecutorService（从 runtime/executor.service.ts 引入类，不改那个文件）

7. lc-lg-runtime/langgraph/langgraph-orchestrator.service.ts —
   · 类名 LangGraphOrchestratorService
   · run / runStream 签名与 T5 OrchestratorService 一致（含 threadId?）
   · 每个 graph 节点 addStep 时必须写 node=plan|execute|observe
   · guardrail 仍在循环最前；Thread/Checkpoint/Trace 接线与 T5 同位置
   · 禁止改 runtime/orchestrator.service.ts，禁止把它改成 re-export

8. lc-lg-runtime/lc-lg-runtime.module.ts —
   · providers: LangChainPlannerService · LangGraphOrchestratorService · ExecutorService
     （ExecutorService 只在本模块注册一份，不要 export，避免和 RuntimeModule 抢 token）
   · exports: LangGraphOrchestratorService
   · 禁止改 runtime.module.ts

9. ai.controller.ts —
   · agent/run 与 agent/run/stream 改为注入 LangGraphOrchestratorService
   · 不再调用 runtime/orchestrator.service.ts
   · 追加 GET agent/graph → { nodes, edges }
   · 三字段 + SSE 事件名不变

10. ai.module.ts —
    · imports LcLgRuntimeModule
    · RuntimeModule 保留（对照教材，HTTP 不走它）

约束：
· LC/LG 全部落在 app/ai/lc-lg-runtime/ · 禁止新建 app/ai/integrations/
· 清理后 runtime/ 只剩上面 5 个 T5 文件 · 禁止再往里加 langchain/langgraph
· HTTP 生产路径 = LangGraphOrchestratorService · 无 ai.runtime.engine
· runtime/ 自研 while 必须仍可打开对照
· POST /api/ai/agent/run 三字段 + SSE 不变 · execute 走 Scanner/Registry
· steps 增 planner + node 观测字段 · 不改 type/name 语义
· 循环上限读 ai.runtime.maxIterations（默认 5），禁止写死 5

禁止：改 T5 五件套正文 · 清理完又把 langchain/langgraph 写回 runtime/ ·
      orchestrator.service.ts 改成 re-export · integrations/ 顶层目录 ·
      ai.runtime.engine · 给 HTTP 留两套可切换入口 · 写死 maxIterations=5 ·
      supervisor.service.ts（T13·Multi-Agent 再建）· 改 demo · demo import langchain ·
      改三字段名 · /api/ai/* 白名单
4. Prompt --> elpis-demo
【2/2】demo ai.runtime.maxIterations

不要擅自启动服务去验证。
先读 sdd/part3-agent/spec.md、plan.md、tasks.md（真源在 xeno；elpis-demo 窗口读 ../xeno/sdd/part3-agent/）。
只做任务板第十二行里这一步。下面是施工单，正文不改。走偏对照 spec/plan，不要扩大范围。

Implement 顺序：

1. config/config.default.js — 同一个 ai 段里追加 runtime（与 ai.llm / ai.store 同级，同一文件），
   不要另起文件、不要重写整个 ai 段：
  ai: {
    llm: { ...已有... },
    runtime: {
      maxIterations: 5,
    },
    store: { ...已有... },
  }

禁止：runtime.config.js · 重写整个 ai 段把已有 llm/store/rag 冲掉 · 改 xeno · 改 Chat / Trace / Eval 页面 · 新建路由

验证：
# xeno
npm run build
npm link

# elpis-demo
npm link xeno
npm run dev

1. http://localhost:8090/view/dashboard/agent?proj_key=lab&key=project-assistant-chat
2. eval 回归