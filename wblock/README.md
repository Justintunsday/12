# wBlock for iOS 1.3.1

A userscript edition of Fireflies Reading Assistant for Safari on iPhone and iPad with **multi-article full-auto mode**, **double-confirmation auto-submit**, and **+10 extended learning handling**. It uses wBlock's GM request and storage APIs, with a collapsible panel on Fireflies `/app/*` pages.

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
   - On each assignment page, it waits for the article and options to load, calls DeepSeek, selects all answers, submits the form (handling modal, inline non-modal, morphing, and multi-step double confirmations while ignoring **再看一遍** / cancel buttons), and automatically moves to the next unfinished assignment.
   - After submission, **自动处理延伸学习(+10分)** (enabled by default) returns to the article (**回到文章**) if needed, expands **下拉查看延伸学习**, and prioritizes the **閱讀與觀看 / 阅读与观看** button/link (falling back to other extended-learning links). Choose how redirects are handled under **延伸学习跳转**:
     - **不跳转(推荐)** (`stay`, default): intercepts navigation at the `document` bubble phase so delegated framework click handlers still run, captures `window.open` targets, sends same-origin redirect requests with `redirect: "manual"`, keeps the current tab open, and records links in **延伸学习记录** (labeled `[已确认+10]` or `[待核对]`).
     - **新标签页打开** (`newtab`): temporarily sets `target="_blank" rel="noopener"` and clicks (mobile browsers may block popups).
     - **允许直接跳转** (`navigate`): saves progress before clicking so wBlock can resume the queue when you return to Fireflies (best for single articles).
   - By default on wBlock, **打开题目页自动开始** (auto-start on opening an unanswered assignment), **完成后自动下一篇** (auto-continue to next article), and **自动处理延伸学习(+10分)** are enabled once an API key is saved.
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
