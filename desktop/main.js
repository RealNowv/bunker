const { app, BrowserWindow, Tray, Menu, nativeImage, session, desktopCapturer, shell, ipcMain, globalShortcut, clipboard, powerSaveBlocker } = require('electron');
const { spawn } = require('child_process');
const http = require('http');
const https = require('https');
const os = require('os');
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
let overlayWanted = false;
let isInGame = false;
let currentPlayingGame = '';
let gameMonitorProc = null;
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

// Keep background audio & WebRTC timers running smoothly when minimized to tray or occluded by fullscreen games
// Disabling UseEcoQoSForBackgroundProcess stops Windows 11 Efficiency Mode from throttling Bunker onto E-cores during games!
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch(
  'disable-features',
  'CalculateNativeWinOcclusion,IntensiveWakeUpThrottling,UseEcoQoSForBackgroundProcess'
);
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-features', 'WebRTCPipeWireCapturer');
}
if (process.platform === 'win32') {
  try {
    os.setPriority(0, os.constants.priority.PRIORITY_ABOVE_NORMAL);
  } catch {}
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

  const allowedPermissions = new Set([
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

  // Allow microphone, camera, notifications, clipboard & fullscreen for Bunker
  ses.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(allowedPermissions.has(permission));
  });

  ses.setPermissionCheckHandler((_webContents, permission) => {
    return allowedPermissions.has(permission);
  });

  // Enable native getDisplayMedia() screen sharing with Windows WASAPI process-excluded loopback audio
  // (Electron 44+ PR #52533 honors restrictOwnAudio: true, excluding Bunker's own voice audio at the OS level!)
  ses.setDisplayMediaRequestHandler(
    async (request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
        const primaryScreen = sources.find((s) => s.id.startsWith('screen:')) || sources[0];
        if (!primaryScreen) {
          callback({});
          return;
        }
        const response = { video: primaryScreen };
        if (request?.audioRequested !== false) {
          response.audio = 'loopback';
        }
        callback(response);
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

  // Explicitly enforce backgroundThrottling=false so minimizing/hiding to tray never slows voice timers or audio
  try {
    mainWindow.webContents.setBackgroundThrottling(false);
  } catch {}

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
      try {
        mainWindow.webContents.setBackgroundThrottling(false);
      } catch {}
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

  // Native right-click context menu (Cut, Copy, Paste, Select All, Copy Image, Copy/Open Link)
  // Note: Custom in-app context menus call event.preventDefault(), so they continue to work undisturbed.
  mainWindow.webContents.on('context-menu', (_event, params) => {
    const template = [];
    const flags = params.editFlags || {};

    if (params.isEditable) {
      template.push(
        { label: 'Geri Al', role: 'undo', enabled: Boolean(flags.canUndo) },
        { label: 'Yinele', role: 'redo', enabled: Boolean(flags.canRedo) },
        { type: 'separator' },
        { label: 'Kes', role: 'cut', enabled: Boolean(flags.canCut) },
        { label: 'Kopyala', role: 'copy', enabled: Boolean(flags.canCopy) },
        { label: 'Yapıştır', role: 'paste', enabled: Boolean(flags.canPaste) },
        { type: 'separator' },
        { label: 'Tümünü Seç', role: 'selectAll', enabled: Boolean(flags.canSelectAll) }
      );
    } else if (params.selectionText && params.selectionText.trim().length > 0) {
      template.push({ label: 'Kopyala', role: 'copy' });
    }

    if (params.mediaType === 'image') {
      if (template.length > 0) template.push({ type: 'separator' });
      template.push({
        label: 'Görseli Kopyala',
        click: () => {
          try {
            mainWindow.webContents.copyImageAt(params.x, params.y);
          } catch {}
        },
      });
      if (params.srcURL) {
        template.push({
          label: 'Görsel Bağlantısını Kopyala',
          click: () => clipboard.writeText(params.srcURL),
        });
      }
    }

    if (params.linkURL) {
      if (template.length > 0) template.push({ type: 'separator' });
      template.push(
        {
          label: 'Bağlantıyı Kopyala',
          click: () => clipboard.writeText(params.linkURL),
        },
        {
          label: 'Tarayıcıda Aç',
          click: () => shell.openExternal(params.linkURL).catch(() => {}),
        }
      );
    }

    if (template.length > 0) {
      Menu.buildFromTemplate(template).popup({ window: mainWindow });
    }
  });

  // Allow F5 / Ctrl+R quick reload inside desktop window
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown') {
      const isF5 = input.key === 'F5';
      const isCtrlR = (input.control || input.meta) && !input.alt && input.key.toLowerCase() === 'r';
      if (isF5 || isCtrlR) {
        event.preventDefault();
        mainWindow.webContents.reload();
      }
    }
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

let powerBlockerId = null;

app.whenReady().then(() => {
  try {
    powerBlockerId = powerSaveBlocker.start('prevent-app-suspension');
  } catch {}
  Menu.setApplicationMenu(null);
  setupMediaPermissions();
  createTray();
  createWindow();
  startGameMonitor();
  setTimeout(() => checkAndDownloadDesktopUpdate({ silent: true }), 4500);
  setInterval(() => checkAndDownloadDesktopUpdate({ silent: true }), 30 * 60 * 1000);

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
    thickFrame: false,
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

  // Pure click-through without Windows mouse-move hook (prevents input conflicts/flicker in DirectX/anti-cheat games)
  overlayWindow.setIgnoreMouseEvents(true);
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  try {
    overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch {}

  overlayWindow.loadURL(`${BUNKER_URL}/desktop-overlay.html`).catch(() => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.loadFile(path.join(__dirname, 'overlay.html')).catch(() => {});
    }
  });
  overlayWindow.webContents.on('did-fail-load', () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      const curr = overlayWindow.webContents.getURL() || '';
      if (!curr.startsWith('file://')) {
        overlayWindow.loadFile(path.join(__dirname, 'overlay.html')).catch(() => {});
      }
    }
  });
  overlayWindow.webContents.on('render-process-gone', () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      try {
        overlayWindow.destroy();
      } catch {}
    }
    overlayWindow = null;
  });
  overlayWindow.webContents.on('did-finish-load', () => {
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

function discoverWindowsGameDirs() {
  const dirs = new Set();
  const addDir = (p) => {
    if (!p) return;
    const norm = path.win32.normalize(String(p)).toLowerCase().replace(/\\+$/, '') + '\\';
    dirs.add(norm);
  };

  const scanSteamRoot = (steamRoot) => {
    try {
      if (!fs.existsSync(steamRoot)) return;
      addDir(path.win32.join(steamRoot, 'steamapps', 'common'));
      const vdfPath = path.win32.join(steamRoot, 'steamapps', 'libraryfolders.vdf');
      if (fs.existsSync(vdfPath)) {
        const raw = fs.readFileSync(vdfPath, 'utf8');
        const re = /"path"\s+"([^"]+)"/gi;
        let m;
        while ((m = re.exec(raw)) !== null) {
          const libPath = m[1].replace(/\\\\/g, '\\');
          addDir(path.win32.join(libPath, 'steamapps', 'common'));
        }
      }
    } catch {}
  };

  const drives = ['C:', 'D:', 'E:', 'F:', 'G:'];
  for (const d of drives) {
    scanSteamRoot(`${d}\\Program Files (x86)\\Steam`);
    scanSteamRoot(`${d}\\Program Files\\Steam`);
    scanSteamRoot(`${d}\\Steam`);
    scanSteamRoot(`${d}\\SteamLibrary`);

    const commonRoots = [
      `${d}\\Program Files\\Epic Games`,
      `${d}\\Epic Games`,
      `${d}\\Riot Games`,
      `${d}\\XboxGames`,
      `${d}\\Program Files (x86)\\Ubisoft\\Ubisoft Game Launcher\\games`,
      `${d}\\Ubisoft Game Launcher\\games`,
      `${d}\\Program Files\\EA Games`,
      `${d}\\EA Games`,
      `${d}\\Program Files (x86)\\Battle.net`,
      `${d}\\Program Files (x86)\\GOG Galaxy\\Games`,
      `${d}\\GOG Galaxy\\Games`,
      `${d}\\Program Files\\Rockstar Games`,
      `${d}\\Rockstar Games`,
    ];
    for (const root of commonRoots) {
      try {
        if (fs.existsSync(root)) addDir(root);
      } catch {}
    }
  }

  if (process.env.APPDATA) {
    const mc = path.win32.join(process.env.APPDATA, '.minecraft');
    try {
      if (fs.existsSync(mc)) addDir(mc);
    } catch {}
  }

  return Array.from(dirs);
}

