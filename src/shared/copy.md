# LLM Reader 文案

## 个人批注

| key | text |
| --- | --- |
| questionNotes.title | 个人批注 |
| questionNotes.open | 附加个人批注 |
| questionNotes.selected | 已选 {count} 条 |
| questionNotes.snapshot | 本轮个人批注 · {count} |
| questionNotes.quote | 摘录 |
| questionNotes.hint | 仅本轮把批注和对应摘录发给回答模型。回答中复述的内容可能随历史问答参与后续回答和取材规划。 |
| questionNotes.background | 摘录可能经过校对，仅作背景。原文依据见本轮来源。 |
| questionNotes.filter | 搜索批注、摘录或标签 |
| questionNotes.empty | 本书还没有批注。先在摘录中写下想法并保存。 |
| questionNotes.noMatch | 没有符合条件的批注 |
| questionNotes.only | 只看已选 |
| questionNotes.clear | 清空选择 |
| questionNotes.tooLong | 本轮材料过长，请减少选择或缩短问题后重试。 |
| questionNotes.changed | 已选批注有变化，请重新确认。 |
| questionNotes.missing | 已清空或删除 |
| questionNotes.modified | 已修改 |
| questionNotes.was | 上次使用 |
| questionNotes.now | 当前内容 |
| questionNotes.keep | 沿用历史副本 |
| questionNotes.reselect | 重新选择 |
| questionNotes.regen | 按所选重新生成 |
| questionNotes.cancel | 取消 |
| questionNotes.failed | 无法读取批注，请重试。 |
| questionNotes.include | 包含个人批注与对应摘录 |
| questionNotes.exportTitle | 导出 Markdown |
| questionNotes.exportHint | 只导出当轮保存的副本。即使不勾选，问答正文中引用或转述的内容仍会保留。 |

## 会话分支

| key | text |
| --- | --- |
| branch.title | 会话分支 |
| branch.action | 从这里分支 |
| branch.label | 第 {number} 轮分支 · {question} |
| branch.marker | 从第 {number} 轮分支 |
| branch.confirm | 创建独立分支 |
| branch.hint | 保留到这条回答为止的前文和依据。后面的问答和未发送的草稿留在原讨论中。 |
| branch.range | 可继承第 {first} 至 {last} 轮。其中 {count} 轮缺少独立依据或记录不完整，只保留已有内容。 |
| branch.evict | 最近对话已满。新分支将替换这条旧记录：{title} |
| branch.missing | 这些文献已删除，历史摘录仍保留。{titles} |
| branch.remaining | 仅用剩余文献创建 |
| branch.empty | 全部文献已删除。可保留历史，重新选书后提问。 |
| branch.failed | 无法创建分支。请检查原讨论是否仍在，并确认修改已保存。 |
| branch.limit | 本归档已用完 100 轮，可从已完成的回答另开分支。 |
| branch.capacity | 前文 {inherited} 轮 · 还可提问 {remaining} 轮 |
| branch.incomplete | 这条记录没有可用的原文位置。请重新选择范围。 |

## 章节翻译

| key | text |
| --- | --- |
| translation.title | 章节翻译 |
| translation.invalidRange | 请检查范围，起止位置应在当前原文内。 |
| translation.changed | 原文、模型或翻译任务已变化，请重新查看范围并确认。 |
| translation.duplicate | 已有这个原词，请编辑已有条目。 |
| translation.error | 无法读取或保存翻译，请重试。 |
| translation.prepareText | 请先在本机准备原文。翻译只发送预览中确认的内容，无需生成章节笔记或建立索引。 |
| translation.preparePdf | 请先准备 PDF 原文。解析服务可能收到整份文件，逐页 OCR 也会处理各页，可能产生费用。翻译页码不限制首次准备的范围。 |
| translation.setup | 范围与模型 |
| translation.scope | 翻译范围 |
| translation.chapter | 章节 |
| translation.pages | 连续页码 |
| translation.paragraphs | 连续段落 |
| translation.from | 从 |
| translation.to | 到 |
| translation.pagesTotal | 共 {count} 页 |
| translation.paragraphsTotal | 共 {count} 段正文 |
| translation.target | 目标语言 |
| translation.defaultTarget | 简体中文 |
| translation.model | 翻译模型 |
| translation.configure | 设置模型 |
| translation.apply | 查看范围 |
| translation.view | 阅读方式 |
| translation.bilingual | 双语 |
| translation.original | 原文 |
| translation.translated | 译文 |
| translation.ocr | OCR 识别文字，可能按整页发送。请核对页末内容。 |
| translation.extracted | PDF 提取文字 |
| translation.excluded | 有 {count} 处跨页或页码不明，无法准确切分，已排除。 |
| translation.empty | 所选范围没有可翻译的原文。 |
| translation.paragraph | 第 {number} 段 |
| translation.heading | 标题 |
| translation.pageRange | 第 {from}–{to} 页 |
| translation.page | 查看 PDF 原页 |
| translation.return | 返回译文 |
| translation.progress | 标题 {titles}/{allTitles} · 正文 {body}/{allBody} |
| translation.action | 翻译任务 |
| translation.remaining | 补译未完成的 {count} 段 |
| translation.failed | 重试失败的 {count} 段 |
| translation.selected | 重译已选的 {count} 段 |
| translation.all | 重译所选范围全部 {count} 段 |
| translation.mix | 将保留已有译文。更换模型后译风可能不同，可按需重译所选范围。 |
| translation.preview | 预览发送内容 |
| translation.disclosure | 将逐段发送下列 {count} 段原文及各自列出的术语给 {service}，使用 {model} 翻译为{target}。可能产生费用。 |
| translation.replace | 本次将重译整个选定范围。只有成功时才替换对应的旧译。 |
| translation.confirm | 确认并开始翻译 |
| translation.pause | 暂停 |
| translation.paused | 已暂停，成功的译文已保存。 |
| translation.working | 正在翻译，关闭面板会暂停任务。 |
| translation.missing | 尚未翻译 |
| translation.failure | 未获得有效译文，可单独重试失败段落。 |
| translation.retained | 重译失败，保留上次译文。 |
| translation.details | {model} · 提示词 v{version} |
| translation.noTerms | 此段未使用术语。 |
| translation.outdated | 术语已变更 · 选择重译 |
| translation.glossary | 术语表 |
| translation.termScope | 仅用于本文献的{target}译文。保存后只标记受影响的段落，不自动重译。 |
| translation.sourceTerm | 原词 |
| translation.targetTerm | 指定译法 |
| translation.addTerm | 添加术语 |
| translation.saveTerm | 保存修改 |
| translation.editTerm | 修改 |
| translation.deleteTerm | 删除 |
| translation.cancel | 取消 |
| translation.close | 关闭章节翻译 |
| translation.loading | 正在读取已准备的原文… |

## 书库备份

| key | text |
| --- | --- |
| backup.title | 备份与恢复 |
| backup.hint | 备份包含书籍、阅读进度、摘录、会话、问答集、笔记、译文、术语表和阅读偏好。服务配置、密钥和认证头不包含在内。 |
| backup.savedOnly | 操作前会保存阅读位置和草稿，并停止当前回答。请先暂停本书准备任务。 |
| backup.saveSettings | 请先保存或放弃设置中的未保存修改。 |
| backup.create | 备份书库 |
| backup.choose | 选择备份 |
| backup.chooseDestination | 选择备份保存位置 |
| backup.chooseSource | 选择 LLM Reader 备份文件夹 |
| backup.created | 备份已保存：{name} |
| backup.preview | 恢复预览 |
| backup.summary | {date} · {books} 本书 · {highlights} 条摘录 · {insights} 条归档回答 · {sessions} 个会话 · {workbenches} 个多书工作台 |
| backup.restoreHint | 恢复后应用会重启并切换到备份中的书库，原书库保留在本机。服务配置需要重新设置。 |
| backup.restore | 恢复并重启 |
| backup.confirmRestore | 恢复此备份并重启？当前书库将保留在本机，接下来使用备份中的书库。服务配置需要重新设置。 |
| backup.restarting | 备份已恢复，正在重启。 |
| backup.working | 正在保存和校验书库，请稍候… |
| backup.failed | 备份或恢复未完成，请重试。 |
| backup.busy | 书库正有其他任务进行，请等待完成或暂停本书准备后重试。 |
| backup.invalid | 备份无效、不完整或数据格式不兼容。当前书库未被替换。 |
| backup.destination | 请选择应用资料目录以外的位置保存备份。 |
| backup.writeFailed | 无法写入备份或恢复文件，请检查磁盘空间和目录权限后重试。 |
| backup.saveFailed | 无法保存当前草稿，未开始备份或恢复。请重试保存。 |
| backup.rolledBack | 恢复的书库未通过启动检查，已回到原书库。 |
| backup.preferencesFailed | 无法应用恢复后的阅读偏好。资料已保留，请重试。 |
| backup.retryStartup | 重试启动 |

## 书籍工作台

