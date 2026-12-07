import type {
  BackendCreateGameResponse,
  LlmBinding,
  LlmCatalogModelItem,
  LlmCatalogResponse,
  LlmEndpointKind,
  LlmModelCapabilities,
  LlmProviderCatalogItem,
  LlmReasoningCheckStatus,
  LlmSessionConfigInput,
  LlmValidationCheck,
  LlmValidationRequest,
  LlmValidationResult,
} from './gameApiClient';
import type { EvolutionScanMode } from './evolutionLab';
import {
  buildCredentialScope,
  LLM_PREFERENCES_SCHEMA_VERSION,
  normalizeLlmBaseUrl,
  sanitizeStoredPreferences,
  type LlmCredentialInspectResult,
  type LlmCredentialScope,
  type LlmCredentialSource,
  type LlmProviderPreference,
  type LlmStorageCapabilities,
  type LlmStorageSummaryCounts,
  type LlmStoredPreferences,
} from './llmConfigStorage';

export type LlmCatalogStatus = 'idle' | 'loading' | 'ready' | 'contract_error' | 'error';
export type LlmConfirmPhase = 'idle' | 'submitting' | 'verified' | 'error' | 'unknown' | 'mismatch';
export type LlmStaticCheckStatus = 'not_checked' | 'checking' | 'valid' | 'failed';
export type LlmProbeCheckStatus = 'not_checked' | 'checking' | 'verified' | 'failed';
export type LlmUnifiedValidationStatus =
  | 'unverified'
  | 'checking'
  | 'verified'
  | 'connection_only'
  | 'static_only'
  | 'stale'
  | 'failed';
export type LlmPersonalDataConfirmAction = 'clear_all_keys' | 'reset_preferences';

export interface LlmStorageNotice {
  readonly tone: 'info' | 'ok' | 'caution' | 'error';
  readonly message: string;
}

export const DEFAULT_BROWSER_STORAGE_CAPABILITIES: LlmStorageCapabilities = Object.freeze({
  runtimeKind: 'browser_dev',
  persistenceMode: 'session_memory_only',
  securePersistenceAvailable: false,
  isSimulatedTestAdapter: false,
  preferencesPersistence: 'memory_only',
  unavailableReasonZh: '浏览器预览模式暂不支持跨重启加密保存，桌面正式版接入系统安全存储后启用。',
});

export const LLM_MODEL_ID_MAX_LENGTH = 192;
export const LLM_MODEL_ID_COUNTER_THRESHOLD = 160;
export const LLM_MODEL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,191}$/;

const EMPTY_CAPABILITIES: LlmModelCapabilities = Object.freeze({
  tool_calling: null,
  reasoning_options: Object.freeze([]),
});

export interface ProviderUiMeta {
  readonly code: string;
  readonly modelHintZh: string;
  readonly regionNoteZh?: string;
}

const KNOWN_PROVIDER_META: Readonly<Record<string, ProviderUiMeta>> = Object.freeze({
  deepseek: {
    code: 'DS',
    modelHintZh: '支持目录模型或手填 DeepSeek Model ID，默认端点亦兼容 /v1 路径。',
  },
  openai: {
    code: 'OA',
    modelHintZh: '使用 Responses 协议；GPT-5 系列支持显式推理强度，GPT-4.1 系列使用默认。',
  },
  anthropic: {
    code: 'AN',
    modelHintZh: '使用 Messages 协议（x-api-key）；支持自适应思考强度档位。',
  },
  google: {
    code: 'GG',
    modelHintZh: '请填写裸模型 ID（例如 gemini-3.6-flash），无需添加 models/ 前缀。',
  },
  qwen: {
    code: 'QW',
    modelHintZh: '阿里云百炼兼容协议；亦支持文档列出的国际区或百炼 Workspace 官方 HTTPS 地址。',
  },
  kimi: {
    code: 'KM',
    modelHintZh: 'Moonshot 兼容协议；支持中国区及 api.moonshot.ai 官方地址。',
  },
  glm: {
    code: 'GL',
    modelHintZh: '智谱 OpenAI 兼容协议；支持推理思考开关。',
  },
  doubao: {
    code: 'DB',
    modelHintZh: '可选择目录模型，或手填模型版本 ID / 火山方舟推理接入点 ID（ep-...）。',
  },
  custom: {
    code: 'CU',
    modelHintZh: '需填写公网 HTTPS 基础地址与网关支持的 Model ID；未知能力默认按未核实展示。',
  },
});

const PROTOCOL_BADGES: Readonly<Record<string, string>> = Object.freeze({
  chat_completions: 'CHAT COMPLETIONS',
  responses: 'RESPONSES API',
  messages: 'MESSAGES API',
  generate_content: 'GENERATE CONTENT',
});

const REASONING_LABELS: Readonly<Record<string, string>> = Object.freeze({
  off: 'OFF · 关闭',
  on: 'ON · 开启',
  minimal: 'MINIMAL · 极简',
  low: 'LOW · 低',
  medium: 'MEDIUM · 中',
  high: 'HIGH · 高',
  max: 'MAX · 最高',
});

const PLAYER_REASONING_LABELS: Readonly<Record<string, string>> = Object.freeze({
  off: '关闭',
  on: '开启',
  minimal: '极简',
  low: '低',
  medium: '中',
  high: '高',
  max: '最高',
});

export function getProviderUiMeta(providerId: string): ProviderUiMeta {
  return (
    KNOWN_PROVIDER_META[providerId] ?? {
      code: providerId.slice(0, 2).toUpperCase(),
      modelHintZh: '可从后端目录选择或手动填写该厂商支持的 Model ID（最长 192 字符）。',
    }
  );
}

export function formatProtocolBadge(protocol: string): string {
  return PROTOCOL_BADGES[protocol] ?? protocol.toUpperCase().replace(/_/g, ' ');
}

export function formatReasoningOptionLabel(effort: string | null): string {
  if (effort === null) return 'DEFAULT · 厂商默认';
  return REASONING_LABELS[effort] ?? effort.toUpperCase();
}

export function formatReasoningChipLabel(effort: string | null): string {
  if (effort === null) return '默认';
  return PLAYER_REASONING_LABELS[effort] ?? effort;
}

/**
 * Concise, player-readable provider names for the LLM Studio rail.
 * Unknown future providers dynamically fall back to backend `display_name`.
 */
export function formatProviderStudioLabel(item: LlmProviderCatalogItem): string {
  switch (item.provider_id) {
    case 'deepseek':
      return 'DeepSeek';
    case 'openai':
      return 'OpenAI';
    case 'anthropic':
      return 'Anthropic';
    case 'google':
      return 'Gemini';
    case 'qwen':
      return 'Qwen';
    case 'kimi':
      return 'Kimi';
    case 'glm':
      return 'GLM';
    case 'doubao':
      return '豆包';
    case 'custom':
      return 'Custom API · 自定义接口';
    default:
      return item.display_name;
  }
}

export function formatProviderDisplayName(
  providerId: string | null | undefined,
  providers?: readonly LlmProviderCatalogItem[]
): string {
  if (!providerId) return '—';
  const match = providers?.find((p) => p.provider_id === providerId);
  if (match) return match.display_name;
  switch (providerId) {
    case 'deepseek':
      return 'DeepSeek';
    case 'openai':
      return 'OpenAI';
    case 'anthropic':
      return 'Anthropic';
    case 'google':
      return 'Google Gemini';
    case 'qwen':
      return 'Qwen（阿里云百炼）';
    case 'kimi':
      return 'Kimi';
    case 'glm':
      return 'GLM（智谱）';
    case 'doubao':
      return '豆包（火山方舟）';
    case 'custom':
      return 'Custom OpenAI Compatible';
    default:
      return providerId.toUpperCase();
  }
}

