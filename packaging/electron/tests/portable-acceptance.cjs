'use strict';

const assert = require('node:assert/strict');
const { spawn, execFile } = require('node:child_process');
const { createHash, randomBytes } = require('node:crypto');
const { createReadStream } = require('node:fs');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { promisify } = require('node:util');

const run = promisify(execFile);
const control = 'window.__BLOCK_WALL_CONTROL__';
const storage = 'window.__MATERIAL_MATRIX_LLM_STORAGE__';
const providers = ['deepseek', 'openai', 'anthropic', 'google', 'qwen', 'kimi', 'glm', 'doubao', 'custom'];
const models = ['v1-1000', 'v1-5000', 'v1-10000', 'v2-1000', 'v2-5000', 'v2-10000'];
const selectors = {
  apiKey: '[data-llm-input="api-key"]',
  draftKey: '[data-llm-input="draft-api-key"]',
  saved: '[data-llm-saved-badge="persistent_encrypted"]',
  temporary: '[data-llm-saved-badge="session_temp"]',
  remember: '[data-llm-remember-key-checkbox]',
  billable: '[data-llm-billable-dialog]',
};
const openai = {
  providerId: 'openai', normalizedEndpoint: 'https://api.openai.com/v1', endpointKind: 'official',
  scopeKey: 'openai::https://api.openai.com/v1',
};
const deepseek = {
  providerId: 'deepseek', normalizedEndpoint: 'https://api.deepseek.com', endpointKind: 'official',
  scopeKey: 'deepseek::https://api.deepseek.com',
};
const unrelatedOpenaiEndpoint = {
  providerId: 'openai', normalizedEndpoint: 'https://matrix-portable.invalid/v1', endpointKind: 'custom',
  scopeKey: 'openai::https://matrix-portable.invalid/v1',
};
const customScope = {
  providerId: 'custom', normalizedEndpoint: 'https://matrix-portable.invalid/v1', endpointKind: 'custom',
  scopeKey: 'custom::https://matrix-portable.invalid/v1',
};

const [candidate, requested = 'all'] = process.argv.slice(2);
const tests = ['native', 'human', 'q', 'llm', 'human-score', 'q-controls', 'backend-recovery', 'human-column', 'llm-personal'];
const chosen = requested === 'all' ? tests : requested.split(',');
const evidence = { started: new Date().toISOString(), tests: [], limitations: [
  'Single Windows account and host. Native process smoke starts without debugging switches.',
  'Interaction cases use a temporary loopback-only Chromium CDP listener and an isolated synthetic-only profile.',
  'Provider connection testing, paid probes, and live LLM decisions are outside these cases.',
] };
let root;
const synthetic = 'matrix-portable-acceptance-' + randomBytes(10).toString('hex');

function check(name, detail) {
  evidence.tests.push({ name, ...detail });
  console.log('PASS ' + name);
}

async function until(description, probe, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const result = await probe();
    if (result) return result;
    await sleep(110);
  }
  throw new Error('Timed out waiting for ' + description);
}

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function appEnvironment(profile) {
  const env = {};
  const names = ['SystemRoot', 'SystemDrive', 'WINDIR', 'PATH', 'PATHEXT', 'TEMP', 'TMP', 'USERPROFILE',
    'APPDATA', 'ProgramData', 'COMSPEC', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE'];
  for (const name of names) {
    if (process.env[name] !== undefined) env[name] = process.env[name];
  }
  return { ...env, LOCALAPPDATA: profile };
}

function launch(exe, profile, debugging) {
  const chromium = path.join(profile, 'MaterialMatrix', 'Chromium');
  const args = debugging ? ['--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
    '--user-data-dir=' + chromium] : [];
  const child = spawn(exe, args, { cwd: path.dirname(exe), env: appEnvironment(profile), stdio: 'ignore' });
  const exit = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });
  exit.catch(() => {});
  return { child, exit, chromium, profile };
}

async function powershell(command) {
  const utf8Command = '[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); ' + command;
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', utf8Command],
    { windowsHide: true, timeout: 15000 });
  return stdout.trim();
}

async function backends(appPid) {
  const command = `Get-CimInstance Win32_Process -Filter "Name='material-matrix-backend.exe'" | ` +
    `Where-Object ParentProcessId -eq ${appPid} | Select-Object -ExpandProperty ProcessId`;
  const stdout = await powershell(command);
  return stdout.split(/\s+/).filter((pid) => /^\d+$/.test(pid)).map(Number);
}

async function listeners() {
  const { stdout } = await run('netstat.exe', ['-ano'], { windowsHide: true, timeout: 12000 });
  return stdout.split(/\r?\n/).map((line) => line.trim().split(/\s+/))
    .filter(([protocol, , foreign, state]) => protocol === 'TCP' && foreign.endsWith(':0') && state === 'LISTENING');
}

function processAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (error) {
    if (error.code === 'ESRCH') return false;
    throw error;
  }
}