function syncOverlayWindow() {
  const participants = Array.isArray(lastOverlayState?.participants) ? lastOverlayState.participants : [];
  const onlySpeaking = Boolean(lastOverlayState?.onlySpeaking);
  const visibleItems = onlySpeaking ? participants.filter((p) => p && p.speaking) : participants;
  const shouldShow = Boolean(overlayWanted && isInGame && visibleItems.length > 0);

  const renderState = {
    visible: shouldShow,
    onlySpeaking,
    channelName: lastOverlayState?.channelName || '',
    participants,
  };

  if (!shouldShow) {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.webContents.send('bunker:overlay-render', renderState);
      if (overlayWindow.isVisible()) overlayWindow.hide();
    }
    return;
  }

  const win = ensureOverlayWindow();
  if (!win.isDestroyed()) {
    if (!win.webContents.isLoading()) {
      win.webContents.send('bunker:overlay-render', renderState);
    }
    if (!win.isVisible()) {
      try {
        win.setAlwaysOnTop(true, 'screen-saver');
        win.showInactive();
      } catch {}
    }
  }
}

function stopGameMonitor() {
  if (gameMonitorProc) {
    try {
      gameMonitorProc.kill();
    } catch {}
    gameMonitorProc = null;
  }
  if (isInGame) {
    isInGame = false;
    syncOverlayWindow();
  }
}

