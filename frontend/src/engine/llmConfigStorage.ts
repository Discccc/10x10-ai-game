import type { LlmEndpointKind, LlmProviderCatalogItem } from './gameApiClient';

export const LLM_PREFERENCES_SCHEMA_VERSION = 1 as const;
export const LLM_PREFERENCES_STORAGE_KEY = 'material-matrix.llm.preferences.v1';

/**
 * Exact frontend mirror of frozen backend `agents/llm/providers/registry.py::_SAFE_HOST` and `_SAFE_PATH`.
 * Keeps credential scope normalization 100% consistent with backend endpoint resolution.
 */
const SAFE_HOST_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/;
const SAFE_PATH_PATTERN = /^(?:\/[A-Za-z0-9_.~-]+)*\/?$/;
const SAFE_MODEL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,191}$/;
const SAFE_PROVIDER_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const SAFE_REASONING_PATTERN = /^[a-z0-9_-]{1,32}$/;

/**
 * Canonical HTTPS Base URL normalizer matching `agents/llm/providers/registry.py::_base_url()`.
 *
 * Security guarantees:
 * - Rejects HTTP, non-443 ports, userinfo (`user:pass@`), IP literals, `localhost`,
 *   query parameters (`?`), fragments (`#`), percent-encoding (`%`), backslashes (`\`),
 *   dot-segments (`.` / `..`), non-ASCII or control chars, and length > 512.
 * - Preserves exact path segments (never drops `/v1`, `/compatible-mode/v1`, etc.);
 *   strips only trailing slashes.
 * - Guarantees no URL carrying query tokens or embedded credentials can be persisted or used as a scope.
 */