async function readyCount(profile) {
  const log = path.join(profile, 'MaterialMatrix', 'logs', 'main.log');
  const value = await fs.readFile(log, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  return [...value.matchAll(/Local game ready\./g)].length;
}

async function waitForReady(app, previous) {
  await until('packaged app readiness', async () => {
    assert.equal(app.child.exitCode, null, 'Executable exited before readiness');
    return await readyCount(app.profile) > previous;
  }, 100000);
  app.backendPids = await backends(app.child.pid);
  assert.equal(app.backendPids.length, 1, 'exactly one packaged backend child');
}

async function closeApp(app) {
  const command = `$process = Get-Process -Id ${app.child.pid} -ErrorAction Stop; ` +
    'if (!$process.CloseMainWindow()) { throw "Could not close application window" }';
  await powershell(command);
  await until('closed application', () => app.child.exitCode !== null, 20000);
  assert.deepEqual(await app.exit, { code: 0, signal: null });
  await until('backend exits', () => (app.backendPids || []).every((pid) => !processAlive(pid)), 12000);
}

async function usingApp(exe, profile, debug, verify) {
  const previous = await readyCount(profile);
  if (debug) {
    await fs.rm(path.join(profile, 'MaterialMatrix', 'Chromium', 'DevToolsActivePort'), { force: true });
  }
  const app = launch(exe, profile, debug);
  try {
    await waitForReady(app, previous);
    if (debug) app.cdp = await attach(app);
    await verify(app);
    await closeApp(app);
    if (debug) await verifyClosedListener(app.cdp.port);
  } finally {
    app.cdp?.socket.close();
    if (app.child.exitCode === null) {
      await closeApp(app).catch(() => app.child.kill());
    }
  }
}

async function attach(app) {
  const endpoint = await until('Chromium debugging endpoint', async () => {
    const file = path.join(app.chromium, 'DevToolsActivePort');
    const content = await fs.readFile(file, 'utf8').catch((error) => {
      if (error.code === 'ENOENT') return '';
      throw error;
    });
    return Number(content.split(/\r?\n/)[0]) || false;
  }, 10000);
  const cdpListeners = (await listeners()).filter(([, local]) => local.endsWith(':' + endpoint));
  assert(cdpListeners.length > 0, 'CDP listener found in Windows socket table');
  for (const [, local, , , pid] of cdpListeners) {
    assert(['127.0.0.1:' + endpoint, '[::1]:' + endpoint].includes(local));
    assert.equal(Number(pid), app.child.pid, 'listener belongs to candidate executable');
  }
  const targets = await httpJson(`http://127.0.0.1:${endpoint}/json/list`);
  const target = targets.find((entry) => entry.type === 'page' && /^http:\/\/127\.0\.0\.1:\d+\/$/.test(entry.url));
  assert(target, 'exact production game renderer');
  const websocketUrl = new URL(target.webSocketDebuggerUrl);
  assert.equal(websocketUrl.origin, `ws://127.0.0.1:${endpoint}`);
  const socket = new WebSocket(websocketUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('Could not attach Chromium CDP')), { once: true });
  });
  const pending = new Map();
  const requests = [];
  const origin = new URL(target.url).origin;
  let id = 0;
  socket.addEventListener('message', ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data);
    if (pending.has(id)) {
      const { resolve, reject } = pending.get(id);
      pending.delete(id);
      if (error) reject(new Error('Chromium CDP command failed (' + error.code + ')'));
      else resolve(result);
    }
    if (method === 'Network.requestWillBeSent' && ['POST', 'DELETE'].includes(params.request.method)) {
      const { request } = params;
      const url = new URL(request.url);
      const entry = { id: params.requestId, method: request.method, local: url.origin === origin, path: url.pathname };
      if (url.pathname === '/api/models/llm/validate') {
        const body = JSON.parse(request.postData || '{}');
        entry.check = body.check;
        entry.hasKey = typeof body.api_key === 'string' && body.api_key.length > 0;
      }
      requests.push(entry);
    }
    if (method === 'Network.responseReceived') {
      const entry = requests.find((item) => item.id === params.requestId);
      if (entry) entry.status = params.response.status;
    }
    if (method === 'Network.loadingFailed') {
      const entry = requests.find((item) => item.id === params.requestId);
      if (entry) entry.failure = /^net::ERR_[A-Z_0-9]+$/.test(params.errorText) ? params.errorText : 'failed';
    }
  });
  socket.addEventListener('close', () => {
    for (const { reject } of pending.values()) reject(new Error('Chromium renderer disconnected'));
    pending.clear();
  });
  function send(method, params = {}) {
    const requestId = ++id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error('Chromium CDP command timed out: ' + method));
      }, 15000);
      pending.set(requestId, {
        resolve: (result) => { clearTimeout(timer); resolve(result); },
        reject: (error) => { clearTimeout(timer); reject(error); },
      });
      socket.send(JSON.stringify({ id: requestId, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    assert(!result.exceptionDetails, 'packaged renderer evaluation failed');
    return result.result.value;
  }
  await send('Network.enable');
  await until('mounted production canvas', () => evaluate('Boolean(' + control + ' && document.querySelector("canvas.is-ready"))'));
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  return { port: endpoint, socket, send, evaluate, origin, requests };
}

async function httpJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
  assert.equal(response.status, 200);
  return response.json();
}

async function verifyClosedListener(port) {
  await assert.rejects(fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) }));
}

async function snap(cdp, name) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  assert(data.length > 1000, 'screenshot has substantial image data');
  await fs.writeFile(path.join(root, name + '.png'), Buffer.from(data, 'base64'));
}

