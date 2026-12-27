# handsfree-log 專案交接

## 目標與使用情境
- **產品名稱**：免動手點交拍（HandsfreeLog）
- **定位（A 級｜記錄／財務倉儲點交）**：專治雙手正在點鈔、翻單據、蓋章而沒有第三隻手按快門。手機架好俯拍桌面，靠偵測「手伸入換紙 → 抽離靜止 0.4 秒 → Laplacian 清晰度達標」自動發出漸高叮聲並編號抓拍，收工一鍵匯出時間戳聯絡表長圖 PNG 與原圖 ZIP（含 UTF-8 BOM `manifest.csv`）。
- **版本狀態**：`v003 · Beta`（`version.js` 為 `v003`，頁首低調顯示 `v003 · Beta by TaiOne`；已封存 `history/v002.html`）。
- **裝置優先**：行動裝置俯拍實戰優先，同時支援桌機無鏡頭完整模擬體驗與滑鼠鍵盤操作。

## 施工前查核與適用條件
- **查核日期**：2026-12-25（台灣時間）
- **依據**：`../webapp-kit/`（`AGENTS.md`、`START.md`、`design.md`、`languages.md`、`legal.md`、`publishing.md`）與 `PM_相機WebApp發想_行政溝通協調記錄待辦_30人腦暴定案.md`。
- **授權來源**：使用者批次啟動指令明確授權建立 `handsfree-log`、完成實作、低 Token 自動化驗收、打包 `offline.html`、`git` 提交、`gh` 建立公開儲存庫並啟用 Pages、同步登記本機與公開 `webApps` 清單並完成收尾。
- **適用項目**：
  - 純靜態 100% 本機處理零上傳、影像僅存記憶體不寫系統相簿。
  - R020 無聲音訊禁令：僅在狀態轉換時播放短暫瞬態音（45–150ms），防休眠僅用螢幕 `navigator.wakeLock`（偵測期間啟用、暫停／切背景釋放）。
  - R034 分段與粗體重點、R042 純文字 `by TaiOne` 與底部 `webApps` 連結（瀏覽器與離線單檔皆保留）。
  - R053 分享配置：成果匯出／分享聯絡表位於主頁匯出列；工具連結分享置於「？」頂端。
  - 頂部安全區留白（`viewport-fit=cover` + `--top-gap`）與語言選單防截字（`min-width: max(7.4rem, 112px)`）。
  - Beta 標記：18 語系殼層與 `directory-names.json` 全齊；工具內文完整提供 `en`、`zh-TW`、`zh-CN`，其餘 15 語系乾淨 fallback 至英文。
  - 不適用：Siri 捷徑、多份安裝隔離（本工具無持久業務資料庫，影像隨場次匯出）。

## 檔案分工、資料保存、版本與快取機制
- `index.html` / `style.css`：響應式雙欄（桌機）／單欄（手機）版面、Design Tokens、`prefers-reduced-motion`、無頭燈零抖動遙測列。
- `engine.js`：純 JS 160×120 灰階動態能量 MAD、3×3 Laplacian 清晰度方差、16×12 去重指紋、確定性狀態機（`idle` → `armed` → `hand` → `settling` → `cooldown`）、Web Audio 漸高盲操音效。
- `demo-scene.js`：俯拍木桌切割墊模擬器（點鈔樣張／單據憑證／包裹標籤），含真實手部滑動動畫、模糊失焦模擬與指標拖曳揮手。
- `zip.js`：純 JS 零依賴 CRC-32 `STORE` ZIP 打包器與 UTF-8 BOM CSV 生成器。
- `export.js`：1200px 寬時間戳聯絡表長圖 PNG 渲染器、ZIP 封裝（原圖 JPEG + `contact-sheet.png` + `manifest.csv`）與原生分享／下載。
- `app.js`：介面整合、WebRTC 後鏡頭控制（HTTPS／權限退回模擬桌面）、Wake Lock、兩段式清空確認＋復原、Lightbox 放大預覽與備註編輯、全域錯誤橫幅。
- `locales.js`：18 語系基底字典（`en`/`zh-TW`/`zh-CN` 全譯，其餘語系乾淨 fallback 英文）。
- `site.js` / `download.js` / `versions.js` / `sw.js`：瀏覽器自動查版與安裝版手動更新快取隔離、GoatCounter 固定路徑 `/handsfree-log/`、`Ctrl+S`／`⌘S` 離線單檔、歷史版本按需讀取。
- 資料保存：抓拍影像僅留記憶體（離開前 `beforeunload` 提醒）；`localStorage` 僅存 `handsfree-log.language` 與 `handsfree-log.prefs`（含 `schemaVersion: 1`、`try/catch` 包裝）。

