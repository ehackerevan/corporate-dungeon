'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, ipcMain } = require('electron');
const { SaveStore } = require('./save-store');
const { createSteamBridge } = require('./steam-bridge');

function resolveBuildMode() {
  if (process.argv.includes('--demo') || process.env.CD_BUILD_MODE === 'demo') {
    return 'demo';
  }
  if (process.argv.includes('--full') || process.env.CD_BUILD_MODE === 'full') {
    return 'full';
  }
  const configPath = path.join(__dirname, 'app', 'build-config.json');
  if (fs.existsSync(configPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (cfg.mode === 'demo' || cfg.mode === 'full') return cfg.mode;
    } catch {
      // Fallback to full
    }
  }
  return 'full';
}

function resolveEntryHtml() {
  const packagedEntry = path.join(__dirname, 'app', 'CorporateDungeon_Prototype.html');
  if (fs.existsSync(packagedEntry)) return packagedEntry;
  return path.resolve(__dirname, '..', 'CorporateDungeon_Prototype.html');
}

const buildMode = resolveBuildMode();
let mainWindow = null;
let saveStore = null;
let steamBridge = null;

// Single-instance guard so players don't corrupt saves across two windows
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function applyBuildModeScript(mode) {
  if (mode === 'demo') {
    return `
      (function () {
        const modeEl = document.getElementById('select-mode');
        if (modeEl) {
          modeEl.value = 'demo';
          Array.from(modeEl.options).forEach(opt => {
            if (opt.value !== 'demo') opt.disabled = true;
          });
          modeEl.disabled = true;
          modeEl.dispatchEvent(new Event('change'));
        }
        document.querySelectorAll('.role-card').forEach(btn => {
          if (btn.dataset.role !== 'admin') {
            btn.disabled = true;
            btn.title = 'Full version only / 完整版開放';
          }
        });
      })();
    `;
  }
  return `
    (function () {
      const modeEl = document.getElementById('select-mode');
      if (modeEl && modeEl.value !== 'full') {
        modeEl.value = 'full';
        modeEl.dispatchEvent(new Event('change'));
      }
    })();
  `;
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#111318',
    autoHideMenuBar: true,
    show: false,
    title: buildMode === 'demo' ? 'Corporate Dungeon Demo' : 'Corporate Dungeon',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  // Block external navigation or popups
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
  });

  // Sync F11 fullscreen toggle with the game UI button
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
  });

  const emitFullscreen = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('desktop:fullscreen-changed', mainWindow.isFullScreen());
    }
  };
  mainWindow.on('enter-full-screen', emitFullscreen);
  mainWindow.on('leave-full-screen', emitFullscreen);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.webContents.on('did-finish-load', () => {
    mainWindow.webContents.executeJavaScript(applyBuildModeScript(buildMode)).catch(() => {});
  });

  mainWindow.loadFile(resolveEntryHtml());
}

app.whenReady().then(() => {
  const saveDir = path.join(app.getPath('userData'), buildMode === 'demo' ? 'saves-demo' : 'saves');
  saveStore = new SaveStore(saveDir);
  steamBridge = createSteamBridge();

  ipcMain.on('desktop:read', (event) => {
    event.returnValue = saveStore.read();
  });

  ipcMain.on('desktop:commit', (event, payload) => {
    const status = saveStore.commit(payload?.key, payload?.value);
    if (status === 'ok' && payload?.key === 'profile' && steamBridge) {
      steamBridge.syncProfileAchievements(payload.value);
    }
    event.returnValue = status;
  });

  ipcMain.on('desktop:get-fullscreen', (event) => {
    event.returnValue = Boolean(mainWindow && mainWindow.isFullScreen());
  });

  ipcMain.on('desktop:toggle-fullscreen', () => {
    if (mainWindow) mainWindow.setFullScreen(!mainWindow.isFullScreen());
  });

  ipcMain.on('desktop:quit', () => {
    app.quit();
  });

  ipcMain.on('desktop:build-mode', (event) => {
    event.returnValue = buildMode;
  });

  createMainWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});
