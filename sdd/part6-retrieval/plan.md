# Part6 · 索引版本、共享读取与前 K 名

[需求](spec.md) · [任务板](tasks.md) · [施工单](steps.md) · [学习路线](learn.md)

基线为 xeno `029730d`、elpis-demo `7e8fe36`、agent-demo `7c5a485`。先学习参考项目，再以当前版本实际结果和耗时决定是否保留每项改动。

## 开源实现的启发

| 来源 | 可借鉴的思路 | Xeno 的设计选择 |
| --- | --- | --- |
| [LangChain JS MemoryVectorStore](https://github.com/langchain-ai/langchainjs/blob/main/libs/langchain-classic/src/vectorstores/memory.ts) | 逐条比较，按相似度排序并取前 k 条，适合直接验证 | 把容易理解的完整排序留作独立对照，生产路径只收集必要的候选 |
| [Faiss 相似度度量](https://github.com/facebookresearch/faiss/wiki/MetricType-and-distances) | 余弦相似度可借助单位向量的内积计算，预处理可以放在索引构建时 | 沿用原来的逐项乘加及最后一次除法，提前准备文档向量长度，避免提前除法引起浮点舍入差异 |
| [Faiss 结果选择](https://github.com/facebookresearch/faiss/blob/main/faiss/impl/ResultHandler.h) | 用堆顶分数作为接纳候选的门槛，维护有限的候选集合 | 在 TypeScript 内实现有界最小堆，只保留分数和原始序号。相同分数优先保留更早出现的记录 |
| [pgvector 的精确与近似检索](https://github.com/pgvector/pgvector#indexing) | 为检索明确区分精确搜索与近似索引 | 保留 T9 的精确全量比较，直接用完整命中与分数做回归 |
| [Go singleflight](https://github.com/golang/sync/blob/master/singleflight/singleflight.go) 和 [Node timers](https://nodejs.org/api/timers.html) | 同键在途读取可以共用，setImmediate 可把长计算分段 | 抽出 Part5 等待者管理。冷读一次，问题单独计算。长扫描在批次间处理取消，让网络回调有机会运行 |

以上为 2026-12-26 查阅的设计参考。保留文件驱动和 JS 双精度计算，不引入参考项目依赖。

## 各层职责

1. [Retriever](../../app/ai/rag/retriever.ts) 负责问题向量化、配置与取消传递。工具仍通过[原注册入口](../../app/ai/tool/builtin/retrieve.tool.ts)注入，保持业务权限和工具输出格式。
2. [FileVectorStore](../../app/ai/store/file-vector.store.ts) 拥有一个已发布的索引快照。多个查询可共读一个版本。仅首次加载共享文件读取，解析或校验失败不能发布。写入先取得独立副本，以成功的文件替换为提交点，完成后再更新驻留快照。
3. 把 [ThreadIndex](../../app/ai/store/internal/thread-index.ts) 中与排序无关的在途任务登记、取消和发布资格抽成内部小模块。每个存储实例独立拥有，目录按分区键，向量库按文件键。失效时剥离旧任务，允许已在运行的旧查询结束，不允许它重新发布。
4. 向量快照保存原始记录及长度。查询时获取独立问题向量，计算长度后逐条做点积，最终只拷贝命中的数据。零向量、负数、相同分数、维度不符与非法输入分别验证。
5. 选择器持有至多 k 个位置和分数。堆顶为当前最差项，同分时靠后者更差。未满先填满，满后只替换真正更好的记录。最后按分数和原位置排序。对 k 大于记录数的请求，不能按未限制的 k 预分配数组。
6. 给 VectorStore.query 增加可选 signal，正常两个参数仍可调用。长扫描按记录和坐标数量分段，每批之间让出事件循环并检查取消。检查调用前、共享读取中、向量化后、扫描中、返回前。JSON.parse、序列化和单个向量的计算仍是同步工作。

## 对照方法

只用临时目录和确定性合成向量。小样本先排查正确性，用两种以上规模观察趋势。每个场景先对照所有命中、分数、顺序和公开字段，再计时。计数探针和耗时采样分开。单独记录索引准备、内存驻留、读写放大和让出调度的代价。完成后复跑 Part5 的工作量预算、三仓测试、浏览器和安装包实验。