function startGameMonitor() {
  if (process.platform !== 'win32') return;
  if (gameMonitorProc) return;

  const gameDirs = discoverWindowsGameDirs();
  const psScript = `
try { [System.Diagnostics.Process]::GetCurrentProcess().PriorityClass = 'BelowNormal' } catch {}
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class BunkerWin32 {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
}
"@

$gameDirs = New-Object System.Collections.Generic.List[string]
if ($env:BUNKER_GAME_DIRS) {
  foreach ($d in ($env:BUNKER_GAME_DIRS -split '\\|')) {
    if ($d) { $gameDirs.Add($d.ToLowerInvariant()) }
  }
}
try {
  $sp = (Get-ItemProperty -Path 'HKCU:\\Software\\Valve\\Steam' -Name 'SteamPath' -ErrorAction SilentlyContinue).SteamPath
  if ($sp) {
    $spWin = $sp -replace '/', '\\'
    $common = ($spWin.TrimEnd('\\') + '\\steamapps\\common\\').ToLowerInvariant()
    if (-not $gameDirs.Contains($common)) { $gameDirs.Add($common) }
    $vdf = Join-Path $spWin 'steamapps\\libraryfolders.vdf'
    if (Test-Path $vdf) {
      $content = Get-Content -Raw -Path $vdf -ErrorAction SilentlyContinue
      foreach ($m in [regex]::Matches($content, '"path"\\s+"([^"]+)"')) {
        $lp = ($m.Groups[1].Value -replace '\\\\\\\\', '\\').TrimEnd('\\') + '\\steamapps\\common\\'
        $lpLow = $lp.ToLowerInvariant()
        if (-not $gameDirs.Contains($lpLow)) { $gameDirs.Add($lpLow) }
      }
    }
  }
} catch {}

$ignore = @(
  'explorer','bunker','electron','chrome','msedge','firefox','opera','brave','vivaldi','arc',
  'discord','steam','steamwebhelper','epicgameslauncher','riotclientux','riotclientservices',
  'battle.net','upc','eadesktop','origin','goggalaxy','code','devenv','idea64','notepad','notepad++',
  'taskmgr','searchhost','shellexperiencehost','startmenuexperiencehost','applicationframehost',
  'lockapp','textinputhost','cmd','powershell','pwsh','windowsterminal','vlc','spotify','obs64',
  'obs32','snippingtool','screenclippinghost','mspaint','calc','calculatorapp','winword','excel',
  'powerpnt','teams','ms-teams','zoom','slack','whatsapp','telegram','dwm','idle','system','conhost'
)

$gameLabels = @{
  'valorant' = 'VALORANT'
  'valorant-win64-shipping' = 'VALORANT'
  'league of legends' = 'League of Legends'
  'cs2' = 'Counter-Strike 2'
  'csgo' = 'Counter-Strike'
  'dota2' = 'Dota 2'
  'gta5' = 'Grand Theft Auto V'
  'gtav' = 'Grand Theft Auto V'
  'fivem' = 'FiveM'
  'fivem_gtaprocess' = 'FiveM'
  'fivem_b2802_gtaprocess' = 'FiveM'
  'r5apex' = 'Apex Legends'
  'fortniteclient-win64-shipping' = 'Fortnite'
  'tslgame' = 'PUBG: BATTLEGROUNDS'
  'rocketleague' = 'Rocket League'
  'rustclient' = 'Rust'
  'overwatch' = 'Overwatch 2'
  'javaw' = 'Minecraft'
  'minecraft.windows' = 'Minecraft'
  'robloxplayerbeta' = 'Roblox'
  'eldenring' = 'Elden Ring'
  'cyberpunk2077' = 'Cyberpunk 2077'
  'bf2042' = 'Battlefield 2042'
  'cod' = 'Call of Duty'
  'rainbowsix' = 'Rainbow Six Siege'
  'rainbowsix_vulkan' = 'Rainbow Six Siege'
  'escapefromtarkov' = 'Escape from Tarkov'
  'deadbydaylight-win64-shipping' = 'Dead by Daylight'
  'bg3' = "Baldur's Gate 3"
  'bg3_dx11' = "Baldur's Gate 3"
  'helldivers2' = 'Helldivers 2'
  'palworld-win64-shipping' = 'Palworld'
  'lethal company' = 'Lethal Company'
  'phasmophobia' = 'Phasmophobia'
  'among us' = 'Among Us'
  'stardew valley' = 'Stardew Valley'
  'terraria' = 'Terraria'
  'metin2client' = 'Metin2'
  'knightonline' = 'Knight Online'
  'genshinimpact' = 'Genshin Impact'
  'starrail' = 'Honkai: Star Rail'
  'zenlesszonezero' = 'Zenless Zone Zero'
  'fc24' = 'EA SPORTS FC 24'
  'fc25' = 'EA SPORTS FC 25'
  'fifa23' = 'FIFA 23'
  'forzahorizon5' = 'Forza Horizon 5'
  'eurotrucks2' = 'Euro Truck Simulator 2'
  'amtrucks' = 'American Truck Simulator'
  'beamng.drive.x64' = 'BeamNG.drive'
  'dayz_x64' = 'DayZ'
  'arma3_x64' = 'Arma 3'
  'squadgame' = 'Squad'
  'hellletloose-win64-shipping' = 'Hell Let Loose'
  'readyornot-win64-shipping' = 'Ready or Not'
  'repo' = 'R.E.P.O.'
  'peak' = 'PEAK'
  'schedule i' = 'Schedule I'
}

function Get-GameTitleFromProc($proc, $exePath) {
  $pn = $proc.ProcessName.ToLowerInvariant()
  if ($gameLabels.ContainsKey($pn)) { return $gameLabels[$pn] }
  if ($exePath) {
    $low = $exePath.ToLowerInvariant()
    foreach ($gd in $gameDirs) {
      if ($low.StartsWith($gd)) {
        $rest = $exePath.Substring($gd.Length).TrimStart('\\')
        $folder = ($rest -split '\\\\')[0]
        if ($folder) { return $folder }
      }
    }
  }
  $title = ''
  try { $title = ($proc.MainWindowTitle + '').Trim() } catch {}
  if ($title.Length -ge 2 -and $title.Length -le 48) { return $title }
  return $proc.ProcessName
}

$lastOut = ''
$tick = 0
$bgGame = ''
while ($true) {
  $fgState = 0
  $fgGame = ''
  try {
    $hwnd = [BunkerWin32]::GetForegroundWindow()
    if ($hwnd -ne [IntPtr]::Zero) {
      [uint32]$fgPid = 0
      [void][BunkerWin32]::GetWindowThreadProcessId($hwnd, [ref]$fgPid)
      if ($fgPid -gt 0) {
        $proc = Get-Process -Id $fgPid -ErrorAction SilentlyContinue
        if ($proc) {
          $pname = $proc.ProcessName.ToLowerInvariant()
          if ($ignore -notcontains $pname) {
            $exe = ''
            try { $exe = $proc.MainModule.FileName } catch {}
            $matched = $false
            if ($gameLabels.ContainsKey($pname)) {
              $matched = $true
            }
            if (-not $matched -and $exe) {
              $exeLow = $exe.ToLowerInvariant()
              foreach ($gd in $gameDirs) {
                if ($exeLow.StartsWith($gd)) {
                  $matched = $true
                  break
                }
              }
            }
            if (-not $matched) {
              $rect = New-Object BunkerWin32+RECT
              if ([BunkerWin32]::GetWindowRect($hwnd, [ref]$rect)) {
                $w = $rect.Right - $rect.Left
                $h = $rect.Bottom - $rect.Top
                $scr = [System.Windows.Forms.Screen]::FromHandle($hwnd).Bounds
                if ($w -ge ($scr.Width * 0.98) -and $h -ge ($scr.Height * 0.98)) {
                  $matched = $true
                }
              }
            }
            if ($matched) {
              $fgState = 1
              $fgGame = (Get-GameTitleFromProc $proc $exe) -replace '[\\r\\n\\|]', ' '
            }
          }
        }
      }
    }
  } catch {}

  if ($fgGame) {
    $bgGame = $fgGame
  } elseif (($tick % 4) -eq 0) {
    $found = ''
    try {
      foreach ($p in (Get-Process -ErrorAction SilentlyContinue)) {
        $pn = $p.ProcessName.ToLowerInvariant()
        if ($ignore -contains $pn) { continue }
        if ($gameLabels.ContainsKey($pn)) {
          $found = $gameLabels[$pn]
          break
        }
        if ($p.MainWindowHandle -ne [IntPtr]::Zero) {
          $ex = ''
          try { $ex = $p.MainModule.FileName } catch {}
          if ($ex) {
            $exLow = $ex.ToLowerInvariant()
            foreach ($gd in $gameDirs) {
              if ($exLow.StartsWith($gd)) {
                $found = (Get-GameTitleFromProc $p $ex) -replace '[\\r\\n\\|]', ' '
                break
              }
            }
          }
        }
        if ($found) { break }
      }
    } catch {}
    $bgGame = $found
  }

  $playing = if ($fgGame) { $fgGame } else { $bgGame }
  $outLine = "STATE:$fgState|$playing"
  if ($outLine -ne $lastOut) {
    [Console]::Out.WriteLine($outLine)
    [Console]::Out.Flush()
    $lastOut = $outLine
  }
  $tick++
  Start-Sleep -Milliseconds 2500
}
`;

  try {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript],
      {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
        env: {
          ...process.env,
          BUNKER_GAME_DIRS: gameDirs.join('|'),
        },
      }
    );
    gameMonitorProc = child;
    let buf = '';
    child.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let nl;
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line.startsWith('STATE:')) {
          const rest = line.slice(6);
          const sep = rest.indexOf('|');
          const fgBit = sep === -1 ? rest : rest.slice(0, sep);
          const gameTitle = sep === -1 ? '' : rest.slice(sep + 1).trim().slice(0, 60);
          const nextInGame = fgBit === '1';
          if (isInGame !== nextInGame) {
            isInGame = nextInGame;
            syncOverlayWindow();
          }
          if (currentPlayingGame !== gameTitle) {
            currentPlayingGame = gameTitle;
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('bunker:playing-game', currentPlayingGame);
            }
          }
        }
      }
    });
    child.on('exit', () => {
      if (gameMonitorProc === child) {
        gameMonitorProc = null;
        if (!isQuitting) {
          setTimeout(() => {
            if (!isQuitting && !gameMonitorProc) {
              startGameMonitor();
            }
          }, 5000);
        }
      }
    });
  } catch {}
}