export function formatProviderCompactTag(providerId: string | null | undefined): string {
  if (!providerId) return 'LLM';
  switch (providerId) {
    case 'deepseek':
      return 'DEEPSEEK';
    case 'openai':
      return 'OPENAI';
    case 'anthropic':
      return 'ANTHROPIC';
    case 'google':
      return 'GEMINI';
    case 'qwen':
      return 'QWEN';
    case 'kimi':
      return 'KIMI';
    case 'glm':
      return 'GLM';
    case 'doubao':
      return 'DOUBAO';
    case 'custom':
      return 'CUSTOM';
    default:
      return providerId.toUpperCase();
  }
}

export function extractTargetEndpointOrigin(url: string): string | null {
  return normalizeLlmBaseUrl(url);
}

export function verifyCreatedLlmSessionBinding(
  requested: Omit<LlmSessionConfigInput, 'api_key'>,
  session: BackendCreateGameResponse
):
  | { readonly ok: true; readonly binding: LlmBinding }
  | { readonly ok: false; readonly reason: string } {
  if (session.mode !== 'llm') {
    return { ok: false, reason: '返回会话模式不是 llm' };
  }
  if (session.run_state === 'failed') {
    return { ok: false, reason: '返回会话已处于 failed 状态' };
  }
  const binding = session.llm;
  if (!binding) {
    return { ok: false, reason: '后端响应缺少权威 llm 绑定元数据' };
  }
  const expectedModel = requested.model_id.trim();
  if (binding.provider_id !== requested.provider_id) {
    return {
      ok: false,
      reason: `权威绑定厂商不符（请求 ${requested.provider_id}，返回 ${binding.provider_id}）`,
    };
  }
  if (binding.model_id !== expectedModel) {
    return {
      ok: false,
      reason: `权威绑定模型不符（请求 ${expectedModel}，返回 ${binding.model_id}）`,
    };
  }
  const expectedEffort = requested.reasoning_effort ?? null;
  if ((binding.reasoning_effort ?? null) !== expectedEffort) {
    return {
      ok: false,
      reason: `权威绑定推理强度不符（请求 ${expectedEffort ?? 'default'}，返回 ${binding.reasoning_effort ?? 'default'}）`,
    };
  }
  return { ok: true, binding };
}

/**
 * Public UI snapshot for LlmStudioOverlay & read-only diagnostics.
 * SECURITY INVARIANT: NEVER includes the raw API key string!
 */
export interface LlmStudioSnapshot {
  readonly active: boolean;
  readonly interactive: boolean;
  readonly scanMode: EvolutionScanMode;
  readonly scanProgress: number;
  readonly catalogStatus: LlmCatalogStatus;
  readonly catalogErrorMessage: string | null;
  readonly providers: readonly LlmProviderCatalogItem[];
  readonly selectedProviderId: string | null;
  readonly selectedProvider: LlmProviderCatalogItem | null;
  readonly modelId: string;
  readonly isCatalogModel: boolean;
  readonly isCustomProvider: boolean;
  readonly useCustomBaseUrl: boolean;
  readonly customBaseUrl: string;
  readonly effectiveEndpointPreview: string | null;
  readonly resolvedEndpointKind: LlmEndpointKind;
  readonly requiresCustomEndpointConfirmation: boolean;
  readonly allowCustomEndpoint: boolean;
  readonly hasApiKey: boolean;
  readonly apiKeyLength: number;
  readonly apiKeyClearSeq: number;
  readonly securityNotice: string | null;
  readonly credentialScopeKey: string | null;
  readonly storageCapabilities: LlmStorageCapabilities;
  readonly credentialSource: LlmCredentialSource;
  readonly credentialLookupBusy: boolean;
  readonly credentialMutationBusy: boolean;
  readonly rememberKeyChecked: boolean;
  readonly editingSavedKey: boolean;
  readonly hasDraftApiKey: boolean;
  readonly storageNotice: LlmStorageNotice | null;
  readonly storedTempKeyCount: number;
  readonly storedPersistentKeyCount: number;
  readonly pendingDataConfirmAction: LlmPersonalDataConfirmAction | null;
  readonly capabilities: LlmModelCapabilities;
  readonly capabilitiesSource: 'catalog' | 'static_validated' | 'unknown';
  readonly reasoningEffort: string | null;
  readonly allowBillableProbe: boolean;
  readonly pendingBillableConfirm: boolean;
  readonly activeValidationCheck: LlmValidationCheck | null;
  readonly staticStatus: LlmStaticCheckStatus;
  readonly connectionStatus: LlmProbeCheckStatus;
  readonly toolsStatus: LlmProbeCheckStatus;
  readonly unifiedValidationStatus: LlmUnifiedValidationStatus;
  readonly reasoningCheck: LlmReasoningCheckStatus;
  readonly validationStale: boolean;
  readonly validationErrorCode: string | null;
  readonly validationErrorMessage: string | null;
  readonly validationRttMs: number | null;
  readonly confirmPhase: LlmConfirmPhase;
  readonly confirmErrorMessage: string | null;
  readonly modelIdValid: boolean;
  readonly baseUrlValid: boolean;
  readonly canRunStaticCheck: boolean;
  readonly canRunConnectionCheck: boolean;
  readonly canRunToolsCheck: boolean;
  readonly canRunUnifiedValidation: boolean;
  readonly canConfirm: boolean;
  readonly canBack: boolean;
  readonly selectionSeq: number;
  readonly resonanceSeq: number;
  readonly resonanceActive: boolean;
  readonly reducedMotion: boolean;
}

export interface LlmStudioDiagnostics {
  readonly catalogStatus: LlmCatalogStatus;
  readonly providerCount: number;
  readonly selectedProviderId: string | null;
  readonly modelId: string;
  readonly isCatalogModel: boolean;
  readonly resolvedEndpointKind: LlmEndpointKind;
  readonly hasApiKey: boolean;
  readonly allowCustomEndpoint: boolean;
  readonly allowBillableProbe: boolean;
  readonly reasoningEffort: string | null;
  readonly staticStatus: LlmStaticCheckStatus;
  readonly connectionStatus: LlmProbeCheckStatus;
  readonly toolsStatus: LlmProbeCheckStatus;
  readonly reasoningCheck: LlmReasoningCheckStatus;
  readonly validationStale: boolean;
  readonly confirmPhase: LlmConfirmPhase;
  readonly scanMode: EvolutionScanMode;
  readonly scanProgress: number;
  readonly catalogFetchCount: number;
  readonly validationRunCount: number;
  readonly lateCatalogResponsesDiscarded: number;
  readonly lateValidationResponsesDiscarded: number;
  readonly lateConfirmResponsesDiscarded: number;
  readonly lateStorageResponsesDiscarded: number;
  readonly mismatchedSessionsClosed: number;
  readonly credentialScopeKey: string | null;
  readonly credentialSource: LlmCredentialSource;
  readonly storagePersistenceMode: LlmStorageCapabilities['persistenceMode'];
  readonly authoritativeBinding: LlmBinding | null;
}

/**
 * Pure deterministic state coordinator for Universal LLM Studio.
 * Handles dynamic backend catalog, strict per-provider API key isolation,
 * custom HTTPS endpoint confirmation, dynamic model capabilities & reasoning options,
 * static / connection / billable tools probes, and race-safe session creation.
 * Directly unit-testable without DOM or WebGL.
 */
