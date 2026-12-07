'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { app, BrowserWindow, dialog, safeStorage } = require('electron');

const root = process.env.MATRIX_SEC_TEST_ROOT;
const phase = process.env.MATRIX_SEC_TEST_PHASE;
if (!root || !path.isAbsolute(root) || path.basename(root).indexOf('matrix-sec-win-') !== 0 ||
    !['write', 'restart', 'studio', 'unavailable', 'empty', 'llm'].includes(phase)) throw new Error('isolated Windows test profile required');
process.env.LOCALAPPDATA = root;
app.setPath('crashDumps', root);
const worktree = process.env.MATRIX_SEC_TEST_WORKTREE || path.resolve(__dirname, '../../..');
const appMain = path.join(worktree, 'packaging', 'electron', 'main.js');
const key = 'matrix-sec-windows' + '-synthetic-test-key';
const tempKey = key + '-session';
const scope = {
  providerId: 'deepseek', normalizedEndpoint: 'https://api.deepseek.com',
  endpointKind: 'official', scopeKey: 'deepseek::https://api.deepseek.com',
};
const tempScope = {
  providerId: 'deepseek', normalizedEndpoint: 'https://gateway.example/v1',
  endpointKind: 'custom', scopeKey: 'deepseek::https://gateway.example/v1',
};

const timer = setTimeout(() => {
  console.error('Windows desktop acceptance timed out');
  app.exit(1);
}, phase === 'llm' ? 210000 : 100000);
dialog.showErrorBox = () => console.error('Application showed an error dialog during acceptance');
if (phase === 'unavailable') safeStorage.isAsyncEncryptionAvailable = async () => false;
require(appMain);