function element(selector) {
  return 'document.querySelector(' + JSON.stringify(selector) + ')';
}

async function mouse(cdp, type, [x, y], pressed = false) {
  await cdp.send('Input.dispatchMouseEvent', { type, x, y,
    button: type === 'mouseMoved' ? 'none' : 'left', buttons: pressed ? 1 : 0,
    clickCount: type === 'mouseMoved' ? 0 : 1 });
}

async function click(cdp, selector) {
  const point = await until(selector, () => cdp.evaluate(`(() => {
    const el = ${element(selector)};
    if (!el || el.disabled) return false;
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const { x, y, width, height } = el.getBoundingClientRect();
    const center = [x + width / 2, y + height / 2];
    return el.contains(document.elementFromPoint(...center)) && center;
  })()`));
  await mouse(cdp, 'mouseMoved', point);
  await mouse(cdp, 'mousePressed', point, true);
  await mouse(cdp, 'mouseReleased', point);
}

async function input(cdp, selector, text, type = 'password') {
  await click(cdp, selector);
  assert.equal(await cdp.evaluate(`${element(selector)}.type`), type, 'expected input type');
  await cdp.send('Input.insertText', { text });
  assert.equal(await cdp.evaluate(`${element(selector)}.value.length`), text.length);
}

async function state(cdp, wanted) {
  await until(wanted, () => cdp.evaluate(`${control}.getState() === ${JSON.stringify(wanted)}`), 60000);
}

async function selectMode(cdp, mode, action) {
  await state(cdp, 'WALL_IDLE');
  assert.equal(await cdp.evaluate(`${control}.triggerDeconstructAtPiece("P04")`), true);
  await state(cdp, 'CLUSTER_IDLE');
  assert.equal(await cdp.evaluate(`${control}.expandCluster()`), true);
  await state(cdp, 'CLUSTER_EXPANDED');
  assert.equal(await cdp.evaluate(`${control}.selectModeEntry(${JSON.stringify(mode)})`), true);
  await click(cdp, `[data-mode-confirm-action="${action}"]`);
}

async function verifyNative(exe, profile) {
  await usingApp(exe, profile, false, async (app) => {
    const window = await powershell(`(Get-Process -Id ${app.child.pid}).MainWindowTitle`);
    assert.match(window, /Spatial Puzzle & AI Decision Lab/);
    assert.equal(await fs.access(path.join(app.chromium, 'DevToolsActivePort')).then(() => true, () => false), false);
    const second = launch(exe, profile, false);
    try {
      await until('second launch to exit', () => second.child.exitCode !== null, 15000);
      assert.deepEqual(await second.exit, { code: 0, signal: null });
      assert.deepEqual(await backends(app.child.pid), app.backendPids);
      assert.equal(app.child.exitCode, null);
      const childListeners = (await listeners()).filter(([, , , , pid]) => Number(pid) === app.backendPids[0]);
      assert.equal(childListeners.length, 1, 'one backend TCP listener');
      assert.match(childListeners[0][1], /^127\.0\.0\.1:\d+$/, 'local-only backend listener');
      check('unmodified native launch and single-instance lock', {
        mainWindow: window, backendChildren: 1, backendAddress: childListeners[0][1],
      });
    } finally {
      if (second.child.exitCode === null) second.child.kill();
    }
  });
  check('native window close and backend exit');
}

async function verifyBackendRecovery(exe, profile) {
  const previous = await readyCount(profile);
  const app = launch(exe, profile, false);
  try {
    await waitForReady(app, previous);
    const [backend] = app.backendPids;
    process.kill(backend);
    const log = path.join(profile, 'MaterialMatrix', 'logs', 'main.log');
    await until('unexpected backend exit logged by release EXE', async () =>
      (await fs.readFile(log, 'utf8')).includes('Local backend exited unexpectedly.'));
    const nativeDialog = await until('Windows error dialog or automatic app exit', async () => {
      if (app.child.exitCode !== null) return { dismissed: false, mode: 'automatic' };
      const windows = await powershell(`
      $ErrorActionPreference = 'Stop'
      Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
      $condition = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ProcessIdProperty, ${app.child.pid})
      $windows = [Windows.Automation.AutomationElement]::RootElement.FindAll([Windows.Automation.TreeScope]::Children, $condition)
      foreach ($window in $windows) {
        $current = $window.Current
        if ($current.IsOffscreen -or $current.Name -ne 'MATERIAL MATRIX') { continue }
        $pattern = $window.GetCurrentPattern([Windows.Automation.WindowPattern]::Pattern)
        $pattern.Close()
        'closed: ' + $current.ClassName
      }
      `);
      return windows.startsWith('closed: ') && { dismissed: true, mode: windows.slice(8) };
    }, 10000).catch(async (error) => {
      if (!error.message.startsWith('Timed out waiting for ')) throw error;
      const close = `$process = Get-Process -Id ${app.child.pid} -ErrorAction Stop; ` +
        'if ($process.CloseMainWindow()) { "closed" }';
      const closed = await powershell(close);
      assert.equal(closed, 'closed', 'Could not close the candidate window after its backend exited');
      return { dismissed: false, mode: 'main-window-close' };
    });
    await until('desktop process shutdown following backend loss', () => app.child.exitCode !== null, 20000);
    assert.deepEqual(await app.exit, { code: 0, signal: null });
    assert(!processAlive(backend));
    check('release detects unexpected backend loss and exits', { nativeDialog });
  } finally {
    if (app.child.exitCode === null) app.child.kill();
  }
  await usingApp(exe, profile, false, async (restarted) => {
    assert.notEqual(restarted.backendPids[0], app.backendPids[0]);
  });
  check('no-debug relaunch starts a fresh backend after unexpected loss');
}