ipcMain.handle('bunker:get-playing-game', () => currentPlayingGame);

ipcMain.on('bunker:voice-overlay-state', (_event, payload) => {
  if (!payload || typeof payload !== 'object') return;
  const participants = Array.isArray(payload.participants) ? payload.participants : [];
  const onlySpeaking = Boolean(payload.onlySpeaking);
  overlayWanted = Boolean(payload.visible) && participants.length > 0;

  lastOverlayState = {
    visible: overlayWanted,
    onlySpeaking,
    channelName: typeof payload.channelName === 'string' ? payload.channelName : '',
    participants,
  };

  startGameMonitor();
  syncOverlayWindow();
});

// ============================================================
// Built-in Portable .exe Self-Updater (zero manual downloads!)
// ============================================================
const DESKTOP_BUILD = 8;
let desktopUpdateStatus = { state: 'idle', currentBuild: DESKTOP_BUILD };
let stagedUpdatePath = null;
let updateCheckInFlight = false;

function emitDesktopUpdateStatus(next) {
  desktopUpdateStatus = { currentBuild: DESKTOP_BUILD, ...next };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('bunker:desktop-update-status', desktopUpdateStatus);
  }
}

function downloadFileWithRedirects(urlStr, destPath, onProgress, hops = 0) {
  return new Promise((resolve, reject) => {
    if (hops > 8) {
      reject(new Error('Çok fazla yönlendirme'));
      return;
    }
    const mod = urlStr.startsWith('https://') ? https : http;
    const req = mod.get(
      urlStr,
      {
        headers: {
          'User-Agent': 'BunkerDesktop/1.1',
          Accept: 'application/octet-stream,*/*',
        },
      },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, urlStr).toString();
          downloadFileWithRedirects(nextUrl, destPath, onProgress, hops + 1).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        const total = Number(res.headers['content-length'] || 0);
        let received = 0;
        let lastPct = -1;
        const out = fs.createWriteStream(destPath);
        res.on('data', (chunk) => {
          received += chunk.length;
          if (total > 0 && typeof onProgress === 'function') {
            const pct = Math.min(99, Math.floor((received / total) * 100));
            if (pct !== lastPct) {
              lastPct = pct;
              onProgress(pct);
            }
          }
        });
        res.pipe(out);
        out.on('finish', () => out.close(() => resolve(received)));
        out.on('error', (err) => {
          try { fs.unlinkSync(destPath); } catch {}
          reject(err);
        });
        res.on('error', (err) => {
          try { fs.unlinkSync(destPath); } catch {}
          reject(err);
        });
      }
    );
    req.on('error', reject);
  });
}

