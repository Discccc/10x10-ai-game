'use strict';

const { app, BrowserWindow, dialog, ipcMain, safeStorage, screen, session } = require('electron');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createStorage, windowsCipher } = require('./credential-storage');
const { BACKEND_HEADER, lockGameSession, lockNavigation, registerStorageIpc } = require('./security');

const TITLE = 'MATERIAL MATRIX';
const STARTUP_TIMEOUT = 90_000;
const GRACEFUL_EXIT = 8_000;
const localProfile = process.platform === 'win32' ? process.env.LOCALAPPDATA : null;
const dataDir = localProfile && path.isAbsolute(localProfile) && !localProfile.startsWith('\\\\')
  ? path.join(localProfile, 'MaterialMatrix') : null;
let window;
let splash;
let backend;
let documentUrl;
let storage;
let closing = false;
let cleanupFinished = false;

app.setName('MaterialMatrix');
if (dataDir) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    if (fs.lstatSync(dataDir).isSymbolicLink()) throw new Error('redirected profile');
    const profile = path.join(dataDir, 'Chromium');
    fs.mkdirSync(profile, { recursive: true });
    if (fs.lstatSync(profile).isSymbolicLink()) throw new Error('redirected Chromium profile');
    app.setPath('userData', profile);
  } catch {
    // Electron retains its OS default profile. The storage layer checks dataDir independently.
  }
}

function log(message) {
  try {
    process.stderr.write('[desktop] ' + message + '\n');
  } catch {
    // A packaged app may have no console.
  }
  if (!dataDir) return;
  try {
    if (fs.lstatSync(dataDir).isSymbolicLink()) return;
    const dir = path.join(dataDir, 'logs');
    fs.mkdirSync(dir, { recursive: true });
    if (!fs.lstatSync(dir).isSymbolicLink()) {
      const logfile = path.join(dir, 'main.log');
      if (!fs.existsSync(logfile) || !fs.lstatSync(logfile).isSymbolicLink()) {
        fs.appendFileSync(logfile, new Date().toISOString() + ' ' + message + '\n', 'utf8');
      }
    }
  } catch {
    // Logging never prevents local play or writes to the installation directory.
  }
}

function backendCommand() {
  if (app.isPackaged) {
    const exe = path.join(process.resourcesPath, 'backend', 'material-matrix-backend.exe');
    return { exe, args: [], cwd: path.dirname(exe) };
  }
  const repo = path.resolve(__dirname, '../..');
  const exe = process.env.MATERIAL_MATRIX_DEV_PYTHON || path.join(repo, '.venv', 'Scripts', 'python.exe');
  if (!path.isAbsolute(exe)) throw new Error('Python executable must be an absolute path');
  return { exe, args: ['-B', path.join(repo, 'run_production.py')], cwd: repo };
}

function backendEnvironment(token) {
  // Forward only OS/runtime essentials, so no provider keys, dotenv pointers or proxies are inherited.
  const env = {};
  for (const name of ['SystemRoot', 'SystemDrive', 'WINDIR', 'PATH', 'PATHEXT',
    'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'ProgramData']) {
    if (process.env[name] !== undefined) env[name] = process.env[name];
  }
  env.PYTHON_DOTENV_DISABLED = '1';
  env.MATERIAL_MATRIX_DESKTOP_TOKEN = token;
  return env;
}

function startBackend(instanceId, token) {
  const command = backendCommand();
  return new Promise((resolve, reject) => {
    const child = spawn(command.exe, [...command.args, '--host', '127.0.0.1', '--port', '0',
      '--instance-id', instanceId, '--shutdown-on-stdin-eof', '--parent-pid', String(process.pid)],
    {
      cwd: command.cwd, env: backendEnvironment(token),
      stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true,
    });
    backend = child;
    child.stdin.on('error', () => {});
    const timeout = setTimeout(() => reject(new Error('backend readiness timeout')), STARTUP_TIMEOUT);
    let pending = '';
    child.stdout.setEncoding('utf8');
    function collect(chunk) {
      pending += chunk;
      if (pending.length > 32768) return reject(new Error('invalid backend handshake'));
      let newline;
      while ((newline = pending.indexOf('\n')) !== -1) {
        const line = pending.slice(0, newline).trim();
        pending = pending.slice(newline + 1);
        if (!line.startsWith('MATRIX_READY ')) continue;
        try {
          const { port, instance_id: reported } = JSON.parse(line.slice(13));
          if (reported !== instanceId || !Number.isInteger(port) || port < 1 || port > 65535) {
            throw new Error('invalid backend handshake');
          }
          clearTimeout(timeout);
          child.stdout.off('data', collect);
          resolve(port);
        } catch {
          reject(new Error('invalid backend handshake'));
        }
        return;
      }
    }
    child.stdout.on('data', collect);
    child.once('error', () => {
      clearTimeout(timeout);
      reject(new Error('cannot start backend'));
    });
    child.once('exit', () => {
      clearTimeout(timeout);
      reject(new Error('backend exited'));
      if (!closing && documentUrl) {
        log('Local backend exited unexpectedly.');
        dialog.showErrorBox(TITLE, '本地引擎意外退出，请重新启动应用。');
        app.quit();
      }
    });
  });
}

function verifyBackend(port, instanceId, token) {
  return new Promise((resolve, reject) => {
    const request = http.get({
      host: '127.0.0.1', port, path: '/readyz', timeout: 5000, headers: { [BACKEND_HEADER]: token },
    }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        body += chunk;
        if (body.length > 32768) request.destroy(new Error('invalid readiness response'));
      });
      response.on('end', () => {
        try {
          const status = JSON.parse(body);
          if (response.statusCode !== 200 || status.status !== 'ready' ||
              status.instance_id !== instanceId || !status.checks ||
              !Object.values(status.checks).every((check) => check.ok === true)) {
            throw new Error('local backend not ready');
          }
          resolve();
        } catch {
          reject(new Error('local backend not ready'));
        }
      });
    });
    request.on('timeout', () => request.destroy(new Error('readiness timeout')));
    request.on('error', reject);
  });
}

