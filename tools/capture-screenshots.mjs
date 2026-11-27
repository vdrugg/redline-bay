import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const electronExe = path.join(rootDir, 'node_modules', 'electron', 'dist', 'electron.exe');
const runnerFile = path.join(__dirname, '_capture_runner.cjs');
const outDir = path.join(rootDir, 'docs', 'screenshots');
fs.mkdirSync(outDir, { recursive: true });

const cjsSource = `
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const rootDir = ${JSON.stringify(rootDir)};
const outDir = ${JSON.stringify(outDir)};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.commandLine.appendSwitch('ignore-gpu-blacklist');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

async function snap(win, fileName) {
  // Warm flush capture so Chromium compositor presents latest GPU texture
  await win.webContents.capturePage();
  await sleep(160);
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(outDir, fileName), img.toPNG());
  console.log('Saved', fileName);
}

app.whenReady().then(async () => {
  try {
    const launcherWin = new BrowserWindow({
      width: 1020,
      height: 640,
      show: false,
      frame: false,
      paintWhenInitiallyHidden: true,
      webPreferences: { contextIsolation: true, backgroundThrottling: false },
    });
    await launcherWin.loadFile(path.join(rootDir, 'dist-web', 'launcher.html'));
    await sleep(700);
    await snap(launcherWin, '00_launcher.png');
    launcherWin.close();

    const gameWin = new BrowserWindow({
      width: 1440,
      height: 900,
      show: false,
      paintWhenInitiallyHidden: true,
      webPreferences: { contextIsolation: true, backgroundThrottling: false },
    });

    await gameWin.loadFile(path.join(rootDir, 'dist-web', 'index.html'));
    await sleep(2200);
    await gameWin.webContents.executeJavaScript("window.__REDLINE_QA__.setPreset('ultra');");
    await sleep(700);
    await snap(gameWin, '01_main_menu.png');

    await gameWin.webContents.executeJavaScript("window.__REDLINE_QA__.enterHideout();");
    await sleep(1300);
    await snap(gameWin, '02_hideout_3d.png');

    await gameWin.webContents.executeJavaScript("window.__REDLINE_QA__.openInventory();");
    await sleep(1100);
    await snap(gameWin, '03_inventory_tab.png');

    await gameWin.webContents.executeJavaScript("window.__REDLINE_QA__.closeModals(); window.__REDLINE_QA__.openHideoutTab('raids');");
    await sleep(500);
    await snap(gameWin, '04_raid_sectors.png');

    await gameWin.webContents.executeJavaScript("window.__REDLINE_QA__.openHideoutTab('tech');");
    await sleep(500);
    await snap(gameWin, '05_tech_tree.png');

    await gameWin.webContents.executeJavaScript("window.__REDLINE_QA__.openHideoutTab('prestige');");
    await sleep(1000);
    await snap(gameWin, '06_prestige_wipe.png');

    await gameWin.webContents.executeJavaScript("window.__REDLINE_QA__.closeModals(); window.__REDLINE_QA__.openSettings();");
    await sleep(500);
    await snap(gameWin, '07_settings_graphics.png');

    // Launch Raid into Central Bank / Harbor & walk onto the lit main avenue intersection
    await gameWin.webContents.executeJavaScript(\`
      window.__REDLINE_QA__.closeModals();
      window.__REDLINE_QA__.startRaid('central_bank', 202611);
    \`);
    await sleep(600);
    await gameWin.webContents.executeJavaScript(\`
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft' }));
    \`);
    await sleep(3400);
    await gameWin.webContents.executeJavaScript(\`
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft' }));
    \`);
    await sleep(350);
    await snap(gameWin, '08_raid_action.png');

    gameWin.close();
    app.quit();
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
});
`;

fs.writeFileSync(runnerFile, cjsSource, 'utf8');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(electronExe, [runnerFile], { stdio: 'inherit', env });
child.on('exit', (code) => {
  try {
    fs.unlinkSync(runnerFile);
  } catch {}
  process.exit(code ?? 0);
});