export class LlmStudioStateManager {
  private catalogStatus: LlmCatalogStatus = 'idle';
  private catalogErrorMessage: string | null = null;
  private providers: readonly LlmProviderCatalogItem[] = [];
  private providersById = new Map<string, LlmProviderCatalogItem>();

  private selectedProviderId: string | null = null;
  private modelId = '';
  private useCustomBaseUrl = false;
  private customBaseUrl = '';
  private allowCustomEndpoint = false;
  /** Held strictly in private memory — never serialized to storage, logs, URLs, or diagnostics. */
  private apiKey = '';
  private draftApiKey = '';
  private apiKeyClearSeq = 0;
  private securityNotice: string | null = null;
  private storageCapabilities: LlmStorageCapabilities = DEFAULT_BROWSER_STORAGE_CAPABILITIES;
  private savedCredentialSource: LlmCredentialSource = 'none';
  private credentialLookupBusy = false;
  private credentialMutationBusy = false;
  private rememberKeyChecked = false;
  private editingSavedKey = false;
  private storageNotice: LlmStorageNotice | null = null;
  private storedTempKeyCount = 0;
  private storedPersistentKeyCount = 0;
  private pendingDataConfirmAction: LlmPersonalDataConfirmAction | null = null;
  private preferencesMap: Record<string, LlmProviderPreference> = {};
  private preferredLastProviderId: string | null = null;
  private hydratedFromActiveLaunch = false;
  private reasoningEffort: string | null = null;
  private allowBillableProbe = false;
  private pendingBillableConfirm = false;

  private validatedCapabilities: LlmModelCapabilities | null = null;
  private validatedEndpointKind: LlmEndpointKind | null = null;
  private activeValidationCheck: LlmValidationCheck | null = null;
  private staticStatus: LlmStaticCheckStatus = 'not_checked';
  private connectionStatus: LlmProbeCheckStatus = 'not_checked';
  private toolsStatus: LlmProbeCheckStatus = 'not_checked';
  private reasoningCheck: LlmReasoningCheckStatus = 'not_checked';
  private validationStale = false;
  private validationErrorCode: string | null = null;
  private validationErrorMessage: string | null = null;
  private validationRttMs: number | null = null;

  private confirmPhase: LlmConfirmPhase = 'idle';
  private confirmErrorMessage: string | null = null;
  private selectionSeq = 0;
  private resonanceSeq = 0;

  public catalogGeneration = 0;
  public validationGeneration = 0;
  public confirmGeneration = 0;
  public credentialOpGeneration = 0;
  public catalogFetchCount = 0;
  public validationRunCount = 0;
  public lateCatalogResponsesDiscarded = 0;
  public lateValidationResponsesDiscarded = 0;
  public lateConfirmResponsesDiscarded = 0;
  public lateStorageResponsesDiscarded = 0;
  public mismatchedSessionsClosed = 0;

  public setStorageCapabilities(capabilities: LlmStorageCapabilities): void {
    this.storageCapabilities = Object.freeze({ ...capabilities });
    if (!capabilities.securePersistenceAvailable) {
      this.rememberKeyChecked = false;
      if (this.savedCredentialSource === 'persistent_encrypted') {
        this.savedCredentialSource = 'none';
      }
    }
  }

  public updateStoredCounts(counts: LlmStorageSummaryCounts): void {
    this.storedTempKeyCount = Math.max(0, counts.sessionTempCount);
    this.storedPersistentKeyCount = Math.max(0, counts.persistentCount);
  }

  public setStorageNotice(notice: LlmStorageNotice | null): void {
    this.storageNotice = notice;
  }

  public setCredentialMutationBusy(busy: boolean): void {
    if (busy) {
      this.credentialOpGeneration += 1;
      this.credentialLookupBusy = false;
    }
    this.credentialMutationBusy = busy;
  }

  public openDataConfirmAction(action: LlmPersonalDataConfirmAction): boolean {
    if (this.confirmPhase === 'submitting' || this.credentialMutationBusy) return false;
    this.pendingDataConfirmAction = action;
    return true;
  }

  public cancelDataConfirmAction(): boolean {
    if (this.pendingDataConfirmAction === null) return false;
    this.pendingDataConfirmAction = null;
    return true;
  }

  public loadStoredPreferences(prefs: LlmStoredPreferences): void {
    const clean = sanitizeStoredPreferences(prefs);
    this.preferredLastProviderId = clean.lastProviderId;
    this.preferencesMap = { ...clean.providers };
  }

  public exportStoredPreferences(): LlmStoredPreferences {
    this.captureCurrentProviderPreference();
    return sanitizeStoredPreferences({
      version: LLM_PREFERENCES_SCHEMA_VERSION,
      lastProviderId: this.selectedProviderId,
      providers: this.preferencesMap,
    });
  }

  private captureCurrentProviderPreference(): void {
    const provider = this.getSelectedProvider();
    if (!provider) return;
    const normalizedCustom = this.useCustomBaseUrl ? normalizeLlmBaseUrl(this.customBaseUrl) : null;
    const trimmedModel = this.modelId.trim();
    this.preferencesMap[provider.provider_id] = Object.freeze({
      modelId: LLM_MODEL_ID_PATTERN.test(trimmedModel) ? trimmedModel : '',
      useCustomBaseUrl: provider.default_base_url === null ? true : this.useCustomBaseUrl,
      customBaseUrl: normalizedCustom,
      reasoningEffort: this.reasoningEffort,
    });
  }

  public getActiveCredentialScope(): LlmCredentialScope | null {
    return buildCredentialScope(this.getSelectedProvider(), this.useCustomBaseUrl, this.customBaseUrl);
  }

  /** Strictly internal helper for engine/storage adapter handoff — never serialized to UI snapshots. */
  public getPrivateApiKeyForScope(): string | null {
    return this.isApiKeySyntaxValid() ? this.apiKey : null;
  }

  public getPrivateDraftApiKeyForSave(): string | null {
    return this.isValidKeyText(this.draftApiKey) ? this.draftApiKey : null;
  }

  public needsCredentialResolve(): boolean {
    return !this.editingSavedKey && this.savedCredentialSource !== 'none' && !this.isApiKeySyntaxValid();
  }

  public beginCredentialInspect(): { readonly generation: number; readonly scope: LlmCredentialScope } | null {
    const scope = this.getActiveCredentialScope();
    this.credentialOpGeneration += 1;
    if (!scope) {
      this.credentialLookupBusy = false;
      this.savedCredentialSource = 'none';
      this.editingSavedKey = false;
      this.draftApiKey = '';
      return null;
    }
    this.credentialLookupBusy = true;
    return { generation: this.credentialOpGeneration, scope };
  }

  public applyCredentialInspectResult(
    generation: number,
    scopeKey: string,
    result: LlmCredentialInspectResult
  ): boolean {
    const currentScope = this.getActiveCredentialScope();
    if (generation !== this.credentialOpGeneration || !currentScope || currentScope.scopeKey !== scopeKey) {
      this.lateStorageResponsesDiscarded += 1;
      return false;
    }
    this.credentialLookupBusy = false;
    if (result.status === 'found') {
      this.savedCredentialSource = result.source;
      this.editingSavedKey = false;
      this.draftApiKey = '';
      this.rememberKeyChecked =
        result.hasPersistent && this.storageCapabilities.securePersistenceAvailable;
      if (this.storageNotice?.tone === 'error') {
        this.storageNotice = null;
      }
      return true;
    }
    if (result.status === 'decrypt_failed') {
      this.savedCredentialSource = 'none';
      this.editingSavedKey = false;
      this.draftApiKey = '';
      this.rememberKeyChecked = false;
      this.clearApiKeyInternal(null);
      this.storageNotice = { tone: 'error', message: result.messageZh };
      return true;
    }
    if (result.status === 'unavailable') {
      this.savedCredentialSource = 'none';
      this.rememberKeyChecked = false;
      this.storageNotice = { tone: 'caution', message: result.messageZh };
      return true;
    }
    // not_found: keep any in-memory key the user already typed in this exact scope; otherwise clean none state
    if (!this.isApiKeySyntaxValid()) {
      this.savedCredentialSource = 'none';
      this.rememberKeyChecked = false;
    }
    return true;
  }