| key | text |
| --- | --- |
| guide.optionalEnhancements | 可选增强：章节笔记与含义查找 |
| guide.readingTitle | 从一段原文开始 |
| guide.readingDetail | 选中正文中的文字，再点击“解释这段”。想围绕整本书提问时，先准备原文。 |
| guide.readingOptional | 普通阅读无需模型；章节笔记和含义查找可稍后开启。 |
| guide.trySelection | 试试划词解释 |
| guide.tryBook | 准备整本书 |
| guide.dismiss | 关闭此提示 |
| guide.selectHint | 在正文中选中一段文字，再点击“解释这段”。 |
| guide.answerDetail | 点击回答中的有效引用可回到原文核对；有用的回答可以归档，方便以后查阅。 |
| guide.pendingModel | 已保留选中的原文。配置模型后，可以继续刚才的操作。 |
| guide.pendingReady | 模型已配置，可以继续刚才的操作。 |
| guide.continue | 继续： |
| guide.cancelAction | 取消待继续的操作 |
| guide.returnReading | 返回阅读 |
| guide.askBook | 返回并开始提问 |
| guide.quickStart | 快速开始 |
| guide.replay | 重新查看使用提示 |
| guide.importTitle | 导入并阅读 |
| guide.importDetail | 导入 EPUB、TXT 或 PDF 即可在本机阅读，AI 功能可稍后配置。 |
| guide.importButton | 导入第一本书 |
| guide.formatsHint | 也可以将文件拖入窗口。MOBI / AZW3 需要本机安装 Calibre。 |
| guide.selectionTitle | 选中原文提问 |
| guide.selectionDetail | 选中文字，点击“解释这段”“联系上下文”或“自由提问”。使用 AI 前配置模型服务，无需先准备整本书。 |
| guide.bookTitle | 围绕整本书提问 |
| guide.bookDetail | 打开“本书准备”并准备原文，就绪后切换为“整本书”。章节笔记与含义查找是可选增强；PDF 原文准备需要解析或 OCR 服务。 |
| settings.firstModelHint | 填写服务商提供的接口地址、密钥和模型，保存后即可使用阅读助手。普通阅读无需配置。 |
| settings.defaultProfileName | 阅读助手 |
| settings.optionalAdapter | 请求适配（可选） |
| reader.markdownFallback | 内容较大或无法完整解析，已按纯文本显示。 |
| settings.textReadingMode | 当前 TXT 显示方式 |
| settings.textModeAuto | 自动识别 |
| settings.textModePlain | 纯文本 |
| settings.textModeMarkdown | Markdown |
| settings.textModeHint | 仅应用于当前书籍，切换后保留原文和阅读位置。 |
| settings.textRenderedPlain | 当前按纯文本显示。 |
| settings.textRenderedMarkdown | 当前按 Markdown 排版显示。 |
| settings.textModeSaveFailed | 显示方式已切换，但未能记住选择。 |
| workspace.navigation | 主导航 |
| workspace.reading | 阅读 |
| workspace.notes | 笔记 |
| workspace.conversation | 对话 |
| workspace.prepare | 本书准备 |
| workspace.library | 书库 |
| workspace.archives | 问答集 |
| workspace.continue | 继续阅读 |
| workspace.readingProgress | 已读 {percent}% |
| workspace.noteCount | 已完成 {completed}/{total} 条笔记 |
| workspace.tabs | 本书页面 |
| workspace.bookTabs | 打开的书籍 |
| workspace.closeBookTab | 关闭《{title}》 |
| workspace.librarySearch | 搜索书名或作者 |
| workspace.libraryCount | {count} 本书 |
| workspace.libraryNoResults | 没有找到这本书 |
| workspace.libraryNoResultsHint | 换一个书名或作者试试。 |
| workspace.optional | 可选 |
| preparation.title | 本书准备 |
| preparation.close | 关闭本书准备 |
| preparation.intro | 准备好原文就能全书提问。章节笔记和按含义查找可按需开启。 |
| preparation.original | 原文准备 |
| preparation.basic | 全书提问的基础 |
| preparation.local | 在本机提取文字与章节结构，无需模型服务。 |
| preparation.pdf | 将整份 PDF 发送到所选文档服务，提取文字与结构。 |
| preparation.pdfGuide | 复杂论文、表格和公式优先使用 MinerU 或 Docling；逐页 OCR 建议先识别一页并对照原 PDF。 |
| preparation.pageOcr | 使用专门 OCR 服务逐页识别 PDF 文字。当前接入按页保存文字，不保留完整表格结构。 |
| preparation.pageOcrDisclosure | 准备时逐页发送图片至所选 OCR 服务，可能消耗额度。完成页保存在本机，暂停后可继续；识别结果和复杂版式仍需对照原 PDF 核验。 |
| preparation.documentProgress | 已处理 {completed}/{total} 项 |
| preparation.notes | 章节笔记 |
| preparation.notesHint | 整理书中的观点、概念和适用条件，帮助理解章节之间的联系。 |
| preparation.semanticHint | 帮助找到意思相近、用词不同的原文。 |
| preparation.prepare | 准备原文 |
| preparation.pause | 暂停准备 |
| preparation.resume | 继续准备 |
| preparation.retry | 重试准备 |
| preparation.rebuild | 重新准备原文 |
| preparation.rebuildConfirm | 重新准备原文？这会重建章节结构，已有章节笔记和含义查找索引需要重新建立。问答集会保留。 |
| preparation.notesRebuildConfirm | 重新生成章节笔记？已有笔记将被替换，原文、含义查找索引与问答集保留。 |
| preparation.semanticRebuildConfirm | 重建含义查找索引？已有索引将被替换，原文、章节笔记和问答集保留。 |
| preparation.document.empty | 尚未准备原文 |
| preparation.document.preparing | 正在准备原文 |
| preparation.document.paused | 原文准备已暂停 |
| preparation.document.ready | 原文已就绪 |
| preparation.document.error | 原文准备未完成 |
| preparation.check | 文档检查 · {count} 条提示 |
| preparation.checkHint | 这些提示表示可能存在解析问题，请对照原文检查；不代表 OCR 准确率。 |
| preparation.checkLimit | 共 {count} 条，显示前 100 条。 |
| preparation.pageDiagnostic | 第 {page} 页：{message} |
| preparation.missingBody | 本页缺少正文 |
| preparation.unknownStructure | 结构无法识别，已保留文字 |
| preparation.unlinkedNote | 脚注缺少明确关联 |
| preparation.tableDegraded | 表格结构异常，已保留为文字 |
| preparation.duplicate | 疑似重复内容，已保留原文 |
| preparation.configureModel | 设置模型服务 |
| preparation.configureDocument | 设置 PDF 服务 |
| preparation.configureSemantic | 设置含义查找服务 |
| preparation.details | 处理说明 |
| preparation.stopFailed | 无法暂停原文准备，请重试。 |
| notes.empty | 还没有可阅读的笔记 |
| notes.emptyHint | 准备好原文后，可在“本书准备”中生成章节笔记。 |
| notes.partial | 已完成的笔记可以先读，后续结果会继续补充。 |
| notes.overview | 全书概述 |
| notes.chapterSummary | 本章概述 |
| notes.claims | 观点与论据 |
| notes.conditions | 适用条件 |
| notes.exceptions | 例外与限制 |
| notes.concepts | 概念 |
| notes.more | 加载更多笔记 |
| notes.loading | 正在读取笔记… |
| notes.failed | 无法读取笔记，请重试。 |
| notes.changed | 笔记已更新，请重新打开本章。 |
| notes.unavailableSource | 部分原文来源不可用 |
| notes.sources | 查看引用原文 |
| notes.chapterEmpty | 本章笔记尚未生成 |
| notes.chapterEmptyHint | 生成期间可以先阅读已完成的其他章节。 |
| notes.navigation | 笔记章节 |
| notes.aliases | 也称：{names} |
| assistant.needModel | 先设置模型服务，才能发送问题。 |
| persona.title | 助手设定 |
| persona.hint | 为阅读问答设置角色和表达方式。每个新会话复制当时的默认设定，已有会话可单独切换。 |
| persona.default | 新会话默认设定 |
| persona.defaultHint | 选择后立即保存，仅影响之后新建的会话。已有会话保留自己的设定。 |
| persona.manage | 管理人设 |
| persona.manageHint | 编辑名称和提示词后点击“保存人设”；保存不会自动将它设为默认。 |
| persona.preset | 正在编辑的人设 |
| persona.none | 不使用自定义设定 |
| persona.new | 新建人设 |
| persona.duplicate | 复制人设 |
| persona.copyName | {name} 副本 |
| persona.delete | 删除人设 |
| persona.confirmDelete | 删除这套人设？已使用它的会话仍保留原有设定。 |
| persona.name | 人设名称 |
| persona.prompt | 提示词正文 |
| persona.promptHint | 最多 3000 字；仅影响阅读问答，原文依据和引用规则始终生效。 |
| persona.save | 保存人设 |
| persona.edit | 修改本会话设定 |
| persona.saveAs | 另存为人设 |
| persona.custom | 本会话自定义 |
| persona.select | 当前助手设定 |
| persona.trigger | 助手：{name} |
| persona.builtIn | 默认 |
| persona.sessionHint | 修改从下一次提问或主动重新生成开始生效。 |
| persona.saveFailed | 保存失败，请检查可用空间后重试。 |
| persona.saved | 已保存助手设定。 |
| persona.limit | 最多保存 20 套人设。 |
| persona.discardChanges | 有尚未保存的修改，确定要放弃吗？ |
| assistant.needDocument | 先准备原文，才能从整本书查找答案。 |
| assistant.selectionReady | 已选中原文 |
| assistant.selectionPending | 尚未选中原文 |
| assistant.questionAria | 输入问题 |
| assistant.busyHint | 正在回答，可先写下一个问题。 |
| assistant.queued | 已排队，前面还有回答在生成。 |
| assistant.clearSession | 清空会话 |
| assistant.clearSessionQuestion | 清空当前会话？ |
| assistant.bookEmptyTitle | 从书中寻找答案 |
| assistant.bookEmptyHint | 询问书中的观点、概念或章节联系，回答会附上本次参考的原文。 |
| reader.drawerClose | 关闭侧栏 |
| reader.contentsButton | 目录 |
| reader.layoutButton | 排版 |
| reader.displayButton | PDF 工具 |
| reader.toolsAria | 阅读工具 |
| reader.fullscreenEnter | 进入阅读全屏（F11） |
| reader.fullscreenExit | 退出阅读全屏（F11） |
| reader.fullscreenFailed | 无法切换阅读全屏。 |
| sources.wholeTable | 此处只能定位到整张表所在的页面。 |
| sources.preview | 原文预览 |
| sources.jump | 跳转到原文 |
| sources.locationUnavailable | 此处没有可用的原文位置。 |

本文件是应用自有用户可见文案的唯一来源。`key` 不可重复，动态内容使用 `{name}` 占位符。

## 通用