async function session(cdp) {
  const gameId = await cdp.evaluate(`${control}.getMatchSessionStatus().gameId`);
  assert.match(gameId, /^[\w-]+$/);
  return cdp.evaluate(`fetch('/api/games/${gameId}').then(r => { if (!r.ok) throw new Error('Game read failed'); return r.json(); })`);
}

async function verifyMatchExit(cdp, gameId) {
  assert.match(gameId, /^[\w-]+$/);
  await click(cdp, '[data-hud-action="exit"]');
  await state(cdp, 'WALL_IDLE');
  const endpoint = '/api/games/' + gameId;
  const outcome = await until('local close response', () => cdp.requests.find((item) =>
    item.method === 'DELETE' && item.local && item.path === endpoint && (item.status || item.failure)));
  const authorityStatus = await cdp.evaluate(`fetch(${JSON.stringify(endpoint)}).then(r => r.status)`);
  assert.equal(authorityStatus, 404, 'backend no longer recognizes exited match');
  return { closeStatus: outcome.status, closeFailure: outcome.failure, authorityStatus };
}

async function dragCandidate(cdp, planned) {
  const pickupPoints = await cdp.evaluate(`(() => {
    const ui = ${control};
    const pieces = ui.getHumanPlacementDiagnostics().snapshot.available_pieces;
    const { slots } = ui.getPhase23Diagnostics().opticalFabrication;
    const layout = ui.auditGameplaySpatialLayout();
    const points = [];
    for (const slot of slots.filter(slot => slot.present ${planned ? `&& slot.slotIndex === ${planned.piece_index}` : ''})) {
      const box = layout.candidateSlotsScreen[slot.slotIndex];
      points.push(ui.projectGameplayPoint(...slot.worldCenter));
      if (!pieces[slot.slotIndex]) continue;
      for (const row of [0.5, 0.25, 0.75, 0.125, 0.875]) {
        for (const col of [0.5, 0.25, 0.75, 0.125, 0.875]) {
          points.push([box.minX + box.widthPx * col, box.minY + box.heightPx * row]);
        }
      }
    }
    return points;
  })()`);
  let picked = false;
  for (const point of pickupPoints) {
    await mouse(cdp, 'mouseMoved', point);
    const cursor = await cdp.evaluate('document.querySelector("canvas").style.cursor');
    if (cursor !== 'grab' && cursor !== 'pointer') continue;
    await mouse(cdp, 'mousePressed', point, true);
    picked = await cdp.evaluate(`${control}.getHumanPlacementDiagnostics().phase === 'dragging'`);
    if (picked) break;
    await mouse(cdp, 'mouseReleased', point);
  }
  assert(picked, 'trusted mouse pressed a fabricated Human candidate');
  const project = (row, col) => cdp.evaluate(`${control}.projectGameplayPoint(...${control}.logicalToWorldCellCenter(${row}, ${col}))`);
  let target = await project(5, 5);
  await mouse(cdp, 'mouseMoved', target, true);
  if (planned) {
    const observed = await until('Human preview coordinates', () => cdp.evaluate(`${control}.getHumanPlacementDiagnostics().preview?.move`));
    const targetRow = 5 + planned.anchor_row - observed.anchor_row;
    const targetCol = 5 + planned.anchor_col - observed.anchor_col;
    target = await project(targetRow, targetCol);
    await mouse(cdp, 'mouseMoved', target, true);
  }
  const preview = await until('legal Human drag preview', () => cdp.evaluate(
    `${control}.getHumanPlacementDiagnostics().preview?.legal && ${control}.getHumanPlacementDiagnostics().preview.move`));
  if (planned) assert.deepEqual(preview, planned);
  await mouse(cdp, 'mouseReleased', target);
  return preview;
}

async function verifyHuman(cdp) {
  await selectMode(cdp, 'human', 'start-mode');
  await click(cdp, '[data-hud-action="initialize"]');
  await state(cdp, 'GAME_READY');
  const initial = await session(cdp);
  assert.equal(initial.mode, 'human');
  const preview = await dragCandidate(cdp);
  await until('one confirmed Human move', () => cdp.evaluate(`${control}.getHumanPlacementDiagnostics().confirmedMoves === 1`));
  const committed = await session(cdp);
  assert.equal(committed.state_version, initial.state_version + 1);
  assert(cdp.requests.some((request) => request.path === `/api/games/${initial.game_id}/moves` && request.status === 200));
  const expectedCells = initial.state.available_pieces[preview.piece_index].map(([row, col]) =>
    [preview.anchor_row + row, preview.anchor_col + col]);
  const occupiedCells = committed.state.board.flatMap((row, r) =>
    row.flatMap((cell, c) => cell ? [[r, c]] : []));
  assert.deepEqual(occupiedCells, expectedCells.sort(([r1, c1], [r2, c2]) => r1 - r2 || c1 - c2));
  await snap(cdp, 'human-committed');
  check('Human pointer drag committed by real backend', { stateVersion: committed.state_version });
  const exit = await verifyMatchExit(cdp, initial.game_id);
  check('Human EXIT returns to home and removes match at backend', exit);
}