  private hasResolvedKey = false;

  public releaseResolvedKey(includeTyped = false): void {
    if (!this.hasResolvedKey && !includeTyped) return;
    this.hasResolvedKey = false;
    this.apiKey = '';
  }

  public hydrateResolvedApiKey(
    generation: number,
    scopeKey: string,
    source: 'session_temp' | 'persistent_encrypted',
    apiKey: string
  ): boolean {
    const currentScope = this.getActiveCredentialScope();
    if (generation !== this.credentialOpGeneration || !currentScope || currentScope.scopeKey !== scopeKey) {
      this.lateStorageResponsesDiscarded += 1;
      return false;
    }
    if (!this.isValidKeyText(apiKey)) return false;
    this.apiKey = apiKey;
    this.hasResolvedKey = true;
    this.savedCredentialSource = source;
    this.rememberKeyChecked =
      (this.rememberKeyChecked || source === 'persistent_encrypted') && this.storageCapabilities.securePersistenceAvailable;
    return true;
  }

  public startEditingSavedKey(): boolean {
    if (this.confirmPhase === 'submitting' || this.credentialMutationBusy) return false;
    if (this.savedCredentialSource === 'none') return false;
    this.credentialOpGeneration += 1;
    this.credentialLookupBusy = false;
    this.editingSavedKey = true;
    this.draftApiKey = '';
    this.securityNotice = null;
    this.storageNotice = null;
    this.clearValidationInternal(true);
    this.confirmPhase = 'idle';
    this.confirmErrorMessage = null;
    return true;
  }

  public setDraftApiKey(value: string): boolean {
    if (!this.editingSavedKey || this.confirmPhase === 'submitting' || this.credentialMutationBusy) return false;
    const bounded = value.slice(0, 4096);
    if (this.draftApiKey === bounded) return false;
    this.draftApiKey = bounded;
    this.storageNotice = null;
    return true;
  }

  public cancelEditingSavedKey(): boolean {
    if (!this.editingSavedKey || this.credentialMutationBusy) return false;
    this.editingSavedKey = false;
    this.draftApiKey = '';
    this.storageNotice = null;
    return true;
  }

  public commitEditedKeySuccess(
    generation: number,
    scopeKey: string,
    apiKey: string,
    source: 'session_temp' | 'persistent_encrypted',
    notice: LlmStorageNotice | null
  ): boolean {
    const currentScope = this.getActiveCredentialScope();
    if (generation !== this.credentialOpGeneration || !currentScope || currentScope.scopeKey !== scopeKey) {
      this.lateStorageResponsesDiscarded += 1;
      return false;
    }
    this.apiKey = source === 'persistent_encrypted' ? '' : apiKey;
    this.hasResolvedKey = false;
    this.draftApiKey = '';
    this.editingSavedKey = false;
    this.savedCredentialSource = source;
    this.rememberKeyChecked =
      source === 'persistent_encrypted' && this.storageCapabilities.securePersistenceAvailable;
    this.credentialMutationBusy = false;
    this.storageNotice = notice;
    this.clearValidationInternal(true);
    return true;
  }

  public setRememberKeyPreference(checked: boolean): boolean {
    if (this.confirmPhase === 'submitting' || this.credentialMutationBusy) return false;
    if (checked && !this.storageCapabilities.securePersistenceAvailable) {
      this.rememberKeyChecked = false;
      return false;
    }
    if (this.rememberKeyChecked === checked) return false;
    this.rememberKeyChecked = checked;
    this.storageNotice = null;
    return true;
  }

  public markSavedCredentialSource(
    generation: number,
    scopeKey: string,
    source: LlmCredentialSource,
    rememberChecked: boolean,
    notice: LlmStorageNotice | null
  ): boolean {
    const currentScope = this.getActiveCredentialScope();
    if (generation !== this.credentialOpGeneration || !currentScope || currentScope.scopeKey !== scopeKey) {
      this.lateStorageResponsesDiscarded += 1;
      return false;
    }
    this.savedCredentialSource = source;
    this.rememberKeyChecked = rememberChecked && this.storageCapabilities.securePersistenceAvailable;
    this.credentialMutationBusy = false;
    this.storageNotice = notice;
    return true;
  }

  public applyClearedCurrentCredential(notice: LlmStorageNotice | null): void {
    this.credentialOpGeneration += 1;
    this.credentialLookupBusy = false;
    this.credentialMutationBusy = false;
    this.savedCredentialSource = 'none';
    this.editingSavedKey = false;
    this.draftApiKey = '';
    this.rememberKeyChecked = false;
    this.clearApiKeyInternal(null);
    this.apiKeyClearSeq += 1;
    this.clearValidationInternal(true);
    this.storageNotice = notice;
    this.confirmPhase = 'idle';
    this.confirmErrorMessage = null;
  }

  public applyPreferencesResetToDefaults(): void {
    this.preferencesMap = {};
    this.preferredLastProviderId = null;
    this.hydratedFromActiveLaunch = false;
    this.pendingDataConfirmAction = null;
    const first = this.providers[0];
    if (first) {
      this.applyProviderDefaults(first, false, false);
    }
    this.storageNotice = { tone: 'ok', message: '已重置个人默认配置。' };
  }

  public resetAll(clearCredentials = true): void {
    this.catalogGeneration += 1;
    this.validationGeneration += 1;
    this.confirmGeneration += 1;
    this.credentialOpGeneration += 1;
    this.catalogStatus = 'idle';
    this.catalogErrorMessage = null;
    this.providers = [];
    this.providersById.clear();
    this.selectedProviderId = null;
    this.modelId = '';
    this.useCustomBaseUrl = false;
    this.customBaseUrl = '';
    this.allowCustomEndpoint = false;
    this.reasoningEffort = null;
    this.allowBillableProbe = false;
    this.pendingBillableConfirm = false;
    this.pendingDataConfirmAction = null;
    this.securityNotice = null;
    this.storageNotice = null;
    this.credentialLookupBusy = false;
    this.credentialMutationBusy = false;
    this.savedCredentialSource = 'none';
    this.editingSavedKey = false;
    this.draftApiKey = '';
    this.rememberKeyChecked = false;
    this.hydratedFromActiveLaunch = false;
    if (clearCredentials) {
      this.clearApiKeyInternal(null);
    }
    this.clearValidationInternal(false);
    this.confirmPhase = 'idle';
    this.confirmErrorMessage = null;
  }