function verifyValidWindowsExe(filePath) {
  try {
    const st = fs.statSync(filePath);
    if (!st || st.size < 25 * 1024 * 1024) return false;
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(2);
    fs.readSync(fd, buf, 0, 2, 0);
    fs.closeSync(fd);
    return buf[0] === 0x4d && buf[1] === 0x5a; // 'MZ'
  } catch {
    return false;
  }
}

async function checkAndDownloadDesktopUpdate({ silent = true } = {}) {
  if (updateCheckInFlight) return desktopUpdateStatus;
  if (stagedUpdatePath && fs.existsSync(stagedUpdatePath)) {
    return desktopUpdateStatus;
  }
  updateCheckInFlight = true;
  if (!silent) emitDesktopUpdateStatus({ state: 'checking' });

  try {
    const res = await fetch(`${BUNKER_URL}/api/version?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = await res.json();
    const remoteBuild = Number(info?.desktopBuild || 0);
    const directUrl = info?.desktopDirectDownloadUrl || '';

    if (remoteBuild <= DESKTOP_BUILD) {
      emitDesktopUpdateStatus({ state: 'up-to-date', remoteBuild });
      return desktopUpdateStatus;
    }

    // Only self-replace when running as a Windows portable .exe
    const realExe = process.env.PORTABLE_EXECUTABLE_FILE || '';
    if (process.platform !== 'win32' || !realExe || !directUrl) {
      emitDesktopUpdateStatus({
        state: 'available-manual',
        remoteBuild,
        version: info?.desktopVersion || '1.1',
        downloadUrl: info?.desktopDownloadUrl || '',
      });
      return desktopUpdateStatus;
    }

    emitDesktopUpdateStatus({
      state: 'downloading',
      percent: 0,
      remoteBuild,
      version: info?.desktopVersion || '1.1',
    });

    const tmpPath = path.join(path.dirname(realExe), `.Bunker-update-b${remoteBuild}.tmp.exe`);
    await downloadFileWithRedirects(directUrl, tmpPath, (pct) => {
      emitDesktopUpdateStatus({
        state: 'downloading',
        percent: pct,
        remoteBuild,
        version: info?.desktopVersion || '1.1',
      });
    });

    if (!verifyValidWindowsExe(tmpPath)) {
      try { fs.unlinkSync(tmpPath); } catch {}
      throw new Error('İndirilen dosya doğrulanamadı.');
    }

    stagedUpdatePath = tmpPath;
    emitDesktopUpdateStatus({
      state: 'ready',
      percent: 100,
      remoteBuild,
      version: info?.desktopVersion || '1.1',
    });
    return desktopUpdateStatus;
  } catch (err) {
    if (!silent) {
      emitDesktopUpdateStatus({
        state: 'error',
        message: err?.message || 'Güncelleme kontrol edilemedi.',
      });
    }
    return desktopUpdateStatus;
  } finally {
    updateCheckInFlight = false;
  }
}

function installPendingDesktopUpdate() {
  const realExe = process.env.PORTABLE_EXECUTABLE_FILE || '';
  if (process.platform !== 'win32' || !realExe || !stagedUpdatePath || !fs.existsSync(stagedUpdatePath)) {
    return { ok: false, error: 'Kurulacak hazır güncelleme bulunamadı.' };
  }
  try {
    // Use wscript.exe (GUI subsystem) instead of cmd.exe so NO black console/CMD window ever flashes
    const vbsPath = path.join(os.tmpdir(), `bunker-update-${Date.now()}.vbs`);
    const vbsEscape = (p) => String(p).replace(/"/g, '""');
    const vbsContent = [
      'Option Explicit',
      'On Error Resume Next',
      'Dim fso, shell, src, dst, i',
      'Set fso = CreateObject("Scripting.FileSystemObject")',
      'Set shell = CreateObject("WScript.Shell")',
      `src = "${vbsEscape(stagedUpdatePath)}"`,
      `dst = "${vbsEscape(realExe)}"`,
      'WScript.Sleep 1800',
      'For i = 1 To 30',
      '  Err.Clear',
      '  If fso.FileExists(src) Then',
      '    fso.CopyFile src, dst, True',
      '    If Err.Number = 0 Then',
      '      fso.DeleteFile src, True',
      '      Exit For',
      '    End If',
      '  End If',
      '  WScript.Sleep 500',
      'Next',
      'shell.Run """" & dst & """", 1, False',
      'Err.Clear',
      'fso.DeleteFile WScript.ScriptFullName, True',
      '',
    ].join('\r\n');
    // UTF-16LE with BOM so Turkish/Unicode folder paths (e.g. Masaüstü) work flawlessly in VBScript
    const bom = Buffer.from([0xff, 0xfe]);
    fs.writeFileSync(vbsPath, Buffer.concat([bom, Buffer.from(vbsContent, 'utf16le')]));

    const child = spawn('wscript.exe', ['//B', '//Nologo', vbsPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();

    isQuitting = true;
    setTimeout(() => app.quit(), 150);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Güncelleme başlatılamadı.' };
  }
}

ipcMain.handle('bunker:get-desktop-update-status', () => desktopUpdateStatus);
ipcMain.handle('bunker:check-desktop-update', () => checkAndDownloadDesktopUpdate({ silent: false }));
ipcMain.handle('bunker:install-desktop-update', () => installPendingDesktopUpdate());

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
  stopGameMonitor();
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.destroy();
    overlayWindow = null;
  }
});

app.on('will-quit', () => {
  try {
    if (powerBlockerId !== null && powerSaveBlocker.isStarted(powerBlockerId)) {
      powerSaveBlocker.stop(powerBlockerId);
    }
  } catch {}
  try {
    globalShortcut.unregisterAll();
  } catch {}
});