function planLineClear(state, direction) {
  const focus = 5;
  const horizontal = direction === 'row';
  const columns = state.board[focus].length;
  let best = null;
  for (let piece = 0; piece < state.available_pieces.length; piece++) {
    const shape = state.available_pieces[piece];
    if (!shape) continue;
    for (let row = 0; row < state.board.length; row++) {
      for (let col = 0; col < columns; col++) {
        const cells = shape.map(([r, c]) => [row + r, col + c]);
        if (cells.some(([r, c]) => state.board[r]?.[c] !== 0)) continue;
        const board = state.board.map((values) => [...values]);
        for (const [r, c] of cells) board[r][c] = 1;
        const completes = horizontal ? board.some((values) => values.every(Boolean)) :
          board[0].some((_, c) => board.every((values) => Boolean(values[c])));
        const lineCoordinates = cells.map(([r, c]) => horizontal ? r : c);
        const growth = lineCoordinates.filter((coordinate) => coordinate === focus).length;
        const nearby = lineCoordinates.filter((coordinate) => Math.abs(coordinate - focus) === 1).length;
        const position = horizontal ? col : row;
        const edge = Math.min(position, columns - 1 - position);
        const value = (completes ? 10000 : 0) + 100 * growth - 10 * nearby - edge - Math.abs((horizontal ? row : col) - focus);
        if (!best || value > best.value) best = { value, move: { piece_index: piece, anchor_row: row, anchor_col: col } };
      }
    }
  }
  assert(best, 'Human game has a legal line-building move');
  return best.move;
}

async function verifyHumanScore(cdp, direction) {
  await selectMode(cdp, 'human', 'start-mode');
  await click(cdp, '[data-hud-action="initialize"]');
  await state(cdp, 'GAME_READY');
  for (let moves = 1; moves <= 16; moves++) {
    const before = await session(cdp);
    const requestStart = cdp.requests.length;
    await dragCandidate(cdp, planLineClear(before.state, direction));
    await until('confirmed Human scoring move ' + moves, () => cdp.evaluate(`${control}.getHumanPlacementDiagnostics().confirmedMoves === ${moves}`));
    const movement = cdp.requests.slice(requestStart).find((request) => request.path.endsWith('/moves') && request.status === 200);
    assert(movement, 'Human scoring move reached the backend');
    const packet = await cdp.send('Network.getResponseBody', { requestId: movement.id });
    const result = JSON.parse(packet.base64Encoded ? Buffer.from(packet.body, 'base64').toString() : packet.body);
    assert(result.success);
    await state(cdp, 'GAME_READY');
    const after = await session(cdp);
    assert.equal(after.state_version, before.state_version + 1);
    assert.equal(after.state.score, before.state.score + result.score_gained);
    const intendedLines = direction === 'row' ? result.cleared_rows : result.cleared_cols;
    if (intendedLines.length) {
      for (const row of result.cleared_rows) assert(after.state.board[row].every((cell) => cell === 0));
      for (const col of result.cleared_cols) assert(after.state.board.every((row) => row[col] === 0));
      assert(result.score_gained > 0);
      await snap(cdp, direction === 'row' ? 'human-line-score' : 'human-column-score');
      check('Human pointer placements cleared a ' + direction + ' and increased authoritative score', {
        moves, rows: result.cleared_rows, columns: result.cleared_cols, scoreGained: result.score_gained,
        score: after.state.score,
      });
      return;
    }
    await until('Human board unlocked after scoring animation', () => cdp.evaluate(`!${control}.getClearanceDiagnostics().inputLockedByClear`));
  }
  assert.fail('No Human ' + direction + ' clear within the 16 real placement budget');
}

async function startQ(cdp, model) {
  await selectMode(cdp, 'q_learning', 'select-model');
  await until('six selectable Q models', () => cdp.evaluate('document.querySelectorAll("[data-model-available=true]").length === 6'));
  await click(cdp, `[data-model-available="true"][data-model-id="${model}"]`);
  await click(cdp, '[data-lab-action="confirm"]');
  await click(cdp, '[data-hud-action="initialize"]');
  await state(cdp, 'GAME_READY');
}

async function verifyQ(cdp) {
  for (const model of models) {
    await startQ(cdp, model);
    const committed = await until('authority commit for ' + model, async () => {
      const current = await session(cdp);
      assert.equal(current.model.model_id, model);
      return current.state_version > 0 && current.last_commit && current;
    }, 60000);
    assert.equal(committed.mode, 'q_learning');
    await snap(cdp, 'q-' + model);
    const exit = await verifyMatchExit(cdp, committed.game_id);
    check('Q-learning authoritative placement ' + model, { stateVersion: committed.state_version, ...exit });
  }
}