  public hydrateFromLaunchConfig(config: Omit<LlmSessionConfigInput, 'api_key'>): void {
    this.credentialOpGeneration += 1;
    this.hydratedFromActiveLaunch = true;
    this.selectedProviderId = config.provider_id;
    this.modelId = config.model_id;
    const provider = this.providersById.get(config.provider_id) ?? null;
    const hasCustomUrl = typeof config.base_url === 'string' && config.base_url.trim().length > 0;
    this.useCustomBaseUrl = provider ? provider.default_base_url === null || hasCustomUrl : hasCustomUrl;
    this.customBaseUrl = hasCustomUrl ? config.base_url!.trim() : '';
    this.allowCustomEndpoint = false;
    this.clearApiKeyInternal(null);
    this.draftApiKey = '';
    this.editingSavedKey = false;
    this.reasoningEffort = config.reasoning_effort ?? null;
    this.allowBillableProbe = false;
    this.pendingBillableConfirm = false;
    this.pendingDataConfirmAction = null;
    this.securityNotice = null;
    this.storageNotice = null;
    this.clearValidationInternal(false);
    this.confirmPhase = 'idle';
    this.confirmErrorMessage = null;
  }

  public clearCredentials(): void {
    this.credentialOpGeneration += 1;
    this.clearApiKeyInternal(null);
    this.savedCredentialSource = 'none';
    this.editingSavedKey = false;
    this.draftApiKey = '';
    this.rememberKeyChecked = false;
    this.allowCustomEndpoint = false;
    this.allowBillableProbe = false;
    this.pendingBillableConfirm = false;
    this.clearValidationInternal(false);
  }

  private clearApiKeyInternal(notice: string | null): void {
    this.hasResolvedKey = false;
    const hadKey = this.apiKey.length > 0;
    this.apiKey = '';
    if (hadKey) {
      this.apiKeyClearSeq += 1;
    }
    this.securityNotice = notice;
  }

  private clearValidationInternal(markStaleIfChecked: boolean): void {
    const hadResult =
      this.staticStatus !== 'not_checked' ||
      this.connectionStatus !== 'not_checked' ||
      this.toolsStatus !== 'not_checked' ||
      this.validationErrorMessage !== null;
    this.validationGeneration += 1;
    this.activeValidationCheck = null;
    this.pendingBillableConfirm = false;
    this.allowBillableProbe = false;
    this.staticStatus = 'not_checked';
    this.connectionStatus = 'not_checked';
    this.toolsStatus = 'not_checked';
    this.reasoningCheck = 'not_checked';
    this.validatedCapabilities = null;
    this.validatedEndpointKind = null;
    this.validationErrorCode = null;
    this.validationErrorMessage = null;
    this.validationRttMs = null;
    this.validationStale = markStaleIfChecked && hadResult;
  }

  public beginCatalogLoad(): number {
    this.catalogGeneration += 1;
    this.catalogFetchCount += 1;
    this.catalogStatus = 'loading';
    this.catalogErrorMessage = null;
    this.confirmPhase = 'idle';
    this.confirmErrorMessage = null;
    return this.catalogGeneration;
  }

  public applyCatalogSuccess(generation: number, catalog: LlmCatalogResponse): boolean {
    if (generation !== this.catalogGeneration) {
      this.lateCatalogResponsesDiscarded += 1;
      return false;
    }
    if (catalog.providers.length === 0) {
      this.catalogStatus = 'contract_error';
      this.catalogErrorMessage = '后端 LLM 厂商目录为空，无法配置模型。';
      this.providers = [];
      this.providersById.clear();
      return true;
    }

    const map = new Map<string, LlmProviderCatalogItem>();
    for (const p of catalog.providers) {
      map.set(p.provider_id, p);
    }
    this.providers = catalog.providers;
    this.providersById = map;
    this.catalogStatus = 'ready';
    this.catalogErrorMessage = null;

    if (this.hydratedFromActiveLaunch && this.selectedProviderId && this.providersById.has(this.selectedProviderId)) {
      const current = this.providersById.get(this.selectedProviderId)!;
      if (current.default_base_url === null) {
        this.useCustomBaseUrl = true;
      }
      if (!this.modelId && current.models.length > 0) {
        this.modelId = current.models[0].model_id;
      }
      this.reconcileReasoningEffort();
      this.hydratedFromActiveLaunch = false;
    } else if (this.selectedProviderId && this.providersById.has(this.selectedProviderId)) {
      const current = this.providersById.get(this.selectedProviderId)!;
      if (current.default_base_url === null) {
        this.useCustomBaseUrl = true;
      }
      if (!this.modelId && current.models.length > 0) {
        this.modelId = current.models[0].model_id;
      }
      this.reconcileReasoningEffort();
    } else {
      const preferred =
        this.preferredLastProviderId && this.providersById.has(this.preferredLastProviderId)
          ? this.providersById.get(this.preferredLastProviderId)!
          : catalog.providers[0];
      this.applyProviderDefaults(preferred, false, true);
    }
    return true;
  }

  public applyCatalogFailure(generation: number, message: string, isSchemaMismatch = false): boolean {
    if (generation !== this.catalogGeneration) {
      this.lateCatalogResponsesDiscarded += 1;
      return false;
    }
    this.catalogStatus = isSchemaMismatch ? 'contract_error' : 'error';
    this.catalogErrorMessage = message;
    return true;
  }

  private applyProviderDefaults(
    provider: LlmProviderCatalogItem,
    clearKeyWithNotice: boolean,
    restoreSavedPref = true
  ): void {
    const hadKey = this.apiKey.length > 0 || this.savedCredentialSource !== 'none';
    this.credentialOpGeneration += 1;
    this.credentialLookupBusy = false;
    this.credentialMutationBusy = false;
    this.savedCredentialSource = 'none';
    this.editingSavedKey = false;
    this.draftApiKey = '';
    this.rememberKeyChecked = false;
    this.storageNotice = null;
    this.pendingDataConfirmAction = null;

    this.selectedProviderId = provider.provider_id;
    const savedPref = restoreSavedPref ? this.preferencesMap[provider.provider_id] : undefined;
    if (savedPref) {
      this.modelId =
        savedPref.modelId && LLM_MODEL_ID_PATTERN.test(savedPref.modelId)
          ? savedPref.modelId
          : (provider.models[0]?.model_id ?? '');
      this.useCustomBaseUrl = provider.default_base_url === null ? true : savedPref.useCustomBaseUrl;
      this.customBaseUrl =
        this.useCustomBaseUrl && savedPref.customBaseUrl
          ? (normalizeLlmBaseUrl(savedPref.customBaseUrl) ?? '')
          : '';
      this.reasoningEffort = savedPref.reasoningEffort;
    } else {
      this.modelId = provider.models[0]?.model_id ?? '';
      this.useCustomBaseUrl = provider.default_base_url === null;
      this.customBaseUrl = '';
      this.reasoningEffort = null;
    }

    // SECURITY: Custom endpoint consent is NEVER permanently auto-authorized from saved preferences.
    this.allowCustomEndpoint = false;
    this.allowBillableProbe = false;
    this.pendingBillableConfirm = false;
    this.clearApiKeyInternal(
      clearKeyWithNotice && hadKey
        ? '已切换厂商并重置活动密钥，避免旧凭据误发至其他厂商。'
        : null
    );
    this.clearValidationInternal(false);
    this.reconcileReasoningEffort();
    if (savedPref?.reasoningEffort && this.reasoningEffort === null) {
      this.storageNotice = { tone: 'caution', message: '上次的推理档位已不适用，已恢复为厂商默认。' };
    }
    this.confirmPhase = 'idle';
    this.confirmErrorMessage = null;
  }

  public selectProvider(providerId: string): { readonly changed: boolean; readonly triggerResonance: boolean } {
    if (this.catalogStatus !== 'ready' || this.confirmPhase === 'submitting' || this.credentialMutationBusy) {
      return { changed: false, triggerResonance: false };
    }
    const provider = this.providersById.get(providerId);
    if (!provider) return { changed: false, triggerResonance: false };
    if (this.selectedProviderId === providerId) {
      return { changed: false, triggerResonance: false };
    }
    this.captureCurrentProviderPreference();
    this.applyProviderDefaults(provider, true, true);
    this.selectionSeq += 1;
    this.resonanceSeq += 1;
    return { changed: true, triggerResonance: true };
  }

