const { app, BrowserWindow, Tray, Menu, nativeImage, session, desktopCapturer, shell, ipcMain, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');

const BUNKER_URL = 'https://bunker.cloud.run';
const ALLOWED_IN_APP_HOSTS = new Set([
  'bunker.cloud.run',
  'kadro-451484541681.us-east1.run.app',
  'tkwqpgoiiypbayfeyite.supabase.co',
  'accounts.google.com',
  'accounts.youtube.com',
  'myaccount.google.com',
]);

let mainWindow = null;
let overlayWindow = null;
let lastOverlayState = null;
let overlayPinnedMain = false;
let tray = null;
let isQuitting = false;

// Single instance lock — double clicking Bunker.exe focuses the existing window
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

// Keep background audio & WebRTC timers running smoothly when minimized to tray
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-features', 'WebRTCPipeWireCapturer');
}

function isAllowedInApp(urlStr) {
  try {
    const u = new URL(urlStr);
    if (ALLOWED_IN_APP_HOSTS.has(u.hostname)) return true;
    if (u.hostname.endsWith('.google.com') && u.pathname.includes('oauth')) return true;
    return false;
  } catch {
    return false;
  }
}

function setupMediaPermissions() {
  const ses = session.defaultSession;

  // Allow microphone, camera, notifications, clipboard & fullscreen for Bunker
  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    const allowed = new Set([
      'media',
      'mediaKeySystem',
      'audioCapture',
      'videoCapture',
      'display-capture',
      'notifications',
      'fullscreen',
      'clipboard-read',
      'clipboard-sanitized-write',
    ]);
    callback(allowed.has(permission));
  });

  // Enable native getDisplayMedia() screen sharing with Windows system loopback audio
  ses.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
        const primaryScreen = sources.find((s) => s.id.startsWith('screen:')) || sources[0];
        if (!primaryScreen) {
          callback({});
          return;
        }
        callback({ video: primaryScreen, audio: 'loopback' });
      } catch {
        callback({});
      }
    },
    { useSystemPicker: true }
  );
}

function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  const trayImg = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
  tray = new Tray(trayImg);
  tray.setToolTip('Bunker v1.1 — Sesli Sohbet & Oyun');

  const menu = Menu.buildFromTemplate([
    {
      label: "Bunker v1.1'i Göster",
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: 'Yenile',
      click: () => {
        mainWindow?.webContents?.reload();
      },
    },
    { type: 'separator' },
    {
      label: 'Tamamen Çık',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) {
      mainWindow.focus();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function createWindow() {
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  mainWindow = new BrowserWindow({
    title: 'Bunker v1.1',
    width: 1380,
    height: 860,
    minWidth: 940,
    minHeight: 600,
    backgroundColor: '#0d0f12',
    icon: iconPath,
    autoHideMenuBar: true,
    roundedCorners: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0d0f12',
      symbolColor: '#d8dee9',
      height: 32,
    },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      backgroundThrottling: false,
    },
  });

  // Tag User-Agent so Bunker web UI knows it is running inside Bunker Desktop
  const baseUa = mainWindow.webContents.getUserAgent();
  mainWindow.webContents.setUserAgent(`${baseUa} BunkerDesktop/1.1.0`);

  mainWindow.once('ready-to-show', () => {
    if (!process.argv.includes('--minimized')) {
      mainWindow.show();
    }
  });

  // Close button minimizes to System Tray (just like Discord) so voice stays connected
  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      overlayPinnedMain = false;
      mainWindow.setAlwaysOnTop(false);
      mainWindow.hide();
    }
  });

  mainWindow.on('blur', () => {
    if (overlayPinnedMain && mainWindow && !mainWindow.isDestroyed()) {
      overlayPinnedMain = false;
      mainWindow.setAlwaysOnTop(false);
    }
  });

  // Open external links in default browser; keep Google OAuth inside Electron
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedInApp(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          autoHideMenuBar: true,
          backgroundColor: '#0d0f12',
          icon: iconPath,
        },
      };
    }
    shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });

  mainWindow.loadURL(BUNKER_URL);
}

