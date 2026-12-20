# 仓库文档索引

这里集中列出源码开发、服务接入与发布验证资料。安装和日常操作请阅读[官网使用文档](https://llm-reader.maaoding.icu/docs/)，第一次使用从[快速开始](https://llm-reader.maaoding.icu/docs/getting-started.html)进入。

## 开发与验证

- [开发与验证](development.md)涵盖启动应用、按影响范围验证、定向命令、完整回归、Windows 打包和 CI。
- 本地文档预览、站点构建和 GitHub Pages 部署见[官网预览与部署](development.md#官网与使用文档)。
- [云端 Linux 开发环境](development-environment.md)：pnpm、Xvfb、Wine 与代理环境初始化。
- [质量评测](evaluation.md)：全书问答、重排、文档结构与独立阅读的可重复评测入口。

## 协议与产品约定

- [产品契约](../PRODUCT.md)：当前能力、数据流、任务恢复与行为边界。
- [模型协议与文档服务配置](provider-configuration.md)：请求端点、兼容适配、认证和高级参数。
- [阅读增强设置与接口说明](knowledge-processing.md)：Embedding、Rerank、PDF 服务协议与处理范围。
- [视觉模型 OCR](vision-ocr.md)：图片与页数限制、缓存、恢复及接口依据。

## 发布记录

v1.6.0 的批注问答、会话分支和双语阅读见[学术阅读指南](manual/academic-reading.md)。各版本变化见[手册更新日志](manual/changelog.md)。

官方预编译版通过 [Microsoft Store](https://apps.microsoft.com/detail/9PL7FB24VJMV) 分发。GitHub 后续只发布源码标签 `vX.Y.Z`，对应商店包 `X.Y.Z.0`。发布说明记录版本变化，验收记录说明当时执行的检查及限制。历史安装包保存在 [GitHub Releases](https://github.com/maaoding/llm-reader/releases)。

| 对应包版本 | 源码标签 | 记录 |
| --- | --- | --- |
| `1.6.0.0` | [v1.6.0](https://github.com/maaoding/llm-reader/tree/v1.6.0) | [源码版说明](releases/v1.6.0.md) |
| `1.5.0.0` | [v1.5.0](https://github.com/maaoding/llm-reader/tree/v1.5.0) | [版本变化](manual/changelog.md#v1-5-0) |
| `1.4.0.0` | [`store-v1.4.0.0`](https://github.com/maaoding/llm-reader/tree/store-v1.4.0.0) | [源码快照与发布准备](releases/store-v1.4.0.0.md) |

表中版本号用于匹配源码与包。商店上架与更新进度以 Microsoft Store 为准。

### 历史 GitHub 发布

| 版本 | 发布说明 | 验收记录 |
| --- | --- | --- |
| v1.4.0 | [发布说明](releases/v1.4.0.md) | [验收记录](releases/v1.4.0-validation.md) |
| v1.3.1 | [发布说明](releases/v1.3.1.md) | [验收记录](releases/v1.3.1-validation.md) |
| v1.3.0 | [发布说明](releases/v1.3.0.md) | [验收记录](releases/v1.3.0-validation.md) |
| v1.2.0 | [发布说明](releases/v1.2.0.md) | [验收记录](releases/v1.2.0-validation.md) |
| v1.1.0 | [发布说明](releases/v1.1.0.md) | [验收记录](releases/v1.1.0-validation.md) |
| v1.0.0 | [发布说明](releases/v1.0.0.md) | [验收记录](releases/v1.0.0-validation.md) |
| v0.7.0 | [发布说明](releases/v0.7.0.md) | [验收记录](releases/v0.7.0-validation.md) |
| v0.6.0 | [发布说明](releases/v0.6.0.md) | [验收记录](releases/v0.6.0-validation.md) |
| v0.5.0 | [发布说明](releases/v0.5.0.md) | — |

## 文档放在哪里

| 位置 | 负责的内容 | 阅读入口 |
| --- | --- | --- |
| [根 README](../README.md) | 项目简介、商店购买、使用文档和源码构建入口 | GitHub 仓库首页 |
| [site/](../site/) | 产品介绍、交互演示和安装入口 | [官网首页](https://llm-reader.maaoding.icu/) |
| [docs/manual/](manual/index.md) | 安装、阅读、模型配置、问答、PDF、隐私和排错教程 | [官网使用文档](https://llm-reader.maaoding.icu/docs/) |
| `docs/` 下的开发与协议指南 | 开发命令、接口细节与质量评测 | 本页各专题入口 |
| [docs/releases/](releases/) | 按版本保存的发布说明与验收记录 | 本页发布记录，部分发布说明也在官网展示 |
| [PRODUCT.md](../PRODUCT.md) | 当前产品行为约定 | 仓库内阅读 |
| [LICENSE](../LICENSE) / [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) | 项目与第三方许可 | 仓库与应用内许可入口 |

### 维护方式

- 用户操作说明维护在 `docs/manual/`；README 与官网首页提供入口。手册首页与[侧栏配置](.vitepress/config.mts)使用相同分组：开始使用、问答与笔记、可选增强、帮助与更新。
- 新增或调整教程时，同时检查手册首页、侧栏和相关页面的链接。公开页面使用 `/docs/*.html` 地址；调整分组时保留已有文件名和 URL。
- 发布说明原文维护在 `docs/releases/`，由 `docs/manual/releases/` 下的页面通过 include 引用。发布新版时同步版本入口、官网更新日志、手册首页与本页版本表。[v1.4.0 线上版本页](https://llm-reader.maaoding.icu/docs/releases/v1.4.0.html)
- VitePress 只构建 `docs/manual/`。开发指南、协议参考和验收记录留在仓库，由官网“开发者资料”入口访问；主题与配置位于 `docs/.vitepress/`。
- 官网页面、导航、资源、被手册 include 引用的内容或网站构建配置变化时，运行 `pnpm site:build` 检查页面、站内链接、资源、锚点与站点地图。仅修改产品契约、项目约定或仓库开发指南时核对内容、相对链接、编码和最终差异，运行 `git diff --check`，不默认构建官网。被忽略的本地文档另做修改前后比较。完整规则见[按影响范围验证](development.md#按影响范围验证)。本地验证选择不改变现有 CI 的路径触发规则。
- 单次任务日志、截图和阶段报告放在忽略目录 `output/` 或 `tmp/`，交付摘要记录在 PR 或对应版本验收中。
