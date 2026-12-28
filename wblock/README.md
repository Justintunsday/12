# wBlock for iOS 1.2

A userscript edition of Fireflies Reading Assistant for Safari on iPhone and iPad with **multi-article full-auto mode**. It uses wBlock's GM request and storage APIs, with a collapsible panel on Fireflies `/app/*` pages.

The same source also builds the [Android Chrome/Edge bookmarklet](../android/README.md). The normal userscript continues to use wBlock's request and storage APIs; the Android build uses native browser requests and page-memory storage.

## Installation

1. Install or update [wBlock](https://apps.apple.com/hk/app/wblock/id6746388723) and follow its Safari extension setup.
2. In wBlock, open **Userscripts** and add a userscript using this URL:

   https://raw.githubusercontent.com/Justintunsday/pianpianliuying/main/wblock/fireflies.user.js

3. Enable the script, apply changes if prompted, and allow **wBlock Scripts** to run on `fireflies.chiculture.org.hk` in Safari.
4. Open Safari, complete the website's verification and sign in manually, then open the Fireflies assignment list or an assignment page. Reload it after installing the script.
5. Tap the floating **答题助手** (Answer assistant) button. Enter your own DeepSeek API key in **DeepSeek 设置** (Settings) and save it.
6. Tap **开始全自动** (Start full-auto) on the assignment list or any assignment page:
   - On a list page, it discovers unfinished assignments and navigates through them one by one.
   - On each assignment page, it waits for the article and options to load, calls DeepSeek, selects all answers, submits the form (handling confirmation dialogs if shown), and automatically moves to the next unfinished assignment.
   - By default on wBlock, **打开未完成题目页时自动开始** (auto-start on opening an unanswered assignment) and **完成后自动继续下一篇** (auto-continue to next article) are enabled once an API key is saved.
   - If any question's model confidence is below 80%, full-auto **skips submission and pauses** with **答案分析** expanded so you can review manually or tap **跳过本篇继续** (Skip & continue).
   - Tap **停止全自动** at any time to abort immediately.
7. Manual controls (**读取题目**, **分析答案**, **一键勾选**) remain available if you prefer step-by-step review without auto-submission.

If URL installation is unavailable, import `fireflies.user.js` as a userscript file or paste its complete contents into wBlock's userscript editor. Do not add it as a filter list.

## Privacy and behavior

No API key is bundled. Settings and generated answers are stored through wBlock's per-script storage APIs. wBlock's own sync or backup settings may affect where that storage is retained. The **清除密钥** (Clear key) button removes this script's saved settings.

API requests go only to `api.deepseek.com`, declared in the script's `@connect` metadata. Only the article title, text, questions and options are sent; website cookies and login credentials are not extracted. The script does not solve or bypass website security verification and pauses immediately if a verification or login screen appears. In full-auto mode, answers with >= 80% confidence are automatically selected and submitted; any assignment with a < 80% confidence answer skips submission and pauses for manual review.

Confidence scores are model estimates, not accuracy guarantees. Low-confidence answers require manual review before selection. If the page changes during analysis, reread the assignment before selecting answers.

The metadata header is required by userscript managers. There are no embedded credentials.

## Verification

```powershell
node --check wblock/fireflies.user.js
node wblock/check.cjs
node chrome-extension/check-fill.cjs --wblock
```

These are offline checks of metadata, API transport behavior, response validation and asynchronous form updates. Installation, API behavior and answer selection have not been verified on an actual iOS device.

Reference: [wBlock source and userscript network documentation](https://github.com/0xCUB3/wBlock).
