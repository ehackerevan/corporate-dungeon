# 《社畜地下城》Steam 上架目標與 8 週執行計畫（L1 × HTML5 封裝）

- **制定日期**：2026-12-22
- **適用範圍**：延續 [Current.md](Current.md) 首週試玩驗收，接軌 Steam 正式買斷上架
- **核心策略**：**L1 完售出貨型** × **既有 HTML5 程式碼直接封裝 Windows 桌面版**（不重寫 Godot 4）

---

## 1. L1 上架目標定義（終點線）

| 面向 | L1 目標指標 | 備註 |
|---|---|---|
| **發行節奏** | **8 週內完成正式上架**（以每週 ~10 小時估算，總投入 ~80 小時） | 保留 2 週審核與修正緩衝 |
| **現金預算** | **總支出 ≤ NT$12,000**（含 Steam Direct US$100 ≈ NT$3,500） | 與《開發計劃書》一致 |
| **商業回收** | 首月銷售 **150～200 份**（定價 NT$149 / US$4.99，回收現金成本） | 依實收 NT$70～110 估算 |
| **商店健康度** | 上市首月累積 **≥ 10 則有效玩家評論**（解鎖好評率顯示） | 不強追 Next Fest，但保留可選彈性 |
| **品質底線** | **零阻斷 Bug**（無閃退、壞檔、無法打卡、重複得獎），雙職務各完成 1 次乾淨 Windows 15 天通關 | 依企劃書 T01～T08 驗收 |

### 明確「不做」清單（防止 L1 失控）
- ❌ 不重寫為 Godot 4
- ❌ 不新增第 4 層、第 3 職務、新卡牌、新事件或新結局（內容已凍結於現有 3 層／2 職務／24 牌／9 事件／3 考核／6 結局）
- ❌ 不支援 macOS / Linux 首發（專注 Windows 64-bit；鍵盤友善順帶相容 Steam Deck）
- ❌ 不做連線排行榜、雲端遙測或發售後長期更新承諾

---

## 2. 技術路線定案：HTML5 桌面封裝

盤點 [CorporateDungeon_Prototype.html](CorporateDungeon_Prototype.html) 後，遊戲內部**已經預留完整的桌面橋接層 `window.dungeonDesktop`**（L1821–1855、L3256–3266）：
- `desktop.read()` → 回傳 `{ status: 'ok' | 'recovered' | 'future' | 'unreadable', data: { run, profile, settings } }`
- `desktop.commit(key, value)` → 同步原子寫入並回傳存檔狀態
- `desktop.toggle()` / `desktop.onFullscreen(cb)` → 對應 `#btn-fullscreen`（`F11`）
- `desktop.quit()` → 對應 `#btn-quit`

### 封裝選型建議：**Electron + `steamworks.js`**（L1 首選）
- **零改動接軌同步存檔 API**：`preload.js` 透過 `contextBridge` + `ipcRenderer.sendSync` 可直接實作現有同步 `window.dungeonDesktop`，不必大改遊戲核心流程。
- **Steam 整合最成熟**：`steamworks.js` 原生支援 Steam Overlay、成就、Steam Cloud 與 AppID 驗證，踩坑成本遠低於 WebView2（Tauri）。
- **安裝包大小可接受**：約 90–120 MB，在 Steam 桌面遊戲屬極輕量。

### 單一來源建置管線（避免手動雙改）
- 以現有 HTML5 + `assets/` 為唯一原始碼來源，建立輕量建置腳本產出三種目標：
  1. **Web / GitHub Pages 單檔試玩版**（現有 `CorporateDungeon_Standalone.html`）
  2. **Steam 免費 Demo（Windows `.exe`）**：鎖定 5 日首週＋行政專員，結尾引導加入願望清單
  3. **Steam 正式版（Windows `.exe`）**：開放完整 15 日＋雙職務＋6 結局＋Steam 成就／雲端存檔

---

## 3. 五道關卡（M0 → M4）與 8 週排程

> **硬規則**：先過 **M0 真人盲測** 再付 US$100；付完 US$100 立刻啟動 Steam 行政等待期（付款後 21 天、稅務審核最長 30 天、即將推出公開 14 天），開發與等待期重疊推進。