export function normalizeLlmBaseUrl(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > 512) return null;
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code < 33 || code > 126) return null;
  }
  if (/[?#%\\]/.test(trimmed)) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.username !== '' || parsed.password !== '') return null;
  if (parsed.port !== '' && parsed.port !== '443') return null;

  const host = parsed.hostname.toLowerCase();
  if (!SAFE_HOST_PATTERN.test(host)) return null;

  // Verify raw authority segment strictly equals host or host:443 (mirrors backend netloc check)
  const afterScheme = trimmed.slice('https://'.length);
  const slashIdx = afterScheme.indexOf('/');
  const rawNetloc = (slashIdx >= 0 ? afterScheme.slice(0, slashIdx) : afterScheme).toLowerCase();
  if (rawNetloc !== host && rawNetloc !== `${host}:443`) return null;

  const rawPath = slashIdx >= 0 ? afterScheme.slice(slashIdx) : '';
  if (rawPath.length > 0) {
    if (!SAFE_PATH_PATTERN.test(rawPath)) return null;
    const segments = rawPath.split('/');
    if (segments.some((seg) => seg === '.' || seg === '..')) return null;
  }

  const cleanPath = rawPath.replace(/\/+$/, '');
  return `https://${host}${cleanPath}`;
}

export interface LlmCredentialScope {
  readonly providerId: string;
  readonly normalizedEndpoint: string;
  readonly endpointKind: LlmEndpointKind;
  readonly scopeKey: string;
}

/**
 * Builds the canonical dual-bound credential identity: `provider_id + normalized_endpoint`.
 * Returns `null` when provider is unknown or custom endpoint URL is not yet a valid normalized HTTPS URL.
 */
export function buildCredentialScope(
  provider: LlmProviderCatalogItem | null,
  useCustomBaseUrl: boolean,
  customBaseUrl: string
): LlmCredentialScope | null {
  if (!provider) return null;
  const isCustom = useCustomBaseUrl || provider.default_base_url === null;
  const rawUrl = isCustom ? customBaseUrl : provider.default_base_url;
  if (!rawUrl) return null;
  const normalized = normalizeLlmBaseUrl(rawUrl);
  if (!normalized) return null;
  return {
    providerId: provider.provider_id,
    normalizedEndpoint: normalized,
    endpointKind: isCustom ? 'custom' : 'official',
    scopeKey: `${provider.provider_id}::${normalized}`,
  };
}

/**
 * Non-secret per-provider ordinary preference entry.
 * SECURITY INVARIANT: NEVER contains API keys, auth headers, custom endpoint consent,
 * billable probe consent, verification outcomes, or raw payloads.
 */
export interface LlmProviderPreference {
  readonly modelId: string;
  readonly useCustomBaseUrl: boolean;
  readonly customBaseUrl: string | null;
  readonly reasoningEffort: string | null;
}

export interface LlmStoredPreferences {
  readonly version: typeof LLM_PREFERENCES_SCHEMA_VERSION;
  readonly lastProviderId: string | null;
  readonly providers: Readonly<Record<string, LlmProviderPreference>>;
}

export const EMPTY_LLM_PREFERENCES: LlmStoredPreferences = Object.freeze({
  version: LLM_PREFERENCES_SCHEMA_VERSION,
  lastProviderId: null,
  providers: Object.freeze({}),
});

/**
 * Explicit allowlist sanitizer for ordinary preferences before read/write.
 * Strips unknown keys (including any accidental `apiKey`/`api_key`/`token`/`headers`)
 * and enforces strict URL & Model ID syntax.
 */
export function sanitizeStoredPreferences(raw: unknown): LlmStoredPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return EMPTY_LLM_PREFERENCES;
  }
  const obj = raw as Record<string, unknown>;
  if (obj.version !== LLM_PREFERENCES_SCHEMA_VERSION) {
    return EMPTY_LLM_PREFERENCES;
  }
  const lastProviderId =
    typeof obj.lastProviderId === 'string' && SAFE_PROVIDER_ID_PATTERN.test(obj.lastProviderId)
      ? obj.lastProviderId
      : null;

  const rawProviders = obj.providers;
  const cleanProviders: Record<string, LlmProviderPreference> = {};
  if (rawProviders && typeof rawProviders === 'object' && !Array.isArray(rawProviders)) {
    for (const [providerId, entry] of Object.entries(rawProviders as Record<string, unknown>)) {
      if (!SAFE_PROVIDER_ID_PATTERN.test(providerId)) continue;
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const rec = entry as Record<string, unknown>;
      const modelId =
        typeof rec.modelId === 'string' && SAFE_MODEL_ID_PATTERN.test(rec.modelId.trim())
          ? rec.modelId.trim()
          : '';
      const useCustomBaseUrl = rec.useCustomBaseUrl === true;
      const customBaseUrl =
        typeof rec.customBaseUrl === 'string' ? normalizeLlmBaseUrl(rec.customBaseUrl) : null;
      const reasoningEffort =
        typeof rec.reasoningEffort === 'string' && SAFE_REASONING_PATTERN.test(rec.reasoningEffort.trim())
          ? rec.reasoningEffort.trim()
          : null;
      cleanProviders[providerId] = Object.freeze({
        modelId,
        useCustomBaseUrl,
        customBaseUrl,
        reasoningEffort,
      });
    }
  }

  return Object.freeze({
    version: LLM_PREFERENCES_SCHEMA_VERSION,
    lastProviderId,
    providers: Object.freeze(cleanProviders),
  });
}

export type LlmPersistenceMode = 'unavailable' | 'session_memory_only' | 'secure_desktop';

export interface LlmStorageCapabilities {
  /** Runtime execution environment reporting this adapter. */
  readonly runtimeKind: 'browser_dev' | 'electron_desktop' | 'mock_desktop_test';
  /** Current credential persistence capability tier. */
  readonly persistenceMode: LlmPersistenceMode;
  /** True ONLY when OS-level encrypted persistence (or explicit dev test mock) is active. */
  readonly securePersistenceAvailable: boolean;
  /** True strictly for non-production test simulation adapters; NEVER true in production. */
  readonly isSimulatedTestAdapter: boolean;
  /** Where ordinary non-secret preferences are stored. */
  readonly preferencesPersistence: 'local_storage' | 'desktop_json' | 'memory_only';
  /** Short honest Chinese reason when secure persistence is unavailable. */
  readonly unavailableReasonZh: string | null;
}

export type LlmCredentialSource = 'none' | 'session_temp' | 'persistent_encrypted';

export type LlmCredentialInspectResult =
  | { readonly status: 'found'; readonly source: 'session_temp' | 'persistent_encrypted'; readonly hasSessionTemp: boolean; readonly hasPersistent: boolean }
  | { readonly status: 'not_found' }
  | { readonly status: 'decrypt_failed'; readonly messageZh: string }
  | { readonly status: 'unavailable'; readonly messageZh: string };