async function verifyQControls(cdp) {
  const model = 'v1-10000';
  await startQ(cdp, model);
  await click(cdp, '[data-hud-action="pause"]');
  const paused = await until('authoritative paused state', async () => {
    const current = await session(cdp);
    return current.run_state === 'paused' && current;
  });
  assert.equal(paused.model.model_id, model);
  await sleep(700);
  assert.equal((await session(cdp)).state_version, paused.state_version);
  check('Q pause freezes authoritative version', { model, stateVersion: paused.state_version });

  const speed = await cdp.evaluate(`${control}.getMatchSessionStatus().ai.speed`);
  await click(cdp, '[data-hud-action="speed"]');
  const changedSpeed = await cdp.evaluate(`${control}.getMatchSessionStatus().ai.speed`);
  assert.notEqual(changedSpeed, speed);
  check('Q speed control cycles the visible setting', { model, speed, changedSpeed });

  await click(cdp, '[data-hud-action="xray"]');
  await present(cdp, '[data-xray-overlay][data-xray-view-state="XRAY"][data-xray-mode="q_learning"]');
  await snap(cdp, 'q-controls-xray');
  assert.equal((await session(cdp)).state_version, paused.state_version);
  await click(cdp, '[data-hud-action="xray"]');
  await present(cdp, '[data-hud-xray-state="NORMAL"]');
  check('Q X-RAY opens, observes the paused board, and returns to normal view', { model });

  await click(cdp, '[data-hud-action="single-step"]');
  await until('one authoritative Q single-step commit', async () => (await session(cdp)).state_version > paused.state_version);
  await sleep(700);
  const stepped = await session(cdp);
  assert.equal(stepped.state_version, paused.state_version + 1);
  assert.equal(stepped.run_state, 'paused');
  check('Q single-step commits exactly one move and stays paused', { model, stateVersion: stepped.state_version });

  await click(cdp, '[data-hud-action="pause"]');
  const resumed = await until('automatic Q placement after resume', async () => {
    const current = await session(cdp);
    return current.run_state === 'active' && current.state_version > stepped.state_version && current;
  });
  check('Q resume restarts automatic authoritative placement', { model, stateVersion: resumed.state_version });
}

async function studio(cdp) {
  await selectMode(cdp, 'llm', 'configure-llm');
  await until('LLM Studio catalog and credential state', () => cdp.evaluate(
    `${control}.getState() === 'LLM_STUDIO' && ${control}.getLlmStudioState().catalogStatus === 'ready' && ` +
    `!${control}.getLlmStudioState().credentialLookupBusy`));
  assert.deepEqual(await cdp.evaluate('Array.from(document.querySelectorAll("[data-llm-provider]"), x => x.dataset.llmProvider)'), providers);
}

function credential(cdp, scope, expected) {
  return cdp.evaluate(`${storage}.resolveCredential(${JSON.stringify(scope)}).then((x) => ` +
    `x.status === 'found' && x.apiKey === ${JSON.stringify(expected)})`);
}

async function present(cdp, selector) {
  await until(selector, () => cdp.evaluate(`Boolean(${element(selector)})`));
}

async function verifyNoUpstream(cdp) {
  const got = cdp.requests.map(({ id, ...entry }) => entry);
  assert.equal(got.length, 1, 'setup advanced only to one local static validation POST');
  const [request] = got;
  assert.deepEqual(request, { method: 'POST', local: true, path: '/api/models/llm/validate', check: 'static', hasKey: false, status: 200 });
}

async function containedFile(profile, file) {
  return fs.readFile(path.join(profile, 'MaterialMatrix', file));
}

async function verifyStoredFiles(profile) {
  const encrypted = await containedFile(profile, 'credentials.v1.enc');
  const preferences = await containedFile(profile, 'llm_preferences.json');
  const desktopLog = await containedFile(profile, 'logs/main.log');
  assert(Object.keys(JSON.parse(encrypted).entries).length > 0);
  assert(!encrypted.includes(Buffer.from(synthetic)), 'container excludes synthetic plaintext');
  assert(!preferences.includes(Buffer.from(synthetic)), 'preferences exclude synthetic plaintext');
  assert(!desktopLog.includes(Buffer.from(synthetic)), 'desktop log excludes synthetic plaintext');
}