const webPreferences = {
  contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
  allowRunningInsecureContent: false, devTools: false, spellcheck: false,
};

function createSplash() {
  const file = path.join(__dirname, 'splash.html');
  splash = new BrowserWindow({
    title: TITLE, width: 520, height: 300, frame: false, resizable: false,
    backgroundColor: '#0b0c0e', webPreferences,
  });
  lockNavigation(splash.webContents, pathToFileURL(file).href);
  void splash.loadFile(file).catch(() => {});
}

async function openGame(origin, token) {
  documentUrl = origin + '/';
  const gameSession = session.fromPartition('matrix-game', { cache: false });
  await lockGameSession(gameSession, origin, token, () => window?.webContents.id);

  const { workArea } = screen.getPrimaryDisplay();
  window = new BrowserWindow({
    title: TITLE, show: false, backgroundColor: '#0b0c0e', autoHideMenuBar: true,
    width: Math.min(Math.max(1280, Math.round(workArea.width * 0.86)), workArea.width),
    height: Math.min(Math.max(820, Math.round(workArea.height * 0.88)), workArea.height),
    minWidth: Math.min(1024, workArea.width), minHeight: Math.min(720, workArea.height),
    webPreferences: { ...webPreferences, session: gameSession, preload: path.join(__dirname, 'preload.js') },
  });
  lockNavigation(window.webContents, documentUrl);
  window.on('closed', () => { window = null; });
  window.webContents.on('render-process-gone', (_event, details) => {
    if (closing || details.reason === 'clean-exit') return;
    log('Game renderer exited unexpectedly.');
    app.quit();
  });
  await window.loadURL(documentUrl);
  if (closing || !window) return;
  window.show();
  if (splash && !splash.isDestroyed()) splash.close();
  splash = null;
}

async function stopBackend() {
  const child = backend;
  if (!child || child.exitCode !== null || child.signalCode !== null || !child.pid) return;
  await new Promise((resolve) => {
    const timeout = setTimeout(() => {
      child.kill();
      resolve();
    }, GRACEFUL_EXIT);
    child.once('exit', () => {
      clearTimeout(timeout);
      resolve();
    });
    child.stdin.end();
  });
}

async function boot() {
  const instanceId = randomBytes(16).toString('hex');
  const token = randomBytes(32).toString('hex');
  storage = createStorage(dataDir, windowsCipher(safeStorage));
  registerStorageIpc(ipcMain, storage, () => !closing && window
    ? { contents: window.webContents, documentUrl } : null);
  createSplash();
  const port = await startBackend(instanceId, token);
  if (closing) return;
  await verifyBackend(port, instanceId, token);
  if (closing) return;
  await openGame('http://127.0.0.1:' + port, token);
  log('Local game ready.');
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.whenReady().then(boot).catch(() => {
    if (closing) return;
    log('Local game startup failed.');
    dialog.showErrorBox(TITLE, '启动失败。请检查游戏资源是否完整，然后重新启动。');
    app.quit();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', (event) => {
    if (cleanupFinished) return;
    event.preventDefault();
    if (closing) return;
    closing = true;
    Promise.allSettled([storage?.close(), stopBackend()]).then(() => {
      cleanupFinished = true;
      app.quit();
    });
  });
}
