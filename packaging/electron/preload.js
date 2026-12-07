'use strict';

const { contextBridge, ipcRenderer } = require('electron');

if (process.isMainFrame) {
  const invoke = (operation, ...args) => ipcRenderer.invoke('mm:llm-storage:' + operation, ...args);
  contextBridge.exposeInMainWorld('__MATERIAL_MATRIX_LLM_STORAGE__', Object.freeze({
    protocolVersion: 1,
    getCapabilities: () => invoke('getCapabilities'),
    loadPreferences: () => invoke('loadPreferences'),
    savePreferences: (preferences) => invoke('savePreferences', preferences),
    resetPreferences: () => invoke('resetPreferences'),
    inspectCredential: (scope) => invoke('inspectCredential', scope),
    resolveCredential: (scope) => invoke('resolveCredential', scope),
    saveSessionCredential: (scope, key) => invoke('saveSessionCredential', scope, key),
    savePersistentCredential: (scope, key) => invoke('savePersistentCredential', scope, key),
    deletePersistentCredential: (scope) => invoke('deletePersistentCredential', scope),
    deleteCredential: (scope) => invoke('deleteCredential', scope),
    clearAllCredentials: () => invoke('clearAllCredentials'),
    getCredentialCounts: () => invoke('getCredentialCounts'),
  }));
}