async function writeLlm(app) {
  const { cdp, profile } = app;
  await studio(cdp);
  assert.equal(await cdp.evaluate('typeof require + ":" + typeof process + ":" + typeof ipcRenderer'), 'undefined:undefined:undefined');
  assert.equal(await cdp.evaluate(`${storage}.getCapabilities().then(x => x.securePersistenceAvailable)`), true);
  assert.equal((await fetch(cdp.origin + '/api/models/llm', { signal: AbortSignal.timeout(3000) })).status, 403);
  const confirm = element('[data-llm-action="confirm"]');
  assert.equal(await cdp.evaluate(`${confirm}.disabled`), true);
  await snap(cdp, 'llm-first-use');
  check('first-use LLM Studio exposes nine providers and gates play with no key');

  await click(cdp, '[data-llm-provider="openai"]');
  await click(cdp, '[data-llm-reasoning="low"]');
  await input(cdp, selectors.apiKey, synthetic);
  await click(cdp, '[data-llm-provider="deepseek"]');
  await input(cdp, selectors.apiKey, synthetic + '-temporary');
  await click(cdp, '[data-llm-provider="openai"]');
  await present(cdp, selectors.temporary);
  assert.equal(await credential(cdp, openai, synthetic), true);
  assert.equal(await credential(cdp, deepseek, synthetic + '-temporary'), true);
  await click(cdp, '[data-llm-validate-model]');
  await present(cdp, selectors.billable);
  await snap(cdp, 'llm-billable-consent');
  await click(cdp, '[data-llm-billable-cancel]');
  await until('cancelled paid dialog', () => cdp.evaluate(`!${element(selectors.billable)}`));
  await verifyNoUpstream(cdp);
  check('local keyless static validation followed by paid confirmation and cancel');

  await click(cdp, selectors.remember);
  await present(cdp, selectors.saved);
  await verifyStoredFiles(profile);
  await click(cdp, '[data-llm-action="edit-saved-key"]');
  await input(cdp, selectors.draftKey, synthetic + '-discarded');
  await click(cdp, '[data-llm-action="cancel-edit-key"]');
  assert.equal(await credential(cdp, openai, synthetic), true);
  await click(cdp, '[data-llm-action="edit-saved-key"]');
  await input(cdp, selectors.draftKey, synthetic + '-updated');
  await click(cdp, '[data-llm-action="save-edited-key"]');
  await present(cdp, selectors.saved);
  assert.equal(await credential(cdp, openai, synthetic + '-updated'), true);
  assert.equal(await cdp.evaluate(`${storage}.resolveCredential(${JSON.stringify(unrelatedOpenaiEndpoint)}).then(x => x.status)`),
    'not_found');
  assert.equal(await cdp.evaluate('localStorage.length + sessionStorage.length'), 0);
  await verifyStoredFiles(profile);
  await verifyNoUpstream(cdp);
  await snap(cdp, 'llm-encrypted-key');
  check('Windows credential UI saves, cancels edit, replaces and isolates endpoints without plaintext in local files');
}

async function restartLlm(app) {
  const { cdp, profile } = app;
  await studio(cdp);
  await present(cdp, '[data-llm-provider="openai"][data-llm-provider-selected="true"]');
  await present(cdp, selectors.saved);
  assert.equal(await credential(cdp, openai, synthetic + '-updated'), true);
  assert.equal(await credential(cdp, deepseek, synthetic + '-temporary'), false);
  assert.equal(await cdp.evaluate(`${storage}.resolveCredential(${JSON.stringify(deepseek)}).then(x => x.status)`), 'not_found');
  await snap(cdp, 'llm-restarted-relocated');
  check('hash-identical relocated EXE reopens DPAPI key and discards session-only key');
  await click(cdp, '[data-llm-advanced-toggle]');
  await click(cdp, '[data-llm-data-action="clear-all-keys"]');
  await present(cdp, '[data-llm-data-dialog="clear_all_keys"]');
  await click(cdp, '[data-llm-data-confirm]');
  await present(cdp, selectors.apiKey);
  await assert.rejects(containedFile(profile, 'credentials.v1.enc'), { code: 'ENOENT' });
  assert.deepEqual(await cdp.evaluate(`${storage}.getCredentialCounts()`), { sessionTempCount: 0, persistentCount: 0 });
  assert.deepEqual(cdp.requests, []);
  check('UI clear-all removes the encrypted container');
}

async function emptyLlm(cdp) {
  await studio(cdp);
  await present(cdp, selectors.apiKey);
  assert.equal(await cdp.evaluate(`${storage}.resolveCredential(${JSON.stringify(openai)}).then(x => x.status)`), 'not_found');
  assert.equal(await cdp.evaluate(`${element(selectors.apiKey)}.value`), '');
  assert.deepEqual(cdp.requests, []);
  check('subsequent profile restart keeps cleared key absent');
}

async function openLlmAdvanced(cdp) {
  const panel = element('[data-llm-advanced-panel]');
  if (!await cdp.evaluate(`Boolean(${panel})`)) await click(cdp, '[data-llm-advanced-toggle]');
}

