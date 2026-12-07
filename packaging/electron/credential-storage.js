'use strict';

const { createHash, randomUUID } = require('node:crypto');
const { constants } = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');
const { sanitizePreferences, validateScope, validKey } = require('./storage-validation');

const OK = Object.freeze({ status: 'ok' });
const NOT_FOUND = Object.freeze({ status: 'not_found' });
const UNAVAILABLE = Object.freeze({ status: 'unavailable', messageZh: '本机安全存储暂不可用。' });
const BAD_SCOPE = Object.freeze({ status: 'unavailable', messageZh: '厂商、接口地址或密钥格式无效。' });
const DECRYPT_FAILED = Object.freeze({ status: 'decrypt_failed', messageZh: '无法读取本机加密密钥，请重新输入或清除记录。' });
const SAVE_FAILED = Object.freeze({ status: 'save_failed', messageZh: '本机加密保存失败，原保存记录未更改。' });
const DELETE_FAILED = Object.freeze({ status: 'delete_failed', messageZh: '删除本机加密密钥失败，请重试。' });
const DISK_DELETE_FAILED = Object.freeze({
  status: 'delete_failed', messageZh: '本次运行的暂存密钥已清除。磁盘上的加密记录未能删除，请重试。',
});
const MAX_RECORDS = 128;
const MAX_CIPHERTEXT = 24576;

function digest(scopeKey) {
  return createHash('sha256').update(scopeKey).digest('hex');
}

function decodeRecord(encoded) {
  if (typeof encoded !== 'string' || !encoded.length || encoded.length > MAX_CIPHERTEXT) return null;
  const bytes = Buffer.from(encoded, 'base64');
  return bytes.length && bytes.toString('base64') === encoded ? bytes : null;
}

