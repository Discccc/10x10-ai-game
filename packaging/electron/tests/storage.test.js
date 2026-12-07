'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const official = {
  providerId: 'deepseek', normalizedEndpoint: 'https://api.deepseek.com',
  endpointKind: 'official', scopeKey: 'deepseek::https://api.deepseek.com',
};
function custom(providerId, normalizedEndpoint) {
  return { providerId, normalizedEndpoint, endpointKind: 'custom', scopeKey: providerId + '::' + normalizedEndpoint };
}
const gateway = custom('deepseek', 'https://gateway.example/v1');
const testKey = 'matrix-sec-unit-synthetic-key';
const prefs = { version: 1, lastProviderId: 'deepseek', providers: {
  deepseek: { modelId: 'deepseek-flash', useCustomBaseUrl: false, customBaseUrl: null, reasoningEffort: 'low' },
} };

async function setup(t, overrides = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'matrix-sec-unit-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const { createStorage } = require('../credential-storage');
  // Only the OS encryption dependency is replaced. Windows tests exercise real DPAPI.
  const cipher = {
    available: async () => true,
    encrypt: async (text) => Buffer.from(text).reverse(),
    decrypt: async (bytes) => Buffer.from(bytes).reverse().toString(),
    ...overrides,
  };
  return { dir, cipher, storage: createStorage(dir, cipher), createStorage };
}

test('preferences round-trip an explicit allowlist, reject malformed URL, and reset independently', async (t) => {
  const { dir, cipher, storage, createStorage } = await setup(t);
  assert.equal(await storage.loadPreferences(), null);
  assert.equal((await storage.savePreferences({
    ...prefs, apiKey: testKey,
    providers: {
      deepseek: { ...prefs.providers.deepseek, authorization: testKey, verified: true, customBaseUrl: 'https://a.example/v1?token=x' },
      fake: { modelId: 'bad' },
    },
  })).status, 'ok');
  assert.equal((await storage.saveSessionCredential(official, testKey)).status, 'ok');
  assert.deepEqual(await createStorage(dir, cipher).loadPreferences(), prefs);
  assert.equal((await fs.readFile(path.join(dir, 'llm_preferences.json'), 'utf8')).includes(testKey), false);
  assert.equal((await storage.resetPreferences()).status, 'ok');
  assert.equal((await storage.inspectCredential(official)).source, 'session_temp');
  assert.equal(await storage.loadPreferences(), null);
  await fs.writeFile(path.join(dir, 'llm_preferences.json'), '{"version":99}');
  assert.equal(await storage.loadPreferences(), null);
});

test('temporary and encrypted credentials have different restart lifetimes and exact scopes', async (t) => {
  const { dir, cipher, storage, createStorage } = await setup(t);
  assert.equal((await storage.saveSessionCredential(official, testKey)).status, 'ok');
  assert.equal((await storage.savePersistentCredential(gateway, testKey)).status, 'ok');
  const next = createStorage(dir, cipher);
  assert.equal((await next.inspectCredential(official)).status, 'not_found');
  const inspect = await next.inspectCredential(gateway);
  assert.equal(inspect.source, 'persistent_encrypted');
  assert.equal(Object.hasOwn(inspect, 'apiKey'), false);
  assert.equal((await next.resolveCredential(gateway)).apiKey, testKey);
  assert.equal((await next.resolveCredential(custom('custom', gateway.normalizedEndpoint))).status, 'not_found');
  assert.equal((await next.resolveCredential(custom('deepseek', 'https://gateway.example/v2'))).status, 'not_found');
  assert.equal((await next.deletePersistentCredential(gateway)).status, 'ok');
  assert.equal((await next.resolveCredential(gateway)).source, 'session_temp');
  assert.equal((await createStorage(dir, cipher).inspectCredential(gateway)).status, 'not_found');
});

test('serialized deletion wins over encryption already in progress and all new calls stop on close', async (t) => {
  let resume;
  const gate = new Promise((resolve) => { resume = resolve; });
  const { dir, cipher, storage, createStorage } = await setup(t, { encrypt: async () => {
    await gate;
    return Buffer.from('opaque synthetic ciphertext');
  } });
  const save = storage.savePersistentCredential(official, testKey);
  const clear = storage.clearAllCredentials();
  resume();
  assert.equal((await save).status, 'ok');
  assert.equal((await clear).status, 'ok');
  assert.equal((await createStorage(dir, cipher).inspectCredential(official)).status, 'not_found');
  await storage.close();
  assert.equal((await storage.saveSessionCredential(official, testKey)).status, 'unavailable');
});