ipcMain.on('bunker:titlebar-colors', (_event, payload) => {
  if (!mainWindow || mainWindow.isDestroyed() || !payload) return;
  const color = typeof payload.color === 'string' && /^#[0-9a-f]{6}$/i.test(payload.color) ? payload.color : '#0d0f12';
  const symbolColor =
    typeof payload.symbolColor === 'string' && /^#[0-9a-f]{6}$/i.test(payload.symbolColor)
      ? payload.symbolColor
      : '#d8dee9';
  try {
    mainWindow.setBackgroundColor(color);
    if (typeof mainWindow.setTitleBarOverlay === 'function') {
      mainWindow.setTitleBarOverlay({ color, symbolColor, height: 32 });
    }
  } catch {}
});

app.on('web-contents-created', (_event, contents) => {
  if (contents.getType() !== 'webview') return;
  // Strip Electron/BunkerDesktop tokens so Google/YouTube Sign-In works cleanly inside webview
  const cleanUa = contents
    .getUserAgent()
    .replace(/\s*Electron\/[^\s]+/gi, '')
    .replace(/\s*BunkerDesktop\/[^\s]+/gi, '');
  contents.setUserAgent(cleanUa);

  contents.setWindowOpenHandler(({ url }) => {
    try {
      const u = new URL(url);
      if (
        u.hostname === 'accounts.google.com' ||
        u.hostname === 'accounts.youtube.com' ||
        u.hostname === 'www.youtube.com' ||
        u.hostname === 'youtube.com' ||
        u.hostname.endsWith('.google.com')
      ) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            autoHideMenuBar: true,
            backgroundColor: '#0d0f12',
            webPreferences: {
              partition: 'persist:youtube',
              contextIsolation: true,
              nodeIntegration: false,
            },
          },
        };
      }
    } catch {}
    shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  setupMediaPermissions();
  createTray();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else {
      mainWindow?.show();
    }
  });
});

const registeredVoiceShortcuts = new Set();

function toElectronAccelerator(shortcutStr) {
  if (!shortcutStr || typeof shortcutStr !== 'string') return null;
  const parts = shortcutStr
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  const mods = [];
  let hasCtrlOrAlt = false;
  let rawKey = parts[parts.length - 1];

  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i].toLowerCase();
    if (p === 'ctrl' || p === 'control') {
      mods.push('CommandOrControl');
      hasCtrlOrAlt = true;
    } else if (p === 'alt') {
      mods.push('Alt');
      hasCtrlOrAlt = true;
    } else if (p === 'shift') {
      mods.push('Shift');
    }
  }

  const keyMap = {
    Space: 'Space',
    Tab: 'Tab',
    Enter: 'Return',
    Backspace: 'Backspace',
    Delete: 'Delete',
    Insert: 'Insert',
    Home: 'Home',
    End: 'End',
    PageUp: 'PageUp',
    PageDown: 'PageDown',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backquote: '`',
    NumpadDecimal: 'numdec',
    NumpadAdd: 'numadd',
    NumpadSubtract: 'numsub',
    NumpadMultiply: 'nummult',
    NumpadDivide: 'numdiv',
  };

  let accelKey = keyMap[rawKey] || rawKey;
  if (/^Numpad[0-9]$/.test(rawKey)) {
    accelKey = `num${rawKey.slice(6)}`;
  }

  const isSafeStandalone =
    /^F([1-9]|1[0-9]|2[0-4])$/.test(accelKey) ||
    /^num([0-9]|dec|add|sub|mult|div)$/.test(accelKey) ||
    accelKey === 'Insert' ||
    accelKey === 'Pause' ||
    accelKey === 'ScrollLock' ||
    accelKey.startsWith('Media');

  // Never hijack bare typing keys globally across other apps/games without Ctrl/Alt
  if (!hasCtrlOrAlt && !isSafeStandalone) return null;

  return [...mods, accelKey].join('+');
}

function ensureOverlayWindow() {
  if (overlayWindow && !overlayWindow.isDestroyed()) return overlayWindow;

  overlayWindow = new BrowserWindow({
    x: 16,
    y: 16,
    width: 270,
    height: 440,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    closable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, 'overlay-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  try {
    overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch {}

  overlayWindow.loadFile(path.join(__dirname, 'overlay.html'));
  overlayWindow.webContents.once('did-finish-load', () => {
    if (lastOverlayState && overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.webContents.send('bunker:overlay-render', lastOverlayState);
    }
  });
  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });

  return overlayWindow;
}

function toggleInGameOverlayWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible() && mainWindow.isFocused()) {
    overlayPinnedMain = false;
    mainWindow.setAlwaysOnTop(false);
    mainWindow.hide();
    return;
  }
  overlayPinnedMain = true;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.show();
  mainWindow.focus();
}

function registerVoiceGlobalShortcuts(payload) {
  for (const acc of registeredVoiceShortcuts) {
    try {
      globalShortcut.unregister(acc);
    } catch {}
  }
  registeredVoiceShortcuts.clear();

  if (!payload || typeof payload !== 'object') return;
  const entries = [
    ['mute', payload.mute],
    ['deafen', payload.deafen],
    ['overlay', payload.overlay],
  ];

  for (const [action, shortcutStr] of entries) {
    const accel = toElectronAccelerator(shortcutStr);
    if (!accel || registeredVoiceShortcuts.has(accel)) continue;
    try {
      const ok = globalShortcut.register(accel, () => {
        if (action === 'overlay') {
          toggleInGameOverlayWindow();
          return;
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('bunker:voice-shortcut-fired', action);
        }
      });
      if (ok) registeredVoiceShortcuts.add(accel);
    } catch {}
  }
}

ipcMain.on('bunker:voice-shortcuts', (_event, payload) => {
  registerVoiceGlobalShortcuts(payload);
});

ipcMain.on('bunker:voice-overlay-state', (_event, payload) => {
  if (!payload || typeof payload !== 'object') return;
  const participants = Array.isArray(payload.participants) ? payload.participants : [];
  const onlySpeaking = Boolean(payload.onlySpeaking);
  const visibleItems = onlySpeaking ? participants.filter((p) => p && p.speaking) : participants;
  const shouldShow = Boolean(payload.visible) && visibleItems.length > 0;

  lastOverlayState = {
    visible: shouldShow,
    onlySpeaking,
    channelName: typeof payload.channelName === 'string' ? payload.channelName : '',
    participants,
  };

  if (!shouldShow) {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.webContents.send('bunker:overlay-render', lastOverlayState);
      if (overlayWindow.isVisible()) overlayWindow.hide();
    }
    return;
  }

  const win = ensureOverlayWindow();
  if (!win.isDestroyed()) {
    if (!win.webContents.isLoading()) {
      win.webContents.send('bunker:overlay-render', lastOverlayState);
    }
    win.setAlwaysOnTop(true, 'screen-saver');
    if (!win.isVisible()) {
      win.showInactive();
    }
  }
});

function getAutoStartConfigPath() {
  return path.join(app.getPath('userData'), 'autostart.json');
}

function getPersistentExecutablePath() {
  // For Windows portable .exe, PORTABLE_EXECUTABLE_FILE holds the real persistent .exe path
  // (process.execPath points to a temporary extraction folder that disappears on exit!)
  return process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
}

function readSavedAutoStartPrefs() {
  try {
    const raw = fs.readFileSync(getAutoStartConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed?.enabled),
      minimized: Boolean(parsed?.minimized),
    };
  } catch {
    return { enabled: false, minimized: false };
  }
}

ipcMain.handle('bunker:get-autostart', () => {
  const saved = readSavedAutoStartPrefs();
  try {
    const exePath = getPersistentExecutablePath();
    const args = saved.minimized ? ['--minimized'] : [];
    const settings = app.getLoginItemSettings({ path: exePath, args });
    return {
      enabled: Boolean(settings?.openAtLogin || saved.enabled),
      minimized: Boolean(saved.minimized),
    };
  } catch {
    return saved;
  }
});

ipcMain.handle('bunker:set-autostart', (_event, payload) => {
  const enabled = Boolean(payload?.enabled);
  const minimized = Boolean(payload?.minimized);
  const exePath = getPersistentExecutablePath();
  const args = minimized ? ['--minimized'] : [];
  try {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      openAsHidden: enabled && minimized,
      path: exePath,
      args,
    });
    try {
      fs.writeFileSync(getAutoStartConfigPath(), JSON.stringify({ enabled, minimized }), 'utf8');
    } catch {}
    return { ok: true, enabled, minimized };
  } catch (err) {
    return { ok: false, enabled: false, minimized: false, error: err?.message || 'Başlangıç ayarı uygulanamadı.' };
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.destroy();
    overlayWindow = null;
  }
});

app.on('will-quit', () => {
  try {
    globalShortcut.unregisterAll();
  } catch {}
});