function createStorage(dataDir, cipher) {
  const session = new Map();
  const preferencesName = 'llm_preferences.json';
  const credentialsName = 'credentials.v1.enc';
  let queue = Promise.resolve();
  let closing = false;

  function run(operation, rejected = UNAVAILABLE) {
    if (closing) return Promise.resolve(rejected);
    const result = queue.then(operation);
    queue = result.catch(() => {});
    return result;
  }

  async function checkDirectory() {
    if (!dataDir || !path.isAbsolute(dataDir)) throw new Error('storage directory unavailable');
    await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
    const stat = await fs.lstat(dataDir);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('invalid storage directory');
    await fs.access(dataDir, constants.R_OK | constants.W_OK);
  }

  async function read(name, maximum) {
    if (!dataDir) return undefined;
    await checkDirectory();
    const filename = path.join(dataDir, name);
    let stat;
    try {
      stat = await fs.lstat(filename);
    } catch (error) {
      if (error.code === 'ENOENT') return undefined;
      throw error;
    }
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > maximum) throw new Error('invalid store file');
    const handle = await fs.open(filename, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const bytes = Buffer.alloc(stat.size);
      const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
      if (bytesRead !== stat.size || (await handle.stat()).size !== stat.size) throw new Error('store file changed');
      return JSON.parse(bytes.toString('utf8'));
    } finally {
      await handle.close();
    }
  }

  async function write(name, document) {
    await checkDirectory();
    const target = path.join(dataDir, name);
    const temp = target + '.' + randomUUID() + '.tmp';
    const handle = await fs.open(temp, 'wx', 0o600);
    try {
      try {
        await handle.writeFile(JSON.stringify(document) + '\n', 'utf8');
        await handle.sync();
      } finally {
        await handle.close();
      }
      await fs.rename(temp, target);
    } finally {
      await fs.unlink(temp).catch(() => {});
    }
  }

  async function remove(name) {
    if (!dataDir) return;
    await checkDirectory();
    await fs.unlink(path.join(dataDir, name)).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }

  async function records() {
    const doc = await read(credentialsName, MAX_RECORDS * (MAX_CIPHERTEXT + 100));
    if (doc === undefined) return new Map();
    if (doc?.version !== 1 || !doc.entries || Array.isArray(doc.entries) || typeof doc.entries !== 'object') {
      throw new Error('unsupported credential file');
    }
    const pairs = Object.entries(doc.entries);
    if (pairs.length > MAX_RECORDS || pairs.some(([id]) => !/^[a-f0-9]{64}$/.test(id))) {
      throw new Error('invalid credential file');
    }
    // Keep damaged scopes recoverable without copying malformed payloads into a replacement file.
    return new Map(pairs.map(([id, payload]) => [id, decodeRecord(payload) ? payload : null]));
  }

  async function commitRecords(entries) {
    if (entries.size === 0) await remove(credentialsName);
    else await write(credentialsName, { version: 1, entries: Object.fromEntries(entries) });
  }

  async function encryptionAvailable() {
    try {
      return Boolean(await cipher.available());
    } catch {
      return false;
    }
  }

  async function decrypt(id, encoded) {
    const bytes = decodeRecord(encoded);
    if (!bytes) return DECRYPT_FAILED;
    if (!await encryptionAvailable()) return UNAVAILABLE;
    try {
      const payload = JSON.parse(await cipher.decrypt(bytes));
      if (payload?.id !== id || !validKey(payload.apiKey)) return DECRYPT_FAILED;
      return { status: 'found', source: 'persistent_encrypted', apiKey: payload.apiKey };
    } catch {
      return DECRYPT_FAILED;
    }
  }

  function scopeOperation(value, operation) {
    const scopeKey = validateScope(value);
    return scopeKey ? run(() => operation(digest(scopeKey))) : Promise.resolve(BAD_SCOPE);
  }

  return {
    getCapabilities: () => run(async () => {
      let writable = false;
      try {
        await checkDirectory();
        writable = true;
      } catch {
        // The session cache is usable even when the profile directory is inaccessible.
      }
      const secure = writable && await encryptionAvailable();
      return {
        runtimeKind: 'electron_desktop',
        persistenceMode: secure ? 'secure_desktop' : 'session_memory_only',
        securePersistenceAvailable: secure,
        isSimulatedTestAdapter: false,
        preferencesPersistence: writable ? 'desktop_json' : 'memory_only',
        unavailableReasonZh: secure ? null : '本机加密存储不可用，密钥仅在本次运行期间记忆。',
      };
    }),
    loadPreferences: () => run(async () => {
      try {
        return sanitizePreferences(await read(preferencesName, 16384));
      } catch {
        return null;
      }
    }),
    savePreferences: (value) => run(async () => {
      const clean = sanitizePreferences(value, [...session.values()]);
      if (!clean) return { status: 'save_failed', messageZh: '个人配置格式无效。' };
      try {
        await write(preferencesName, clean);
        return OK;
      } catch {
        return { status: 'save_failed', messageZh: '保存本机个人配置失败。' };
      }
    }),
    resetPreferences: () => run(async () => {
      try {
        await remove(preferencesName);
        return OK;
      } catch {
        return { status: 'delete_failed', messageZh: '重置本机个人配置失败。' };
      }
    }),
    inspectCredential: (scope) => scopeOperation(scope, async (id) => {
      const hasSessionTemp = session.has(id);
      try {
        const entries = await records();
        if (!entries.has(id)) {
          return hasSessionTemp ? { status: 'found', source: 'session_temp', hasSessionTemp, hasPersistent: false } : NOT_FOUND;
        }
        if (!decodeRecord(entries.get(id))) return DECRYPT_FAILED;
        if (!await encryptionAvailable() && !hasSessionTemp) return UNAVAILABLE;
        return { status: 'found', source: hasSessionTemp ? 'session_temp' : 'persistent_encrypted', hasSessionTemp, hasPersistent: true };
      } catch (error) {
        if (hasSessionTemp) return { status: 'found', source: 'session_temp', hasSessionTemp, hasPersistent: false };
        return error.code ? UNAVAILABLE : DECRYPT_FAILED;
      }
    }),
    resolveCredential: (scope) => scopeOperation(scope, async (id) => {
      if (session.has(id)) return { status: 'found', source: 'session_temp', apiKey: session.get(id) };
      try {
        const entries = await records();
        return entries.has(id) ? await decrypt(id, entries.get(id)) : NOT_FOUND;
      } catch (error) {
        return error.code ? UNAVAILABLE : DECRYPT_FAILED;
      }
    }),
    saveSessionCredential: (scope, key) => scopeOperation(scope, (id) => {
      if (!validKey(key)) return BAD_SCOPE;
      if (!session.has(id) && session.size >= MAX_RECORDS) return UNAVAILABLE;
      session.set(id, key);
      return OK;
    }),
    savePersistentCredential: (scope, key) => scopeOperation(scope, async (id) => {
      if (!validKey(key)) return BAD_SCOPE;
      if (!await encryptionAvailable()) return UNAVAILABLE;
      try {
        const entries = await records();
        if (!entries.has(id) && entries.size >= MAX_RECORDS) return SAVE_FAILED;
        const encrypted = await cipher.encrypt(JSON.stringify({ id, apiKey: key }));
        if (!Buffer.isBuffer(encrypted) || !encrypted.length) return SAVE_FAILED;
        const encoded = encrypted.toString('base64');
        if (encoded.length > MAX_CIPHERTEXT) return SAVE_FAILED;
        entries.set(id, encoded);
        await commitRecords(entries);
        session.delete(id);
        return OK;
      } catch {
        return SAVE_FAILED;
      }
    }),
    deletePersistentCredential: (scope) => scopeOperation(scope, async (id) => {
      try {
        const entries = await records();
        if (!entries.has(id)) return OK;
        const preserved = session.has(id) ? null : await decrypt(id, entries.get(id));
        if (preserved?.status === 'found' && session.size >= MAX_RECORDS) return DELETE_FAILED;
        entries.delete(id);
        await commitRecords(entries);
        if (preserved?.status === 'found') session.set(id, preserved.apiKey);
        return OK;
      } catch {
        return DELETE_FAILED;
      }
    }),
    deleteCredential: (scope) => scopeOperation(scope, async (id) => {
      session.delete(id);
      try {
        const entries = await records();
        if (entries.delete(id)) await commitRecords(entries);
        return OK;
      } catch {
        return DISK_DELETE_FAILED;
      }
    }),
    clearAllCredentials: () => run(async () => {
      session.clear();
      try {
        await remove(credentialsName);
        return OK;
      } catch {
        return DISK_DELETE_FAILED;
      }
    }),
    getCredentialCounts: () => run(async () => {
      let persistentCount = 0;
      try {
        persistentCount = (await records()).size;
      } catch {
        // A broken container is reported by inspect/resolve and can still be cleared.
      }
      return { sessionTempCount: session.size, persistentCount };
    }),
    async close() {
      closing = true;
      await queue;
      session.clear();
    },
  };
}

function windowsCipher(safeStorage) {
  return {
    available: () => process.platform === 'win32' && safeStorage.isAsyncEncryptionAvailable(),
    encrypt: (value) => safeStorage.encryptStringAsync(value),
    async decrypt(bytes) {
      const result = await safeStorage.decryptStringAsync(bytes);
      if (result.isTemporarilyUnavailable || typeof result.result !== 'string') {
        throw new Error('Windows decryption unavailable');
      }
      return result.result;
    },
  };
}

module.exports = { createStorage, windowsCipher };
