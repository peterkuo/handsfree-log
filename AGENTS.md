# handsfree-log 專案規則

此為獨立的 GitHub Pages Web App「免動手點交拍（HandsfreeLog）」。先讀共用庫 `../webapp-kit/AGENTS.md` 及其共用章節，再按固定順序讀本專案的 `README.md`、`docs/HANDOFF.md`、`docs/KNOWLEDGE.md`（必先完整讀完第一、二層，絕不擅改真人原話與憲法）、`docs/RIGHTS.md` 和 Git 工作區。用繁體中文（台灣）溝通。

- 只有本產品負責窗口可依授權改本產品；跨案問題回報，不代改其他 App。
- 本專案屬於記錄／財務倉儲點交類別（相機類 Web App 30 人腦暴定案 A 級），核心原則為：**100% 本機零上傳、影像僅存記憶體不進系統相簿、放棄猜測型 OCR、靠像素動態能量＋Laplacian 清晰度狀態機實現確定性免動手自動抓拍**。
- `Beta` 期以 `v001 · Beta` 呈現，`version.js` 保持嚴格格式 `const RELEASE = 'v001';`（供 SW、驗收、發布與歷史封存程式解析）。
- 交付內容修改後執行 `node tools/prepare-preview.mjs` 編下一版並重建 `offline.html`，跑 `node --test tools/verify.mjs` 與瀏覽器煙霧測試。獲授權後才執行 `git` 提交與 `gh` 發布。
- 所有 bundled JS 禁止寫入 `</script`、字面 `href=`/`src=`、`fetch(` 或 `localStorage.clear()` 等，並維持僅直接呼叫 `localStorage.getItem/setItem/removeItem` 以相容 `tools/history.mjs` 隔離檢查。

## 本專案特有例外／說明

- **R042 離線檔清單連結**：`offline.html` 保留問號頁底部的單一原生外連 `https://peterkuo.github.io/webApps/`（`target="_blank" rel="noopener noreferrer"`），僅在使用者主動點擊時連線；`tools/verify.mjs` 與 `tools/history.mjs` 嚴格僅放行該單一連結，其餘任何外部 `href`/`src`/`fetch` 皆會失敗攔截。
- **Beta 語系覆蓋**：依 `publishing.md` Beta 規範，18 語系核心殼層（更新／離線／歷史／授權／`tools/directory-names.json` 公開名稱）全齊；工具內文於 Beta 期完整提供 `en`、`zh-TW`、`zh-CN`，其餘 15 語系乾淨 fallback 至英文，待轉正時補齊。
- **無相機互動模擬桌面**：預設首屏直接啟動「模擬桌面（點鈔樣張／單據憑證／包裹標籤）」，避免首屏彈相機權限視窗干擾並確保桌機／無頭瀏覽器 100% 可測；點擊「開啟鏡頭」切換至 WebRTC 後鏡頭俯拍串流。