| key | text |
| --- | --- |
| knowledge.title | 阅读增强 |
| knowledge.description | 各项服务可分别配置和保存。开关使用已保存的配置立即生效；测试不会保存，也不会开始处理书籍。 |
| knowledge.configureBeforeEnable | 首次使用请展开“配置详情”，填写后点击“保存并启用”。 |
| knowledge.pending | 有未保存的修改 |
| knowledge.details | 配置详情 |
| knowledge.saving | 正在保存… |
| knowledge.changing | 正在更新开关… |
| knowledge.embeddingSummary | 按意思查找相关原文；启用后需为每本书建立索引。 |
| knowledge.documentSummary | 为 PDF 问答准备可检索的原文；启用后仍需在“本书准备”中手动启动。 |
| rerank.summary | 提问时优先挑选更相关的原文，服务失败时沿用原有顺序。 |
| knowledge.saveService | 保存配置 |
| knowledge.saveAndEnable | 保存并启用 |
| knowledge.savedAndEnabled | 配置已保存并启用。 |
| knowledge.testOutdated | 配置已修改，请重新测试。 |
| knowledge.undoClear | 撤销移除 |
| knowledge.clearPending | 保存当前配置后移除密钥；保存前可撤销。 |
| rerank.title | 原文排序（Rerank） |
| rerank.hint | 开启后从下一次提问开始，对候选原文重新排序。问题和候选原文会发送到所选服务，最多额外等待 5 秒；失败时继续使用原有顺序。使用兼容 /rerank 的服务地址。 |
| rerank.model | 重排模型 |
| rerank.test | 测试排序服务 |
| rerank.testOk | 重排接口检查通过。 |
| rerank.required | 请填写重排接口地址和模型。 |
| rerank.invalid | 重排服务返回的排序结构无效。 |
| rerank.applied | 已优化原文顺序 |
| rerank.fallback | 排序服务未完成，已使用原有顺序 |
| rerank.skipped | 本次沿用原文检索顺序 |
| webSearch.title | 联网搜索 |
| webSearch.summary | 允许后由当前问答模型判断是否需要外部资料，结合网页摘录回答。 |
| webSearch.hint | 选择 Tavily、Brave Search 或 Exa，也可连接相同协议的中转服务。开启后，模型按需发送一条简短检索词，其中可能包含问题或选区中的关键词；不上传书籍全文。搜索失败或无结果时继续书内回答。 |
| webSearch.provider | 搜索提供商 |
| webSearch.endpointHint | 填写服务基础地址，应用自动追加搜索接口路径。更换提供商或地址后需重新填写密钥和请求头；当前只保存一套连接。 |
| webSearch.maxResults | 结果数量（1–5） |
| webSearch.includeDomains | 仅搜索这些域名 |
| webSearch.excludeDomains | 排除这些域名 |
| webSearch.domainsHint | 可留空；用逗号或换行分隔，每组最多20个主机名（如 example.com），包含子域名。排除规则优先，过滤后可能少于设定数量。 |
| webSearch.domainsInvalid | 请只填写主机名，不要包含协议、路径、端口或通配符；每组最多20个不同主机名。 |
| webSearch.test | 测试搜索服务 |
| webSearch.testOk | 搜索接口检查通过。 |
| webSearch.required | 请填写搜索服务地址。 |
| webSearch.invalid | 搜索服务返回的结果结构无效。 |
| webSearch.modeLabel | 联网 |
| webSearch.modeAuto | 联网：自动 |
| webSearch.modeOff | 联网：关闭 |
| webSearch.modeHint | 自动模式下由模型判断是否需要联网；选择随会话保存。 |
| webSearch.imageUnavailable | 图片问答暂不支持联网搜索。 |
| webSearch.deciding | 判断是否需要联网… |
| webSearch.searching | 正在搜索资料… |
| webSearch.searched | 已联网搜索 · {count} 条网页来源 |
| webSearch.notNeeded | 本轮判断不需要联网 |
| webSearch.planningFailed | 联网判断未完成，本轮仅按书内资料回答 |
| webSearch.empty | 未找到可用的网页资料，已继续书内回答 |
| webSearch.budgetEmpty | 已搜索，但输入空间不足，未提供网页摘录 |
| webSearch.failed | 联网搜索未完成，已继续书内回答 |
| webSearch.failedReason | 联网搜索未完成（{reason}），已继续书内回答 |
| webSearch.sourcesTitle | 网页资料 |
| webSearch.bookSourcesTitle | 书内原文 |
| webSearch.openInBrowser | 在浏览器打开 |
| webSearch.openFailed | 无法打开该网页来源。 |
| webSearch.searchedAt | 搜索于 {time} |
| webSearch.queryLabel | 检索词：{query} |
| webSearch.reason.timeout | 搜索超时 |
| webSearch.reason.rateLimit | 搜索请求过于频繁 |
| webSearch.reason.authentication | 搜索密钥无效 |
| webSearch.reason.server | 搜索服务异常 |
| webSearch.reason.network | 网络连接中断 |
| webSearch.reason.configuration | 搜索配置不可用 |
| webSearch.reason.redirect | 搜索地址发生跳转 |
| webSearch.reason.tooLarge | 搜索响应过大 |
| webSearch.reason.invalidResponse | 搜索响应无效 |
| webSearch.reason.http | 搜索服务返回错误 |
| webSearch.openDenied | 该地址不属于已记录的网页来源。 |
| webSearch.unavailable | 请先在阅读增强中启用搜索服务；本轮仅按书内资料回答。 |
| webSearch.exportTitle | 网页资料与搜索记录 |
| webSearch.close | 关闭 |
| knowledge.embeddingTitle | 按含义查找（Embedding） |
| knowledge.embeddingHint | 填写兼容 /v1/embeddings 的服务地址和模型。本机服务可不填密钥。开启后仍需在每本书的“本书准备”中建立索引。 |
| knowledge.baseUrl | 接口地址 |
| knowledge.model | Embedding 模型 |
| knowledge.apiKey | API Key（可选） |
| knowledge.keySaved | 已保存密钥；留空保留 |
| knowledge.keyEmpty | 未保存密钥 |
| knowledge.clearKey | 移除已存密钥 |
| knowledge.endpointHint | 更换接口地址或文档服务时，请重新填写密钥。 |
| knowledge.documentTitle | PDF 解析 |
| knowledge.documentStartHint | 开启后只允许在“本书准备”中处理 PDF；点击“准备原文”才会发送文件并开始处理。关闭后配置和已有原文保留，进行中的准备会暂停。 |
| knowledge.processor | 处理服务 |
| knowledge.none | 请选择处理服务 |
| knowledge.mineruLocal | MinerU 本地服务 |
| knowledge.mineruCloud | MinerU 云服务 |
| knowledge.docling | Docling Serve |
| knowledge.documentHint | Docling Serve 和 MinerU 本地服务填写服务根地址；MinerU 云服务填写 https://mineru.net。需要自行部署本地服务，应用不会自动安装。 |
| knowledge.processorGuide | 复杂论文、表格和公式优先选 MinerU 或 Docling；扫描页只需文字可选 Mistral OCR 或 Unstructured；已有兼容模型时可用视觉模型 OCR，并先试一页。 |
| knowledge.ocr | 启用 OCR |
| knowledge.extractionMethod | 文字提取方式 |
| knowledge.extractText | 直接提取 PDF 中已有的文字 |
| knowledge.extractOcr | 通过 OCR 识别扫描内容 |
| knowledge.doclingOcr | 识别扫描页中的文字 |
| knowledge.extractionHint | 更改此项需要重新准备原文。无论选择哪种方式，准备时都会调用上方选择的服务。 |
| knowledge.pageOcrOnly | 此服务始终逐页识别 PDF 文字。 |
| knowledge.language | 识别语言 |
| knowledge.ch | 中文 |
| knowledge.en | 英文 |
| knowledge.testEmbedding | 测试 Embedding |
| knowledge.testDocument | 检查处理服务 |
| vision.title | 视觉模型 OCR |
| vision.model | 视觉模型名称 |
| vision.hint | 使用支持图片输入的 OpenAI 兼容或 Anthropic 接口逐页识别 PDF 文字，可与提问模型分开配置。先用固定样图测试，再试本书一页；测试可能消耗额度。 |
| vision.preparation | 使用兼容的视觉模型逐页识别 PDF 文字，结果可用于全书提问和章节笔记；复杂表格与章节结构需核对。 |
| vision.disclosure | 点击准备后，会逐页发送图片至所配置的模型服务，可能产生费用。已完成页保存在本机，暂停、失败或退出后可手动继续；未完成页可能重复计费。原 PDF 保留，引用可返回页面核对。识别结果可能有误，暂不生成可选择的文字层，也不保证复杂表格与章节结构。 |
| vision.progress | 已识别 {completed}/{total} 页 |
| vision.test | 测试图片识别 |
| vision.testOk | 样图文字识别成功。实际 PDF 的识别质量仍需对照原文核验。 |
| vision.testFailed | 未能正确识别样图。请确认接口和所选模型支持图片输入，再重试。 |
| vision.paddleWordBoxesRequired | 已识别样图文字，但未收到可用的字词坐标。请检查 PaddleOCR 服务的词框输出。 |
| vision.configRequired | 请填写视觉模型接口地址及模型名称。 |
| vision.renderFailed | 无法生成当前 PDF 页的识别图片。请检查文件后重试；已完成页会保留。 |
| vision.invalidResponse | 模型未返回有效的识别文字。请确认所选模型支持图片输入后重试。 |
| vision.incomplete | 当前页识别被截断或未能完成，未保存不完整结果。请检查模型的输出限制后重试。 |
| vision.emptyDocument | 识别完成，但未提取到可用文字。请检查 PDF 内容或更换视觉模型后重新准备。 |
| knowledge.testHint | Embedding 测试发送固定短文本，视觉模型测试发送固定样图，可能消耗额度；各项检查均不发送书籍。 |
| knowledge.testOk | 接口检查通过。 |
| knowledge.documentTestOk | 服务接口可用。实际文档处理需在书籍中验证。 |
| knowledge.save | 保存设置 |
| knowledge.saved | 此项配置已保存。 |
| knowledge.testing | 正在检查… |
| knowledge.indexTitle | 按含义查找 |
| knowledge.indexStart | 建立含义查找索引 |
| knowledge.indexResume | 继续建立索引 |
| knowledge.indexRebuild | 重建含义查找索引 |
| knowledge.indexCancel | 暂停建立索引 |
| knowledge.indexDisclosure | 将本书原文分批发送至 Embedding 服务，可能消耗额度。索引保存在本机；提问时也会向该服务发送问题以查找相关原文。暂停或退出后不会自动继续。 |
| knowledge.pdfDisclosure | 准备 PDF 会发送整份文件至文档处理服务。暂停只停止本机等待，远端任务可能继续运行；续跑优先读取同一任务。识别文字可能有误，引用可返回 PDF 页面核对。 |
| knowledge.pdfRequired | 先到“设置 → 阅读增强”配置 PDF 解析服务。 |
| knowledge.pdfPausedByDisable | PDF 解析服务已关闭，原文准备暂停。重新开启后可手动继续。 |
| knowledge.pdfPage | 第 {page} 页 |
| knowledge.indexProgress | 已建立索引 {completed}/{total} 段 |
| knowledge.status.disabled | 尚未启用 |
| knowledge.status.empty | 尚未建立索引 |
| knowledge.status.indexing | 正在建立索引 |
| knowledge.status.paused | 索引已暂停 |
| knowledge.status.ready | 可以按含义查找 |
| knowledge.status.error | 索引未完成 |
| knowledge.status.stale | 服务设置已变化，需要重建索引 |
| knowledge.indexChanged | 含义查找服务设置已变化，需要重建索引。章节笔记会保留。 |
| knowledge.indexBusy | 另一本书正在建立索引，请先暂停。 |
| knowledge.embeddingRequired | 请在阅读增强设置中配置并启用按含义查找。 |
| knowledge.vectorInvalid | Embedding 返回的向量数量、维度或数值无效。已保留完成进度。 |
| knowledge.secretError | 无法安全保存或读取此密钥，请重新填写。 |
| knowledge.httpError | 阅读增强服务返回 HTTP {status}，请检查地址、密钥和服务状态。 |
| knowledge.redirect | 接口返回跳转，请填写最终服务地址。 |
| knowledge.timeout | 阅读增强服务响应超时。重试时会复用已保存的进度。 |
| knowledge.network | 阅读增强服务连接中断，请检查服务设置后重试。 |
| knowledge.invalid | PDF 服务返回的文字结构或页码无效，尚未完成原文准备。 |
| knowledge.tooLarge | 处理内容超出本机限制，请使用较小的文档或较低维度的 Embedding 模型。 |
| knowledge.documentFailed | PDF 原文准备未完成。可以重试读取已有任务；任务失败或过期时，请重新准备原文。 |
| knowledge.cloudKey | MinerU 云服务需要 API Token。 |
| knowledge.documentChanged | PDF 服务设置已变化，请重新准备原文。问答集会保留。 |
| settings.compatibilityLabel | 请求适配 |
| settings.compatibilityAuto | 自动（默认） |
| settings.compatibilityGo | OpenCode Go |
| settings.compatibilityHint | 官方 Go 地址会自动适配。通过中转调用 Go 时请选择 OpenCode Go，并确保中转支持透传会话标识。 |
| error.providerRedirect | Go 接口返回了跳转。请在模型配置中填写最终接口地址后重试。 |
| error.providerSessionRejected | 接口拒绝了 Go 会话标识。请检查请求适配设置，并确认中转支持透传会话标识。 |
| analysis.scopeLabel | 提问范围 |
| analysis.selection | 选中内容 |
| analysis.book | 整本书 |
| analysis.prepare | 生成章节笔记 |
| analysis.resume | 继续生成笔记 |
| analysis.rebuild | 重新生成章节笔记 |
| analysis.cancel | 暂停生成笔记 |
| analysis.profile | 生成笔记使用的模型 |
| analysis.disclosure | 分批发送已准备的原文至所选模型，可能消耗额度。暂停或退出后不会自动继续。 |
| analysis.needed | 先准备原文。完成后即可整本书提问，章节笔记和含义查找可稍后开启。 |
| analysis.unsupported | 当前书籍尚不支持原文准备，可以先阅读或解释可选中的文字。 |
| analysis.textSection | 文本分节 |
| analysis.failed | 章节笔记未完成，已保留进度。可以继续生成。 |
| analysis.summaryTooLong | 汇总返回了 {count} 字符，超过 {limit} 字符上限。已保留进度。 |
| analysis.summaryEmpty | 汇总未返回有效正文。已保留进度。 |
| analysis.noteInvalid | 分节笔记的格式或长度不符合要求。已保留进度。 |
| analysis.referenceInvalid | 分节笔记引用了本节不存在的原文编号。已保留进度。 |
| analysis.responseTooLarge | 分析响应超出长度限制。已保留进度。 |
| analysis.networkError | 分析请求连接中断。已保留进度。 |
| analysis.timeout | 分析请求超过 3 分钟未完成。已保留进度。 |
| analysis.stage.sections | 整理章节内容 |
| analysis.stage.chapters | 汇总各章笔记 |
| analysis.stage.overview | 整理全书概述 |
| analysis.stageProgress | {stage}：{completed}/{total} |
| analysis.retrying | 正在重试当前步骤（{attempt}/3），已完成结果会继续复用。 |
| analysis.recentFailures | 最近失败记录 |
| analysis.disclosureRetry | 临时错误时每步最多尝试 3 次，重试可能消耗额度。重新生成只替换笔记，原文、含义查找索引与问答集保留。 |
| analysis.busy | 另一本书正在准备原文或生成笔记，请先暂停该任务。 |
| analysis.changed | 笔记所用配置已变化，请重新生成章节笔记。 |
| analysis.tooLarge | 本书内容超出分析限制，请使用较小的分册。 |
| analysis.sourceCount | 本次参考原文 · {count} 处 |
| analysis.coverage | 已使用笔记 {covered}/{total} 节 |
| analysis.bookQuestion | 询问本书的观点、概念或章节联系… |
| analysis.bookSource | 全书问答 |
| analysis.status.empty | 尚未生成笔记 |
| analysis.status.stale | 笔记需要重新生成 |
| analysis.status.extracting | 正在准备原文 |
| analysis.status.analyzing | 正在生成笔记 |
| analysis.status.paused | 已暂停 |
| analysis.status.ready | 章节笔记已完成 |
| analysis.status.error | 笔记尚未完成 |
| analysis.status.unsupported | 暂不支持章节笔记 |
| app.name | LLM Reader |
| common.retry | 重试 |
| common.confirm | 确认 |
| common.back | 返回 |
| common.currentChapter | 当前章节 |
| common.unknownAuthor | 未知作者 |
| common.durationSeconds | {count} 秒 |
| common.durationMinutes | {minutes} 分 {seconds} 秒 |
| window.controlsAria | 窗口控制 |
| window.minimizeAria | 最小化 |
| window.maximizeAria | 最大化 |
| window.restoreAria | 还原 |
| window.closeAria | 关闭 |

