# Corporate Dungeon Desktop Wrapper (Electron)

Windows 64-bit 桌面版封裝殼，直接對接 [CorporateDungeon_Prototype.html](../CorporateDungeon_Prototype.html) 既有的 `window.dungeonDesktop` 介面，無需重寫遊戲引擎即可產出 Steam 正式版與免費首週試玩版（Demo）。

## 內建功能

- **原子存檔與回復（`save-store.js`）**：寫入暫存檔並 `fsync` 驗證後才替換主檔，保留 `.bak` 備份；支援舊版 `v0 → v1` 遷移、主檔損毀自動復原（`recovered`）、未來版本拒寫保護（`future`），以及結束一局時單次原子更新 `profile` 並清除 `run`。
- **Demo / Full 雙模式封裝**：以 `CorporateDungeon_Prototype.html` + `assets/` 為單一原始碼來源，打包時可切換 `full`（15 天完整版）或 `demo`（鎖定 5 天首週試玩＋行政專員）。
- **視窗與快捷鍵**：預設 `1280×720` 深色視窗、支援 `F11` 全螢幕同步與單實例鎖定。
- **Steamworks 預留接點（`steam-bridge.js`）**：W5 安裝 `steamworks.js` 後即可自動同步 6 個結局成就與 Steam Overlay，未安裝時靜默略過不影響離線開發。

## 執行 `T01–T08` 自動驗收（免安裝套件）

需要 Node.js 22+：

```bash
cd desktop
npm test
```

## 本機試跑與 Windows 打包

```bash
cd desktop
npm install

# 以正式版（15 天）啟動
npm start

# 以首週試玩版（5 天）啟動
npm run start:demo

# 打包 Windows x64 正式版（輸出於 desktop/dist/）
npm run build:win

# 打包 Windows x64 免費 Demo（輸出於 desktop/dist/）
npm run build:win:demo
```

> 打包產出的 `dist/win-unpacked/` 資料夾即可直接上傳至 SteamPipe（Steamworks SDK ContentBuilder）。