| 週次 | 關卡 | 核心工作 | 放行條件（Exit Criteria） |
|---|---|---|---|
| **W1** | **M0 真人盲測** | 用已上線的 GitHub Pages（`https://ehackerevan.github.io/corporate-dungeon/`）完成 3 人初測（收掉 `Current.md` AC5），修正最痛的 1～2 個提示/操作後再測至 10 人 | 至少 8/10 看懂第 4 手加班代價、6/10 過首週（4～6 分鐘）、4/10 想重開；未達標則先調數值／提示，**不進 M1** |
| **W2** | **M1 註冊與合規** | ① 註冊 Steamworks、繳 US$100、送交銀行與稅務資料<br>② 決定 AI 美術策略（誠實填寫預生成 AI 揭露 vs. 外包重製 Capsule）<br>③ 建立字型、音效、圖像授權清單（鎖定商用開源字型如 Noto Sans TC） | Steam Direct 付款完成（啟動 21/30 天倒數）；授權清冊無未知來源素材 |
| **W3** | **M2a 桌面殼實作** | 建立 Electron 專案殼，實作 `window.dungeonDesktop`（原子存檔 `run.json`/`profile.json`/`settings.cfg`、備份回復、未來版本保護、`F11` 全螢幕、離開遊戲），拆分 Demo / Full 建置旗標 | 通過企劃書 **T01～T08** 全部自動與手動驗收；離線 Windows `.exe` 可直接啟動與存讀檔 |
| **W4** | **M2b 商店頁與 Demo 送審** | 製作 4 組 Capsule 圖、5 張繁英截圖、30 秒預告片（焦點：第 4 張牌加班 vs. 提早打卡）；完成中英雙語商店頁與 AI 揭露問卷並送審；上傳 Steam 免費 Demo | 商店頁審核通過並公開「即將推出」（啟動 14 天公開倒數）；免費 Demo 可於 Steam 下載遊玩 |
| **W5** | **M3a Steam 整合** | 接入 `steamworks.js`：Steam Overlay、**Steam Cloud** 存檔同步、**8～10 個 Steam 成就**（6 結局＋準時下班傳說＋零加班過週五等）；檢查 `1280×720` 與 `1280×800` 125% 字級雙語版面 | 透過 Steam 啟動可正常開 Overlay、解鎖成就、跨重裝同步存檔；全程鍵盤可玩 |
| **W6** | **M3b 正式版凍結與送審** | 雙職務（行政專員／流程工程師）各跑 1 次完整 15 天實機通關；找 1 台外部乾淨 Windows 10/11 電腦測安裝→斷線通關→卸載重裝；設定定價（NT$149 / US$4.99）並送交正式版 Build 審核 | 封存 RC 版本與回退版本；零阻斷性錯誤；正式版 Build 進入 Steam 審核 |
| **W7** | **M4a 緩衝與預熱** | 處理商店頁或 Build 退件修正；在社群（PTT / 巴哈 / Reddit `r/deckbuilding` / Threads）分享免費試玩與 30 秒短片累積首批願望清單與試玩回饋 | 商店頁、定價、正式版 Build 全數核准；確認符合 21 天＋14 天等待期 |
| **W8** | **M4b 正式發行與首週維護** | 在 Steamworks 手動執行 **Release App**；確認公開頁可購可下載；D+1～D+7 每日巡檢討論區與評論，僅修閃退／壞檔／卡死等重大問題 | 達成「陌生玩家可購買、下載、離線通關並存讀檔」；追蹤首月評論 ≥ 10 則與銷售回收 |

---

## 4. L1 預算分配建議（上限 NT$12,000）

| 項目 | 預算上限 | L1 執行建議 |
|---|---:|---|
| **Steam Direct 上架費** | NT$3,500 | 必要固定支出（US$100），M0 通過後立刻付款啟動倒數 |
| **商店主視覺 Capsule** | NT$3,500 | **最高投報率支出**：建議把主要美術預算優先花在專業非 AI Capsule 圖（決定點擊率） |
| **英文母語潤稿** | NT$2,000 | 優先校對商店頁短介、預告片字幕、教學與條件牌文字 |
| **字型／音效／備用金** | NT$3,000 | 字型優先選免費商用開源（Noto Sans TC / Inter 等，省下授權費），餘額留作測試與雜支緩衝 |
| **合計** | **NT$12,000** | 嚴格記帳，未經 M0 驗證前不提前花費 |

---

## 5. L1 關鍵風險與應對預案

1. **AI 美術揭露對轉化率的影響**：
   - 誠實揭露預生成 AI 內容是 Steam 硬規定，不可規避。
   - 最小成本緩解法：商店主視覺 Capsule 優先用非 AI 設計，並在商店頁用 30 秒實機預告片直接展示「可預覽、可推算的牌組抉擇」，用玩法證明價值。
2. **Electron + Steam Overlay 相容性**：
   - W3 完成 Electron 殼後，W5 第一時間就透過 Steam 客戶端啟動測試 Overlay 與截圖快捷鍵（`F12`），必要時調整 Chromium GPU/ANGLE 參數，避免拖到 W6 送審前才發現。
3. **進度落後時的刪減順序（守住 8 週）**：
   - 先延後：額外成就與 Steam Cloud（首發只留本機原子存檔，發售後補雲端）
   - 再延後：預告片精剪（改用清楚的 30 秒無剪輯實機錄影＋字幕）
   - **絕不妥協**：存檔安全（T06–T08）、雙語正確、鍵盤可玩、AI 揭露誠實、乾淨電腦實測。

---

## 6. 本週立即行動（W1 檢查清單）

- [ ] 將 `https://ehackerevan.github.io/corporate-dungeon/` 傳給 **3 位沒玩過的人**（不口頭教學），記錄完走時間、第 1 次加班／打卡理由與卡點，回填至 [Current.md](Current.md)。
- [ ] 確認 3 人結果後修正 1 項最大卡點，再補測到 **10 人**，驗證 M0 放行條件。
- [ ] M0 一過關，即可啟動 W2（Steamworks 註冊付款）並同時建立 `desktop/`（Electron 封裝殼）。
