<p align="center">
  <img src="assets/readme-banner.webp" alt="Daguanyuan Bridge 功能图解，数学和 408 题库支持单题及批量导入、脑图题卡双向定位、分类绑定、掌握同步、图片笔记和查看原题" width="100%">
</p>

<p align="center">
  <a href="LICENSE"><img alt="Noncommercial License" src="https://img.shields.io/badge/license-Noncommercial-285dc5?style=flat-square"></a>
  <a href="https://github.com/642827083/Daguanyuan-Bridge/releases/latest"><img alt="正式版 1.2.6" src="https://img.shields.io/badge/release-v1.2.6-285dc5?style=flat-square"></a>
  <img alt="MarginNote 4.4.5 或以上" src="https://img.shields.io/badge/MarginNote-4.4.5%2B-142344?style=flat-square">
  <img alt="支持平台：macOS 和 iPadOS" src="https://img.shields.io/badge/platform-macOS%20%7C%20iPadOS-1d2a4a?style=flat-square">
</p>

<p align="center"><b>简体中文</b> · <a href="README.en.md">English</a></p>

<h1 align="center">Daguanyuan Bridge</h1>

**Daguanyuan Bridge（大观园桥接）** 是一个 MarginNote 4 插件。你可以在同一个学习界面浏览大观园数学题库和 408 真题，把题目导进脑图，再从网页定位题卡，或从题卡回到原题。

## ✨ 功能

| 功能 | 说明 |
| --- | --- |
| **浏览题库** | 从浮动面板切换数学、408、导入和设置。面板支持拖动、缩放和记忆位置。 |
| **单题导入** | 在题目页点击「导入本题」，将题目作为当前卡片的子节点或同级节点。题干、选项、图片和公式随题目导入。数学全站搜索的题目预览也支持导入、定位卡片和添加笔记。 |
| **批量导入** | 「导入题目」导入当前分类的全部题目。「选题导入」可逐题勾选，并选择「题目」或「题目＋答案」。独立导入页还可按题库范围、备考科目、分类、年份和题型筛选。 |
| **整理脑图** | 将网站分类绑定到脑图卡片。新分类按网站目录顺序插入。重复导入会保留已有题卡和个人笔记。选择「题目＋答案」可为已有题卡补建缺少的答案子卡。 |
| **双向定位** | 网页上的「定位卡片」优先查找当前学习集，也可查找其他学习集并聚焦对应卡片。脑图上的「定位题目」和题卡里的「查看原题」可回到网站对应题目。 |
| **掌握状态与笔记** | 从题卡同步「不熟／不会／掌握」到对应网站。数学题有有效复测计划时，会按复测提交。「添加笔记」可把剪贴板图片保存到支持的题目页或数学错题复测页。 |
| **维护题卡** | 批量修复已导入题卡的格式，或折叠、展开当前学习集题卡里的「查看原题」。 |

## 🚀 安装

1. 确认 MarginNote 版本为 **4.4.5 或以上**。在 MarginNote 的扩展设置中开启「允许未认证的扩展」（Allow uncertified extensions）。
2. 从 [GitHub Releases](https://github.com/642827083/Daguanyuan-Bridge/releases/latest) 下载最新的 **.mnaddon** 安装包。用 MarginNote 打开安装包，并按应用提示完成安装。
3. 打开一个学习集，在插件栏选择 **Daguanyuan Bridge**。导入数学题目前，先在插件的「数学」页面登录题库网站。

## 🧭 用法速查

| 我要做什么 | 在哪里操作 |
| --- | --- |
| **把网站分类关联到脑图** | 先在脑图中选中目标卡片，再打开网站分类，点击网页右下角的「···」→「绑定分类」。 |
| **导入当前分类或挑几道题** | 网页右下角「···」→「导入题目」或「选题导入」。需要跨分类筛选时，打开面板顶部的「导入」页。 |
| **在网页上找到已导入的题卡** | 在题目页点击「定位卡片」。如果有多张匹配卡片，可选择要定位的那张。 |
| **从脑图回到网站做题** | 点击题卡中的「查看原题」，或开启「设置 → 题型工具 → 显示定位题目」后用「定位题目」跳转。 |
| **把视频讲解留在 MarginNote 里看** | 安装 MN Browser 后，在「设置 → 题目工具」开启联动。默认由系统打开哔哩哔哩链接。 |
| **用 Focus Switch 打开网站 AI 辅导** | 在支持此功能的 Focus Switch 中点击「问 AI」。插件会校验题目身份，打开对应数学题或 408 题的 AI 辅导界面，提问由你提交。 |

## 🔒 数据与隐私

- 网站登录由插件内的网页处理。插件使用当前网页会话访问题库，配置和分类绑定保存在本机。
- 点击掌握标记会更新对应网站账号的学习状态。点击「添加笔记」会将剪贴板图片上传到对应网站的题目笔记。
- 诊断日志仅保存在本机。遇到问题时，可从「设置 → 关于插件 → 诊断日志」复制或导出，再自行分享。

## ⚠️ 使用限制

- 导入页在切换题库范围、备考科目、分类或年份时也可能访问网站。可按实际需求分批导入。遇到登录、权限、访问验证或限流提示时，请按页面提示处理。网站规则或接口调整可能影响导入、定位与状态同步。
- 分类查重和部分题卡工具需要 MN Utils。评论折叠依赖 MarginNote 提供相应接口。开启 MN Browser 联动需要安装 MN Browser。
- 批量导入、格式修复和批量折叠会更改当前学习集，操作前可先备份。导入部分失败时，已完成的题卡会保留，可查看失败详情后重试。

## 🛠 开发

```bash
npm ci
npm test
npm run build
npm run build:release
```

`npm run build` 在仓库根目录生成 `Daguanyuan Bridge Test.mnaddon`。正式构建生成 `Daguanyuan Bridge-v<版本号>.mnaddon`，同名安装包已存在时会停止构建。发版时保持 `package.json`、`package-lock.json` 和 `src/mnaddon.json` 的版本一致。

## 💬 说明与反馈

使用说明和反馈请见 [MarginNote 中文社区帖子](https://bbs.marginnote.com.cn/t/topic/68358)。插件内的「设置 → 关于插件」也提供说明、视频教程和诊断日志入口。

## 🙏 致谢

- [mn-docs](https://mn-docs.museday.top)——社区维护的 MarginNote 插件 API 文档。
- MarginNote 团队与 [MarginNote 中文社区](https://bbs.marginnote.com.cn)。

## 📄 License

You may use, modify, and distribute the project's original code and documentation for noncommercial purposes. Keep the copyright notice and full license text when redistributing. Commercial use requires prior written permission from the copyright holder. [Noncommercial License](LICENSE)

Third-party materials are governed by their respective licenses. [Third-party notices](src/THIRD_PARTY_NOTICES.txt)
