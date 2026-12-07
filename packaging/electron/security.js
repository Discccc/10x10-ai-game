'use strict';

const operations = Object.freeze({
  getCapabilities: 0,
  loadPreferences: 0,
  savePreferences: 1,
  resetPreferences: 0,
  inspectCredential: 1,
  resolveCredential: 1,
  saveSessionCredential: 2,
  savePersistentCredential: 2,
  deletePersistentCredential: 1,
  deleteCredential: 1,
  clearAllCredentials: 0,
  getCredentialCounts: 0,
});
const BACKEND_HEADER = 'X-Material-Matrix-Local';

function registerStorageIpc(ipcMain, storage, trustedWindow) {
  for (const [operation, argc] of Object.entries(operations)) {
    ipcMain.handle('mm:llm-storage:' + operation, async (event, ...args) => {
      const trusted = trustedWindow();
      const frame = event.senderFrame;
      if (!trusted || !frame || event.sender !== trusted.contents ||
          frame !== trusted.contents.mainFrame || frame.url !== trusted.documentUrl || args.length !== argc) {
        throw new Error('Storage IPC denied');
      }
      try {
        const result = await storage[operation](...args);
        // An in-flight resolve must not deliver plaintext after the document has changed.
        if (operation === 'resolveCredential' &&
            (!event.senderFrame || event.senderFrame !== frame || frame.url !== trusted.documentUrl ||
             trustedWindow()?.contents !== trusted.contents || trusted.contents.mainFrame !== frame)) {
          throw new Error('Storage IPC denied');
        }
        return result;
      } catch {
        throw new Error('Storage operation unavailable');
      }
    });
  }
}

function lockNavigation(contents, allowedDocument) {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-attach-webview', (event) => event.preventDefault());
  for (const name of ['will-frame-navigate', 'will-redirect']) {
    contents.on(name, (event) => {
      if (!event.isMainFrame || event.url !== allowedDocument) event.preventDefault();
    });
  }
}

async function lockGameSession(session, origin, token, getContentsId) {
  await session.setProxy({ mode: 'direct' });
  session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.setPermissionCheckHandler(() => false);
  const local = (url) => URL.parse(url)?.origin === origin;
  session.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !local(details.url) || details.webContentsId !== getContentsId() });
  });
  session.webRequest.onBeforeSendHeaders((details, callback) => {
    if (!local(details.url) || details.webContentsId !== getContentsId()) {
      callback({ cancel: true });
      return;
    }
    const requestHeaders = details.requestHeaders;
    for (const name of Object.keys(requestHeaders)) {
      if (name.toLowerCase() === BACKEND_HEADER.toLowerCase()) delete requestHeaders[name];
    }
    requestHeaders[BACKEND_HEADER] = token;
    callback({ requestHeaders });
  });
}

module.exports = { BACKEND_HEADER, lockGameSession, lockNavigation, registerStorageIpc };