## 关于

| key | text |
| --- | --- |
| about.title | 关于 |
| about.versionLabel | 版本 |
| about.versionUnknown | 未知 |
| about.licenseLabel | 许可证 |
| about.licenseValue | GPL-3.0-or-later |
| about.licenseNotice | 本软件按 GNU General Public License v3 或更高版本发布。 |
| about.copyright | © 2026 wrh37 |
| about.repositoryLabel | 源码仓库 |
| about.repositoryUrl | https://github.com/maaoding/llm-reader |
| about.thirdPartyNoticesTitle | 第三方许可证 |
| about.noticeElectron | Electron（MIT） |
| about.noticeEpubjs | epub.js（BSD-2-Clause） |
| about.noticeJszip | JSZip（MIT OR GPL-3.0-or-later） |
| about.noticeLocalforage | localforage（Apache-2.0） |
| about.noticePdfjs | PDF.js（Apache-2.0） |
| about.noticeLucide | lucide-react（ISC） |
| about.noticeReact | React、React DOM（MIT） |
| about.noticeZod | Zod（MIT） |
| about.thirdPartyNoticesFull | 完整许可文本见仓库中的 THIRD_PARTY_NOTICES.md。 |
| about.reportAiContent | 反馈不当 AI 内容 |
| about.reportAiContentFailed | 无法打开反馈页面。 |

## 助手与对话

| key | text |
| --- | --- |
| assistant.title | 阅读助手 |
| assistant.windowOpen | 打开阅读助手浮窗 |
| assistant.windowFailed | 无法打开阅读助手浮窗。请从阅读工具栏重试。 |
| assistant.viewsAria | 阅读助手视图 |
| assistant.tabCurrent | 当前对话 |
| assistant.closeTab | 关闭会话标签 |
| assistant.closeTabBusy | 请等待回答完成或先停止生成，再关闭会话标签。 |
| assistant.emptyTitle | 选中原文，开始理解 |
| assistant.emptyDetail | 回答会结合当前选区及附近段落。 |
| assistant.sourceTitle | 选中的原文 |
| assistant.sourceSummary | {chapter} · 参考附近 {count} 段原文 |
| assistant.backToSource | 回到原文 |
| assistant.jumpToLatest | 回到最新 |
| assistant.newContent | 有新内容 |
| assistant.thinking | 正在结合原文思考 |
| assistant.generatingAria | 正在生成 |
| assistant.modelUnavailable | 未知模型 |
| assistant.tokenUsage | 用量 {count} tokens |
| assistant.contextHintTitle | 上轮上下文 |
| assistant.contextSummary | 上轮参考 · {source} |
| assistant.contextPassages | 原文 {count} 处 |
| assistant.contextHistory | 历史消息 {count} 条 |
| assistant.contextTruncated | 历史已裁剪 |
| assistant.generationDuration | 耗时 {duration} |
| assistant.save | 归档回答 |
| assistant.saved | 已归档 |
| assistant.regenerate | 重新生成 |
| assistant.editQuestion | 编辑问题 |
| assistant.searchConversation | 搜索当前会话 |
| assistant.conversationOutline | 对话目录 |
| assistant.searchNone | 未找到 |
| assistant.searchClose | 关闭搜索 |
| assistant.insightLabel | 已归档的回答 |
| assistant.insightFollowupLabel | 追问 |
| assistant.stop | 停止生成 |
| assistant.placeholderFollowup | 继续追问这段原文… |
| assistant.placeholderFirst | 针对这段原文提问… |
| assistant.placeholderNoSelection | 写下问题，发送前先选中原文… |
| assistant.sendAria | 发送问题 |
| assistant.actionExplain | 解释这段 |
| assistant.actionContext | 联系上下文 |
| assistant.actionAsk | 自由提问 |
| assistant.actionSaveHighlight | 摘录这段 |
| assistant.pdfRegionPrompt | 请解释这块 PDF 图片区域。 |
| assistant.questionExplain | 请解释我选中的原文，帮助我读懂它，而不只是换一种说法。先用一两句话说清核心意思，再按理解需要解释关键概念在这里的含义，理清指代、转折或因果；若涉及论证，说明作者的主张、依据与成立条件。简化表达时保留原文的限定、否定和语气，不把可能性说成必然，也不把作者的观点当成公认事实。必要时用一个简短的假设例子辅助理解，并标明是示例。以本次提供的原文为依据，引用关键语句支撑解释，区分明确表述与推断；遇到歧义或信息不足，说明具体不确定之处。用自然、清楚的中文直接回答，篇幅随内容难度调整，不机械套用固定栏目，不复述整段原文或反复总结。 |
| assistant.questionContext | 请以我选中的原文为中心，结合本次实际提供的前后文和相关原文，说明它在文本中的作用。先点明最重要的上下文联系，再解释它承接了什么问题或观点，以及它是在定义、举例、推进论证、转折、反驳、补充限制还是形成结论，指出体现这种关系的具体词句。论述性内容要说清相关前提与结论的联系；叙事或描写则关注人物、情节或主题，不强套论证结构。引用实际提供的关键原文支撑分析，区分原文依据、背景笔记与推断；不要把检索片段的排列当作原文顺序，也不要据此虚构全书主旨。上下文不足时，先说明能确定的关系，再指出缺少什么。用自然、清楚的中文连贯说明，围绕选区展开，避免泛泛评价、整章摘要和固定栏目。 |
| assistant.cancelledPartial | 已停止生成 |
| assistant.cancelledEmpty | 请求已取消 |
| assistant.citationUnknownTitle | 该引用不在本次上下文中 |
| assistant.citationUnverified | 未验证引用 |
| assistant.citationSourceFallback | 原文片段 |
| assistant.citationExcerpt | 原文：{excerpt} |
| assistant.citationJumpTitle | 跳转到原文：{excerpt} |
| assistant.selectionToolbarAria | 选区操作 |
| assistant.selectionCloseAria | 关闭选区工具 |