export type LlmCredentialResolveResult =
  | { readonly status: 'found'; readonly source: 'session_temp' | 'persistent_encrypted'; readonly apiKey: string }
  | { readonly status: 'not_found' }
  | { readonly status: 'decrypt_failed'; readonly messageZh: string }
  | { readonly status: 'unavailable'; readonly messageZh: string };

export type LlmStorageMutationResult =
  | { readonly status: 'ok' }
  | { readonly status: 'unavailable'; readonly messageZh: string }
  | { readonly status: 'save_failed'; readonly messageZh: string }
  | { readonly status: 'delete_failed'; readonly messageZh: string };

export interface LlmStorageSummaryCounts {
  readonly sessionTempCount: number;
  readonly persistentCount: number;
}

/**
 * Unified Frontend Storage Adapter Contract for Personal Preferences & Dual-Bound Credentials.
 *
 * Implemented by:
 * 1. `createBrowserMemoryStorageAdapter()` — browser development mode (allowlist-only localStorage preferences,
 *    in-memory session temp Map, secure persistence honestly unavailable).
 * 2. `createDesktopBridgeStorageAdapter(bridge)` — future Codex Electron Preload IPC bridge
 *    (main-process temp cache + `%LOCALAPPDATA%\MaterialMatrix\` JSON preferences + Electron safeStorage / DPAPI).
 * 3. `createMockSecureDesktopStorageAdapter()` — unit test & DEV-only simulation adapter (never enabled in prod).
 */
export interface LlmConfigStorageAdapter {
  getCapabilities(): LlmStorageCapabilities;
  loadPreferences(): Promise<LlmStoredPreferences>;
  savePreferences(prefs: LlmStoredPreferences): Promise<LlmStorageMutationResult>;
  resetPreferences(): Promise<LlmStorageMutationResult>;

  /** Checks whether a matching credential exists for exact `provider_id + normalized_endpoint` without exposing plaintext. */
  inspectCredential(scope: LlmCredentialScope): Promise<LlmCredentialInspectResult>;
  /** Retrieves the real matching credential strictly on-demand for validation or game session creation. */
  resolveCredential(scope: LlmCredentialScope): Promise<LlmCredentialResolveResult>;

  /** Saves a temporary credential for the current app run, strictly bound to `provider_id + normalized_endpoint`. */
  saveSessionCredential(scope: LlmCredentialScope, apiKey: string): Promise<LlmStorageMutationResult>;
  /** Requests cross-restart encrypted persistence for `provider_id + normalized_endpoint` (only when supported). */
  savePersistentCredential(scope: LlmCredentialScope, apiKey: string): Promise<LlmStorageMutationResult>;

  /** Deletes only the persistent encrypted copy (e.g., user unchecks "remember on this device"). */
  deletePersistentCredential(scope: LlmCredentialScope): Promise<LlmStorageMutationResult>;
  /** Deletes both session-temp and persistent credentials for the exact `provider_id + normalized_endpoint`. */
  deleteCredential(scope: LlmCredentialScope): Promise<LlmStorageMutationResult>;
  /** Clears ALL temporary and persistent credentials across all providers and endpoints. */
  clearAllCredentials(): Promise<LlmStorageMutationResult>;

  getCredentialCounts(): Promise<LlmStorageSummaryCounts>;
}

/**
 * Future Electron Preload Bridge Interface (to be exposed via `contextBridge.exposeInMainWorld` by Codex).
 * Antigravity defines the strict renderer-side contract here without creating any Electron main/preload files.
 */