## 單檔離線版產生與驗收、授權和素材來源
- 以 `node tools/offline.mjs`（或 `node tools/prepare-preview.mjs`）產出 `offline.html`，內嵌完整 CSS、JS 與 MIT 全文。
- 所有圖示由 `tools/icons.mjs` 程式繪製，無任何外部圖檔、字型或 CDN。詳見 `docs/RIGHTS.md`。

## 本機預覽、測試、建置及發布指令
```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

## GitHub 儲存庫、分支、Pages 來源、正式網址
- 預計儲存庫：`https://github.com/peterkuo/handsfree-log`（公開，`main` 根目錄部署 Pages）
- 預計正式網址：`https://peterkuo.github.io/handsfree-log/`
- **目前狀態（2026-12-25 15:09 +08:00）**：本機 Git（`main` 分支）與 `catalog.local`（`免動手點交拍`）已完成；因 11 個新專案同時啟動建庫，觸發 GitHub 帳號層級 secondary rate limit（`HTTP 403`，`request ID: 2F2A:5AB6E:42A447:6ABC03:6B2E16A2`），`gh repo create` / `POST /user/repos` 暫時被擋。已停止連續重試以免延長冷卻。
- **待冷卻後一鍵補完發布與清單登記**：
  ```powershell
  Set-Location "C:\projects\webApp\handsfree-log"
  gh repo create peterkuo/handsfree-log --public --description "100% local overhead hands-free capture camera: detects hand in, paper settled (0.4s), and Laplacian sharpness, then exports timestamped contact sheet PNG and original ZIP archives." --homepage "https://peterkuo.github.io/handsfree-log/" --source . --remote origin --push
  '{"source":{"branch":"main","path":"/"}}' | gh api --method POST repos/peterkuo/handsfree-log/pages --input -
  ```
  確認 Pages 上線後，在 `webapp-kit` 取得 `webApps` 鎖（或透過 `directory-queue.mjs`）執行 `git pull --rebase`、補登 `handsfree-log`（`v001`、`data-beta`、18 語系名稱見 `tools/directory-names.json`）、重建 `webApps/offline.html` 並推送與刷新 Local 清單。

## 共用測試清單
- Local 清單：`webapp-kit/catalog.local` 已登記 `"handsfree-log": "免動手點交拍"`；因 4417 服務當下未啟動，啟動後執行 `node tools/catalog.mjs --refresh` 即可顯示。
- GitHub 公開 `webApps` 清單：待上述儲存庫建立並啟用 Pages 後補登。

## 已測項目與結果、實機待測項目
- **靜態與單元驗收**（`node --test tools/verify.mjs`）：**18/18 PASS**（無重複 ID、全 JS 語法、18 語系殼層＋`en/zh-TW/zh-CN` 完整文案、18 語系公開目錄名稱合法、`offline.html` 一致且含完整 MIT 與 R042 清單外連、`sw.js` 本機快取隔離、GoatCounter 路徑隔離、歷史版本儲存隔離、`preview.mjs` 放行清單、零孤兒互動控件、R020 無無聲音訊、狀態機 `HandIn→Settling→BlurSkip→Capture→DupSkip`、Laplacian 清晰度分離、CRC-32 PKZIP＋UTF-8 BOM CSV）。
- **無頭 Edge 端對端煙霧測試（CDP）**：**PASS（0 `console.error` / 0 `pageerror` / 0 HTTP ≥ 400 / 0 水平溢位）**
  - 桌機 `1280×800`：語言選單寬 `161px`、首屏完整容納預覽／遙測／主操作／模擬列／縮圖與匯出列；真實像素偵測連拍 `#01 → #02 → #03`（`sharp=110–112`）、`demoBlur` 經高速 28×18 離屏降採樣失焦確實觸發 `模糊已攔截`（`minSharp=6`）；燈箱預覽備註、刪除＋復原、兩段式清空＋復原、語系重整保留皆通過。
  - 匯出驗證：聯絡表長圖 PNG（`198,107 bytes`）與純 JS ZIP（`295,451 bytes`，魔術位元組 `50 4B 03 04`）實測產生成功。
  - 手機 `390×844`：無水平溢位、主操作與模擬鈕高度皆 ≥ 44px、頂部安全區清晰。
  - 離線單檔 `file://` `offline.html`：獨立開啟並成功執行真實抓拍 `#01`。