## 收藏

| key | text |
| --- | --- |
| insights.loading | 正在读取问答集 |
| insights.noBookTitle | 还没有打开书籍 |
| insights.noBookDetail | 打开一本书后，这里会显示与它相关的问答。 |
| insights.emptyTitle | 还没有归档的回答 |
| insights.emptyDetail | 在助手回答下方点击“归档回答”，即可保留答案与原文位置。 |
| insights.removeQuestion | 删除这条问答？ |
| insights.removeAria | 删除问答 |
| insights.removed | 已删除问答。 |
| insights.alreadyRemoved | 这条问答已不存在。 |
| insights.removeFailed | 无法删除问答，请重试。 |
| insights.savedToast | 已归档回答和原文位置。 |
| insights.saveFailed | 归档回答失败。 |
| insights.readFailed | 无法读取问答集。 |
| insights.scopeAll | 全部 |
| insights.scopeBook | 本书 |
| insights.scopeAria | 问答集范围 |
| insights.searchPlaceholder | 搜索书名、作者、引用或回答… |
| insights.searchAria | 搜索问答集 |
| insights.noSearchResultsTitle | 没有匹配的问答 |
| insights.noSearchResultsDetail | 换一个关键词再试试。 |
| insights.exportAll | 导出全部 |
| insights.exportBook | 导出本书 |
| insights.exportOneAria | 导出这条问答 |
| insights.exportedToast | 已导出 {fileName} |
| insights.exportFailed | 导出问答集失败。 |
| insights.exportEmpty | 没有可导出的问答。 |
| insights.bookMissing | 这本书已不在书库中，无法打开问答集。 |

## 摘录

| key | text |
| --- | --- |
| highlights.loading | 正在读取摘录 |
| highlights.noBookTitle | 还没有打开书籍 |
| highlights.noBookDetail | 打开一本书后，这里会显示摘录的原文。 |
| highlights.emptyTitle | 还没有摘录 |
| highlights.emptyDetail | 选中原文后，点“摘录这段”。 |
| highlights.title | 摘录 |
| highlights.count | 摘录 · {count} |
| highlights.removeQuestion | 删除摘录？ |
| highlights.removeAria | 删除摘录 |
| highlights.removed | 已删除摘录。 |
| highlights.removeFailed | 删除摘录失败。 |
| highlights.savedToast | 已摘录，并保留原文高亮。 |
| highlights.saveFailed | 摘录失败。 |
| highlights.readFailed | 无法读取摘录。 |
| highlights.edit | 编辑批注与标签 |
| highlights.note | 个人批注 |
| highlights.tags | 标签 |
| highlights.tagsHint | 用逗号分隔，最多 12 个标签，每个最多 32 个字符（UTF-16）。 |
| highlights.tagsInvalid | 请检查标签的数量和长度。 |
| highlights.noteInvalid | 批注最多 10,000 个字符（UTF-16），请检查输入。 |
| highlights.saveNote | 保存 |
| highlights.noteSaved | 批注与标签已保存。 |
| highlights.noteSaveFailed | 无法保存批注与标签，请重试。 |
| highlights.notFound | 找不到这条摘录，请检查摘录列表。 |
| highlights.draftPending | 请先保存或放弃当前批注，再退出或操作备份。 |
| highlights.noteSaving | 正在保存批注与标签，请稍候。 |
| highlights.filterText | 搜索摘录 |
| highlights.filterTag | 按标签筛选 |
| highlights.allTags | 全部标签 |
| highlights.filteredCount | 结果 · {count} |
| highlights.noMatches | 没有匹配的摘录 |
| highlights.noMatchesHint | 试试更换关键词或标签。 |
| highlights.selectMode | 多选 |
| highlights.selectExtract | 选择这条摘录 |
| highlights.selectAll | 全选当前结果 |
| highlights.selectedCount | 已选 {count} 条 |
| highlights.exportSelected | 导出所选 |
| highlights.exporting | 正在导出摘录… |
| highlights.exported | 已导出 {count} 条摘录到 {fileName}。 |
| highlights.exportFailed | 无法保存摘录文件，请检查保存位置后重试。 |
| highlights.exportChanged | 所选摘录已变更，请刷新列表后重选。 |
| highlights.exportTooLarge | 所选摘录超过导出上限，请缩小选择范围。 |
| highlights.exportEntry | 摘录 {index} |
| highlights.createdAt | 摘录时间 |

## 设置与连接

| key | text |
| --- | --- |
| settings.title | 设置 |
| settings.closeAria | 关闭设置 |
| settings.sectionsAria | 设置栏目 |
| settings.appearanceTitle | 外观 |
| settings.themeLabel | 主题 |
| settings.themeHint | 跟随系统会响应系统外观变化 |
| settings.themeGroupAria | 界面主题 |
| settings.themeLight | 浅色 |
| settings.themeLightAria | 使用浅色主题 |
| settings.themeSystem | 跟随系统 |
| settings.themeSystemAria | 跟随系统主题 |
| settings.themeDark | 深色 |
| settings.themeDarkAria | 使用深色主题 |
| settings.scaleLabel | 界面缩放 |
| settings.scaleHint | 不影响书籍正文字号 |
| settings.scaleGroupAria | 界面缩放 |
| settings.languageLabel | 界面语言 |
| settings.languageHint | 切换菜单、按钮与提示文字的语言，立即生效。 |
| settings.languageGroupAria | 界面语言 |
| settings.languageZh | 中文 |
| settings.languageEn | English |
| settings.assistantTitle | 划词操作 |
| settings.assistantHint | 自定义划词按钮的名称和固定提示词，修改后立即保存，从下一次划词操作开始使用。选区与当前章节上下文仍会一并发送。 |
| settings.immediateHint | 修改后立即保存并生效。 |
| settings.modelSaveHint | “保存配置”保留当前输入，“保存并使用”同时切换后续请求使用的模型。修改当前使用的配置后，保存即生效；测试不会保存或切换配置。 |
| settings.readingScopeHint | 字体、字号与段落排版适用于 EPUB、TXT 等可重排正文，不改变 PDF 原始页面。PDF 缩放与显示方式请在阅读页的“PDF 工具”中调整。 |
| settings.assistantExplainName | “解释”按钮名称 |
| settings.assistantExplainPrompt | “解释”按钮提示词 |
| settings.assistantContextName | “联系上下文”按钮名称 |
| settings.assistantContextPrompt | “联系上下文”按钮提示词 |
| settings.assistantAskName | “自由提问”按钮名称 |
| settings.assistantAskHint | 自由提问不使用预设提示词，点击后由你输入问题。 |
| settings.assistantIconLabel | 按钮图标 |
| settings.assistantIconHighlighter | 荧光笔 |
| settings.assistantIconBookOpen | 打开的书 |
| settings.assistantIconMessageSquareText | 对话气泡 |
| settings.assistantIconSearch | 搜索 |
| settings.assistantIconLightbulb | 灯泡 |
| settings.assistantIconPenLine | 钢笔 |
| settings.assistantIconQuote | 引号 |
| settings.assistantIconBookMarked | 带书签的书 |
| settings.readingTitle | 阅读 |
| settings.restoreDefaults | 恢复默认 |
| settings.fontLabel | 正文字号 |
| settings.fontAria | 正文字号 |
| settings.fontFamilyLabel | 字体 |
| settings.commonChineseFonts | 常用中文 |
| settings.allFonts | 全部字体 |
| settings.fontsLoading | 正在读取系统字体… |
| settings.fontsUnavailable | 未能读取系统字体，可在列表可用后重试。 |
| settings.fontUnavailableHint | 该字体当前无法被应用加载，请重启应用或重新安装字体后再试。 |
| settings.lineHeight | 行间距 |
| settings.indent | 首行缩进 |
| settings.contentWidth | 正文宽度 |
| settings.contentWidthNarrow | 窄（640 px） |
| settings.contentWidthStandard | 标准（760 px） |
| settings.contentWidthWide | 宽（920 px） |
| settings.paragraphSpacing | 段落间距 |
| settings.spacingCompact | 紧凑 |
| settings.spacingStandard | 标准 |
| settings.spacingRelaxed | 宽松 |
| settings.textAlign | 对齐 |
| settings.textAlignJustify | 两端对齐 |
| settings.textAlignLeft | 左对齐 |
| settings.paperTheme | 纸张主题 |
| settings.paperThemeHint | 随界面明暗自动切换对应纸张。 |
| settings.paperThemeDefault | 默认 |
| settings.paperThemeEyeCare | 护眼 |
| settings.followBookDefault | 跟随原书 / 默认 |
| settings.noIndent | 无缩进 |
| settings.modelTitle | 模型服务 |
| settings.profileLabel | 配置 |
| settings.profileNameLabel | 配置名称 |
| settings.profileNamePlaceholder | 例如 OpenRouter 日常 |
| settings.newProfile | 新建配置 |
| settings.deleteProfile | 删除配置 |
| settings.activeProfile | 当前使用 |
| settings.setActive | 设为当前 |
| settings.profileLimit | 最多保存 10 套配置。 |
| settings.newProfilePlaceholder | 新配置（未保存） |
| settings.unsavedHint | 有未保存的修改。切换栏目会保留草稿，关闭前请保存。 |
| settings.discardChanges | 当前修改尚未保存，确定放弃吗？ |
| settings.deleteProfileQuestion | 确定删除配置“{name}”及其密钥吗？ |
| settings.baseUrlLabel | 接口地址 |
| settings.baseUrlPlaceholder | https://api.openai.com |
| settings.baseUrlHint | 应用会请求此地址下的 {path}。 |
| settings.modelLabel | 模型名称 |
| settings.modelPlaceholder | 例如 gpt-5-mini |
| settings.modelSuggestions | 模型候选 |
| settings.fetchModels | 获取模型 |
| settings.fetchingModels | 正在获取模型 |
| settings.modelsFetched | 已获取 {count} 个模型，可输入筛选或直接填写。 |
| settings.modelsTruncated | 模型较多，仅显示前 {count} 个。 |
| settings.apiKeyLabel | API 密钥 |
| settings.apiKeySaved | 已安全保存 |
| settings.apiKeyPlaceholderSaved | 留空以继续使用已保存的密钥 |
| settings.apiKeyPlaceholderEmpty | 输入 API 密钥 |
| settings.apiKeyHint | 密钥仅在本机加密保存；自定义认证可在高级请求设置中配置。 |
| assistant.recentSessions | 最近对话 |
| assistant.recentSessionsLoading | 正在读取最近对话… |
| assistant.promptDetails | 查看本次提示词 |
| vision.previewTitle | 先识别一页 |
| vision.previewHint | 优先使用相同书籍和配置下的识别结果；没有结果时仅发送所选页图片。正式准备会复用已识别页。 |
| vision.previewPage | PDF 页码 |
| vision.previewStart | 查看这一页 |
| vision.previewRetry | 重试这一页 |
| vision.previewRefresh | 重新识别 |
| vision.previewRefreshHint | 重新识别会再次发送此页，可能消耗服务额度；失败时保留上次结果。 |
| vision.previewCached | 已复用本机识别结果，本次未发送识别请求。 |
| vision.previewSaved | 识别结果已保存，可用于后续原文准备。 |
| vision.previewPreparedHint | 新结果需点击“重新准备原文”后才会用于检索和笔记。 |
| vision.previewCopy | 复制文字 |
| vision.previewCopied | 已复制 |
| vision.previewCopyFailed | 复制失败，可选中下方文字手动复制。 |
| vision.previewCancel | 取消预览 |
| vision.previewRendering | 正在生成页面图片… |
| vision.previewRecognizing | 正在识别这一页… |
| vision.previewImage | 页面图片 |
| vision.previewText | 识别文字 |
| vision.previewBlank | 这一页没有识别到文字。请对照图片，或尝试其他页。 |
| vision.previewFailed | 单页识别失败，请检查文档服务配置后重试。 |
| vision.previewCancelled | 已取消本次预览。 |
| vision.previewUnsupported | 单页预览支持视觉模型、Mistral OCR 和 Unstructured，请先配置并保存。 |
| vision.previewBusy | 正在处理文档，请暂停或等待完成后再预览。 |
| vision.previewPageRange | 请输入 1 至 {count} 之间的 PDF 页码。 |
| ocrReading.title | 识别文字 |
| ocrReading.viewPdf | 查看 PDF 原页 |
| ocrReading.hint | 从本机读取已准备的原文，不会重新识别。划选文字即可解释、联系上下文或提问；可随时回到 PDF 核对。 |
| ocrReading.loading | 正在读取本页文字… |
| ocrReading.loadFailed | 无法读取识别文字，请重试。 |
| ocrReading.unprepared | 请先完成本书的逐页 OCR 原文准备，再查看和划选识别文字。 |
| ocrReading.unsupported | 本书没有保存逐页 OCR 文字。请使用逐页 OCR 服务准备原文。 |
| ocrReading.prepare | 打开本书准备 |
| ocrReading.previous | 上一页 |
| ocrReading.next | 下一页 |
| ocrReading.go | 跳转 |
| ocrReading.copy | 复制本页 |
| ocrReading.blank | 本页未识别到文字，可查看 PDF 原页核对。 |
| ocrReading.selectionTooLong | 选中文字过长，请缩小到 2 万字以内再提问。 |
| ocrReading.dragWithinColumn | 请在同一页、同一栏内拖选识别文字。 |
| ocrReading.reviewTitle | 校对 OCR 选区 |
| ocrReading.reviewDetail | 请对照原页确认选中文字，可在提问或摘录前修改。 |
| ocrReading.previewAlt | 原 PDF 选区图像 |
| ocrReading.previewFailed | 无法显示原页选区，请重新划选。 |
| assistant.recentSessionTurns | {count} 轮对话 |
| assistant.recentSessionsHint | 每本书最多保留最近 20 个对话，每个最多 20 轮。 |
| assistant.recentSessionsEmpty | 还没有其他对话。 |
| assistant.recentSearch | 最近对话搜索 |
| assistant.recentSearchPlaceholder | 搜索书名、问题或回答 |
| assistant.recentSearchLoading | 正在搜索最近对话… |
| assistant.recentSearchEmpty | 最近保留的对话中没有匹配结果。 |
| assistant.recentSearchFailed | 无法读取最近的对话。 |
| assistant.recentSearchLimit | 显示最新的 {count} 个匹配结果，可输入更具体的关键词。 |
| assistant.recentSearchQuestion | 问题 |
| assistant.recentSearchAnswer | 回答 |
| assistant.recentSessionMissing | 这条对话已不在最近保留的记录中。 |
| assistant.recentSessionBusy | 暂时无法切换对话，请等待当前操作结束后重试。 |
| assistant.sessionRestoreFailed | 无法读取或恢复对话，请重试。 |
| assistant.tabsRestoreFailed | 未能恢复上次打开的对话标签。原有标签和草稿已保留，请重试。 |
| assistant.sessionLoading | 正在恢复对话… |
| assistant.sessionSaveFailed | 对话保存失败。请检查可用空间后重试，切换前需成功保存当前对话。 |
| settings.testConnection | 测试文本回复 |
| settings.testStream | 测试流式回复 |
| provider.testStreamConnected | 流式测试通过：已收到文本和结束标记。 |
| provider.testStreamUnsupported | 未收到流式回复。请检查接口是否支持流式输出，或先测试文本回复。 |
| settings.save | 保存配置 |
| settings.saveAndUse | 保存并使用 |
| settings.savedAndActivatedToast | 模型配置已保存并设为当前 |
| settings.savedActivationFailed | 配置已保存，但未能设为当前：{reason} |
| settings.savedToast | 模型设置已安全保存 |
| settings.profileActivatedToast | 已切换当前模型配置 |
| settings.profileDeletedToast | 已删除配置“{name}” |
| settings.saveFailed | 保存失败，请检查输入。 |
| settings.testSuccessToast | 模型连接正常 |
| settings.testFailed | 连接失败，请检查地址、模型与密钥。 |
| provider.statusNotConfigured | API 未配置 |
| provider.statusChecking | 正在检测 API 连接 |
| provider.statusConnected | API 连接正常 |
| provider.statusDisconnected | API 未连接 |
| provider.backgroundTestFailed | API 连接检测失败。 |

