# Part8 · 安装与多入口构建实测

[需求](spec.md) · [实施方案](plan.md) · [任务板](tasks.md) · [学习路线](learn.md) · [资源对照](assets.md)

基线为 Xeno `v1.1.1`（`7af5037`），候选为 `1.2.0`。业务固定 `elpis-demo e8f55ba`。在 macOS arm64 的隔离目录执行，未带本机配置。使用 Node 24.19.0、npm 11.17.0 和 Chrome 159.0.8154.113。先提交 SDD（`511d9d9`），再做实现与测试。第一次拆包对照后，先补充重复资源实验（`39bc069`），再处理日期库和图片。

## T37 / T38 · 装入了什么

| 指标 | 1.1.1 | 1.2.0 | 减少 |
| --- | ---: | ---: | ---: |
| 直接生产依赖 | 38 | 28 | 10 |
| 直接开发依赖 | 21 | 19 | 2 |
| 锁文件中的包路径，不含根 | 939 | 568 | 371 |
| 其中的生产路径，含其他平台可选包 | 634 | 317 | 317 |
| 本机纯生产安装的包目录 | 586 | 269 | 317 |
| 纯生产安装普通文件字节 | 291,888,102 | 219,764,725 | 72,123,377 |
| 生产锁中已弃用的不同包名与版本组合 | 15 | 0 | 15 |
| 开发锁中已弃用的不同包名与版本组合 | 8 | 3 | 5 |

锁文件统计把 `dev` 与 `devOptional` 都归入开发组。生产安装用 `npm ci --omit=dev --ignore-scripts`。按实际目录计数，同一个包安装在两处算两次。文件字节包含 npm 生成的隐藏锁文件，和文件系统的块分配、npm 下载缓存、tgz 大小分别统计。两份锁的干净生产安装日志都没有打印弃用提示。通过 npm 官方元数据比对旧版 744 个、新版 511 个包名后，才看到弃用差别。弃用状态为本次查询的快照，不能作为安全审计结论。

| 变更 | 原因与复核 |
| --- | --- |
| Axios 0.19.2 → 1.23.0，SuperAgent 8.1.2 → 10.4.2 | 用本地 HTTP 请求复核签名、项目头、业务提示、超时、HTTP 错误和服务端链式调用。[测试](../../test/core/http-client.test.js) |
| Koa 2.7.0 → 2.16.4，koa-router 7.4.0 → @koa/router 16.0.0 | 保持 Koa 2。新路径使用路由器自带的 path-to-regexp 8.4.2，旧格式单独兼容。[加载器](../../xeno-core/loader/router.ts)和[回归](../../test/core/router-compat.test.js) |
| koa-nunjucks-2 → Nunjucks 3.2.5 | 去掉旧 babel-runtime 与 core-js 2 链。每个应用独立创建渲染环境，保留上下文深合并、转义、模板无缓存和异常传播。[实现](../../xeno-core/utils/template.ts) · [测试](../../test/core/template.test.js) |
| Knex 0.19.5 → 3.3.0 | 保留 mysql2。对照未配置数据库的启动路径和离线 SQL 编译，核对参数绑定与连接池销毁。[测试](../../test/core/database.test.js) |
| glob 7.2.3 → Node 内置文件扫描 | 框架、业务、模型和多入口共用扫描逻辑，保留英文排序、声明文件过滤与模块重复检测。[测试](../../test/core/scan-files.test.js) |
| Moment 2.30.1 → Day.js 1.11.13 | 只替换框架日期选择器的格式化调用。显式声明前端已有依赖，业务服务端自己的 Moment 保持原样。[测试](../../test/build/date-range.test.js) |
| Mocha 6.2.3 → 12.0.3，Supertest 4.0.2 → 7.3.2 | 开发工具单独计算。移除不再用到的 @types/glob、@types/koa-router 和 assert 包，使用 Node 内置断言。 |

清理的其他直接生产项为 `echarts`、`generate-password`、`jsonwebtoken`、`koa-useragent`、`koa2-cors`、`node-schedule`、`nodemon`、`path`、`vue-json-viewer`、`vuex`。框架没有用到这些 npm 包。当前业务所用的开发重启、口令生成和令牌处理由业务自己的清单声明。其他项目若依赖 npm 的提升行为，需要检查自己的清单。