test('an encryption error does not replace existing data or write plaintext', async (t) => {
  const { dir, cipher, storage, createStorage } = await setup(t);
  assert.equal((await storage.savePersistentCredential(official, testKey)).status, 'ok');
  const failure = createStorage(dir, { ...cipher, encrypt: async () => { throw new Error('test failure'); } });
  assert.equal((await failure.savePersistentCredential(official, 'another-synthetic-test-key')).status, 'save_failed');
  assert.equal((await createStorage(dir, cipher).resolveCredential(official)).apiKey, testKey);
});

test('invalid scope identity and invalid API key shape are rejected', async (t) => {
  const { storage } = await setup(t);
  for (const scope of [
    { ...official, scopeKey: gateway.scopeKey },
    { ...gateway, normalizedEndpoint: 'https://gateway.example/v1?token=x' },
    custom('not-a-provider', 'https://gateway.example/v1'),
    { ...official, normalizedEndpoint: 'https://different.example', scopeKey: 'deepseek::https://different.example' },
    custom('custom', 'https://api.openai.com/v1'),
  ]) {
    assert.notEqual((await storage.saveSessionCredential(scope, testKey)).status, 'ok');
  }
  assert.notEqual((await storage.saveSessionCredential(official, 'key with spaces')).status, 'ok');
});

test('quit drains a save already accepted and rejects writes submitted during shutdown', async (t) => {
  let resume;
  const gate = new Promise((resolve) => { resume = resolve; });
  const { dir, cipher, storage, createStorage } = await setup(t, { encrypt: async (text) => {
    await gate;
    return Buffer.from(text).reverse();
  } });
  const save = storage.savePersistentCredential(official, testKey);
  const shutdown = storage.close();
  assert.equal((await storage.saveSessionCredential(gateway, testKey)).status, 'unavailable');
  resume();
  await shutdown;
  assert.equal((await save).status, 'ok');
  assert.equal((await createStorage(dir, cipher).resolveCredential(official)).apiKey, testKey);
});

test('disk deletion failure still removes temporary credentials', async (t) => {
  const { dir, storage } = await setup(t);
  await storage.saveSessionCredential(official, testKey);
  await fs.mkdir(path.join(dir, 'credentials.v1.enc'));
  assert.equal((await storage.clearAllCredentials()).status, 'delete_failed');
  assert.equal((await storage.getCredentialCounts()).sessionTempCount, 0);
});

test('a malformed record can be replaced without affecting another scope', async (t) => {
  const { dir, cipher, storage, createStorage } = await setup(t);
  await storage.savePersistentCredential(official, testKey);
  await storage.savePersistentCredential(gateway, testKey + '-gateway');
  const file = path.join(dir, 'credentials.v1.enc');
  const document = JSON.parse(await fs.readFile(file, 'utf8'));
  document.entries[Object.keys(document.entries)[0]] = 'bad!';
  await fs.writeFile(file, JSON.stringify(document));
  assert.equal((await storage.inspectCredential(official)).status, 'decrypt_failed');
  assert.equal((await storage.resolveCredential(gateway)).source, 'persistent_encrypted');
  assert.equal((await storage.savePersistentCredential(official, testKey + '-replacement')).status, 'ok');
  const next = createStorage(dir, cipher);
  assert.equal((await next.resolveCredential(official)).source, 'persistent_encrypted');
  assert.equal((await next.resolveCredential(gateway)).source, 'persistent_encrypted');
});

test('malformed and unrecognized credentials can be cleared as one container', async (t) => {
  const { dir, storage } = await setup(t);
  const file = path.join(dir, 'credentials.v1.enc');
  for (const document of ['null', '{"version":87,"entries":{}}', '{"version":1,"entries":{"invalid":"Zg=="}}']) {
    await fs.writeFile(file, document);
    assert.equal((await storage.inspectCredential(official)).status, 'decrypt_failed');
    assert.equal((await storage.clearAllCredentials()).status, 'ok');
    await assert.rejects(fs.access(file), { code: 'ENOENT' });
  }
});
