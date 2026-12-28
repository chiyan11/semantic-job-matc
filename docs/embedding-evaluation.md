# B04 求职者实时语义推荐评测

王浩然（B） · 2026-12-28 · 已由 D 独立复核（见文末「D 独立复核记录」） · 数据版本 B04-v1

## 结论与范围

“做过推荐系统”在已开放职位中没有字面命中。语义推荐的前两名是个性化算法工程师和用户增长算法工程师，包含协同过滤、向量召回或偏好排序经验，财务核算岗位没有进入前三。关闭的同词岗位没有进入任一结果。

在四条有正例的合成查询上，关键词的平均 Recall@3 和 MRR@3 均为 0.25，语义推荐均为 1.00。**数据量很小，相关性由编写样本时预先指定，已由 D 在本机独立复核（见文末）。** 无正例的烘焙查询仍返回三个岗位。当前接口按相似度排序，无最低相似度阈值，分数也不能解释为录用概率。

## 数据与方法

- 采用 [Qwen3-Embedding-0.6B](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B)（Apache-2.0）和 [ONNX Community Q4 导出](https://huggingface.co/onnx-community/Qwen3-Embedding-0.6B-ONNX/tree/c25a394dd583836952667c12f008335071b3f43d)。模型标识为 `Qwen3-Embedding-0.6B-q4-c25a394-256`。分词器补 EOS，取末 token 隐层的前 256 维并 L2 归一化。职位和查询均不加指令。适配器启动时校验两份文件的 SHA-256。
- Windows x64，Go 1.27.5，PostgreSQL 16.4，pgvector 0.8.0，Python 3.11.4，NumPy 1.24.3，ONNX Runtime 1.20.1（CPU，4 线程），tokenizers 0.21.4。权重在本机运行。全部输入均为合成数据，未使用个人简历。样本、预设相关集合和指标实现见[评测测试](../server/internal/app/evaluation_test.go)。
- 每轮在已迁移的 jobmatc_test 独立临时 schema 注册企业和求职者，通过真实路由发布 7 个职位，再关闭 7 号。职位文本依次拼接标题、示例单位、北京和描述。1 为个性化算法，2 为会计，3 为前端，4 为后端，5 为数据分析，6 为用户增长算法，7 为已关闭算法岗。
- 先调用 GET /api/jobs，以整句作 q，limit=3。再用相同文本调用 POST /api/recommend，topK=3。接口只检索 available_jobs 中同模型的向量。另算一次完整余弦距离排序作参照。两轮共 10 次推荐均与精确排序一致，每次返回 3 条。小表未强制使用 HNSW，不据此推断大库召回率。
- 每条有正例的查询以命中数除以相关职位总数计算 Recall@3。MRR@3 对前三名中第一个相关岗位的排名取倒数，未命中记 0。两个指标均对四条查询取算术平均，无正例查询单列。

## 两轮实测

两轮的排名与五位小数分数相同。表中数字为样本职位 ID，括号内为余弦相似度。延迟从 Go 测试客户端发起推荐请求计至解析响应，包含鉴权、本机模型 HTTP 往返和数据库查询，不含独立精确检索、浏览器、模型加载和职位建库。

| 查询 | 相关 ID | 关键词 ID | 语义 Top-3 | 首轮 / 复跑（ms） |
| --- | --- | --- | --- | --- |
| 做过推荐系统 | 1、6 | 无 | 1 (0.63372)、6 (0.59034)、4 (0.45073) | 52.43 / 93.40 |
| 财务核算 | 2 | 2 | 2 (0.69139)、5 (0.54168)、1 (0.43923) | 37.44 / 80.45 |
| 开发浏览器端交互界面 | 3 | 无 | 3 (0.66514)、4 (0.58143)、1 (0.51524) | 62.92 / 146.65 |
| 搭建高并发服务端 API | 4 | 无 | 4 (0.71139)、3 (0.56341)、1 (0.55056) | 73.24 / 173.82 |
| 擅长法式甜点烘焙 | 无 | 无 | 1 (0.47227)、6 (0.38599)、2 (0.37172) | 105.58 / 162.21 |

每轮 5 次有效请求平均耗时分别为 66.32、131.30 ms，意外失败 0 次。发布 7 个岗位并关闭其中 1 个总耗时分别为 1.47、2.96 秒。两轮空文本均按预期返回 400。该组串行耗时只用于复现，不代表并发性能。

故障另用本地测试服务注入，不计入语义指标。见 [Embedder 测试](../server/internal/embed/embed_test.go) 和 [业务集成测试](../server/internal/app/business_test.go)。超时未降级，错误维度、零向量、重复下标和服务明确返回不同模型名均被拒绝。编辑后索引失败仍能关键词查询，旧向量写回被拒绝，重试恢复。切换版本后旧向量不参与召回，重建后可查。

## 复现

1. 使用项目要求的 Go、goose-db、PostgreSQL 16 和 pgvector。只向独立的 jobmatc_test 应用 00001–00003，终端中显式设置 TEST_DATABASE_URL 指向该库。普通测试不依赖模型文件。
2. 在仓库外的同一目录保存 [tokenizer.json](https://huggingface.co/onnx-community/Qwen3-Embedding-0.6B-ONNX/resolve/c25a394dd583836952667c12f008335071b3f43d/tokenizer.json) 和 [model_q4.onnx](https://huggingface.co/onnx-community/Qwen3-Embedding-0.6B-ONNX/resolve/c25a394dd583836952667c12f008335071b3f43d/onnx/model_q4.onnx)。在独立的 Python 3.11 环境中准备上文三个指定版本的依赖。将 QWEN_DIR 设为该文件夹路径。从仓库根目录用 PowerShell 启动[本机适配器](../server/eval/qwen.py)。

   ```powershell
   python server/eval/qwen.py "$env:QWEN_DIR"
   ```

3. 确认显示 Ready 后，在另一终端从 server 目录执行以下命令。核对 TestQwenEvaluation 和 TestMetrics 都显示 PASS。若缺 TEST_DATABASE_URL，集成测试会跳过，不能作为成绩。

   ```powershell
   go test -tags=evaluation ./internal/app -run 'TestQwenEvaluation|TestMetrics' -count=1 -v
   ```

4. 测试显式使用 openai_compatible、`http://127.0.0.1:18563/v1`、上述模型标识和 256 维，未改应用默认配置。适配器仅供本机合成短文本评测，每次处理一条、最多 512 token，超限拒绝。完成后 Ctrl+C 关闭。应用联调需另外设置 EMBEDDING_PROVIDER、EMBEDDING_API_BASE、EMBEDDING_MODEL、EMBEDDING_DIM 并重建索引。不得把占位结果当作本评测结果。

## D 独立复核记录（毛兆乾，2026-12-28）

- 目的：按 D 待办 01「独立复验真实语义推荐」，不引用 B/A 的结果，由 D 在本机重新搭环境、重新下载模型并复跑 B04-v1 评测测试。
- 环境：Windows 本机；Python 3.11.9（仓库外新建独立解释器目录），NumPy 1.24.3、ONNX Runtime 1.20.1（CPU，4 线程）、tokenizers 0.21.4，均固定为 B 文档中的版本；从 hf-mirror 同提交下载 `tokenizer.json` 与 `model_q4.onnx`，启动适配器时两份文件 SHA-256 校验通过，输出模型标识 `Qwen3-Embedding-0.6B-q4-c25a394-256`；评测使用独立测试库 `jobmatc_test` 的临时 schema（`TEST_DATABASE_URL` 已设置），测试代码未改动。
- 过程：启动 `python server/eval/qwen.py <模型目录>` 至 `Ready at http://127.0.0.1:18563/v1`，在 `server` 目录执行 `go test -tags=evaluation ./internal/app -run 'TestQwenEvaluation|TestMetrics' -count=1 -v`，完整连续执行两轮，每轮 `TestQwenEvaluation` 与 `TestMetrics` 均 PASS（未跳过）；原始日志保存在 D 本机 `D:\ruanjian\d-regression\b04-run1.txt`、`b04-run2.txt`（未入库）。

| 查询 | 相关 ID | 关键词 Top-3 | D 实测语义 Top-3（余弦） | 首轮 / 复跑耗时（ms） |
| --- | --- | --- | --- | --- |
| 做过推荐系统 | 1、6 | 无 | 1 (0.64214)、6 (0.59579)、4 (0.45141) | 48.14 / 54.35 |
| 财务核算 | 2 | 2 | 2 (0.69164)、5 (0.54512)、1 (0.43872) | 40.73 / 44.81 |
| 开发浏览器端交互界面 | 3 | 无 | 3 (0.66486)、4 (0.58357)、1 (0.51311) | 59.13 / 59.36 |
| 搭建高并发服务端 API | 4 | 无 | 4 (0.70856)、3 (0.56528)、1 (0.55349) | 57.74 / 68.83 |
| 擅长法式甜点烘焙 | 无 | 无 | 1 (0.47454)、6 (0.38310)、2 (0.37218) | 80.85 / 75.04 |

- 指标与耗时：关键词 n=4，Recall@3=0.2500、MRR@3=0.2500；语义 n=4，Recall@3=1.0000、MRR@3=1.0000；两轮完全相同。5 次非空请求平均耗时 57.32 ms、60.48 ms；意外失败 0 次；空文本两轮均返回 400；7 次发布 + 关闭总耗时 1.17 s、1.12 s；5 条查询的语义结果均与精确余弦排序一致；关闭的 7 号岗位未出现在结果中。
- 结论：D 本机独立复跑复现了 B 的排名、指标与控制项，真实模型效果成立；D 观测到的分数与 B 记录相差约 0.008 以内（如首条 0.64214 对 0.63372），因模型与分词器 SHA-256 相同、测试代码未改，判断为不同 CPU 指令与推理数值路径的微小浮点差异，对排名和指标无影响。O-2 关闭。
