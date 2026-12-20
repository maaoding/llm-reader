<p align="center">
  <img src="resources/icon.png" alt="LLM Reader icon" width="128" />
</p>

<h1 align="center">LLM Reader</h1>

<p align="center">本地优先的 Windows 桌面阅读器。读论文和电子书，逐段看译文，回到原文核对结论。</p>

<p align="center">
  <a href="https://apps.microsoft.com/detail/9PL7FB24VJMV">商店购买</a>
  ·
  <a href="docs/manual/build-from-source.md">从源码构建</a>
  ·
  <a href="https://llm-reader.maaoding.icu/">项目主页与交互演示</a>
  ·
  <a href="https://llm-reader.maaoding.icu/docs/">使用文档</a>
</p>

**[v1.6.0 源码版](docs/releases/v1.6.0.md)** 支持双语阅读、术语表、个人批注问答和会话分支。可在官网[试改一篇论文的术语译法](https://llm-reader.maaoding.icu/#bilingual-demo)，或[体验问答与引用溯源](https://llm-reader.maaoding.icu/#reader-demo-panel)。两项演示均使用预设内容。

商店版由 Microsoft Store 单独更新，功能取决于已安装的版本。[各版本变化](https://llm-reader.maaoding.icu/docs/changelog.html) · [学术阅读操作指南](https://llm-reader.maaoding.icu/docs/academic-reading.html)

## 核心功能

- **双语阅读与术语表**　按章节、连续段落或 PDF 页码选择翻译范围，预览后再发送。逐段上下对照原文和译文，随时查看 PDF 原页。每篇文献可按目标语言统一术语，修改后可只重译受影响的段落。
- **个人批注问答**　在单书会话或归档续问中，勾选同一篇文献的多条批注和对应摘录，只附在本轮问题中。历史记录保留当时的批注副本。
- **会话分支**　从单书会话、归档续问或多书工作台的已完成回答另开讨论。原讨论和草稿保持不变。
- **连续阅读**　支持 EPUB、UTF-8 TXT 与 PDF，提供目录、书内搜索、摘录和阅读位置恢复。TXT 支持 Markdown 自动排版与按书切换。
- **有来源的问答**　选中原文即可提问。准备原文后可围绕整本书对话，或选择最多 5 本书比较观点。回答保留实际参考资料，有效引用可回到原文，未知引用标记为未验证。
- **笔记与归档**　按章节生成笔记，将有价值的回答保存到“问答集”，支持搜索、继续追问和 Markdown 导出。
- **按需增强**　支持助手设定、单轮联网搜索、PDF 图片提问，以及可选的 PDF 解析、逐页 OCR、Embedding 和 Rerank 服务。

书籍、进度、摘录、笔记和会话保存在本机，无需注册 LLM Reader 账号，不提供同步或遥测。普通阅读无需模型；AI 功能需自行配置服务，会发送所需文本、检索词、PDF 或图片，调用可能产生费用。凭据在本机加密保存，PDF 处理由你主动开始。

## 安装与使用

- Windows x64 预编译版可在 Microsoft Store 购买，后续更新由商店管理。也可以按 GPL-3.0-or-later 许可从源码构建。
- 切换安装渠道前，请先核对[备份兼容性与迁移步骤](docs/manual/faq.md#如何从旧-github-安装版迁移到商店版)。v1.6.0 可升级本机书库，手动导入要求备份和应用的数据库结构版本相同。
- MOBI/AZW3 导入需本机已安装 [Calibre](https://calibre-ebook.com/)，仅支持无 DRM 文件。

导入书籍即可阅读。想使用 AI 时，先配置 OpenAI 兼容或 Anthropic / Claude 模型，再选中原文提问；整本书或多书问答需要先完成“本书准备 → 原文准备”。章节笔记和检索增强均为可选。

操作教程集中在[官网使用文档](https://llm-reader.maaoding.icu/docs/)：

- [快速开始](https://llm-reader.maaoding.icu/docs/getting-started.html)：从安装到第一次提问。
- [配置问答模型](https://llm-reader.maaoding.icu/docs/models.html)：地址、协议、测试与保存。
- [常见问题](https://llm-reader.maaoding.icu/docs/faq.html)：排查连接、原文准备与恢复问题。

## 源码开发

指定版本的下载与打包步骤见[从源码构建](docs/manual/build-from-source.md)。开发当前分支时，Node.js 范围与 pnpm 版本以 [package.json](package.json) 为准。

```powershell
pnpm install --frozen-lockfile
pnpm dev
```

构建、测试、打包和 CI 见[开发与验证](docs/development.md)。协议参考、产品约定、发布验收与官网文档维护入口统一收录在[仓库文档索引](docs/README.md)。

## 许可证

[GPL-3.0-or-later](LICENSE) · Copyright (C) 2026 wrh37。第三方许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