  public selectCatalogModel(modelId: string): boolean {
    if (this.catalogStatus !== 'ready' || this.confirmPhase === 'submitting') return false;
    const provider = this.getSelectedProvider();
    if (!provider) return false;
    if (this.modelId === modelId) return false;
    this.modelId = modelId;
    this.allowBillableProbe = false;
    this.securityNotice = null;
    this.clearValidationInternal(true);
    this.reconcileReasoningEffort();
    this.confirmPhase = 'idle';
    this.confirmErrorMessage = null;
    this.selectionSeq += 1;
    this.resonanceSeq += 1;
    return true;
  }

  public setModelId(value: string): boolean {
    if (this.confirmPhase === 'submitting') return false;
    const bounded = value.slice(0, LLM_MODEL_ID_MAX_LENGTH);
    if (this.modelId === bounded) return false;
    this.modelId = bounded;
    this.allowBillableProbe = false;
    this.securityNotice = null;
    this.clearValidationInternal(true);
    this.reconcileReasoningEffort();
    this.confirmPhase = 'idle';
    this.confirmErrorMessage = null;
    return true;
  }

  public setUseCustomBaseUrl(enabled: boolean): boolean {
    if (this.confirmPhase === 'submitting' || this.credentialMutationBusy) return false;
    const provider = this.getSelectedProvider();
    if (!provider) return false;
    const next = provider.default_base_url === null ? true : enabled;
    if (this.useCustomBaseUrl === next) return false;
    const hadKey = this.apiKey.length > 0 || this.savedCredentialSource !== 'none';
    this.credentialOpGeneration += 1;
    this.credentialLookupBusy = false;
    this.savedCredentialSource = 'none';
    this.editingSavedKey = false;
    this.draftApiKey = '';
    this.rememberKeyChecked = false;
    this.storageNotice = null;
    this.useCustomBaseUrl = next;
    if (!next) {
      this.customBaseUrl = '';
    }
    this.allowCustomEndpoint = false;
    this.allowBillableProbe = false;
    this.clearApiKeyInternal(
      hadKey ? '已切换端点模式并重置活动密钥，仅恢复与新端点完全匹配的凭据。' : null
    );
    this.clearValidationInternal(true);
    this.reconcileReasoningEffort();
    this.confirmPhase = 'idle';
    this.confirmErrorMessage = null;
    return true;
  }

  public setCustomBaseUrl(value: string): boolean {
    if (this.confirmPhase === 'submitting' || this.credentialMutationBusy) return false;
    const bounded = value.slice(0, 512);
    if (this.customBaseUrl === bounded) return false;
    const hadKey = this.apiKey.length > 0 || this.savedCredentialSource !== 'none';
    this.credentialOpGeneration += 1;
    this.credentialLookupBusy = false;
    this.savedCredentialSource = 'none';
    this.editingSavedKey = false;
    this.draftApiKey = '';
    this.rememberKeyChecked = false;
    this.storageNotice = null;
    this.customBaseUrl = bounded;
    this.allowCustomEndpoint = false;
    this.allowBillableProbe = false;
    if (hadKey) {
      this.clearApiKeyInternal('自定义地址已修改，已重置活动密钥与端点确认状态，请重新确认并核对目标端点密钥。');
    } else {
      this.securityNotice = null;
    }
    this.clearValidationInternal(true);
    this.reconcileReasoningEffort();
    this.confirmPhase = 'idle';
    this.confirmErrorMessage = null;
    return true;
  }

  public setAllowCustomEndpoint(allowed: boolean): boolean {
    if (this.confirmPhase === 'submitting') return false;
    if (this.allowCustomEndpoint === allowed) return false;
    this.allowCustomEndpoint = allowed;
    this.securityNotice = null;
    if (!allowed) {
      this.clearValidationInternal(true);
    }
    this.confirmPhase = 'idle';
    this.confirmErrorMessage = null;
    return true;
  }

  public setApiKey(value: string): boolean {
    if (this.confirmPhase === 'submitting' || this.credentialMutationBusy) return false;
    this.hasResolvedKey = false;
    const bounded = value.slice(0, 4096);
    if (this.apiKey === bounded) return false;
    this.credentialOpGeneration += 1;
    this.credentialLookupBusy = false;
    this.apiKey = bounded;
    if (bounded.length === 0 && this.savedCredentialSource === 'session_temp') {
      this.savedCredentialSource = 'none';
    }
    this.securityNotice = null;
    this.storageNotice = null;
    this.clearValidationInternal(true);
    this.confirmPhase = 'idle';
    this.confirmErrorMessage = null;
    return true;
  }

  public setReasoningEffort(effort: string | null): boolean {
    if (this.confirmPhase === 'submitting') return false;
    const caps = this.getEffectiveCapabilities().capabilities;
    if (effort !== null && !caps.reasoning_options.includes(effort)) {
      return false;
    }
    if (this.reasoningEffort === effort) return false;
    this.reasoningEffort = effort;
    this.securityNotice = null;
    this.clearValidationInternal(true);
    this.confirmPhase = 'idle';
    this.confirmErrorMessage = null;
    return true;
  }

  public setAllowBillableProbe(allowed: boolean): boolean {
    if (this.confirmPhase === 'submitting') return false;
    if (this.allowBillableProbe === allowed) return false;
    this.allowBillableProbe = allowed;
    return true;
  }

  public canRequestUnifiedValidation(): boolean {
    if (this.catalogStatus !== 'ready' || this.confirmPhase === 'submitting' || this.credentialMutationBusy) return false;
    if (this.activeValidationCheck !== null || this.pendingBillableConfirm) return false;
    if (!this.getSelectedProvider() || !this.isModelIdValid() || !this.isBaseUrlValid()) return false;
    if (!this.hasUsableCredential()) return false;
    if (this.requiresCustomEndpointConfirmation() && !this.allowCustomEndpoint) return false;
    return true;
  }

  public openBillableConfirm(): boolean {
    if (this.catalogStatus !== 'ready' || this.confirmPhase === 'submitting' || this.credentialMutationBusy) return false;
    if (this.activeValidationCheck !== null) return false;
    if (!this.getSelectedProvider() || !this.isModelIdValid() || !this.isBaseUrlValid()) return false;
    if (!this.hasUsableCredential()) return false;
    if (this.requiresCustomEndpointConfirmation() && !this.allowCustomEndpoint) return false;
    if (this.pendingBillableConfirm) return false;
    this.pendingBillableConfirm = true;
    return true;
  }

  public cancelBillableConfirm(): boolean {
    if (!this.pendingBillableConfirm) return false;
    this.pendingBillableConfirm = false;
    this.allowBillableProbe = false;
    return true;
  }

  /**
   * Explicitly invoked ONLY after user confirms the on-demand billable probe dialog.
   * Builds one single confirmed `tools` validation request (`allow_billable: true`) and
   * immediately resets `pendingBillableConfirm` and `allowBillableProbe` so future probes
   * never fire without renewed user consent.
   */
  public confirmAndBeginToolsValidation():
    | { readonly ok: true; readonly generation: number; readonly request: LlmValidationRequest }
    | { readonly ok: false } {
    if (!this.pendingBillableConfirm) return { ok: false };
    this.pendingBillableConfirm = false;
    this.allowBillableProbe = true;
    const started = this.beginValidation('tools');
    this.allowBillableProbe = false;
    return started;
  }