## 书库与阅读器

| key | text |
| --- | --- |
| library.tabHighlights | 摘录 |
| library.highlightsAria | 本书摘录 |
| library.loading | 正在读取书库 |
| library.resumeTitle | 继续阅读《{title}》 |
| library.unavailableTitle | 书库暂不可用 |
| library.emptyTitle | 书库为空 |
| library.emptyDetail | 可导入 EPUB、TXT、PDF、MOBI 或 AZW3。 |
| library.tocAria | 本书目录 |
| library.tocLoading | 正在解析目录 |
| library.tocEmptyTitle | 没有可用目录 |
| library.tocEmptyDetail | 你仍可连续滚动阅读全文。 |
| library.tocExpandAria | 展开{title} |
| library.tocCollapseAria | 折叠{title} |
| library.import | 导入书籍 |
| library.importing | 正在导入… |
| library.importProgressTitle | 导入书籍 |
| library.importProgressAria | 书籍导入进度 |
| library.importCurrent | 正在处理：{fileName} |
| library.importProgress | {processed} / {total} |
| library.importCancel | 停止导入 |
| library.importStopping | 正在停止，将在当前文件完成后结束… |
| library.importSummaryTitle | 导入完成 |
| library.importSummary | 已导入 {imported} 本 · 重复 {duplicates} 本 · 失败 {failed} 本 · 跳过 {skipped} 本 |
| library.importFailuresTitle | 失败详情 |
| library.importClose | 关闭 |
| library.importCanceled | 导入已停止。 |
| library.importBusy | 当前已有导入任务，请等待完成。 |
| library.dropTitle | 释放以导入书籍 |
| library.dropDetail | 支持 EPUB、TXT、PDF、MOBI 和 AZW3；单次最多 300 个文件。 |
| library.dropBusyTitle | 正在导入书籍 |
| library.dropBusyDetail | 请等待当前批次完成后再导入。 |
| library.unknownFile | 未知文件 |
| library.duplicateToast | 这本书已在书库中，已为你打开。 |
| library.importedToast | 书籍已导入本地书库。 |
| library.importFailed | 导入失败。请确认文件无 DRM 且格式受支持。 |
| library.readFailed | 无法读取本地书库。 |
| library.deleteBook | 删除这本书 |
| library.deleteQuestion | 删除《{title}》？ |
| library.deleteDetail | 这本书的阅读进度、摘录、原文、笔记、索引、译文、术语表、单书会话与归档回答会一并删除，且无法恢复。 |
| library.deletedToast | 已删除《{title}》。 |
| library.alreadyRemoved | 这本书已不在书库中。 |
| library.deleteFailed | 删除书籍失败。 |
| library.bookWriteFailed | 无法完整保存书籍。请检查磁盘空间和书库写入权限后重试。 |
| library.recoveryPending | 部分书籍暂时无法恢复，其他书籍仍可阅读。请关闭可能占用文件的程序，检查书库文件夹权限，然后重启应用重试。 |
| bookDetails.title | 书籍信息 |
| bookDetails.closeAria | 关闭书籍信息 |
| bookDetails.openAria | 查看《{title}》信息 |
| bookDetails.coverAlt | 《{title}》封面 |
| bookDetails.loading | 正在读取书籍信息 |
| bookDetails.readFailed | 无法读取这本书的信息。文件可能已损坏或已被移动。 |
| bookDetails.coverMissing | 暂无封面 |
| bookDetails.titleLabel | 书名 |
| bookDetails.authorLabel | 作者 |
| bookDetails.formatLabel | 格式 |
| bookDetails.formatEpub | EPUB |
| bookDetails.formatTxt | TXT |
| bookDetails.formatPdf | PDF |
| bookDetails.formatMobi | MOBI（经 Calibre 转换） |
| bookDetails.formatAzw3 | AZW3（经 Calibre 转换） |
| bookDetails.originalNameLabel | 原文件名 |
| bookDetails.fileSizeLabel | 文件大小 |
| bookDetails.importedAtLabel | 导入时间 |
| bookDetails.lastOpenedAtLabel | 上次打开 |
| bookDetails.neverOpened | 尚未打开 |
| bookDetails.progressLabel | 阅读进度 |
| bookDetails.languageLabel | 语言 |
| bookDetails.publisherLabel | 出版社 |
| bookDetails.publishedAtLabel | 出版日期 |
| bookDetails.identifierLabel | 标识符 |
| bookDetails.descriptionLabel | 简介 |
| bookDetails.notProvided | 未提供 |
| reader.progressAria | 阅读进度 {percent}% |
| reader.returnToReading | 返回阅读处 |
| reader.searchOpen | 搜索本书 |
| reader.searchTitle | 搜索本书 |
| reader.searchPrevious | 上一处 |
| reader.searchNext | 下一处 |
| reader.searchPosition | 第 {index} 处，共 {count} 处 |
| reader.searchDismiss | 关闭搜索导航 |
| reader.searchInputAria | 输入书内搜索词 |
| reader.searchPlaceholder | 搜索本书内容… |
| reader.searchSubmit | 搜索 |
| reader.searchLoading | 正在搜索全文… |
| reader.searchResultCount | 找到 {count} 处 |
| reader.searchResultLimit | 显示前 {count} 处 |
| reader.searchNoResultsTitle | 没有找到相关内容 |
| reader.searchNoResultsDetail | 换一个词再试试。 |
| reader.searchFailed | 搜索失败，请重试。 |
| reader.searchInvalid | 请输入 1–100 个字符。 |
| reader.searchModeAria | 查找方式 |
| reader.searchTextMode | 全文搜索 |
| reader.searchSemanticMode | 按含义查找 |
| reader.searchCancel | 取消 |
| reader.searchCanceled | 已取消本次查找。 |
| reader.semanticPlaceholder | 输入想找的内容… |
| reader.semanticDisclosure | 提交时会向配置的 Embedding 服务发送查询词。 |
| reader.semanticLoading | 正在按含义查找… |
| reader.semanticResultCount | 按含义查找 · {count} 处 |
| reader.semanticEmptyDetail | 试试换一种表述。 |
| reader.semanticDisabled | Embedding 服务尚未启用。 |
| reader.semanticDocumentUnavailable | 本书原文尚未准备好。 |
| reader.semanticIndexUnavailable | 本书语义索引尚未就绪。 |
| reader.semanticChanged | 原文或语义索引配置已变更。 |
| reader.semanticDimensions | 查询向量与本书索引的维度不一致。 |
| reader.semanticTimeout | Embedding 请求超时。 |
| reader.semanticUnavailable | 未能取得语义查找结果。 |
| reader.semanticFallback | 本次改用全文搜索。 |
| reader.semanticRetry | 原文或语义索引配置已变更，请重新查找。 |
| reader.pdfPage | 第 {number} 页 |
| reader.pdfZoomOut | 缩小 |
| reader.pdfZoomIn | 放大 |
| reader.pdfFitWidth | 适合宽度 |
| reader.pdfWholeDocument | 全文 |
| reader.pdfUntitledSection | 未命名小节 |
| reader.pdfRegionSelect | 框选文字 |
| visual.select | 框选图片 |
| visual.hint | 请在 PDF 单页内框选需要模型理解的图片区域。 |
| visual.reviewTitle | 确认图片区域 |
| visual.reviewHint | 此区域图片将在每次提问时发送给当前模型服务。 |
| visual.explain | 解释图片 |
| visual.ask | 向图片提问 |
| visual.source | PDF 第 {page} 页区域 |
| visual.renderFailed | 无法生成所选区域的图片，请重新框选。 |
| visual.crossPage | 请只在同一页内框选图片区域。 |
| visual.modelUnsupported | 当前问答模型可能不支持图片输入；请切换到支持视觉能力的模型后重试。 |
| reader.pdfRegionHint | 请在单页内框选一个段落、单栏或表格区域。 |
| reader.pdfRegionTooSmall | 框选区域太小，请重新拖动选择。 |
| reader.pdfRegionEmpty | 框选区域没有可提取的文字。 |
| reader.pdfRegionTooLarge | 框选文字超过 20,000 字，请缩小范围。 |
| reader.pdfRegionReviewTitle | 确认框选文字 |
| reader.pdfRegionReviewDetail | 检查并修正提取结果，然后继续使用划词操作。 |
| reader.pdfRegionReviewInputAria | 框选文字内容 |
| reader.pdfRegionCancel | 取消 |
| reader.pdfRegionConfirm | 使用此选区 |
| reader.pdfInternalLink | 跳转到 PDF 内部页面 |
| reader.pdfNoText | 页面没有可选文字；完成逐页 OCR 后，可用“识别文字”阅读和划词，也可搜索或整本书提问。 |
| reader.pdfPageNoText | 本页没有文字层 |
| reader.pdfSearchUnavailable | 这份 PDF 没有可搜索的文字层。请先在「阅读准备」中识别正文，再搜索。 |
| reader.pdfInvalidAnchor | 无效的 PDF 定位锚点。 |
| reader.pdfOpenFailed | 无法打开 PDF，文件可能已损坏或受密码保护。 |
| reader.areaAria | 正文阅读区 |
| reader.emptyAria | 尚未打开书籍 |
| reader.emptyText | 从书库打开或导入一本书 |
| reader.welcomeTitle | 从一本书开始 |
| reader.welcomeDetail | 导入 EPUB、TXT 或 PDF；本机装有 Calibre 时，MOBI 与 AZW3 会在导入时转换为 EPUB。 |
| reader.opening | 正在打开《{title}》 |
| reader.openingDetail | 解析内容与上次阅读位置… |
| reader.openFailedTitle | 这本书暂时打不开 |
| reader.openAgain | 重新打开 |
| reader.openFailed | 无法打开这本书。文件可能已损坏或包含 DRM。 |
| reader.preferencesFailed | 无法应用阅读设置。 |
| reader.bridgeFailed | 应用安全桥接未能加载。请重新启动 LLM Reader。 |
| reader.navigateSourceFailed | 无法跳转到这处原文。 |
| reader.navigateChapterFailed | 无法跳转到这个章节。 |

