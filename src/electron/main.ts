import { app, BrowserWindow, ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { AuthoritativeLanServer, getLocalLanIPs, scanForLanLobbies } from '../server/LanHost';
import { DEFAULT_LAN_PORT } from '../shared/protocol';
import { DisplayMode, PlayerProfile } from '../shared/types';

let launcherWin: BrowserWindow | null = null;
let gameWin: BrowserWindow | null = null;
const lanServer = new AuthoritativeLanServer();

function getSaveFilePath(): string {
  return path.join(app.getPath('userData'), 'redline_bay_profile_v1.json');
}

function getDistPagePath(pageName: string): string {
  return path.join(__dirname, '..', 'dist-web', pageName);
}

function getIconPath(): string {
  const packagedIcon = path.join(__dirname, '..', 'public', 'assets', 'art', 'icon.png');
  return fs.existsSync(packagedIcon) ? packagedIcon : path.join(__dirname, '..', 'dist-web', 'assets', 'art', 'icon.png');
}

function createLauncherWindow() {
  launcherWin = new BrowserWindow({
    width: 1020,
    height: 640,
    resizable: false,
    frame: false,
    backgroundColor: '#0e1013',
    title: 'REDLINE BAY — Лаунчер',
    icon: getIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    launcherWin.loadURL(`${devUrl}/launcher.html`);
  } else {
    launcherWin.loadFile(getDistPagePath('launcher.html'));
  }

  launcherWin.on('closed', () => {
    launcherWin = null;
  });
}

function createGameWindow() {
  if (gameWin) {
    gameWin.focus();
    return;
  }

  gameWin = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0d0f12',
    autoHideMenuBar: true,
    title: 'REDLINE BAY',
    icon: getIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    gameWin.loadURL(`${devUrl}/index.html`);
  } else {
    gameWin.loadFile(getDistPagePath('index.html'));
  }

  if (launcherWin) {
    launcherWin.close();
    launcherWin = null;
  }

  gameWin.on('closed', () => {
    gameWin = null;
    lanServer.stop().catch(() => {});
  });
}

app.whenReady().then(() => {
  ipcMain.handle('redline:get-network-info', async () => ({
    ips: getLocalLanIPs(),
    port: DEFAULT_LAN_PORT,
  }));

  ipcMain.handle('redline:launch-main-game', async () => {
    createGameWindow();
  });

  ipcMain.handle('redline:close-window', async (ev) => {
    const win = BrowserWindow.fromWebContents(ev.sender);
    win?.close();
  });

  ipcMain.handle('redline:set-display-mode', async (_ev, mode: DisplayMode) => {
    if (!gameWin) return;
    if (mode === 'fullscreen') {
      gameWin.setFullScreen(true);
    } else if (mode === 'borderless') {
      gameWin.setFullScreen(false);
      gameWin.maximize();
    } else {
      gameWin.setFullScreen(false);
      if (gameWin.isMaximized()) gameWin.unmaximize();
    }
  });

  ipcMain.handle('redline:load-profile', async () => {
    try {
      const p = getSaveFilePath();
      if (!fs.existsSync(p)) return null;
      return JSON.parse(fs.readFileSync(p, 'utf8')) as PlayerProfile;
    } catch {
      return null;
    }
  });

  ipcMain.handle('redline:save-profile', async (_ev, profile: PlayerProfile) => {
    try {
      const p = getSaveFilePath();
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, JSON.stringify(profile, null, 2), 'utf8');
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('redline:start-lan-host', async (_ev, port: number, hostName: string) => {
    try {
      const info = await lanServer.start(port || DEFAULT_LAN_PORT, hostName);
      return { ok: true, port: info.port, ips: info.ips };
    } catch (err) {
      return {
        ok: false,
        port: port || DEFAULT_LAN_PORT,
        ips: getLocalLanIPs(),
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });

  ipcMain.handle('redline:stop-lan-host', async () => {
    await lanServer.stop();
  });

  ipcMain.handle('redline:update-lan-meta', async () => {
    // Handled live inside AuthoritativeLanServer
  });

  ipcMain.handle('redline:scan-lan-lobbies', async () => {
    return await scanForLanLobbies(650);
  });

  if (process.argv.includes('--direct-game')) {
    createGameWindow();
  } else {
    createLauncherWindow();
  }
});

app.on('window-all-closed', () => {
  lanServer.stop().finally(() => {
    if (process.platform !== 'darwin') app.quit();
  });
});