  private computeUnifiedValidationStatus(): LlmUnifiedValidationStatus {
    if (this.activeValidationCheck !== null) return 'checking';
    if (
      this.staticStatus === 'failed' ||
      this.connectionStatus === 'failed' ||
      this.toolsStatus === 'failed' ||
      this.validationErrorMessage !== null
    ) {
      return 'failed';
    }
    if (this.toolsStatus === 'verified') return 'verified';
    if (this.validationStale) return 'stale';
    if (this.connectionStatus === 'verified') return 'connection_only';
    if (this.staticStatus === 'valid') return 'static_only';
    return 'unverified';
  }

  private getSelectedProvider(): LlmProviderCatalogItem | null {
    return this.selectedProviderId ? (this.providersById.get(this.selectedProviderId) ?? null) : null;
  }

  private findCatalogModel(provider: LlmProviderCatalogItem | null, modelId: string): LlmCatalogModelItem | null {
    if (!provider) return null;
    const trimmed = modelId.trim();
    return provider.models.find((m) => m.model_id === trimmed) ?? null;
  }

  private getResolvedEndpointKind(): LlmEndpointKind {
    if (this.validatedEndpointKind) return this.validatedEndpointKind;
    const provider = this.getSelectedProvider();
    if (!provider || provider.default_base_url === null || this.useCustomBaseUrl) {
      return 'custom';
    }
    return 'official';
  }

  private getEffectiveCapabilities(): {
    readonly capabilities: LlmModelCapabilities;
    readonly source: 'catalog' | 'static_validated' | 'unknown';
  } {
    if (this.validatedCapabilities) {
      return { capabilities: this.validatedCapabilities, source: 'static_validated' };
    }
    const provider = this.getSelectedProvider();
    const kind = this.getResolvedEndpointKind();
    if (provider && kind === 'official') {
      const found = this.findCatalogModel(provider, this.modelId);
      if (found) {
        return { capabilities: found.capabilities, source: 'catalog' };
      }
    }
    return { capabilities: EMPTY_CAPABILITIES, source: 'unknown' };
  }

  private reconcileReasoningEffort(): void {
    if (this.reasoningEffort === null) return;
    const { capabilities } = this.getEffectiveCapabilities();
    if (!capabilities.reasoning_options.includes(this.reasoningEffort)) {
      this.reasoningEffort = null;
    }
  }

  private isModelIdValid(): boolean {
    const trimmed = this.modelId.trim();
    return trimmed.length > 0 && LLM_MODEL_ID_PATTERN.test(trimmed);
  }

  private isBaseUrlValid(): boolean {
    const provider = this.getSelectedProvider();
    if (!provider) return false;
    if (!this.useCustomBaseUrl && provider.default_base_url !== null) {
      return true;
    }
    return extractTargetEndpointOrigin(this.customBaseUrl) !== null;
  }