## 文件与内容错误

| key | text |
| --- | --- |
| error.internal | 操作失败，请稍后重试。 |
| error.invalidInput | 输入参数无效。 |
| error.untrustedSender | 已拒绝非可信页面的请求。 |
| dialog.importTitle | 导入书籍 |
| dialog.importFilter | EPUB、UTF-8 TXT、PDF、MOBI 或 AZW3 |
| dialog.exportTitle | 导出问答集 |
| dialog.exportFilter | Markdown 文件 |
| error.epubUnsafePath | EPUB 包含不安全的内部路径。 |
| error.epubIncomplete | EPUB 结构不完整。 |
| error.epubMetadataTooLarge | EPUB 元数据异常过大。 |
| error.epubOpenFailed | 无法打开 EPUB，文件可能已损坏。 |
| error.epubTooManyEntries | EPUB 内部文件数量异常过多。 |
| error.epubEntryTooLarge | EPUB 包含异常大的内部文件。 |
| error.epubExpandedTooLarge | EPUB 解压后的内容超过安全上限。 |
| error.epubInvalid | 文件不是有效的 EPUB。 |
| error.epubDrm | 不支持受 DRM 保护的 EPUB。 |
| error.epubMissingContent | EPUB 缺少内容文档。 |
| error.txtEncoding | TXT 必须使用 UTF-8 编码。 |
| error.txtBinary | TXT 中包含无效的二进制内容。 |
| error.importAbsolutePath | 只能导入绝对路径的本地文件。 |
| error.importNotFound | 找不到要导入的文件。 |
| error.importNotFile | 选择的路径不是文件。 |
| error.importEmpty | 不能导入空文件。 |
| error.importTooLarge | 文件超过 250 MB 的导入上限。 |
| error.importUnsupported | 只支持导入 .epub、.txt、.pdf、.mobi 和 .azw3 文件。 |
| error.importBatchTooLarge | 单次最多导入 300 个文件，请分批处理。 |
| error.importBusy | 当前已有导入任务。 |
| error.txtTooLarge | TXT 文件超过 64 MB 的导入上限。 |
| error.pdfInvalid | 文件不是有效的 PDF。 |
| error.calibreNotFound | 未检测到 Calibre。请安装 Calibre，或先手动将文件转换为 EPUB。 |
| error.calibreConversionFailed | Calibre 无法转换该文件。文件可能已损坏、受 DRM 保护或格式不受支持。 |
| error.calibreTimeout | Calibre 转换超时，请检查文件后重试。 |
| library.untitled | 未命名书籍 |
| error.bookNotFound | 找不到这本书。 |
| error.storagePath | 书籍存储路径无效。 |
| reader.epubUntitledChapter | 未命名章节 |
| reader.epubEmpty | EPUB 文件为空 |
| reader.epubUntitled | 未命名 EPUB |
| reader.epubInvalidAnchor | 无效或不受信任的 EPUB 定位锚点 |
| reader.epubAnchorFailed | EPUB 定位锚点无法解析 |
| reader.epubInvalidHighlight | 无效的 EPUB 高亮锚点 |
| reader.epubSection | 第 {number} 节 |
| reader.epubNotOpen | EPUB 阅读器尚未打开文档 |
| reader.txtEmpty | TXT 文件不包含可阅读的文本 |
| reader.txtOpening | 开篇 |
| reader.txtInvalidAnchor | 无效的 TXT 定位锚点 |
| reader.txtAnchorOutside | TXT 定位锚点不在当前文档中 |
| reader.txtInvalidHighlight | 无效的 TXT 高亮锚点 |
| reader.txtFullText | 全文 |

## 问答集导出

| key | text |
| --- | --- |
| export.title | LLM Reader 问答集 |
| export.generatedAt | 导出时间：{datetime} |
| export.summary | {books} 本书 · {insights} 条问答 |
| export.bookHeading | {title} |
| export.entryHeading | 问答 {index} |
| export.chapterLabel | 章节 |
| export.quoteLabel | 原文 |
| export.questionLabel | 问题 |
| export.answerLabel | 回答 |
| export.modelLabel | 模型 |
| export.dateLabel | 归档时间 |
| export.followupsLabel | 追问 |
| export.followupLabel | 追问 {index} |
| export.userLabel | 问 |
| export.assistantLabel | 答 |
| export.citationsNote | 回答中的 [passage-id] 为阅读器内部引用。 |
| conversationMarkdown.copyTurn | 复制本轮 |
| conversationMarkdown.copySession | 复制当前会话 |
| conversationMarkdown.save | 另存为 Markdown |
| conversationMarkdown.copyRetry | 重试复制 |
| conversationMarkdown.close | 关闭 |
| conversationMarkdown.sessionTitle | 当前会话 |
| conversationMarkdown.turnTitle | 第 {index} 轮 |
| conversationMarkdown.region | 归一化区域（左、上、右、下） |
| conversationMarkdown.location | 原文位置 |
| conversationMarkdown.sources | 本轮实际参考原文 |
| conversationMarkdown.missingSources | 未保存本轮实际来源快照，无法核实书内引用。 |
| conversationMarkdown.noSources | 本轮没有已记录的书内原文来源。 |
| conversationMarkdown.noAnswer | 未收到回答文字。 |
| conversationMarkdown.incomplete | 未完成的回答（已停止或失败）。 |
| conversationMarkdown.unverified | 未验证的引用编号：{ids}。 |
| conversationMarkdown.copiedTurn | 已复制本轮问答与来源。 |
| conversationMarkdown.copiedSession | 已复制当前会话与逐轮来源。 |
| conversationMarkdown.saved | 已另存为 {fileName}。 |
| conversationMarkdown.busyHint | 请等待生成结束，或先停止回答，再带走完整会话。 |
| conversationMarkdown.empty | 还没有可带走的问答。 |
| conversationMarkdown.copyTooLarge | 内容超过复制上限，可另存为 Markdown；不会截断问答或来源。 |
| conversationMarkdown.tooLarge | 内容超过文件上限，无法完整带走。请按轮次分别复制或另存，不会截断内容。 |
| conversationMarkdown.copyFailed | 未能写入剪贴板。可重试复制，或另存为 Markdown。 |
| conversationMarkdown.saveFailed | 未能保存 Markdown 文件。内容已保留，可重试另存。 |
| conversationMarkdown.fallbackTitle | 带走问答 |
| conversationMarkdown.working | 正在处理… |
| export.untitledBook | 未命名书籍 |
| export.fileNameAll | LLM-Reader-全部问答集 |
| export.fileNameBook | LLM-Reader-{title}-问答集 |