async function gameWindow() {
  while (true) {
    const game = BrowserWindow.getAllWindows().find((candidate) =>
      candidate.webContents.getURL().startsWith('http://127.0.0.1:') &&
      !candidate.webContents.isLoadingMainFrame());
    if (game) return game;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

gameWindow().then(verify).then(() => {
  clearTimeout(timer);
  console.log('PASS Windows native Electron ' + process.versions.electron + ' ' + phase);
  app.quit();
}).catch((error) => {
  clearTimeout(timer);
  console.error('FAIL ' + (error.stack || error.message));
  app.once('will-quit', () => app.exit(1));
  app.quit();
});

async function verify(window) {
  const contents = window.webContents;
  const appUrl = contents.getURL();
  assert.match(appUrl, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  const js = (expression) => contents.executeJavaScript(expression);
  const call = (method, ...args) => js(
    'window.__MATERIAL_MATRIX_LLM_STORAGE__[' + JSON.stringify(method) + '](...' + JSON.stringify(args) + ')'
  );
  const protectedPlaintext = async (credentialScope, expected) => {
    const found = await js('window.__MATERIAL_MATRIX_LLM_STORAGE__.resolveCredential(' +
      JSON.stringify(credentialScope) + ').then((x) => x.status === "found" && x.apiKey === ' +
      JSON.stringify(expected) + ')');
    assert.equal(found, true, 'matching synthetic key resolves only for the requested scope');
  };
  assert.equal(await js('typeof require + ":" + typeof process + ":" + typeof ipcRenderer'), 'undefined:undefined:undefined');
  assert.equal(await js('Object.keys(window.__MATERIAL_MATRIX_LLM_STORAGE__).length'), 13);
  const capabilities = await call('getCapabilities');
  assert.equal(capabilities.securePersistenceAvailable, phase !== 'unavailable');
  assert.equal((await fetch(appUrl + 'api/models/llm')).status, 403);
  assert.equal(await js('fetch("/api/models/llm").then(r => r.json()).then(r => r.providers.length)'), 9);
  assert.equal(await js('Boolean(window.open("about:blank"))'), false);

  const data = path.join(root, 'MaterialMatrix');
  const file = path.join(data, 'credentials.v1.enc');
  if (phase === 'unavailable') {
    assert.equal((await call('savePersistentCredential', scope, key)).status, 'unavailable');
    assert.equal((await call('saveSessionCredential', scope, key)).status, 'ok');
    await protectedPlaintext(scope, key);
    await assert.rejects(fs.access(file), { code: 'ENOENT' });
    return;
  }
  if (phase === 'empty') {
    assert.deepEqual(await call('getCredentialCounts'), { sessionTempCount: 0, persistentCount: 0 });
    assert.equal((await call('resolveCredential', scope)).status, 'not_found');
    return;
  }
  if (phase === 'studio' || phase === 'llm') {
    contents.setBackgroundThrottling(false);
    await verifyStudio(contents, call, data);
    return;
  }
  if (phase === 'write') {
    assert.equal(await call('loadPreferences'), null);
    assert.equal((await call('savePreferences', { version: 1, lastProviderId: 'deepseek', providers: {
      deepseek: { modelId: 'deepseek-flash', reasoningEffort: 'low', apiKey: key },
    } })).status, 'ok');
    assert.equal((await call('saveSessionCredential', tempScope, tempKey)).status, 'ok');
    await protectedPlaintext(tempScope, tempKey);
    const reloaded = new Promise((resolve) => contents.once('did-finish-load', resolve));
    contents.reload();
    await reloaded;
    await protectedPlaintext(tempScope, tempKey);
    assert.equal((await call('savePersistentCredential', scope, key)).status, 'ok');
    assert.equal((await call('inspectCredential', scope)).source, 'persistent_encrypted');
    assert.equal((await fs.readFile(file)).includes(Buffer.from(key)), false);
    assert.equal((await fs.readFile(path.join(data, 'llm_preferences.json'))).includes(Buffer.from(key)), false);
    assert.equal((await call('saveSessionCredential', { ...scope, scopeKey: 'bad' }, key)).status, 'unavailable');
    assert.equal(await js('localStorage.length + sessionStorage.length'), 0);
    return;
  }

  assert.equal((await call('loadPreferences')).providers.deepseek.reasoningEffort, 'low');
  assert.equal((await call('resolveCredential', tempScope)).status, 'not_found');
  const info = await call('inspectCredential', scope);
  assert.equal(info.source, 'persistent_encrypted');
  assert.equal(Object.hasOwn(info, 'apiKey'), false);
  await protectedPlaintext(scope, key);
  assert.equal((await call('deletePersistentCredential', scope)).status, 'ok');
  await protectedPlaintext(scope, key);
  assert.equal((await call('inspectCredential', scope)).source, 'session_temp');
  await assert.rejects(fs.access(file), { code: 'ENOENT' });
  assert.equal((await call('clearAllCredentials')).status, 'ok');
  assert.equal((await call('inspectCredential', scope)).status, 'not_found');
  assert.equal((await call('resetPreferences')).status, 'ok');
  assert.equal(await call('loadPreferences'), null);

  const wrongWindow = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(worktree, 'packaging/electron/preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  try {
    await wrongWindow.loadURL('data:text/html,MM%20isolated%20test%20document');
    await assert.rejects(wrongWindow.webContents.executeJavaScript(
      'window.__MATERIAL_MATRIX_LLM_STORAGE__.getCredentialCounts()'
    ), /Storage IPC denied/);
  } finally {
    wrongWindow.destroy();
  }

  const distinct = [
    tempScope,
    { ...tempScope, normalizedEndpoint: 'https://gateway.example/v2', scopeKey: 'deepseek::https://gateway.example/v2' },
    { ...tempScope, providerId: 'custom', scopeKey: 'custom::https://gateway.example/v1' },
  ];
  for (const [index, entry] of distinct.entries()) {
    assert.equal((await call('savePersistentCredential', entry, key + index)).status, 'ok');
  }
  for (const [index, entry] of distinct.entries()) await protectedPlaintext(entry, key + index);
  assert.equal((await call('deleteCredential', distinct[0])).status, 'ok');
  assert.equal((await call('resolveCredential', distinct[0])).status, 'not_found');
  await protectedPlaintext(distinct[1], key + 1);

  const container = JSON.parse(await fs.readFile(file, 'utf8'));
  for (const id of Object.keys(container.entries)) {
    const bytes = Buffer.from(container.entries[id], 'base64');
    bytes[bytes.length - 1] ^= 1;
    container.entries[id] = bytes.toString('base64');
  }
  await fs.writeFile(file, JSON.stringify(container));
  assert.equal((await call('resolveCredential', distinct[1])).status, 'decrypt_failed');
  await fs.writeFile(file, '{ malformed');
  assert.equal((await call('inspectCredential', distinct[1])).status, 'decrypt_failed');
  assert.equal((await call('clearAllCredentials')).status, 'ok');

  const raced = await js('Promise.all([window.__MATERIAL_MATRIX_LLM_STORAGE__.savePersistentCredential(' +
    JSON.stringify(scope) + ',' + JSON.stringify(key) + '),window.__MATERIAL_MATRIX_LLM_STORAGE__.clearAllCredentials()])');
  assert.deepEqual(raced, [{ status: 'ok' }, { status: 'ok' }]);
  await assert.rejects(fs.access(file), { code: 'ENOENT' });
}

async function verifyStudio(contents, call, data) {
  const js = (expression) => contents.executeJavaScript(expression);
  const ui = 'window.__BLOCK_WALL_CONTROL__';
  const delay = () => new Promise((resolve) => setTimeout(resolve, 80));
  async function until(expression, description) {
    const until = Date.now() + (description === 'natural terminal state' ? 135000 : 15000);
    while (Date.now() < until) {
      if (await js(expression)) return;
      await delay();
    }
    const state = await js(ui + '?.getState()');
    throw new Error(description + ' did not complete (wall ' + state + ')');
  }

  const select = (selector) => 'document.querySelector(' + JSON.stringify(selector) + ')';
  async function click(selector) {
    const element = select(selector);
    await until('Boolean(' + element + ' && !' + element + '.disabled)', selector);
    await js(element + '.click()');
  }
  async function input(selector, text) {
    const element = select(selector);
    await until('Boolean(' + element + ')', selector);
    // Pass only a synthetic key to the React input, using its native value setter.
    await js('(() => {const el = ' + element + '; el.focus(); ' +
      'Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,' +
      JSON.stringify(text) + '); el.dispatchEvent(new Event("input",{bubbles:true})); el.blur();})()');
  }
  async function screenshot(name) {
    const image = await contents.capturePage();
    assert.equal(image.isEmpty(), false);
    await fs.writeFile(path.join(root, name + '.png'), image.toPNG());
  }

  await until('Boolean(' + ui + ')', 'game renderer mounted');
  await js(ui + '.setTimeScale(2)');
  const frames = await js('new Promise(resolve=>{let n=0; let token;const tick=()=>{n++;token=requestAnimationFrame(tick)};token=requestAnimationFrame(tick);setTimeout(()=>{cancelAnimationFrame(token);resolve(n)},1000)})');
  console.log('Renderer animation frames in sample: ' + frames);
  async function enterStudio() {
    await js(ui + '.triggerDeconstructAtPiece("P04")');
    await until(ui + '.getState() === "CLUSTER_IDLE"', 'compact sculpture');
    await js(ui + '.expandCluster()');
    await until(ui + '.getState() === "CLUSTER_EXPANDED"', 'mode selector');
    await js(ui + '.selectModeEntry("llm")');
    await click('[data-mode-confirm-action="configure-llm"]');
    await until(ui + '.getState() === "LLM_STUDIO" && ' +
      ui + '.getLlmStudioState().catalogStatus === "ready" && !' +
      ui + '.getLlmStudioState().credentialLookupBusy', 'LLM Studio');
  }


  if (phase === 'llm') {
    assert.equal((await call('resetPreferences')).status, 'ok');
    assert.equal((await call('savePersistentCredential', scope, key)).status, 'ok');
    await enterStudio();
    await until('Boolean(' + select('[data-llm-saved-badge="persistent_encrypted"]') + ')', 'saved key restored');
    await click('[data-llm-action="confirm"]');
    const match = ui + '.getMatchSessionStatus()';
    await until('Boolean(' + match + '.gameId && ' + match + '.llm)', 'authoritative LLM game binding');
    const first = await js(match + '.gameId');
    await click('[data-hud-action="initialize"]');
    await click('[data-hud-action="restart"]');
    await until('Boolean(' + match + '.gameId && ' + match + '.gameId !== ' + JSON.stringify(first) + ')',
      'new session after RESTART');
    const resumed = await js(match);
    assert.equal(resumed.isSimulated, false);
    assert.equal(resumed.llm.provider_id, 'deepseek');
    await click('[data-hud-action="xray"]');
    await until(ui + '.getXRayState().viewState === "XRAY"', 'X-RAY');
    assert.equal(JSON.stringify(await js(ui + '.getXRayState()')).includes(key), false);
    await screenshot('04-offline-xray');
    await click('[data-hud-action="xray"]');
    await until('Boolean(' + select('[data-terminal-exit="play_again"]') + ')', 'natural terminal state');
    await click('[data-terminal-exit="play_again"]');
    await until('Boolean(' + match + '.gameId && ' + match + '.gameId !== ' + JSON.stringify(resumed.gameId) + ')',
      'new session after PLAY AGAIN');
    assert.equal((await js(match)).llm.provider_id, 'deepseek');
    assert.equal((await call('clearAllCredentials')).status, 'ok');
    return;
  }

  contents.debugger.attach('1.3');
  await contents.debugger.sendCommand('Network.enable');
  const unexpected = [];
  contents.debugger.on('message', (_event, method, data) => {
    if (method === 'Network.requestWillBeSent' && data.request.method === 'POST') {
      unexpected.push(new URL(data.request.url).pathname);
    }
  });

  await enterStudio();
  const remember = '[data-llm-remember-key-checkbox]';
  const saved = '[data-llm-saved-badge="persistent_encrypted"]';
  const temp = '[data-llm-saved-badge="session_temp"]';
  await screenshot('01-first-config');
  const initial = await js(ui + '.getLlmStudioState().selectedProviderId');
  assert.equal(initial, 'deepseek');
  await click('[data-llm-provider="openai"]');
  await click('[data-llm-reasoning="low"]');
  await input('[data-llm-input="api-key"]', key);
  const openai = {
    providerId: 'openai', normalizedEndpoint: 'https://api.openai.com/v1',
    endpointKind: 'official', scopeKey: 'openai::https://api.openai.com/v1',
  };
  assert.equal((await call('resolveCredential', openai)).source, 'session_temp');
  await click('[data-llm-provider="deepseek"]');
  await until('Boolean(' + select('[data-llm-provider-selected="true"][data-llm-provider="deepseek"]') + ')', 'provider changed');
  await click('[data-llm-provider="openai"]');
  await until('Boolean(' + select(temp) + ')', 'temporary key restored after provider switch');
  await click('[data-llm-action="back"]');
  await until(ui + '.getState() === "MODE_PANEL_OPEN"', 'mode panel restored');
  await js(ui + '.resetToWallImmediate()');
  await until(ui + '.getState() === "WALL_IDLE"', 'homepage restored');
  await enterStudio();
  await until('Boolean(' + select(temp) + ')', 'temporary key restored after returning');
  await click(remember);
  await until('Boolean(' + select(saved) + ')', 'encrypted key shown after write');
  await screenshot('02-encrypted-key');
  assert.equal((await fs.readFile(path.join(data, 'credentials.v1.enc'))).includes(Buffer.from(key)), false);
  await click('[data-llm-action="edit-saved-key"]');
  await input('[data-llm-input="draft-api-key"]', key + '-discarded');
  await click('[data-llm-action="cancel-edit-key"]');
  assert.equal(await js('window.__MATERIAL_MATRIX_LLM_STORAGE__.resolveCredential(' + JSON.stringify(openai) +
    ').then(x=>x.apiKey===' + JSON.stringify(key) + ')'), true);
  await click('[data-llm-action="edit-saved-key"]');
  await input('[data-llm-input="draft-api-key"]', key + '-updated');
  await click('[data-llm-action="save-edited-key"]');
  await until('Boolean(' + select(saved) + ')', 'encrypted replacement');
  assert.equal(await js('window.__MATERIAL_MATRIX_LLM_STORAGE__.resolveCredential(' + JSON.stringify(openai) +
    ').then(x=>x.apiKey===' + JSON.stringify(key + '-updated') + ')'), true);
  await click(remember);
  await until('Boolean(' + select(temp) + ')', 'opt-out retained session key');
  await screenshot('03-session-after-opt-out');
  await click('[data-llm-action="clear-saved-key"]');
  await until('Boolean(' + select('[data-llm-input="api-key"]') + ')', 'clear key');
  assert.equal(JSON.stringify(await js(ui + '.getLlmStudioState()')).includes(key), false);
  assert.equal(JSON.stringify(await js(ui + '.getXRayState()')).includes(key), false);
  assert.equal(await js('localStorage.length + sessionStorage.length'), 0);
  assert.deepEqual(unexpected, [], 'configuration and key actions never submit gameplay or provider requests');
  contents.debugger.detach();

  for (const mode of ['human', 'q_learning']) {
    const created = await js('fetch("/api/games",{method:"POST",headers:{"Content-Type":"application/json"},body:' +
      JSON.stringify(JSON.stringify({ mode })) + '}).then(r=>r.status)');
    assert.equal(created, 200, mode + ' works without any API key');
  }
}