  private isValidKeyText(text: string): boolean {
    if (text.length < 1 || text.length > 4096) return false;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code < 33 || code > 126) return false;
    }
    return true;
  }

  private isApiKeySyntaxValid(): boolean {
    return this.isValidKeyText(this.apiKey);
  }

  private hasUsableCredential(): boolean {
    if (this.editingSavedKey) return false;
    return this.isApiKeySyntaxValid() || this.savedCredentialSource !== 'none';
  }

  private requiresCustomEndpointConfirmation(): boolean {
    const provider = this.getSelectedProvider();
    if (!provider) return false;
    if (!this.useCustomBaseUrl && provider.default_base_url !== null) return false;
    return this.getResolvedEndpointKind() === 'custom';
  }

  public buildValidationRequest(check: LlmValidationCheck): LlmValidationRequest | null {
    const provider = this.getSelectedProvider();
    if (!provider || !this.isModelIdValid() || !this.isBaseUrlValid()) return null;
    const baseUrl = this.useCustomBaseUrl ? this.customBaseUrl.trim() : null;
    return {
      provider_id: provider.provider_id,
      model_id: this.modelId.trim(),
      base_url: baseUrl,
      allow_custom_endpoint: this.allowCustomEndpoint,
      reasoning_effort: this.reasoningEffort,
      api_key: this.apiKey.length > 0 ? this.apiKey : null,
      check,
      allow_billable: check === 'tools' ? this.allowBillableProbe : false,
    };
  }

  public buildSessionConfig(): LlmSessionConfigInput | null {
    const provider = this.getSelectedProvider();
    if (!provider || !this.isModelIdValid() || !this.isBaseUrlValid() || !this.isApiKeySyntaxValid()) {
      return null;
    }
    if (this.requiresCustomEndpointConfirmation() && !this.allowCustomEndpoint) {
      return null;
    }
    return {
      provider_id: provider.provider_id,
      model_id: this.modelId.trim(),
      base_url: this.useCustomBaseUrl ? this.customBaseUrl.trim() : null,
      allow_custom_endpoint: this.allowCustomEndpoint,
      reasoning_effort: this.reasoningEffort,
      api_key: this.apiKey,
    };
  }

  public canRunValidation(check: LlmValidationCheck): boolean {
    if (this.catalogStatus !== 'ready' || this.confirmPhase === 'submitting' || this.credentialMutationBusy) return false;
    if (this.activeValidationCheck !== null) return false;
    if (!this.getSelectedProvider() || !this.isModelIdValid() || !this.isBaseUrlValid()) return false;
    if (check === 'static') return true;
    if (!this.hasUsableCredential()) return false;
    if (this.requiresCustomEndpointConfirmation() && !this.allowCustomEndpoint) return false;
    if (check === 'tools' && !this.allowBillableProbe) return false;
    return true;
  }

  public canConfirmLaunch(): boolean {
    if (this.catalogStatus !== 'ready' || this.confirmPhase === 'submitting' || this.credentialMutationBusy) return false;
    if (!this.getSelectedProvider() || !this.isModelIdValid() || !this.isBaseUrlValid()) return false;
    if (!this.hasUsableCredential()) return false;
    if (this.requiresCustomEndpointConfirmation() && !this.allowCustomEndpoint) return false;
    return true;
  }

  public beginValidation(check: LlmValidationCheck):
    | { readonly ok: true; readonly generation: number; readonly request: LlmValidationRequest }
    | { readonly ok: false } {
    if (!this.canRunValidation(check)) return { ok: false };
    const request = this.buildValidationRequest(check);
    if (!request) return { ok: false };
    this.validationGeneration += 1;
    this.validationRunCount += 1;
    this.activeValidationCheck = check;
    this.validationStale = false;
    this.validationErrorCode = null;
    this.validationErrorMessage = null;
    if (check === 'static') {
      this.staticStatus = 'checking';
    } else if (check === 'connection') {
      this.connectionStatus = 'checking';
    } else {
      this.toolsStatus = 'checking';
    }
    return { ok: true, generation: this.validationGeneration, request };
  }

  public cancelInFlightValidation(): void {
    this.pendingBillableConfirm = false;
    this.allowBillableProbe = false;
    if (this.activeValidationCheck === null) return;
    this.validationGeneration += 1;
    if (this.staticStatus === 'checking') this.staticStatus = 'not_checked';
    if (this.connectionStatus === 'checking') this.connectionStatus = 'not_checked';
    if (this.toolsStatus === 'checking') this.toolsStatus = 'not_checked';
    this.activeValidationCheck = null;
  }

  public applyValidationSuccess(
    generation: number,
    check: LlmValidationCheck,
    result: LlmValidationResult,
    rttMs: number
  ): boolean {
    if (generation !== this.validationGeneration) {
      this.lateValidationResponsesDiscarded += 1;
      return false;
    }
    this.activeValidationCheck = null;
    this.validationStale = false;
    this.validationErrorCode = null;
    this.validationErrorMessage = null;
    this.validationRttMs = rttMs;
    this.validatedCapabilities = result.capabilities;
    this.validatedEndpointKind = result.endpoint_kind;
    this.staticStatus = 'valid';
    if (result.connection === 'verified') {
      this.connectionStatus = 'verified';
    } else if (check === 'static' && this.connectionStatus === 'checking') {
      this.connectionStatus = 'not_checked';
    }
    if (result.tools === 'verified') {
      this.toolsStatus = 'verified';
    } else if (this.toolsStatus === 'checking') {
      this.toolsStatus = 'not_checked';
    }
    this.reasoningCheck = result.reasoning_check;
    this.reconcileReasoningEffort();
    return true;
  }

  public applyValidationFailure(
    generation: number,
    check: LlmValidationCheck,
    code: string | null,
    message: string
  ): boolean {
    if (generation !== this.validationGeneration) {
      this.lateValidationResponsesDiscarded += 1;
      return false;
    }
    this.activeValidationCheck = null;
    this.validationStale = false;
    this.validationErrorCode = code;
    this.validationErrorMessage = message;
    if (check === 'static') {
      this.staticStatus = 'failed';
    } else if (check === 'connection') {
      this.connectionStatus = 'failed';
    } else {
      this.toolsStatus = 'failed';
    }
    return true;
  }

  public beginConfirm():
    | { readonly ok: true; readonly generation: number; readonly config: LlmSessionConfigInput }
    | { readonly ok: false } {
    if (!this.canConfirmLaunch()) return { ok: false };
    const config = this.buildSessionConfig();
    if (!config) return { ok: false };
    this.cancelInFlightValidation();
    this.confirmGeneration += 1;
    this.confirmPhase = 'submitting';
    this.confirmErrorMessage = null;
    return { ok: true, generation: this.confirmGeneration, config };
  }

  public cancelInFlightConfirm(): void {
    this.confirmGeneration += 1;
    if (this.confirmPhase === 'submitting') {
      this.confirmPhase = 'idle';
      this.confirmErrorMessage = null;
    }
  }

  public completeConfirmVerified(generation: number): boolean {
    if (generation !== this.confirmGeneration) {
      this.lateConfirmResponsesDiscarded += 1;
      return false;
    }
    this.confirmPhase = 'verified';
    this.confirmErrorMessage = null;
    return true;
  }

  public completeConfirmMismatch(generation: number, message: string): boolean {
    if (generation !== this.confirmGeneration) {
      this.lateConfirmResponsesDiscarded += 1;
      return false;
    }
    this.mismatchedSessionsClosed += 1;
    this.confirmPhase = 'mismatch';
    this.confirmErrorMessage = message;
    return true;
  }

  public completeConfirmFailure(
    generation: number,
    phase: 'error' | 'unknown',
    message: string
  ): boolean {
    if (generation !== this.confirmGeneration) {
      this.lateConfirmResponsesDiscarded += 1;
      return false;
    }
    this.confirmPhase = phase;
    this.confirmErrorMessage = message;
    return true;
  }

  public getProviders(): readonly LlmProviderCatalogItem[] {
    return this.providers;
  }

  public getSnapshot(params: {
    readonly active: boolean;
    readonly interactive: boolean;
    readonly scanMode: EvolutionScanMode;
    readonly scanProgress: number;
    readonly resonanceActive: boolean;
    readonly reducedMotion: boolean;
  }): LlmStudioSnapshot {
    const provider = this.getSelectedProvider();
    const isCustomProvider = provider ? provider.default_base_url === null : false;
    const isCatalogModel = Boolean(this.findCatalogModel(provider, this.modelId));
    const resolvedEndpointKind = this.getResolvedEndpointKind();
    const { capabilities, source: capabilitiesSource } = this.getEffectiveCapabilities();
    const effectiveEndpointPreview = this.useCustomBaseUrl
      ? extractTargetEndpointOrigin(this.customBaseUrl) ?? (this.customBaseUrl.trim() || null)
      : (provider?.default_base_url ?? null);

    const activeScope = this.getActiveCredentialScope();
    const hasEffectiveKey = !this.editingSavedKey && (this.apiKey.length > 0 || this.savedCredentialSource !== 'none');

    return {
      active: params.active,
      interactive: params.interactive,
      scanMode: params.scanMode,
      scanProgress: Math.round(params.scanProgress * 1000) / 1000,
      catalogStatus: this.catalogStatus,
      catalogErrorMessage: this.catalogErrorMessage,
      providers: this.providers,
      selectedProviderId: this.selectedProviderId,
      selectedProvider: provider,
      modelId: this.modelId,
      isCatalogModel,
      isCustomProvider,
      useCustomBaseUrl: this.useCustomBaseUrl,
      customBaseUrl: this.customBaseUrl,
      effectiveEndpointPreview,
      resolvedEndpointKind,
      requiresCustomEndpointConfirmation: this.requiresCustomEndpointConfirmation(),
      allowCustomEndpoint: this.allowCustomEndpoint,
      hasApiKey: hasEffectiveKey,
      apiKeyLength: this.apiKey.length,
      apiKeyClearSeq: this.apiKeyClearSeq,
      securityNotice: this.securityNotice,
      credentialScopeKey: activeScope?.scopeKey ?? null,
      storageCapabilities: this.storageCapabilities,
      credentialSource: this.savedCredentialSource,
      credentialLookupBusy: this.credentialLookupBusy,
      credentialMutationBusy: this.credentialMutationBusy,
      rememberKeyChecked: this.rememberKeyChecked,
      editingSavedKey: this.editingSavedKey,
      hasDraftApiKey: this.isValidKeyText(this.draftApiKey),
      storageNotice: this.storageNotice,
      storedTempKeyCount: this.storedTempKeyCount,
      storedPersistentKeyCount: this.storedPersistentKeyCount,
      pendingDataConfirmAction: this.pendingDataConfirmAction,
      capabilities,
      capabilitiesSource,
      reasoningEffort: this.reasoningEffort,
      allowBillableProbe: this.allowBillableProbe,
      pendingBillableConfirm: this.pendingBillableConfirm,
      activeValidationCheck: this.activeValidationCheck,
      staticStatus: this.staticStatus,
      connectionStatus: this.connectionStatus,
      toolsStatus: this.toolsStatus,
      unifiedValidationStatus: this.computeUnifiedValidationStatus(),
      reasoningCheck: this.reasoningCheck,
      validationStale: this.validationStale,
      validationErrorCode: this.validationErrorCode,
      validationErrorMessage: this.validationErrorMessage,
      validationRttMs: this.validationRttMs,
      confirmPhase: this.confirmPhase,
      confirmErrorMessage: this.confirmErrorMessage,
      modelIdValid: this.isModelIdValid(),
      baseUrlValid: this.isBaseUrlValid(),
      canRunStaticCheck: params.interactive && this.canRunValidation('static'),
      canRunConnectionCheck: params.interactive && this.canRunValidation('connection'),
      canRunToolsCheck: params.interactive && this.canRunValidation('tools'),
      canRunUnifiedValidation: params.interactive && this.canRequestUnifiedValidation(),
      canConfirm: params.interactive && this.canConfirmLaunch(),
      canBack: params.interactive,
      selectionSeq: this.selectionSeq,
      resonanceSeq: this.resonanceSeq,
      resonanceActive: params.resonanceActive,
      reducedMotion: params.reducedMotion,
    };
  }
}