## 模型服务错误

| key | text |
| --- | --- |
| error.baseUrlInvalid | 接口地址无效。 |
| error.baseUrlUnsafe | 接口地址必须是不含账号信息的 HTTP(S) 地址。 |
| error.http400 | 请求被模型服务拒绝（400）。 |
| error.http401 | API 密钥无效或无权访问（401）。 |
| error.http403 | 模型服务拒绝访问（403）。 |
| error.http404 | 找不到接口或模型（404）。 |
| error.http429 | 请求过于频繁或配额不足（429）。 |
| error.httpOther | 模型服务返回错误（{status}）。 |
| error.responseTooLarge | 模型响应超过本地处理上限。 |
| error.providerInvalidJson | 模型服务返回了无效 JSON。 |
| error.providerEmptyText | 模型服务未返回文本。 |
| error.answerTooLarge | 模型回答超过本地显示上限。 |
| error.providerEmptyStream | 模型服务未返回流。 |
| error.streamEventTooLarge | 模型流式事件超过本地处理上限。 |
| error.streamInterrupted | 模型流式回答意外中断，请重试。 |
| error.duplicateRequest | 已存在相同 ID 的模型请求。 |
| error.answerCancelled | 已取消回答。 |
| error.requestTimeout | 模型请求超时。 |
| error.requestStartFailed | 请求未能启动，请检查模型设置。 |
| error.keyStorageUnavailable | 当前系统无法安全保存 API 密钥。 |
| error.providerNotConfigured | 请先设置并启用模型服务。 |
| error.keyReadUnavailable | 当前系统无法读取 API 密钥。 |
| error.keyDecryptFailed | API 密钥解密失败，请重新保存。 |
| provider.testConnected | 文本测试通过：已收到有效回复。 |
| provider.testTimeout | 连接超时。 |
| provider.testFailed | 无法连接到模型服务。 |
| error.keyReadFailed | 无法读取加密的 API 密钥。 |
| error.keyCipherInvalid | API 密钥密文文件无效，请重新保存。 |
| error.keyCipherSize | API 密钥密文大小无效。 |
| error.keyWriteFailed | 无法保存加密的 API 密钥。 |
| error.providerProfileNameExists | 配置名称已存在。 |
| error.providerProfileLimit | 最多只能保存 10 套模型配置。 |
| error.providerProfileNotFound | 找不到这套模型配置。 |
| error.providerProfileKeyRequired | 请先输入或保存这套配置的 API 密钥。 |
| error.providerModelsInvalid | 模型服务返回了无效的模型列表。 |
| error.providerModelsEmpty | 模型服务没有返回可用的模型 ID。 |

## 文档与输入检查

| key | 文案 |
| --- | --- |
| error.documentCancelled | 原文准备已停止。 |
| error.notesUpdated | 原文已更新，请重新生成章节笔记。 |
| error.documentCacheLimit | 文档结构缓存超过上限。 |
| document.bodyGroup | 正文组 |
| validation.sourceRange | 来源范围无效 |
| validation.documentSource | 文档结构或来源无效 |
| validation.passageId | passage id 必须唯一 |
| validation.contextLimit | 上下文过大 |
| validation.contextMismatch | 上下文来源不匹配 |
| validation.contextSource | 上下文来源无效 |
| validation.archiveSelection | 问答与选区必须属于同一本书 |
| validation.archiveHistory | 问答历史必须属于同一本书 |
| validation.httpUrl | 接口地址必须是 HTTP(S) 地址 |
| validation.question | 自由提问不能为空 |
| validation.endpoint | 接口地址不能包含查询参数或片段 |
| validation.rerank | 请填写重排地址和模型 |
| validation.embedding | 请填写 Embedding 地址和模型 |
| validation.documentUrl | 请填写文档处理服务地址 |
| validation.sectionLimit | 分节过大 |
| validation.tableDepth | 表格嵌套过深。 |
| validation.tableSpan | 表格跨度无效。 |
| validation.tableCount | 表格数量无效。 |
| validation.tableStructure | 表格结构不完整。 |
| validation.tableRows | 表格行数无效。 |
| validation.tableOverlap | 表格单元格重叠。 |
| validation.tableEmpty | 表格没有单元格。 |


## 接口与请求配置

| key | 文案 |
| --- | --- |
| request.advanced | 高级请求设置 |
| request.protocol | 接口协议 |
| request.openai | OpenAI 兼容 |
| request.anthropic | Anthropic / Claude |
| request.headers | 自定义请求头（JSON） |
| request.headersSaved | 已保存请求头；留空保留，填写后整体替换 |
| request.headersExample | 例如：{example} |
| request.headersHint | 请求头加密保存。可覆盖 Authorization、x-api-key、User-Agent 等；名称不区分大小写。更换地址或协议后请重新填写。 |
| request.headersInvalid | 请输入 JSON 对象，所有值需为字符串。名称不能重复，也不能设置 Host、Content-Type、Content-Length 等传输请求头。 |
| request.clearHeaders | 移除已保存的自定义请求头 |
| request.clearDraftHeaders | 清空尚未保存的请求头 |
| request.clearPending | 保存当前配置后移除请求头；保存前可撤销。 |
| request.body | 额外请求参数（JSON） |
| request.bodyExample | 例如：{example} |
| request.bodyHint | 可填写服务支持的选项，例如模型的 max_tokens、temperature，文档服务的 strategy、ocr_engine。文件、消息、模型及返回格式由阅读器填写。密钥请放在请求头中。 |
| request.bodyInvalid | 请输入有效 JSON 对象；不能覆盖文件、消息、模型、返回格式等阅读器管理的字段。 |
| request.timeout | 请求超时（秒，1–600） |
| request.timeoutDefault | 使用默认超时 |
| request.streamError | 模型服务在流式响应中返回错误，请稍后重试。 |
| request.incomplete | 模型输出未完整结束，请增加 max_tokens 或调整模型参数后重试。 |
| request.mistral | Mistral OCR |
| request.unstructured | Unstructured Partition |
| request.paddleOcr | PaddleOCR（原图划词） |
| request.paddleOcrHint | 填写自行部署的 PaddleOCR 通用 OCR 服务地址，识别语言由服务端模型决定。准备原文后，有字词坐标的扫描页可在原图上划词。 |
| request.ocrModel | OCR 模型名称 |
| request.testOcr | 测试 OCR |
| request.pageHint | 使用专门 OCR 服务逐页识别 PDF 文字，完成页会缓存，暂停后可继续。当前应用按页保存文字，复杂表格结构需核对；建议先试本书一页。 |
| request.partitionHint | 填写 Unstructured Partition 接口地址或本机兼容服务地址；不适用于 Workflow 接口。 |
| request.preset | 常用服务 |
| request.custom | 自定义地址 |

| request.keyScope | 更换接口地址或协议后，请重新填写 API 密钥；原密钥不会自动发送到新接口。 |

## Multi-book workbenches

| key | text |
| --- | --- |
| workbench.archived | 已归档 |
| workbench.title | 工作台 |
| workbench.new | 新建工作台 |
| workbench.name | 工作台名称 |
| workbench.defaultName | 新的多书工作台 |
| workbench.create | 创建工作台 |
| workbench.empty | 把几本书放在一起讨论 |
| workbench.hint | 新建工作台，选择书籍，比较观点或综合提问。每个工作台独立保存。 |
| workbench.books | 参与书籍 |
| workbench.selectBooks | 选择书籍（最多 5 本） |
| workbench.searchBooks | 搜索书名或作者 |
| workbench.noBooks | 先选择参与讨论的书籍。 |
| workbench.prepare | 准备原文 |
| workbench.unready | 所选书籍需先完成原文准备。 |
| workbench.question | 比较这些书的观点，或指定其中一本提问… |
| workbench.send | 发送 |
| workbench.stop | 停止 |
| workbench.generating | 正在准备资料或回答… |
| workbench.sources | 本轮参与书籍 |
| workbench.remove | 删除工作台 |
| workbench.removeConfirm | 删除这个工作台及其会话？书籍不受影响。 |
| workbench.back | 返回工作台列表 |
| workbench.saveFailed | 工作台保存失败，请重试。 |
| workbench.loadFailed | 工作台加载失败。 |
| workbench.missing | 工作台已被删除。 |
| workbench.interrupted | 上次回答未完成，可以重新生成。 |
| workbench.deletedBook | 书籍已删除 |
| workbench.missingSource | 原书已删除，保留的引用无法跳转。 |
| workbench.changed | 本轮书籍原文已变化，请重新提问。 |
| workbench.export | 导出工作台 |
| workbench.rename | 重命名 |
| workbench.saved | 已保存 |
| workbench.saving | 正在保存… |
| workbench.limit | 本工作台已达到 200 轮，请新建工作台继续。 |
| workbench.changedSources | 书籍调整用于后续提问；历史引用保留当轮来源。 |
| workbench.deleteBookHint | 多书工作台的历史回答和引用摘录会保留，相关引用将无法跳转。 |
| workbench.noEvidence | 该书本轮未找到可用原文依据。 |
| workbench.bookLimit | 最多选择 5 本书。 |
| workbench.modelNeeded | 先在设置中配置问答模型。 |
| workbench.notSaved | 有未保存的更改 |
| workbench.cancelled | 回答已停止。 |
| workbench.load | 重新加载 |
| workbench.editing | 正在编辑上一问，沿用该轮书籍。 |

| assistant.unsavedSessions | 部分会话或标签尚未保存。内容仍保留在当前窗口，请重试。 |
| assistant.closeSaveFailed | 会话尚未保存，已取消退出。请重试保存后再关闭。 |
| assistant.savingBeforeClose | 正在保存会话，请稍候… |
| window.closeWaitTitle | 正在保存会话 |
| window.closeWaitMessage | 会话保存尚未完成。 |
| window.closeWaitDetail | 继续等待可保留尚未保存的内容。强制退出可能丢失最近的会话和草稿。 |
| window.closeWait | 继续等待 |
| window.closeForce | 放弃未保存内容并退出 |