- **實機待測**：iPhone Safari（直橫向頂端清晰度、後鏡頭俯拍對焦、靜音開關影響音提示、主畫面安裝與手動更新、原生分享 PNG 到 LINE）、Android Chrome（安裝、後鏡頭權限與 Wake Lock）。

## 已知限制與下一步
- Beta 期僅 `en` / `zh-TW` / `zh-CN` 具完整工具文案，轉正時補齊其餘 15 語系完整翻譯。
- 光線劇烈變化或強烈陰影可能短暫觸發 `HandIn`，可於「？」內調整動態靈敏度與清晰度門檻；未來可評估加入區域框選 ROI 與連拍後一鍵轉 PDF。

## 補推與公開上架紀錄（2026-12-26）
- **GitHub 儲存庫**：[peterkuo/handsfree-log](https://github.com/peterkuo/handsfree-log)（public，`main`）
- **正式網址 / Pages**：[https://peterkuo.github.io/handsfree-log/](https://peterkuo.github.io/handsfree-log/)（`main` / `/` 已啟用）
- **交付版本**：`v001`（程式提交 `4c67959eab093f0770fcc0e4e79d167996439e82`，純交接紀錄不升版）
- **公開目錄佇列**：已投遞進 `webapp-kit` `directory-queue`，待全批補推完成後合批同步至 `webApps`。

## v002 產品審查修繕紀錄（2026-12-26）
- **依據**：`docs/REVIEW.md`（原評分 77）Top 3 與關鍵 Bug，同步落實 R098／R099／R100 基準。
- **核心變更**：
  1. **解除 `960×600` 裁切改原比例＋高解析離屏擷取**：`camera` 模式向後鏡頭請求理想 `1920×1080`，依 `videoWidth / videoHeight` 動態調整取景框與預覽畫布比例（直拍不腰斬、`object-fit: contain`）；按快門改用獨立離屏畫布以鏡頭原生解析度（最長邊上限 2048px、JPEG 0.92）擷取原圖，縮圖亦改 `object-fit: contain`。
  2. **主頁 80/20 減法與單一焦點**：將 `.telemetry` 三欄工程儀表移入「？」說明與設定視窗上方作為即時感測校準區；主畫面改以取景框四角對焦色標（`data-focus` 綠／紅）＋底部 4px 穩定進度條承接狀態；刪除 `.demo-hint` 並壓縮 `#demoBar` 為緊湊單列；將 `#exportSheet` 改為穩重墨色，讓 `#toggleRun` 成為全頁唯一墨綠主色焦點。
  3. **狀態機防呆、就地確認與局部更新**：`engine.js` 持續模糊第 2 次進入 `blurHold` 狀態並顯示持續提示（不再在 `hand ↔ settling` 無限靜默空轉），對焦清晰或手部移動即自動恢復；`#clearBtn` 首擊原地變身紅框「確定清空？」（3.5s 自動復原）；`#previewNote` 輸入改局部更新單張 `.shot-note` 節點不再整欄 `replaceChildren()`；`export.js` 移除無備註時硬塞的 `'camera'`/`'demo'` 字樣並改用 `ctx.measureText` 精準截斷中文字；桌機不支援原生檔案分享時改提供「複製長圖」一鍵寫入剪貼簿；`#toast` 升級 `popover="manual"`（R098）；按鈕熱區對齊 ≥ 44px（R100）。
  4. **多語與離線重建**：同步補齊 `en` / `zh-TW` / `zh-CN` 新增鍵值，版號升至 `v002` 並以 `node tools/offline.mjs` 重建 `offline.html`。
- **驗收結果**：
  - `node --test tools/verify.mjs`：**19/19 PASS**（含新增持續模糊 `blurHold` 狀態機恢復測試）
  - `stability-lint.mjs handsfree-log`：**PASS（0 error, 0 warn）**
  - `stability-smoke.mjs handsfree-log`：**PASS（5/5 gates）**

## Wave 3 底線修繕紀錄（v003，2026-12-27）
- 補齊全域 `[hidden] { display: none !important; }`（R105）。
- 於 `locales.js` 明確宣告 `const APP_LANGS = ['en', 'zh-TW', 'zh-CN'];`（符合既有 Beta 期 3 完整應用語系＋15 完整外殼語系策略，`stability-lint` 由 1,291 error 歸零至 0 error）。
- 封存 `v002`（`6c68149`）至 `history/v002.html`，重建 `offline.html`；`verify.mjs` 19/19 PASS、`stability-lint` 0 error、`stability-smoke` 8/8 gates PASS。