**保留项**　Element Plus 声明仍为 `^2.3.7`，框架锁为 `2.11.1`，图标包锁为 `2.3.2`，业务锁为 `2.9.5`。源码与业务分别安装，构建按业务根去重。用 tgz 装进现有业务锁时两个项目都能解析到业务的 `2.9.5`。没有改成按需注册，也没有改变主题、Vue、Vite 或 LangChain 的锁定版本。其他项目使用自己的锁文件，版本范围不会强制它们使用本次测试的确切版本。

开发树仍报告 `eslint@9.39.5`、`validate-commit-msg@2.14.0` 和 Mocha 引入的 `glob@13.0.7`。现用 `eslint-plugin-import@2.32.0` 的同级依赖范围止于 ESLint 9。保留既有提交校验和 Mocha 声明的依赖范围，没有通过强制覆盖掩盖提示。

### 旧路由的回归定位

第一版候选在业务里能跑通，使用同一套外部调用测试安装后却只通过 13/18。失败的是匿名通配捕获、可选参数、带正则约束的参数、命名的任意路径和一个或多个路径片段。可分别用 `/wild/*`、`/opt/:category?`、`/typed/:id(\\d+)`、`/splat/:rest(.*)` 和 `/plus/:rest+` 复现。

直接匹配的路径优先交给新版路由器。只有旧语法解析失败时，才走[兼容处理](../../xeno-core/loader/legacy-route.ts)。旧通配保留 `ctx.params[0]`。复杂旧格式单独使用 [path-to-regexp 6](https://raw.githubusercontent.com/pillarjs/path-to-regexp/v6.3.0/Readme.md) 编译，不覆盖路由器自己的解析器。兼容逻辑涉及路由层的参数和前缀处理，其中部分 Layer 方法在上游标为内部接口。下次更换路由器要重点复跑同一子路由的多次挂载、前缀、反向生成 URL 和参数中间件提前拒绝。新业务推荐使用 [@koa/router 的命名参数](https://github.com/koajs/router#route-parameters)。

一个具体的失败用例是把同一个子路由分别挂到两个路径，再挂到带租户标识的路径。旧的兼容方法引用初次注册的对象，导致给最初的路由生成 URL 时也会要求提供租户标识。现在前缀和参数名随各自的路由实例处理。测试还会让参数中间件直接拒绝一个请求，确认最终处理函数没有执行。

验收时把 `*` 放在路径中间，才发现只测末尾通配会漏掉启动错误。旧版下 `/assets/*/preview`、`/files/*/versions/*` 与 `/items/:id(\\d+)/*/edit` 都可以注册。候选原先把中间的星号交给新解析器，抛出 `Unexpected MODIFIER`。兼容分支现在只把独立的匿名星号段转换为捕获组，保留约束中的星号、已转义字符和 `:rest*`。例如 `/files/a/b/versions/v1/v2` 应得到 `ctx.params[0] === "a/b"` 和 `ctx.params[1] === "v1/v2"`。新增用例同时覆盖空段、中文、百分号只解码一次，以及无匹配时返回 404。

### HTTP 与查询参数

升级前后把同一组请求发到临时回显服务。最初 8 组里有 3 组解析结果不同。以对象数组为例，原来服务端按重复的 `items[]` 读取 JSON 字符串，新版默认会展开成 `items[0][a]` 等键。对照时比较服务端收到的键值和顺序，方括号在 URL 中是否经过百分号编码不影响这个约定。


[请求封装](../../app/pages/common/curl.js)在交给 Axios 前按旧格式整理参数，保留日期和数组的表示。重新发出 8 组请求后，回显服务记录的差异从 3 组降为 0 组。

## T39 · 目录总量和页面首开分开测

只删除目录名驱动的手工分组，保持旧依赖，静态登录入口已从 1,645,659 B 降到 407,875 B（逐文件 gzip）。这时完整输出的 gzip 合计反而从 4,467,448 B 增至 4,513,046 B。拆分后会出现多个独立的语言和功能块。每个文件各自压缩，跨文件不能共用压缩字典。原来的 vendor 与 common 互相引用警告消失。单个文件仍可能超过 Vite 的大小提示，没有提高阈值。

再做两项独立对照。页头与站点图标的内容一致。原来 Vite 多输出了 182,616 B 的带哈希副本，现在两处都引用 `/static/logo.png`。浏览器验证图片解码为 454 × 444，页头显示为 25 × 25。开发期间页面仍由 Koa 渲染，Vite 处理脚本和热更新。日期筛选只负责本地日历日期，原版和候选在 UTC、上海和洛杉矶三个时区逐项对照。

日期插件推迟到首次解析字符串时初始化，避免旧分组下模块还没初始化完就读取它。在每个时区，32 组输入、初始化状态和重置结果都与旧版一致。另测 49 个边界样例，45 个一致，4 个无效日期更严格。`2023/02/29`、`2024/02/30`、`2024.02.30`、`02/30/2024` 旧版会进位到 3 月 1 日，候选统一返回 `Invalid date`。自定义非标准日期字符串不在兼容保证内，建议传入 Date 或标准日期格式。见[实现](../../app/pages/widgets/schema-search-bar/complex-view/date-range/format-date.js)。

### 读取下面的表格

静态入口与实际页面均采用每个文件单独 gzip 级别 9 后求和，1 KiB = 1,024 B。浏览器逐页新建独立上下文，校验实际响应与本次构建文件。请求数按 JS 和 CSS 的唯一 URL 合计，包含 1,846 B 的公共样式 `/static/normalize.css`。两版使用同一个业务锁。安装包与源码两组独立比较，数字可能因依赖解析位置不同而略有差异。

### 源码链接 · 1.1.1 → 1.2.0

| 页面 | JS 与 CSS 请求数 | 实际页面 gzip（KiB） | 页面降幅 | 静态入口 gzip（KiB） | 候选加载编辑器 |
| --- | ---: | ---: | ---: | ---: | --- |
| 登录 | 10 → 8 | 1610.00 → 427.33 | 73.46% | 1607.09 → 398.32 | 无 |
| 项目列表 | 9 → 8 | 1609.71 → 427.67 | 73.43% | 1607.91 → 425.86 | 无 |
| Agent | 11 → 13 | 1612.41 → 452.29 | 71.95% | 1609.15 → 429.61 | 无 |
| 演示编辑器 | 9 → 11 | 1612.93 → 1489.25 | 7.67% | 1611.13 → 1475.37 | 有 |

| 构建范围 | 文件数 | 原始字节 | 逐文件 gzip 字节 | gzip 降幅 |
| --- | ---: | ---: | ---: | ---: |
| 全部输出 | 34 → 125 | 16,408,703 → 16,208,991 | 4,467,448 → 4,334,156 | 2.98% |
| JS 块 | 15 → 105 | 5,896,793 → 5,879,695 | 1,587,513 → 1,636,249 | 增加 3.07% |
| CSS | 12 → 14 | 528,264 → 528,266 | 79,241 → 79,907 | 增加 0.84% |
| Worker | 4 → 4 | 9,196,862 → 9,196,862 | 2,085,579 → 2,085,579 | 0.00% |
| 其余资源 | 3 → 2 | 786,784 → 604,168 | 715,115 → 532,421 | 25.55% |
| 最大 JS 块 | — | 5,786,939 → 3,929,741 | 1,552,503 → 1,011,350 | 34.86% |
| 最大单文件 | — | 7,030,555 → 7,030,555 | 1,541,335 → 1,541,335 | 0.00% |

### 业务安装包 · 1.1.1 → 1.2.0

| 页面 | JS 与 CSS 请求数 | 实际页面 gzip（KiB） | 页面降幅 | 静态入口 gzip（KiB） | 候选加载编辑器 |
| --- | ---: | ---: | ---: | ---: | --- |
| 登录 | 10 → 8 | 1607.66 → 427.29 | 73.42% | 1604.75 → 398.27 | 无 |
| 项目列表 | 9 → 8 | 1607.39 → 427.76 | 73.39% | 1605.59 → 425.95 | 无 |
| Agent | 11 → 13 | 1610.12 → 449.91 | 72.06% | 1606.87 → 429.50 | 无 |
| 演示编辑器 | 9 → 11 | 1610.64 → 1484.87 | 7.81% | 1608.84 → 1470.99 | 有 |

| 构建范围 | 文件数 | 原始字节 | 逐文件 gzip 字节 | gzip 降幅 |
| --- | ---: | ---: | ---: | ---: |
| 全部输出 | 34 → 125 | 16,405,003 → 16,194,396 | 4,465,256 → 4,327,427 | 3.09% |
| JS 块 | 15 → 105 | 5,893,093 → 5,865,100 | 1,585,321 → 1,629,520 | 增加 2.79% |
| CSS | 12 → 14 | 528,264 → 528,266 | 79,241 → 79,907 | 增加 0.84% |
| Worker | 4 → 4 | 9,196,862 → 9,196,862 | 2,085,579 → 2,085,579 | 0.00% |
| 其余资源 | 3 → 2 | 786,784 → 604,168 | 715,115 → 532,421 | 25.55% |
| 最大 JS 块 | — | 5,781,689 → 3,929,970 | 1,549,955 → 1,011,412 | 34.75% |
| 最大单文件 | — | 7,030,555 → 7,030,555 | 1,541,335 → 1,541,335 | 0.00% |

### 怎么解释结果

按业务安装包对照，全部生产文件从 34 个增加到 125 个。虽然单个最大 JS 块缩小，全部 JS 块分别 gzip 再相加的字节仍有增加。仅图片就少了约 183 KB，抵消了分块带来的部分压缩开销。Agent 首开 JS 与 CSS 的 URL 从 11 个增加到 13 个，但总字节数减少约 72%。后续评估延迟时还需观察缓存、并发请求和网络条件。

四页原先都带编辑器。优化后的登录、项目列表和 Agent 首次可用时没有请求 Monaco 的脚本、样式或 Worker。demo 仍实际加载编辑器，测试输入一个字符触发解析错误，再用退格恢复，确认表格和表单可见。Worker 文件保留在部署目录中。最大的 TypeScript Worker 仍有 7,030,555 B。这里测试的是四条路由在固定操作下的资源开销，不代表所有后续交互，也不能据此推算加载提速比例。

**已知错误**　原业务 `app/pages/demo/demo.vue` 把 `window.MonacoEnvironment.getWorker()` 设为返回 `null`。严格浏览器检查会在 demo 记录 8 条异常，涉及 `postMessage`、消息发送失败和 `onmessage`。保留原始记录。在显式打开 `--compare-known-demo-errors` 时，仅允许同一页、同一错误原文、次数不多于基线的这几种异常，其他页面或资源错误照常失败。未调整业务实现，不把编辑器可输入等同于其后台语言服务可用。

### 检查工具的反例

- 用原版浏览器数据和它自己比较。降幅为 0，普通页还带编辑器，必须失败。
- 让候选恰好等于预算上限，静态检查通过。增加 1 B 使其超过一半，即使展示值四舍五入到 50%，仍然失败。
- 清空基线、删除入口、交换或重复模板里的样式、改动产物字节、拿源码软链冒充正式安装，均应失败。说明见[静态脚本](check.mjs)与[浏览器脚本](browser.mjs)。

## T40 · 综合回归

Antigravity 在归档目录执行修改、测试和复测。发布负责人比对原始日志、文件摘要、打包清单和浏览器报告。下表按同一候选分别列出运行环境。同一组测试在不同环境中重复执行，不能把次数相加当作用例总数。

| 环境 | 实际验证 | 结果 |
| --- | --- | --- |
| Node 24.19.0 · 框架 | 干净安装、lint、类型检查、编译、Mocha | 连续两轮各 180 项通过 |
| Node 24.19.0 · 空项目 | `npm run verify:pack` 安装、require、启动、前端生产构建 | 根路径返回 302，缺签名的 API 返回业务码 445，构建成功 |
| Node 22.18.0 · 源码 | 同一依赖树，重做类型检查、编译、框架测试、业务 AI 和 Part7 | 框架 180 项、AI 21 项、Part7 4 项通过 |
| Node 24.19.0 · 源码和业务别名安装 | 原业务类型检查、生产构建、AI、浏览器、上版额外 HITL 检查、Part7 | 两种方式各通过 21、3、4、4 项，另有 14 个离线 Agent 实验 |
| Node 24.19.0 · 源码 | Part4 线程重启与删除、Part5 性能工作量、Part6 精确检索 | 线程复现通过，9 个性能场景与 5 个检索场景通过 |
| Node 24.19.0 · 正式包名安装 | 用 1.1.1 验证后固定的外部调用用例 | 18 项全部通过，使用编译后的入口 |
| Node 24.19.0 · 页面 | 生产静态依赖与模板、独立 Chrome 上下文 | 源码与安装包各测两轮，每轮四页。相同模式下两轮首开体积和请求数一致，demo 按前述已知错误对照 |

在受限环境第一次运行部分本机 HTTP 测试出现 `connect EPERM 127.0.0.1`。另一次在启动 Chrome 的阶段找不到浏览器自身的动态库，最后一条 HITL 用例没有执行完成。这两种情况都保留失败记录，在允许本机访问的环境中重跑原命令，未修改断言。表中计入确实完成、没有跳过用例的结果。测试用既有临时账号与模型替身，未访问真实模型、线上账号、MySQL 或 PostgreSQL 服务。没有测量线上网络延迟，也没有对比真实用户体验指标。

### 从源码走到安装包

1. 同级源码模式检查 `elpis-demo/node_modules/xeno` 软链接确实指向并列的 Xeno。只将业务归档复制到临时目录，测量后按文件内容比对原有 125 个文件，排除本轮生成的 `node_modules` 与 `app/public/dist`。
2. 完整包名和业务别名分别装入干净目录。核对两边的安装记录、入口和实际加载的编译文件，逐一比对包内 167 个文件。业务自己的清单、锁文件和测试不变。
3. 先补入日期插件推迟初始化的变更，再补入中间通配符的兼容修复。每次变更后重新打包并复测，后一次仅编译后的路由兼容模块变化。
4. 从 Git 归档重新打包时，`cmp` 还发现 6 B 的压缩体积差。解包比较，167 个文件内容完全相同。通过 `tar -tvzf` 定位到临时副本中的 `format-date.js` 权限是 `0600`。采用 Git 归档的常规 `0644` 权限后，全部文件可读。使用这份包重新做安装验收，表格和完整性值采用最终版本。

## T41 · 发布依据

| npm 包指标 | 1.1.1 | 1.2.0 |
| --- | ---: | ---: |
| 文件数 | 165 | 167 |
| 解包字节 | 702,183 | 533,027 |
| tgz 字节 | 475,174 | 297,373 |

压缩包减小 37.42%。新增日期格式化、兼容路由和模板三个模块，去掉一份页头图片。原图仍在 `app/public/static/logo.png`。框架公开入口、公开类型和许可证保持不变，包内不包含 SDD、测试和本地配置。业务部署时应同时更新模板与带哈希的静态资源，避免新旧版本交叉引用。

受测包的 SHA-512 完整性值如下。

```text
sha512-735VywannCDa6CQ465j5NivllOBfQhduSR5r0sAMSdyLNhJkOcMTklA8cKx3Gic+jJA4KQxjNecr4s2VfH7YdA==
```

发布范围限定在 Xeno 的 `part3-agent`、`v1.2.0` 和 `@xteamoon/xeno@1.2.0`。从最终提交重新构建，只有与受测包逐字节一致才可发布。远端提交、标签指向、npm latest、下载校验和公开安装的结果单独记录在发布回执中。

公开后可用以下命令自行对照。前两条记录中的提交号应该一致，npm 返回的完整性值应与上方相同。

```bash
git rev-parse 'v1.2.0^{commit}'
git ls-remote origin 'refs/tags/v1.2.0^{}'
npm view @xteamoon/xeno@1.2.0 version dist.integrity dist.shasum --registry=https://registry.npmjs.org/
```

## 复跑方法

需要 Node 24、npm 11、本机 Chrome 和同级业务仓库的 `e8f55ba`。业务测试使用临时 Koa 服务和测试替身，勿带入真实配置。以下命令从 Xeno 仓库根目录执行。通过 `git archive` 为两版分别准备空目录，避免覆盖开发服务器正在用的模板。两份归档都用当前版的测量脚本。

```bash
root="$PWD"
work="$(mktemp -d)"
(
set -eu
for rev in v1.1.1 HEAD
do
  dest="$work/$rev"
  mkdir -p "$dest/xeno" "$dest/elpis-demo"
  git archive "$rev" | tar -xf - -C "$dest/xeno"
  git -C ../elpis-demo archive e8f55ba | tar -xf - -C "$dest/elpis-demo"
  mkdir -p "$dest/xeno/sdd/part8-deps-bundle"
  cp "$root"/sdd/part8-deps-bundle/*.mjs "$dest/xeno/sdd/part8-deps-bundle/"
  (cd "$dest/xeno" && npm ci --ignore-scripts --no-audit --no-fund)
  (cd "$dest/elpis-demo" && npm ci --ignore-scripts --no-audit --no-fund \
    --registry=https://registry.npmjs.org/ --replace-registry-host=always && npm run build:prod)
done
)
```

### 入口与页面

```bash
cd "$work/v1.1.1/xeno"
tool=sdd/part8-deps-bundle
node "$tool/check.mjs" --measure-only --verify-tpl --json "$work/static-old.json"
node "$tool/browser.mjs" --out "$work/browser-old.json"
```

严格模式会报告原 demo 的 Monaco 错误并退出非零。先检查报告和错误原文，确认基线可用。以下命令在同一个交互式终端分段执行。

```bash
cd "$work/HEAD/xeno"
node "$tool/check.mjs" --verify-tpl --baseline "$work/static-old.json" --json "$work/static-new.json"
node "$tool/browser.mjs" --baseline "$work/browser-old.json" --compare-known-demo-errors \
  --out "$work/browser-new.json"
```

`--measure-only` 用于采集旧版，模板和产物仍要与内存中的构建结果一致。比较时三个常用入口和三个真实页面分别要求当前值不超过原值的一半。每个入口沿静态依赖去重。浏览器另计请求到的懒加载文件和 `/static/normalize.css`，排除 HTML、API、图标和字体。Worker 另列。两种结果不能相加。

### 安装包对照

在另外两个空目录重复准备相同的业务归档和测量脚本。分别从各自的 Xeno 归档运行 `npm pack --pack-destination ..`。从对应业务根目录安装上一级的 tgz，保留业务依赖范围和锁文件。以下用候选版本演示。

```bash
npm install --no-save --ignore-scripts --no-audit --no-fund \
  --registry=https://registry.npmjs.org/ --replace-registry-host=always \
  xeno@file:../xteamoon-xeno-1.2.0.tgz
npm run typecheck
npm run test:ai
npm run build:prod
npm run test:browser
```

回到同级 Xeno 目录给两个测量命令都加 `--installed`。原版先采集到新的 JSON，候选只和安装包基线比较。该模式检查 `node_modules/xeno` 为实体目录并解析编译产物。源码链接和 npm 安装的依赖提升位置可能不同。

### 框架与旧实验

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run verify:pack
node sdd/one-day/agent-lab.mjs all
node sdd/part4-threads/lab.mjs
node sdd/part5-performance/check.mjs
node sdd/part6-retrieval/check.mjs
node sdd/part7-hitl/check.mjs
```

另取空目录，只复制各自的 `package.json`、`package-lock.json`，分别执行 `npm ci --omit=dev --ignore-scripts --no-audit --no-fund`。按实际安装路径统计普通文件的字节数，跳过符号链接和 `.bin`。用 `npm explain 包名` 定位引入它的上游，用 `npm view 包名@版本 deprecated` 查询维护者当前的弃用标记。不同时间重新查询，结果可能变化。