async function verifyLlmPersonal(cdp) {
  await studio(cdp);
  await input(cdp, selectors.apiKey, synthetic + '-unrelated');
  await click(cdp, selectors.remember);
  await present(cdp, selectors.saved);
  await click(cdp, '[data-llm-provider="custom"]');
  const model = 'matrix-portable-manual-test';
  await input(cdp, '[data-llm-input="model-id"]', model, 'text');
  await input(cdp, '[data-llm-input="base-url"]', customScope.normalizedEndpoint, 'url');
  await click(cdp, '[data-llm-checkbox="allow-custom-endpoint"]');
  await openLlmAdvanced(cdp);
  await click(cdp, '[data-llm-validate="static"]');
  await until('local custom model syntax validation accepted', () => cdp.evaluate(
    `${control}.getLlmStudioState().staticStatus === 'valid'`));
  const metadata = await cdp.evaluate(`(() => {
    const state = ${control}.getLlmStudioState();
    return [state.selectedProviderId, state.modelId, state.customBaseUrl, state.resolvedEndpointKind];
  })()`);
  assert.deepEqual(metadata, ['custom', model, customScope.normalizedEndpoint, 'custom']);
  await verifyNoUpstream(cdp);
  await snap(cdp, 'llm-custom-manual-static');
  await input(cdp, selectors.apiKey, synthetic + '-custom');
  await click(cdp, selectors.remember);
  await present(cdp, selectors.saved);
  assert.equal(await credential(cdp, customScope, synthetic + '-custom'), true);
  assert.equal(await credential(cdp, deepseek, synthetic + '-unrelated'), true);
  const confirm = element('[data-llm-action="confirm"]');
  await until('configured custom launch enabled', () => cdp.evaluate(`!${confirm}.disabled`));
  await click(cdp, '[data-llm-checkbox="allow-custom-endpoint"]');
  assert.equal(await cdp.evaluate(`${confirm}.disabled`), true);
  check('custom HTTPS endpoint and manual model ID validate locally and denied consent disables launch', { model, endpointKind: 'custom' });

  await click(cdp, '[data-llm-action="clear-saved-key"]');
  await present(cdp, selectors.apiKey);
  assert.equal(await cdp.evaluate(`${storage}.resolveCredential(${JSON.stringify(customScope)}).then(x => x.status)`), 'not_found');
  assert.equal(await credential(cdp, deepseek, synthetic + '-unrelated'), true);
  check('single saved-key clear removes only its provider and endpoint scope');

  await until('manual configuration persisted', () => cdp.evaluate(`${storage}.loadPreferences().then(x => x?.providers.custom?.modelId === ${JSON.stringify(model)})`));
  await openLlmAdvanced(cdp);
  await click(cdp, '[data-llm-data-action="reset-preferences"]');
  await present(cdp, '[data-llm-data-dialog="reset_preferences"]');
  await click(cdp, '[data-llm-data-confirm]');
  await present(cdp, '[data-llm-provider="deepseek"][data-llm-provider-selected="true"]');
  assert.equal(await cdp.evaluate(`${storage}.loadPreferences()`), null);
  assert.equal(await credential(cdp, deepseek, synthetic + '-unrelated'), true);
  await verifyNoUpstream(cdp);
  check('ordinary preference reset restores DeepSeek defaults and retains the separate encrypted key');

  await openLlmAdvanced(cdp);
  await click(cdp, '[data-llm-data-action="clear-all-keys"]');
  await click(cdp, '[data-llm-data-confirm]');
  await present(cdp, selectors.apiKey);
}

async function verifyRelocation(exe) {
  const parent = path.dirname(exe);
  const folder = path.join(root, 'Portable Relocation With Spaces');
  await fs.cp(parent, folder, { recursive: true, errorOnExist: true, force: false });
  const files = [path.basename(exe), 'resources/app.asar', 'resources/backend/material-matrix-backend.exe'];
  for (const relative of files) {
    assert.equal(await sha256(path.join(parent, relative)), await sha256(path.join(folder, relative)));
  }
  return path.join(folder, path.basename(exe));
}

async function main() {
  assert.equal(process.platform, 'win32', 'Windows is required');
  assert(candidate && chosen.every((test) => tests.includes(test)),
    'Usage: node portable-acceptance.cjs PATH_TO_MATERIAL-MATRIX.exe [all|comma-separated suites: ' + tests.join(', ') + ']');
  const exe = path.resolve(candidate);
  const resources = path.join(path.dirname(exe), 'resources');
  await fs.access(path.join(resources, 'app.asar'));
  await fs.access(path.join(resources, 'backend', 'material-matrix-backend.exe'));
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'matrix-portable-rc-'));
  console.log('EVIDENCE ' + root);
  evidence.exe = exe;
  evidence.sha256 = await sha256(exe);
  evidence.appAsarSha256 = await sha256(path.join(resources, 'app.asar'));
  evidence.backendSha256 = await sha256(path.join(resources, 'backend', 'material-matrix-backend.exe'));
  evidence.suites = {};
  for (const suite of chosen) {
    const profile = path.join(root, suite + '-profile');
    try {
      if (suite === 'native') await verifyNative(exe, profile);
      if (suite === 'human') await usingApp(exe, profile, true, (app) => verifyHuman(app.cdp));
      if (suite === 'q') await usingApp(exe, profile, true, (app) => verifyQ(app.cdp));
      if (suite === 'human-score') await usingApp(exe, profile, true, (app) => verifyHumanScore(app.cdp, 'row'));
      if (suite === 'human-column') await usingApp(exe, profile, true, (app) => verifyHumanScore(app.cdp, 'column'));
      if (suite === 'q-controls') await usingApp(exe, profile, true, (app) => verifyQControls(app.cdp));
      if (suite === 'backend-recovery') await verifyBackendRecovery(exe, profile);
      if (suite === 'llm-personal') await usingApp(exe, profile, true, (app) => verifyLlmPersonal(app.cdp));
      if (suite === 'llm') {
        await usingApp(exe, profile, true, writeLlm);
        const moved = await verifyRelocation(exe);
        await usingApp(moved, profile, true, restartLlm);
        await usingApp(moved, profile, true, (app) => emptyLlm(app.cdp));
      }
      evidence.suites[suite] = { status: 'passed' };
    } catch (error) {
      evidence.suites[suite] = { status: 'failed', error: error.message };
      console.error('FAIL ' + suite + ': ' + error.message);
      process.exitCode = 1;
    }
  }
}

main().catch((error) => {
  evidence.error = error.message;
  console.error('FAIL ' + error.message);
  process.exitCode = 1;
}).finally(async () => {
  evidence.finished = new Date().toISOString();
  if (root) await fs.writeFile(path.join(root, 'result.json'), JSON.stringify(evidence, null, 2) + '\n');
});
