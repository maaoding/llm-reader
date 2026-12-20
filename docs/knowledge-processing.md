# 阅读增强设置与接口说明

操作步骤见[阅读增强](https://llm-reader.maaoding.icu/docs/enhancements.html)与 [PDF 解析和 OCR](https://llm-reader.maaoding.icu/docs/pdf.html)。本页保留服务协议与处理范围。

全书上下文支持可选的语义检索、证据重排以及 PDF 文档处理。功能默认关闭；不自动下载模型、安装服务或调用付费接口。

## 设置与使用

1. 打开 **设置 → 阅读增强**。问答模型在“模型服务”配置，章节笔记可单独选择分析模型。
2. 需要语义检索时，展开“按含义查找（Embedding）”的配置详情，填写地址（例如 `http://localhost:11434/v1`）、已部署的模型名及必要的 API Key，保存并启用。兼容 `/v1/embeddings`，输入字符串数组，返回浮点向量。此处需要 Embedding 模型，不是聊天模型；本机无鉴权服务可留空密钥。
3. “测试 Embedding”使用当前表单发送一条固定短文本，可能消耗少量额度。保存后，在原文已准备的书籍中展开“语义索引”，点击“建立语义索引”，无需先生成章节笔记。标题路径与正文分批发送到该接口；向量存入本机 SQLite，无需独立向量数据库。
4. 索引就绪后，本书问答融合关键词与语义检索。每个问题及所选段落可能发送到 Embedding 接口；该接口失败时继续使用关键词检索。历史回答、向量和摘要都不作为原文依据。
5. 需要 PDF 原文检索时，选择文档服务、服务根地址、文字提取方式和语言。“检查处理服务”不会上传书籍；本地服务检查异步 API 是否存在，实际处理能力及鉴权仍需书籍任务验证。保存后在“本书准备”中点击“准备原文”，MinerU/Docling 路线会将整份 PDF 发送至文档服务。原文就绪即可问答；需要笔记时再单独选择模型并“生成章节笔记”，这一步才把分节原文发送至分析模型。

阅读页的“搜索本书 → 按含义查找”也复用本书索引。提交搜索时向 Embedding 接口发送查询文字，在本机比对向量并返回原文与位置。索引不可用或接口失败时，阅读器改用同一查询进行全文搜索，并显示回退原因。[阅读页操作](manual/reading.md#在书中搜索)

逐页识别 PDF 可使用视觉模型 OCR（OpenAI 兼容或 Anthropic / Claude）、Mistral OCR、Unstructured Partition 或 PaddleOCR 通用 OCR 服务。“测试图片识别”发送固定样图，可能消耗额度。准备书籍时按页发送图片。PaddleOCR 返回的有效字词坐标会随识别结果保存在本机，供扫描页原图划词使用。[服务配置](provider-configuration.md) · [图片限额与断点恢复](vision-ocr.md)

[章节翻译](manual/academic-reading.md#翻译章节或自选范围)复用已准备的原文，无需章节笔记、Embedding 或 Rerank。选择 PDF 页码限制的是翻译请求。首次准备原文仍按上面的解析或 OCR 路线处理。翻译预览列出各段原文和适用术语，确认后才逐段发送给所选模型。

各服务分别配置请求头、额外请求参数和超时。下文的整份 PDF 上传和远端任务轮询适用于 MinerU 和 Docling。

可配置 HTTPS 服务，或本机 `localhost`、`127.0.0.1`、`[::1]` 的 HTTP 服务。地址不能包含用户名、密码、查询参数或片段；不跟随重定向。更换地址或处理服务时，原密钥不会被转发到新接口，请重新填写。

## 证据重排

在 **设置 → 阅读增强 → 原文排序** 填写独立的服务地址、重排模型和 API Key。可与 Embedding 使用不同厂商；已有 Embedding 密钥不会自动复制到重排。首个兼容目标是硅基流动文本接口，例如地址 `https://api.siliconflow.cn/v1`、模型 `BAAI/bge-reranker-v2-m3`，模型当前是否可用以所选服务为准。

“测试排序服务”使用当前未保存表单，发送雨天带伞的固定问题和两条短文本，不上传书籍；测试成功不代表配置已保存。首次配置点击“保存并启用”，后续适用的问答自动使用它；已保存服务的开关立即生效，关闭时保留地址和密钥。更换地址后需要重新填写密钥；点击“移除已存密钥”并保存才会删除，保存前可撤销。

问答时问题、最多 600 字选区、已有规划词，以及最多 60 条带章节标题的完整原文会发送到所选服务。仅在原文已准备、进入书内检索且候选至少两条时调用，无需先生成章节笔记；不需要重建章节笔记或已有向量。语义索引尚未准备好时仍可重排全文检索结果；原文尚未准备时的局部解释沿用原有流程。

每轮只请求一次，默认额外等待最多 5 秒，可在高级设置调整超时。网络、鉴权、限流、格式等错误会继续使用本轮融合检索结果，在回答的原文来源折叠区显示“重排未完成，已使用原检索结果”；成功时显示“证据已重排”。取消问答或删除书籍会终止整个请求。重排不改变章节分析、语义索引或 PDF 处理任务的状态。

本地先保护选区、最多两条邻近原文和最多六个目标章节的原文代表，再填入其余排序原文，补充原文总计最多 12 条。关联脚注或同单元邻接原文只使用剩余名额，并排除已有命中；不会挤掉已经入选的直接证据。预算不足时可截短代表原文；来源区和引用只使用本次实际发送的文字。缩减重试复用排序，重新生成本轮引用编号。全书概要和章节笔记仍是背景，不作为原文证据。

协议使用 `POST <baseUrl>/rerank`，请求 `model`、`query`、字符串数组 `documents`、覆盖全部候选的 `top_n`、`return_documents: false`。只读取 `results[].index` 与有限的 `relevance_score`；部分有效结果后追加未返回的候选，分数相同保持原顺序。空、重复或越界结果会整体回退；供应商返回的正文和引用编号不进入上下文。响应最多 1 MiB，不自动重试或跳转，不支持多模态候选；可自定义请求头及不覆盖输入和关键返回格式的额外参数。

升级迁移保留旧设置 JSON、加密密钥和 revision；默认重排关闭且地址、模型为空。旧版保存输入没有 `rerank` 时保持现有重排配置。新归档记录本轮重排状态、模型、候选数量、耗时及受控原因，旧归档无需迁移也能读取、追问、导出。对照方法见[质量评测](evaluation.md#重排对照)，历史结果见[重排验收记录](https://github.com/maaoding/llm-reader/blob/5a89563048a0bd4bbe110081c310a41fea756c74/docs/rerank-validation.md)。

接口依据：2026-09-08 核对[硅基流动重排 API](https://docs.siliconflow.cn/docs/api/rerank-post)。

## 文档服务协议

| 服务 | 地址示例 | 使用的协议 | 鉴权 |
| --- | --- | --- | --- |
| Docling Serve | `http://localhost:5001` | `POST /v1/convert/file/async`，`GET /v1/status/poll/{id}`，`GET /v1/result/{id}` | 可选 `X-Api-Key` |
| MinerU 本地 | `http://localhost:8000` | `POST /tasks`，`GET /tasks/{id}`，`GET /tasks/{id}/result` | 可选 Bearer（用于自行配置的反向代理） |
| MinerU 云端 | `https://mineru.net` | `/api/v4/file-urls/batch` 申请上传，预签名 PUT，`/api/v4/extract-results/batch/{id}` 查询，下载结果 ZIP | API 请求使用 Bearer；预签名上传和结果下载不带 Token |

MinerU 使用 **pipeline** 后端及 `content_list.json`，启用文字、表格与公式识别，OCR 选择映射到 `ocr/txt` 或云端 `is_ocr`。本地服务须支持异步 `/tasks`；不对只提供旧版 `/file_parse` 的服务进行无提示降级。

Docling 请求 JSON 输出、占位图片，并使用 EasyOCR 的中文/英文语言码；服务需具备相应引擎。通过 `ocr_preset=easyocr` 指定新版引擎，同时保留旧版 `ocr_engine` 字段。应用保留正文树、阅读顺序、有效来源页/坐标、表格单元格及真实表头、跨度和明确脚注/表注关联，再派生处理批次。只接受 `success`，`partial_success` 不标记全文就绪。

文档最多 200 MB、600 页。返回的图片、脚本、HTML、外部链接不执行或加载；MinerU HTML 表格仅由 `parse5` 读取语法树与文字。原始解析产物最多缓存 48 MB，规范化结构最多 96 MB。OCR 结果用于检索和可选笔记，不改变扫描页划词能力；多页来源可逐页跳转，没有行级来源时明确显示整表范围。文档检查仅提示可能的问题，不代表 OCR 准确率。

## 暂停、重建与兼容

- 建立语义索引每批最多 16 段，完成一批就保存；暂停、关闭、重启后均需用户主动续跑。单书向量上限 128 MiB，维度最多 4096。更换 Embedding 地址、模型或密钥后重建索引；章节笔记和归档保留。只关闭/再打开语义检索可继续使用原索引。
- PDF 任务保存远端任务编号、原始产物及已校验结构。暂停只停止本机等待，远端可能继续运行；继续准备优先读取同一任务。MinerU 云端的 `waiting-file` 也可能表示上传后等待入队，应用继续等待。每轮等待最多 30 分钟，超时后可继续查询；单次 HTTP 默认 60 秒，云端文件传输最多 3 分钟。
- 上传过程中断、提交结果不确定、任务失败或远端任务已过期时，需要点击“重新准备原文”。应用不会自动创建第二个付费任务。重新准备优先复用同一配置下可用的原始产物，否则可能重新上传；相关笔记与向量待重建，已有归档快照保留。“重新生成章节笔记”只重建笔记，“重建语义索引”只重建向量。
- 删除书籍取消本机任务，并清理分析、原文索引、向量和处理结果；不自动删除第三方服务保存的文件或任务。第三方保存期限由其配置和政策决定。
- 数据库迁移不改旧配置更新时间、分析指纹、会话 UUID、笔记或归档。新增密钥使用系统 safeStorage 加密后写入 SQLite，主进程负责解密和请求。
- 自动回归使用固定数据和本地模拟服务。历史记录包括 2026-09-07 的硅基流动 `BAAI/bge-m3` 与 OpenCode Go [真实接口验收](https://github.com/maaoding/llm-reader/blob/5a89563048a0bd4bbe110081c310a41fea756c74/docs/knowledge-live-validation.md)，以及 2026-09-08 的 [MinerU 云端扫描 PDF 验收](https://github.com/maaoding/llm-reader/blob/5a89563048a0bd4bbe110081c310a41fea756c74/docs/mineru-live-validation.md)。这些带日期的小样本记录不代表当前版本或任意文档的识别质量；不同服务的限额与连通性以实际配置为准。

## 接口依据

2026-09-07 核对：[MinerU 云端 API](https://mineru.net/doc/docs/index_en/)、[MinerU 本地异步 API 源码](https://github.com/opendatalab/MinerU/blob/master/mineru/cli/fast_api.py)、[MinerU 结构化输出](https://github.com/opendatalab/MinerU/blob/master/docs/en/reference/output_files.md)、[Docling Serve 用法](https://github.com/docling-project/docling-serve/blob/main/docs/usage.md)、[Docling Serve 配置](https://github.com/docling-project/docling-serve/blob/main/docs/configuration.md)、[Ollama 兼容接口](https://docs.ollama.com/api/openai-compatibility)。

云端预签名 URL 只接受 `*.aliyuncs.com`、`cdn-mineru.openxlab.org.cn`，以及用户明确填写的同源本机模拟服务。若官方增加存储域名，应用会提示结构无效，需更新适配，不会把 Token 发送到未知地址。