export interface LlmDesktopStorageBridge {
  readonly protocolVersion: 1;
  getCapabilities(): Promise<LlmStorageCapabilities>;
  loadPreferences(): Promise<unknown>;
  savePreferences(prefs: LlmStoredPreferences): Promise<LlmStorageMutationResult>;
  resetPreferences(): Promise<LlmStorageMutationResult>;
  inspectCredential(scope: LlmCredentialScope): Promise<LlmCredentialInspectResult>;
  resolveCredential(scope: LlmCredentialScope): Promise<LlmCredentialResolveResult>;
  saveSessionCredential(scope: LlmCredentialScope, apiKey: string): Promise<LlmStorageMutationResult>;
  savePersistentCredential(scope: LlmCredentialScope, apiKey: string): Promise<LlmStorageMutationResult>;
  deletePersistentCredential(scope: LlmCredentialScope): Promise<LlmStorageMutationResult>;
  deleteCredential(scope: LlmCredentialScope): Promise<LlmStorageMutationResult>;
  clearAllCredentials(): Promise<LlmStorageMutationResult>;
  getCredentialCounts(): Promise<LlmStorageSummaryCounts>;
}

declare global {
  interface Window {
    /** Reserved read-only desktop bridge slot for future Codex Electron Preload integration. */
    readonly __MATERIAL_MATRIX_LLM_STORAGE__?: LlmDesktopStorageBridge;
  }
}

function isValidApiKeySyntax(key: string): boolean {
  if (typeof key !== 'string' || key.length < 1 || key.length > 4096) return false;
  for (let i = 0; i < key.length; i++) {
    const code = key.charCodeAt(i);
    if (code < 33 || code > 126) return false;
  }
  return true;
}

