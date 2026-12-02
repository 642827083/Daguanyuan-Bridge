<p align="center">
  <img src="assets/readme-banner.webp" alt="Daguanyuan Bridge workflow for browsing math and 408 exam questions, importing them into mind-map cards, and jumping between cards and source questions" width="100%">
</p>

<p align="center">
  <a href="LICENSE"><img alt="Noncommercial License" src="https://img.shields.io/badge/license-Noncommercial-285dc5?style=flat-square"></a>
  <a href="https://github.com/642827083/Daguanyuan-Bridge/releases/latest"><img alt="Release 1.2.6" src="https://img.shields.io/badge/release-v1.2.6-285dc5?style=flat-square"></a>
  <img alt="MarginNote 4.4.5 or later" src="https://img.shields.io/badge/MarginNote-4.4.5%2B-142344?style=flat-square">
  <img alt="Supported platforms: macOS and iPadOS" src="https://img.shields.io/badge/platform-macOS%20%7C%20iPadOS-1d2a4a?style=flat-square">
</p>

<p align="center"><a href="README.md">简体中文</a> · <b>English</b></p>

<h1 align="center">Daguanyuan Bridge</h1>

**Daguanyuan Bridge** is a MarginNote 4 extension for browsing the Daguanyuan math question bank and past questions from China's 408 computer science postgraduate entrance exam. Import questions into a mind map, find the matching card from a question page, or open the original question from its card.

## ✨ Features

| Feature | What it does |
| --- | --- |
| **Question browser** | Switch between Math, 408, Import, and Settings in a floating panel that you can drag and resize. The panel remembers its position. |
| **Single-question import** | Add the question as a child or sibling of the selected card. The import includes the question text, choices, images, and formulas. Math search previews also let you import the question, locate its card, or add a note. |
| **Batch import** | Import an entire category or select individual questions. Choose whether to include answers. The dedicated Import tab lets you filter by question bank scope, exam subject, category, year, and question type. |
| **Mind-map organization** | Link website categories to mind-map cards. New categories follow the website's order. Reimporting preserves existing cards and personal notes. Importing with answers can add missing answer cards. |
| **Two-way navigation** | Find a question's card in the current study set first, then search other study sets if needed. From the mind map, locate the matching question or open its original page. |
| **Mastery and image notes** | Sync mastery ratings to the source website. If a math question has an active retest plan, the rating counts as a retest submission. Save clipboard images as notes on supported question pages or math retest pages. |
| **Card maintenance** | Repair the formatting of imported cards in bulk or collapse and expand the original-question links in the current study set. |

## 🚀 Installation

1. Use **MarginNote 4.4.5 or later**. In MarginNote's extension settings, turn on **Allow uncertified extensions**.
2. Download the latest **.mnaddon** package from [GitHub Releases](https://github.com/642827083/Daguanyuan-Bridge/releases/latest). Open it with MarginNote and follow the installation prompts.
3. Open a study set and select **Daguanyuan Bridge** from the extension toolbar. Before importing math questions, sign in to the question bank on the extension's Math tab (**数学**).

## 🧭 Quick reference

The Chinese labels below match the controls in the extension.

| To do this | Use these controls |
| --- | --- |
| **Link a website category to the mind map** | Select the target card and open the category page. From the **⋯** menu in the lower-right corner, choose **绑定分类** (Link Category). |
| **Import a category or selected questions** | From the **⋯** menu, choose **导入题目** (Import Questions) or **选题导入** (Import Selected Questions). For filters across categories, use the **导入** (Import) tab. |
| **Find an imported card from the website** | On the question page, choose **定位卡片** (Locate Card). If several cards match, select the one you want. |
| **Open a question from the mind map** | Use **查看原题** (Open Original Question) on the card. You can also enable **显示定位题目** (Show Locate Question) in **设置 → 题型工具** (Settings → Category Tools), then use **定位题目** (Locate Question). |
| **Watch video explanations inside MarginNote** | Install MN Browser and enable the integration under **设置 → 题目工具** (Settings → Question Tools). By default, the system handles Bilibili links. |
| **Open the website's AI tutor from Focus Switch** | Choose **问 AI** (Ask AI) in a version of Focus Switch that supports this action. The extension checks the question's identity and opens its tutor. You submit the prompt yourself. |

## 🔒 Data and privacy

- The extension uses the active website session to access question banks. Settings and category links are stored on your device.
- Updating a mastery rating changes the learning status on the corresponding website account. Adding an image note uploads the clipboard image to the corresponding question's notes.
- Diagnostic logs stay on your device. To share a log when reporting a problem, copy or export it from **设置 → 关于插件 → 诊断日志** (Settings → About → Diagnostic Logs).

## ⚠️ Limitations

- Changing the scope, exam subject, category, or year in the Import tab may send requests to the website. Import in batches as needed and follow any sign-in, access, verification, or rate-limit prompts. Website changes can affect imports, navigation, and mastery syncing.
- Category duplicate checks and some card tools require MN Utils. Collapsing comments requires support from MarginNote. The video integration requires MN Browser.
- Batch imports, formatting repairs, and bulk changes to collapsed links modify the current study set. You can back it up first. If an import fails partway through, completed cards remain in the study set. Review the failure details before retrying.

## 🛠 Development

```bash
npm ci
npm test
npm run build
npm run build:release
```

`npm run build` creates `Daguanyuan Bridge Test.mnaddon` in the repository root. The release build creates `Daguanyuan Bridge-v<version>.mnaddon` and stops if a package with that name already exists. Release versions must match in `package.json`, `package-lock.json`, and `src/mnaddon.json`.

## 💬 Help and feedback

Usage notes and feedback are available in the [MarginNote Chinese community thread](https://bbs.marginnote.com.cn/t/topic/68358). The extension's **设置 → 关于插件** (Settings → About) also links to the guide, video tutorial, and diagnostic logs.

## 🙏 Acknowledgments

- [mn-docs](https://mn-docs.museday.top), the community-maintained MarginNote extension API documentation.
- The MarginNote team and the [MarginNote Chinese community](https://bbs.marginnote.com.cn).

## 📄 License

You may use, modify, and distribute the project's original code and documentation for noncommercial purposes. Keep the copyright notice and full license text when redistributing. Commercial use requires prior written permission from the copyright holder. [Noncommercial License](LICENSE)

Third-party materials are governed by their respective licenses. [Third-party notices](src/THIRD_PARTY_NOTICES.txt)