function canUseLocalStorage(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const probeKey = '__mm_pref_probe__';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

/**
 * Default Browser Runtime Adapter:
 * - Ordinary non-secret preferences: stored via allowlist-only JSON in `localStorage` (falls back to memory).
 * - Temporary credentials: private in-memory `Map` keyed by `provider_id::normalized_endpoint` ONLY.
 * - Cross-restart encrypted persistence: honestly reported as unavailable (`securePersistenceAvailable: false`).
 * - SECURITY: NEVER writes any API key to `localStorage`, `sessionStorage`, `IndexedDB`, or `Cookie`.
 */
export function createBrowserMemoryStorageAdapter(options?: {
  readonly disableLocalStorage?: boolean;
}): LlmConfigStorageAdapter {
  const useLocalStorage = !options?.disableLocalStorage && canUseLocalStorage();
  const sessionTempKeys = new Map<string, string>();
  let memoryPrefs: LlmStoredPreferences = EMPTY_LLM_PREFERENCES;

  const capabilities: LlmStorageCapabilities = Object.freeze({
    runtimeKind: 'browser_dev',
    persistenceMode: 'session_memory_only',
    securePersistenceAvailable: false,
    isSimulatedTestAdapter: false,
    preferencesPersistence: useLocalStorage ? 'local_storage' : 'memory_only',
    unavailableReasonZh: '浏览器预览模式暂不支持跨重启加密保存，桌面正式版接入系统安全存储后启用。',
  });

  return {
    getCapabilities(): LlmStorageCapabilities {
      return capabilities;
    },

    async loadPreferences(): Promise<LlmStoredPreferences> {
      if (!useLocalStorage) return memoryPrefs;
      try {
        const raw = window.localStorage.getItem(LLM_PREFERENCES_STORAGE_KEY);
        if (!raw) return EMPTY_LLM_PREFERENCES;
        const parsed: unknown = JSON.parse(raw);
        memoryPrefs = sanitizeStoredPreferences(parsed);
        return memoryPrefs;
      } catch {
        return EMPTY_LLM_PREFERENCES;
      }
    },

    async savePreferences(prefs: LlmStoredPreferences): Promise<LlmStorageMutationResult> {
      const sanitized = sanitizeStoredPreferences(prefs);
      memoryPrefs = sanitized;
      if (!useLocalStorage) return { status: 'ok' };
      try {
        window.localStorage.setItem(LLM_PREFERENCES_STORAGE_KEY, JSON.stringify(sanitized));
        return { status: 'ok' };
      } catch {
        return { status: 'save_failed', messageZh: '浏览器本地配置保存失败，当前仅在内存中保留。' };
      }
    },

    async resetPreferences(): Promise<LlmStorageMutationResult> {
      memoryPrefs = EMPTY_LLM_PREFERENCES;
      if (!useLocalStorage) return { status: 'ok' };
      try {
        window.localStorage.removeItem(LLM_PREFERENCES_STORAGE_KEY);
        return { status: 'ok' };
      } catch {
        return { status: 'delete_failed', messageZh: '无法清除浏览器本地配置记录。' };
      }
    },

    async inspectCredential(scope: LlmCredentialScope): Promise<LlmCredentialInspectResult> {
      if (sessionTempKeys.has(scope.scopeKey)) {
        return {
          status: 'found',
          source: 'session_temp',
          hasSessionTemp: true,
          hasPersistent: false,
        };
      }
      return { status: 'not_found' };
    },

    async resolveCredential(scope: LlmCredentialScope): Promise<LlmCredentialResolveResult> {
      const key = sessionTempKeys.get(scope.scopeKey);
      if (key !== undefined) {
        return { status: 'found', source: 'session_temp', apiKey: key };
      }
      return { status: 'not_found' };
    },

    async saveSessionCredential(scope: LlmCredentialScope, apiKey: string): Promise<LlmStorageMutationResult> {
      if (!isValidApiKeySyntax(apiKey)) {
        return { status: 'save_failed', messageZh: 'API Key 格式无效，无法暂存。' };
      }
      sessionTempKeys.set(scope.scopeKey, apiKey);
      return { status: 'ok' };
    },

    async savePersistentCredential(): Promise<LlmStorageMutationResult> {
      return {
        status: 'unavailable',
        messageZh: '当前浏览器环境未启用本机加密存储，密钥仅在本次运行期间记忆。',
      };
    },

    async deletePersistentCredential(): Promise<LlmStorageMutationResult> {
      return { status: 'ok' };
    },

    async deleteCredential(scope: LlmCredentialScope): Promise<LlmStorageMutationResult> {
      sessionTempKeys.delete(scope.scopeKey);
      return { status: 'ok' };
    },

    async clearAllCredentials(): Promise<LlmStorageMutationResult> {
      sessionTempKeys.clear();
      return { status: 'ok' };
    },

    async getCredentialCounts(): Promise<LlmStorageSummaryCounts> {
      return {
        sessionTempCount: sessionTempKeys.size,
        persistentCount: 0,
      };
    },
  };
}

/**
 * Thin adapter wrapping a future Codex-provided Electron Preload bridge (`window.__MATERIAL_MATRIX_LLM_STORAGE__`).
 * Enforces strict preference sanitization even on bridge responses and degrades safely if bridge methods fail.
 */
export function createDesktopBridgeStorageAdapter(
  bridge: LlmDesktopStorageBridge,
  initialCapabilities: LlmStorageCapabilities
): LlmConfigStorageAdapter {
  let cachedCaps: LlmStorageCapabilities = Object.freeze({
    ...initialCapabilities,
    isSimulatedTestAdapter: false,
  });

  const capabilitiesReady = bridge
    .getCapabilities()
    .then((fresh) => {
      if (fresh && typeof fresh === 'object') {
        cachedCaps = Object.freeze({ ...fresh, isSimulatedTestAdapter: false });
      }
    })
    .catch(() => {
      cachedCaps = Object.freeze({
        runtimeKind: 'electron_desktop',
        persistenceMode: 'unavailable',
        securePersistenceAvailable: false,
        isSimulatedTestAdapter: false,
        preferencesPersistence: 'memory_only',
        unavailableReasonZh: '本机安全存储服务暂不可用，密钥仅在当前会话内存中保留。',
      });
    });

  return {
    getCapabilities(): LlmStorageCapabilities {
      return cachedCaps;
    },
    async loadPreferences(): Promise<LlmStoredPreferences> {
      try {
        await capabilitiesReady;
        return sanitizeStoredPreferences(await bridge.loadPreferences());
      } catch {
        return EMPTY_LLM_PREFERENCES;
      }
    },
    async savePreferences(prefs: LlmStoredPreferences): Promise<LlmStorageMutationResult> {
      try {
        return await bridge.savePreferences(sanitizeStoredPreferences(prefs));
      } catch {
        return { status: 'save_failed', messageZh: '保存个人配置失败，请稍后重试。' };
      }
    },
    async resetPreferences(): Promise<LlmStorageMutationResult> {
      try {
        return await bridge.resetPreferences();
      } catch {
        return { status: 'delete_failed', messageZh: '重置个人配置失败，请稍后重试。' };
      }
    },
    async inspectCredential(scope: LlmCredentialScope): Promise<LlmCredentialInspectResult> {
      try {
        return await bridge.inspectCredential(scope);
      } catch {
        return { status: 'unavailable', messageZh: '无法查询本机密钥存储状态。' };
      }
    },
    async resolveCredential(scope: LlmCredentialScope): Promise<LlmCredentialResolveResult> {
      try {
        return await bridge.resolveCredential(scope);
      } catch {
        return { status: 'unavailable', messageZh: '无法读取本机已保存密钥，请重新输入。' };
      }
    },
    async saveSessionCredential(scope: LlmCredentialScope, apiKey: string): Promise<LlmStorageMutationResult> {
      try {
        return await bridge.saveSessionCredential(scope, apiKey);
      } catch {
        return { status: 'save_failed', messageZh: '临时保存密钥失败。' };
      }
    },
    async savePersistentCredential(scope: LlmCredentialScope, apiKey: string): Promise<LlmStorageMutationResult> {
      try {
        return await bridge.savePersistentCredential(scope, apiKey);
      } catch {
        return { status: 'save_failed', messageZh: '本机加密保存失败，当前仅在本次运行期间暂存。' };
      }
    },
    async deletePersistentCredential(scope: LlmCredentialScope): Promise<LlmStorageMutationResult> {
      try {
        return await bridge.deletePersistentCredential(scope);
      } catch {
        return { status: 'delete_failed', messageZh: '删除本机已保存密钥失败，请重试。' };
      }
    },
    async deleteCredential(scope: LlmCredentialScope): Promise<LlmStorageMutationResult> {
      try {
        return await bridge.deleteCredential(scope);
      } catch {
        return { status: 'delete_failed', messageZh: '清除密钥失败，请重试。' };
      }
    },
    async clearAllCredentials(): Promise<LlmStorageMutationResult> {
      try {
        return await bridge.clearAllCredentials();
      } catch {
        return { status: 'delete_failed', messageZh: '清除全部密钥失败，请重试。' };
      }
    },
    async getCredentialCounts(): Promise<LlmStorageSummaryCounts> {
      try {
        return await bridge.getCredentialCounts();
      } catch {
        return { sessionTempCount: 0, persistentCount: 0 };
      }
    },
  };
}

export interface MockSecureStorageOptions {
  readonly securePersistenceAvailable?: boolean;
  readonly failSavePersistent?: boolean;
  readonly failDelete?: boolean;
  readonly failDecryptScopes?: readonly string[];
  readonly initialPreferences?: LlmStoredPreferences;
  readonly initialPersistentCredentials?: Readonly<Record<string, string>>;
  readonly initialSessionCredentials?: Readonly<Record<string, string>>;
  readonly asyncDelayMs?: number;
}

export interface MockSecureStorageController {
  readonly adapter: LlmConfigStorageAdapter;
  setFailSavePersistent(fail: boolean): void;
  setFailDelete(fail: boolean): void;
  setFailDecryptScope(scopeKey: string, fail: boolean): void;
  setAsyncDelayMs(ms: number): void;
  getOperationLog(): readonly string[];
}

/**
 * Test-only in-memory simulation of future Electron Desktop secure storage.
 *
 * SECURITY BOUNDARY:
 * - Strictly for unit tests and non-production DEV offline verification.
 * - Always reports `isSimulatedTestAdapter: true` so UI & logs never impersonate real Windows DPAPI.
 * - Never writes any credentials to browser WebStorage or files.
 */
export function createMockSecureDesktopStorageAdapter(
  options?: MockSecureStorageOptions
): MockSecureStorageController {
  const secureAvailable = options?.securePersistenceAvailable ?? true;
  let failSavePersistent = Boolean(options?.failSavePersistent);
  let failDelete = Boolean(options?.failDelete);
  let asyncDelayMs = Math.max(0, options?.asyncDelayMs ?? 0);
  const failDecryptSet = new Set<string>(options?.failDecryptScopes ?? []);
  const opLog: string[] = [];

  let storedPrefs: LlmStoredPreferences = sanitizeStoredPreferences(
    options?.initialPreferences ?? EMPTY_LLM_PREFERENCES
  );
  const sessionTemp = new Map<string, string>(Object.entries(options?.initialSessionCredentials ?? {}));
  const persistent = new Map<string, string>(Object.entries(options?.initialPersistentCredentials ?? {}));

  const waitIfDelayed = async (): Promise<void> => {
    if (asyncDelayMs > 0) {
      await new Promise<void>((resolve) => {
        globalThis.setTimeout(resolve, asyncDelayMs);
      });
    }
  };

  const capabilities: LlmStorageCapabilities = Object.freeze({
    runtimeKind: 'mock_desktop_test',
    persistenceMode: secureAvailable ? 'secure_desktop' : 'unavailable',
    securePersistenceAvailable: secureAvailable,
    isSimulatedTestAdapter: true,
    preferencesPersistence: 'memory_only',
    unavailableReasonZh: secureAvailable
      ? null
      : '模拟状态：本机安全存储不可用，密钥仅在本次运行期间记忆。',
  });

  const adapter: LlmConfigStorageAdapter = {
    getCapabilities(): LlmStorageCapabilities {
      return capabilities;
    },

    async loadPreferences(): Promise<LlmStoredPreferences> {
      opLog.push('loadPreferences');
      await waitIfDelayed();
      return storedPrefs;
    },

    async savePreferences(prefs: LlmStoredPreferences): Promise<LlmStorageMutationResult> {
      opLog.push('savePreferences');
      await waitIfDelayed();
      storedPrefs = sanitizeStoredPreferences(prefs);
      return { status: 'ok' };
    },

    async resetPreferences(): Promise<LlmStorageMutationResult> {
      opLog.push('resetPreferences');
      await waitIfDelayed();
      storedPrefs = EMPTY_LLM_PREFERENCES;
      return { status: 'ok' };
    },

    async inspectCredential(scope: LlmCredentialScope): Promise<LlmCredentialInspectResult> {
      opLog.push(`inspect:${scope.scopeKey}`);
      await waitIfDelayed();
      if (failDecryptSet.has(scope.scopeKey)) {
        return {
          status: 'decrypt_failed',
          messageZh: '已保存的密钥无法解密，请重新输入并保存新密钥。',
        };
      }
      const hasPersistent = secureAvailable && persistent.has(scope.scopeKey);
      const hasSessionTemp = sessionTemp.has(scope.scopeKey);
      if (hasPersistent) {
        return {
          status: 'found',
          source: 'persistent_encrypted',
          hasSessionTemp,
          hasPersistent: true,
        };
      }
      if (hasSessionTemp) {
        return {
          status: 'found',
          source: 'session_temp',
          hasSessionTemp: true,
          hasPersistent: false,
        };
      }
      return { status: 'not_found' };
    },

    async resolveCredential(scope: LlmCredentialScope): Promise<LlmCredentialResolveResult> {
      opLog.push(`resolve:${scope.scopeKey}`);
      await waitIfDelayed();
      if (failDecryptSet.has(scope.scopeKey)) {
        return {
          status: 'decrypt_failed',
          messageZh: '已保存的密钥无法解密，请重新输入并保存新密钥。',
        };
      }
      if (secureAvailable && persistent.has(scope.scopeKey)) {
        return {
          status: 'found',
          source: 'persistent_encrypted',
          apiKey: persistent.get(scope.scopeKey)!,
        };
      }
      if (sessionTemp.has(scope.scopeKey)) {
        return {
          status: 'found',
          source: 'session_temp',
          apiKey: sessionTemp.get(scope.scopeKey)!,
        };
      }
      return { status: 'not_found' };
    },

    async saveSessionCredential(scope: LlmCredentialScope, apiKey: string): Promise<LlmStorageMutationResult> {
      opLog.push(`saveSession:${scope.scopeKey}`);
      await waitIfDelayed();
      if (!isValidApiKeySyntax(apiKey)) {
        return { status: 'save_failed', messageZh: 'API Key 格式无效，无法暂存。' };
      }
      sessionTemp.set(scope.scopeKey, apiKey);
      return { status: 'ok' };
    },

    async savePersistentCredential(scope: LlmCredentialScope, apiKey: string): Promise<LlmStorageMutationResult> {
      opLog.push(`savePersistent:${scope.scopeKey}`);
      await waitIfDelayed();
      if (!secureAvailable) {
        return {
          status: 'unavailable',
          messageZh: '当前环境未启用本机加密存储，无法跨重启保存密钥。',
        };
      }
      if (failSavePersistent) {
        return {
          status: 'save_failed',
          messageZh: '本机加密保存失败，当前仅在本次运行期间暂存。',
        };
      }
      if (!isValidApiKeySyntax(apiKey)) {
        return { status: 'save_failed', messageZh: 'API Key 格式无效，无法保存。' };
      }
      failDecryptSet.delete(scope.scopeKey);
      persistent.set(scope.scopeKey, apiKey);
      sessionTemp.set(scope.scopeKey, apiKey);
      return { status: 'ok' };
    },

    async deletePersistentCredential(scope: LlmCredentialScope): Promise<LlmStorageMutationResult> {
      opLog.push(`deletePersistent:${scope.scopeKey}`);
      await waitIfDelayed();
      if (failDelete) {
        return { status: 'delete_failed', messageZh: '删除本机保存密钥失败，请重试。' };
      }
      const saved = persistent.get(scope.scopeKey);
      if (saved && !sessionTemp.has(scope.scopeKey) && !failDecryptSet.has(scope.scopeKey)) {
        sessionTemp.set(scope.scopeKey, saved);
      }
      persistent.delete(scope.scopeKey);
      failDecryptSet.delete(scope.scopeKey);
      return { status: 'ok' };
    },

    async deleteCredential(scope: LlmCredentialScope): Promise<LlmStorageMutationResult> {
      opLog.push(`delete:${scope.scopeKey}`);
      await waitIfDelayed();
      if (failDelete) {
        return { status: 'delete_failed', messageZh: '清除密钥失败，请重试。' };
      }
      persistent.delete(scope.scopeKey);
      sessionTemp.delete(scope.scopeKey);
      failDecryptSet.delete(scope.scopeKey);
      return { status: 'ok' };
    },

    async clearAllCredentials(): Promise<LlmStorageMutationResult> {
      opLog.push('clearAllCredentials');
      await waitIfDelayed();
      if (failDelete) {
        return { status: 'delete_failed', messageZh: '清除全部密钥失败，请重试。' };
      }
      persistent.clear();
      sessionTemp.clear();
      failDecryptSet.clear();
      return { status: 'ok' };
    },

    async getCredentialCounts(): Promise<LlmStorageSummaryCounts> {
      return {
        sessionTempCount: sessionTemp.size,
        persistentCount: secureAvailable ? persistent.size : 0,
      };
    },
  };

  return {
    adapter,
    setFailSavePersistent(fail: boolean) {
      failSavePersistent = fail;
    },
    setFailDelete(fail: boolean) {
      failDelete = fail;
    },
    setFailDecryptScope(scopeKey: string, fail: boolean) {
      if (fail) failDecryptSet.add(scopeKey);
      else failDecryptSet.delete(scopeKey);
    },
    setAsyncDelayMs(ms: number) {
      asyncDelayMs = Math.max(0, ms);
    },
    getOperationLog() {
      return opLog;
    },
  };
}

/**
 * Production runtime adapter factory.
 * - Uses Electron Preload desktop bridge ONLY if injected on `window.__MATERIAL_MATRIX_LLM_STORAGE__`.
 * - Otherwise uses honest browser-dev memory adapter (`securePersistenceAvailable: false`).
 * - NEVER activates mock test adapters in production builds.
 */
export function createDefaultLlmConfigStorageAdapter(): LlmConfigStorageAdapter {
  if (typeof window !== 'undefined') {
    const bridge = window.__MATERIAL_MATRIX_LLM_STORAGE__;
    if (bridge && bridge.protocolVersion === 1 && typeof bridge.inspectCredential === 'function') {
      return createDesktopBridgeStorageAdapter(bridge, {
        runtimeKind: 'electron_desktop',
        persistenceMode: 'session_memory_only',
        securePersistenceAvailable: false,
        isSimulatedTestAdapter: false,
        preferencesPersistence: 'memory_only',
        unavailableReasonZh: null,
      });
    }
  }
  return createBrowserMemoryStorageAdapter();
}
