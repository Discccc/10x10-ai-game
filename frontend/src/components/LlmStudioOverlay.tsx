import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { EVOLUTION_LAB_CONFIG } from '../engine/evolutionLab';
import type { LlmValidationCheck } from '../engine/gameApiClient';
import {
  formatProtocolBadge,
  formatProviderStudioLabel,
  formatReasoningChipLabel,
  LLM_MODEL_ID_COUNTER_THRESHOLD,
  LLM_MODEL_ID_MAX_LENGTH,
  type LlmPersonalDataConfirmAction,
  type LlmStudioSnapshot,
  type LlmUnifiedValidationStatus,
} from '../engine/llmStudio';

interface LlmStudioOverlayProps {
  readonly snapshot: LlmStudioSnapshot;
  readonly onSelectProvider: (providerId: string) => void;
  readonly onSelectCatalogModel: (modelId: string) => void;
  readonly onSetModelId: (value: string) => void;
  readonly onSetUseCustomBaseUrl: (enabled: boolean) => void;
  readonly onSetCustomBaseUrl: (value: string) => void;
  readonly onSetAllowCustomEndpoint: (allowed: boolean) => void;
  readonly onSetApiKey: (value: string) => void;
  readonly onCommitApiKeyBlur: () => void;
  readonly onSetRememberKey: (checked: boolean) => void;
  readonly onStartEditSavedKey: () => void;
  readonly onSetDraftApiKey: (value: string) => void;
  readonly onCancelEditSavedKey: () => void;
  readonly onSaveEditedKey: () => void;
  readonly onClearCurrentKey: () => void;
  readonly onRequestDataConfirm: (action: LlmPersonalDataConfirmAction) => void;
  readonly onCancelDataConfirm: () => void;
  readonly onConfirmDataAction: () => void;
  readonly onSetReasoningEffort: (effort: string | null) => void;
  readonly onValidate: (check: LlmValidationCheck) => void;
  readonly onRequestUnifiedValidate: () => void;
  readonly onRequestToolsValidate: () => void;
  readonly onConfirmBillableValidate: () => void;
  readonly onCancelBillableValidate: () => void;
  readonly onConfirm: () => void;
  readonly onBack: () => void;
  readonly onRetryCatalog: () => void;
}

/**
 * Minimal architectural monochrome vector emblems per provider family.
 * Cleanly falls back to a universal matrix node glyph for future unknown backend providers.
 */
function ProviderGeometricMark({ providerId }: { readonly providerId: string }) {
  switch (providerId) {
    case 'deepseek':
      return (
        <svg className="llm-provider-mark" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path
            d="M2.5 9C4.8 4.8 8.2 3.2 15.5 3.5C13.8 7.8 11.4 12.2 6.8 14.5C4.6 13.4 3.2 11.4 2.5 9Z"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          <circle cx="10.2" cy="7.6" r="1.4" fill="currentColor" />
        </svg>
      );
    case 'openai':
      return (
        <svg className="llm-provider-mark" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <polygon
            points="9,2.2 14.8,5.6 14.8,12.4 9,15.8 3.2,12.4 3.2,5.6"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          <polygon
            points="9,5.4 12,7.1 12,10.9 9,12.6 6,10.9 6,7.1"
            stroke="currentColor"
            strokeWidth="1"
            strokeOpacity="0.6"
          />
        </svg>
      );
    case 'anthropic':
      return (
        <svg className="llm-provider-mark" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path d="M3.2 14.5L7.6 3.5H10.2L14.8 14.5" stroke="currentColor" strokeWidth="1.25" />
          <path d="M5.5 10.6H12.4" stroke="currentColor" strokeWidth="1.1" />
        </svg>
      );
    case 'google':
      return (
        <svg className="llm-provider-mark" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path
            d="M9 2.2C9.6 6.2 11.8 8.4 15.8 9C11.8 9.6 9.6 11.8 9 15.8C8.4 11.8 6.2 9.6 2.2 9C6.2 8.4 8.4 6.2 9 2.2Z"
            stroke="currentColor"
            strokeWidth="1.2"
          />
        </svg>
      );
    case 'qwen':
      return (
        <svg className="llm-provider-mark" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <rect x="3.2" y="3.2" width="11.6" height="11.6" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
          <path d="M9.5 9.5L15 15" stroke="currentColor" strokeWidth="1.3" />
          <rect x="6.5" y="6.5" width="5" height="5" stroke="currentColor" strokeWidth="1" strokeOpacity="0.55" />
        </svg>
      );
    case 'kimi':
      return (
        <svg className="llm-provider-mark" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path d="M12.6 3.4A6.2 6.2 0 1 0 14.4 13A5 5 0 1 1 12.6 3.4Z" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="13.5" cy="5.5" r="1.1" fill="currentColor" />
        </svg>
      );
    case 'glm':
      return (
        <svg className="llm-provider-mark" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path d="M3.2 4.5H14.8L3.2 13.5H14.8" stroke="currentColor" strokeWidth="1.25" />
          <circle cx="9" cy="9" r="1.4" fill="currentColor" />
        </svg>
      );
    case 'doubao':
      return (
        <svg className="llm-provider-mark" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.2" />
          <path d="M5.6 9C6.8 6.8 11.2 6.8 12.4 9C11.2 11.2 6.8 11.2 5.6 9Z" stroke="currentColor" strokeWidth="1.1" />
        </svg>
      );
    case 'custom':
      return (
        <svg className="llm-provider-mark" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path d="M3 6.2H15M3 11.8H15" stroke="currentColor" strokeWidth="1.15" />
          <circle cx="6.5" cy="6.2" r="1.8" fill="#0b0c10" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="11.5" cy="11.8" r="1.8" fill="#0b0c10" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      );
    default:
      return (
        <svg className="llm-provider-mark" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <rect x="3.5" y="3.5" width="4.5" height="4.5" stroke="currentColor" strokeWidth="1.15" />
          <rect x="10" y="3.5" width="4.5" height="4.5" stroke="currentColor" strokeWidth="1.15" />
          <rect x="3.5" y="10" width="4.5" height="4.5" stroke="currentColor" strokeWidth="1.15" />
          <rect
            x="10"
            y="10"
            width="4.5"
            height="4.5"
            fill="currentColor"
            fillOpacity="0.45"
            stroke="currentColor"
            strokeWidth="1.15"
          />
        </svg>
      );
  }
}

function diagnosticStageText(status: 'not_checked' | 'checking' | 'valid' | 'verified' | 'failed'): string {
  switch (status) {
    case 'checking':
      return '检测中';
    case 'valid':
      return '有效';
    case 'verified':
      return '已通过';
    case 'failed':
      return '未通过';
    default:
      return '未测';
  }
}

function unifiedStatusCopy(
  status: LlmUnifiedValidationStatus,
  activeCheck: LlmValidationCheck | null,
  reasoningAccepted: boolean
): string {
  switch (status) {
    case 'checking':
      if (activeCheck === 'static') return '正在校验配置…';
      if (activeCheck === 'connection') return '正在测试连接…';
      return '正在验证模型能力…';
    case 'verified':
      return reasoningAccepted ? '验证通过 · 模型可用于游戏（推理档位已支持）' : '验证通过 · 模型可用于游戏';
    case 'connection_only':
      return '连接正常 · 尚未验证游戏能力';
    case 'static_only':
      return '配置有效 · 尚未在线验证';
    case 'stale':
      return '配置已修改 · 需要重新验证';
    case 'failed':
      return '验证未通过';
    default:
      return '尚未验证';
  }
}

function footerShortStatus(status: LlmUnifiedValidationStatus): string {
  switch (status) {
    case 'checking':
      return '正在验证';
    case 'verified':
      return '已验证';
    case 'connection_only':
      return '已连接';
    case 'stale':
      return '需重验';
    case 'failed':
      return '未通过';
    default:
      return '尚未验证';
  }
}

/**
 * Phase II MM-P2-FE-01.1 / 01.2 — Simplified Player-First LLM STUDIO with Personal Config Memory.
 *
 * Strictly preserves MM-P2-FE-01.1's approved monochrome visual system while integrating:
 * - Auto-remembered non-secret ordinary preferences (validated against backend catalog on restore).
 * - Dual-bound (`provider_id + normalized_endpoint`) temporary run memory & desktop secure persistence slot.
 * - Honest capability degradation when OS-level encrypted storage is unavailable.
 * - Low-emphasis personal data management inside ADVANCED.
 */
export function LlmStudioOverlay({
  snapshot,
  onSelectProvider,
  onSelectCatalogModel,
  onSetModelId,
  onSetUseCustomBaseUrl,
  onSetCustomBaseUrl,
  onSetAllowCustomEndpoint,
  onSetApiKey,
  onCommitApiKeyBlur,
  onSetRememberKey,
  onStartEditSavedKey,
  onSetDraftApiKey,
  onCancelEditSavedKey,
  onSaveEditedKey,
  onClearCurrentKey,
  onRequestDataConfirm,
  onCancelDataConfirm,
  onConfirmDataAction,
  onSetReasoningEffort,
  onValidate,
  onRequestUnifiedValidate,
  onRequestToolsValidate,
  onConfirmBillableValidate,
  onCancelBillableValidate,
  onConfirm,
  onBack,
  onRetryCatalog,
}: LlmStudioOverlayProps) {
  // Local controlled values strictly for masked input UI; wiped whenever engine increments apiKeyClearSeq.
  const [localApiKey, setLocalApiKey] = useState('');
  const [localDraftKey, setLocalDraftKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [showSecurityDetails, setShowSecurityDetails] = useState(false);
  const [customModelMode, setCustomModelMode] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const modelInputRef = useRef<HTMLInputElement | null>(null);
  const draftKeyInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setLocalApiKey('');
    setLocalDraftKey('');
    setShowApiKey(false);
  }, [snapshot.apiKeyClearSeq, snapshot.selectedProviderId, snapshot.credentialScopeKey]);

  useEffect(() => {
    if (snapshot.editingSavedKey) {
      setLocalDraftKey('');
      setShowApiKey(false);
      window.requestAnimationFrame(() => {
        draftKeyInputRef.current?.focus();
      });
    } else {
      setLocalDraftKey('');
    }
  }, [snapshot.editingSavedKey]);

  useEffect(() => {
    if (!snapshot.active) {
      setShowApiKey(false);
      setShowSecurityDetails(false);
      setLocalDraftKey('');
      setLocalApiKey('');
      return;
    }
    const provider = snapshot.selectedProvider;
    const isManualOrCustom =
      !provider ||
      provider.models.length === 0 ||
      (snapshot.modelId.trim().length > 0 && !snapshot.isCatalogModel);
    setCustomModelMode(isManualOrCustom);
    setAdvancedOpen(!snapshot.isCustomProvider && snapshot.useCustomBaseUrl);
    setShowSecurityDetails(false);
  }, [snapshot.active, snapshot.selectedProviderId]);

  useEffect(() => {
    if (snapshot.credentialSource === 'persistent_encrypted' && !snapshot.editingSavedKey) {
      setLocalApiKey('');
      setShowApiKey(false);
    }
  }, [snapshot.credentialSource, snapshot.editingSavedKey]);

  // Escape closes active confirmation modal cleanly without leaving LLM Studio.
  useEffect(() => {
    if (!snapshot.pendingBillableConfirm && !snapshot.pendingDataConfirmAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (snapshot.pendingBillableConfirm) {
          onCancelBillableValidate();
        } else if (snapshot.pendingDataConfirmAction) {
          onCancelDataConfirm();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    snapshot.pendingBillableConfirm,
    snapshot.pendingDataConfirmAction,
    onCancelBillableValidate,
    onCancelDataConfirm,
  ]);

  if (!snapshot.active) {
    return null;
  }

  const isScanning = snapshot.scanMode !== 'none';
  const scanP = Math.max(0, Math.min(1, snapshot.scanProgress));
  const interactive = snapshot.interactive;
  const submitting = snapshot.confirmPhase === 'submitting';
  const validating = snapshot.activeValidationCheck !== null;
  const dialogOpen = snapshot.pendingBillableConfirm || snapshot.pendingDataConfirmAction !== null;
  const controlsDisabled = !interactive || submitting || dialogOpen;

  let surfaceClipStyle: CSSProperties | undefined;
  let beamLeftPct = -10;
  let beamOpacity = 0;

  if (snapshot.scanMode === 'enter') {
    const revealRightInset = Math.max(0, (1 - scanP) * 100);
    surfaceClipStyle = {
      clipPath: `inset(0 ${revealRightInset.toFixed(2)}% 0 0)`,
    };
    beamLeftPct = scanP * 100;
    beamOpacity = Math.sin(scanP * Math.PI) * EVOLUTION_LAB_CONFIG.opticalScanIntensity;
  } else if (snapshot.scanMode === 'exit') {
    const concealRightInset = Math.min(100, scanP * 100);
    surfaceClipStyle = {
      clipPath: `inset(0 ${concealRightInset.toFixed(2)}% 0 0)`,
    };
    beamLeftPct = (1 - scanP) * 100;
    beamOpacity = Math.sin(scanP * Math.PI) * EVOLUTION_LAB_CONFIG.opticalScanIntensity;
  } else if (snapshot.scanMode === 'handoff') {
    const exitP = Math.min(1, scanP / 0.72);
    const topInset = exitP * 100;
    surfaceClipStyle = {
      clipPath: `inset(0 0 ${topInset.toFixed(2)}% 0)`,
      opacity: Math.max(0, 1 - exitP * 1.1),
    };
    beamLeftPct = exitP * 100;
    beamOpacity = Math.sin(exitP * Math.PI) * EVOLUTION_LAB_CONFIG.opticalHandoffIntensity;
  }

  const provider = snapshot.selectedProvider;
  const providerDisplay = provider ? formatProviderStudioLabel(provider) : '—';
  const reasoningOptions = snapshot.capabilities.reasoning_options;
  const hasCatalogModels = Boolean(provider && provider.models.length > 0);
  const showModelInput = !hasCatalogModels || customModelMode;
  const showCharCount = snapshot.modelId.length >= LLM_MODEL_ID_COUNTER_THRESHOLD;
  const storageCaps = snapshot.storageCapabilities;
  const secureAvailable = storageCaps.securePersistenceAvailable;
  const isMockStorage = storageCaps.isSimulatedTestAdapter;

  const isSavedKeyMaskedView =
    !snapshot.editingSavedKey && snapshot.credentialSource !== 'none' && localApiKey.length === 0;

  const savedBadgeText =
    snapshot.credentialSource === 'persistent_encrypted'
      ? isMockStorage
        ? '已加密保存（测试模拟）'
        : '已加密保存'
      : snapshot.credentialSource === 'session_temp'
        ? '本次运行已暂存'
        : null;

  const rememberHintCopy = !secureAvailable
    ? storageCaps.runtimeKind === 'browser_dev'
      ? '密钥仅在本次运行期间记忆（浏览器预览暂未启用本机加密存储）。'
      : (storageCaps.unavailableReasonZh ?? '密钥仅在本次运行期间记忆（本机安全存储不可用）。')
    : snapshot.rememberKeyChecked
      ? isMockStorage
        ? '密钥将保存至离线模拟加密存储（仅测试演示，非真实 Windows 加密）。'
        : '密钥将加密保存在本机，下次使用无需重新输入。'
      : '密钥仅在本次软件运行期间记忆。';

  const confirmLabel = submitting
    ? 'INITIALIZING… · 正在开始'
    : snapshot.confirmPhase === 'unknown'
      ? 'RETRY · 重试开始'
      : 'INITIALIZE GAME · 开始游戏';

  const validateLabel = validating ? 'VALIDATING… · 正在验证' : 'VALIDATE MODEL · 验证模型';

  const statusText = unifiedStatusCopy(
    snapshot.unifiedValidationStatus,
    snapshot.activeValidationCheck,
    snapshot.reasoningCheck === 'accepted'
  );

  const canRunAdvancedTools =
    interactive &&
    !submitting &&
    !validating &&
    !dialogOpen &&
    snapshot.canRunUnifiedValidation;

  const showUnverifiedLaunchNote =
    snapshot.canConfirm &&
    !submitting &&
    !validating &&
    snapshot.unifiedValidationStatus !== 'verified' &&
    !snapshot.confirmErrorMessage &&
    !snapshot.validationErrorMessage;

  const canClearCurrentKey =
    !controlsDisabled &&
    !snapshot.credentialMutationBusy &&
    (snapshot.hasApiKey || snapshot.credentialSource !== 'none' || localApiKey.length > 0 ||
      (snapshot.credentialScopeKey !== null && snapshot.storageNotice?.tone === 'error'));

  const canClearAllKeys =
    !controlsDisabled &&
    !snapshot.credentialMutationBusy &&
    (snapshot.storedTempKeyCount > 0 ||
      snapshot.storedPersistentKeyCount > 0 ||
      snapshot.storageNotice?.tone === 'error' ||
      snapshot.hasApiKey ||
      localApiKey.length > 0);

  const activeBanner =
    snapshot.storageNotice ??
    (snapshot.securityNotice ? { tone: 'caution' as const, message: snapshot.securityNotice } : null);

  const handleEnableCustomModel = () => {
    if (controlsDisabled) return;
    if (!customModelMode) {
      setCustomModelMode(true);
      if (snapshot.isCatalogModel) {
        onSetModelId('');
      }
      window.requestAnimationFrame(() => {
        modelInputRef.current?.focus();
      });
    } else {
      modelInputRef.current?.focus();
    }
  };

  return (
    <section
      className={`llm-studio${interactive ? ' is-interactive' : ''}${isScanning ? ' is-scanning' : ''}${snapshot.reducedMotion ? ' is-reduced-motion' : ''}`}
      aria-label="LLM STUDIO 模型配置空间"
      data-llm-studio="true"
      data-scan-mode={snapshot.scanMode}
      data-catalog-status={snapshot.catalogStatus}
      data-selected-provider={snapshot.selectedProviderId ?? ''}
      data-endpoint-kind={snapshot.resolvedEndpointKind}
      data-credential-source={snapshot.credentialSource}
      data-storage-mode={storageCaps.persistenceMode}
      data-confirm-phase={snapshot.confirmPhase}
      data-static-status={snapshot.staticStatus}
      data-connection-status={snapshot.connectionStatus}
      data-tools-status={snapshot.toolsStatus}
      data-unified-status={snapshot.unifiedValidationStatus}
    >
      <div className="llm-studio__surface" style={surfaceClipStyle}>
        {/* Upper Workspace: Left Calm Architectural Console, Right Unobstructed 3D Sculpture */}
        <div className="llm-studio__upper">
          <div className="llm-studio__workspace">
            <header className="llm-studio__header">
              <div className="llm-studio__header-copy">
                <p className="llm-studio__eyebrow">LLM STUDIO</p>
                <h2 className="llm-studio__subtitle">Configure your AI.</h2>
              </div>
              {snapshot.catalogStatus === 'ready' ? (
                <span className="llm-studio__provider-count" data-llm-catalog-count={snapshot.providers.length}>
                  {String(snapshot.providers.length).padStart(2, '0')} PROVIDERS
                </span>
              ) : null}
            </header>

            {snapshot.catalogStatus === 'loading' ? (
              <div className="evolution-lab__state-box" role="status" aria-live="polite" data-llm-catalog-notice="loading">
                <span className="evolution-lab__state-dot" aria-hidden="true" />
                <span>正在加载模型厂商列表…</span>
              </div>
            ) : snapshot.catalogStatus === 'error' || snapshot.catalogStatus === 'contract_error' ? (
              <div className="evolution-lab__state-box is-error" role="status" aria-live="polite" data-llm-catalog-notice={snapshot.catalogStatus}>
                <p className="evolution-lab__state-msg">
                  {snapshot.catalogErrorMessage ?? '无法加载模型列表，请确认本地游戏服务正在运行。'}
                </p>
                <button
                  type="button"
                  className="evolution-lab__retry-btn"
                  disabled={!interactive}
                  onClick={onRetryCatalog}
                  data-llm-action="retry-catalog"
                >
                  RETRY · 重试
                </button>
              </div>
            ) : (
              <div className="llm-studio__console">
                {/* Pane A: Calm Borderless Provider Rail */}
                <div className="llm-studio__providers" aria-label="模型厂商选择">
                  <div className="llm-section-label">
                    <span>PROVIDER · 厂商</span>
                  </div>
                  <div className="llm-provider-list" role="radiogroup" aria-label="支持的 AI 厂商">
                    {snapshot.providers.map((item) => {
                      const isSelected = snapshot.selectedProviderId === item.provider_id;
                      const label = formatProviderStudioLabel(item);
                      return (
                        <button
                          key={item.provider_id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          disabled={controlsDisabled}
                          tabIndex={interactive && !submitting && !dialogOpen ? 0 : -1}
                          className={`llm-provider-item${isSelected ? ' is-selected' : ''}`}
                          data-llm-provider={item.provider_id}
                          data-llm-provider-selected={isSelected ? 'true' : 'false'}
                          onClick={() => onSelectProvider(item.provider_id)}
                        >
                          <span className="llm-provider-item__emblem">
                            <ProviderGeometricMark providerId={item.provider_id} />
                          </span>
                          <span className="llm-provider-item__name" title={label}>
                            {label}
                          </span>
                          <span className="llm-provider-item__indicator" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Pane B: Streamlined Player Configuration + Pinned Action Dock */}
                {provider ? (
                  <div className="llm-studio__inspector" data-llm-inspector={provider.provider_id}>
                    <div className="llm-studio__fields">
                      {/* 01 · Model */}
                      <div className="llm-field">
                        <div className="llm-section-label">
                          <label htmlFor="llm-model-id-input">MODEL · 模型</label>
                          {showCharCount ? (
                            <span className="llm-char-count" aria-live="polite" data-llm-char-count="true">
                              {snapshot.modelId.length}/{LLM_MODEL_ID_MAX_LENGTH}
                            </span>
                          ) : null}
                        </div>

                        {hasCatalogModels ? (
                          <div className="llm-chip-row" role="group" aria-label="推荐模型选择">
                            {provider.models.map((m) => {
                              const activeChip = !customModelMode && snapshot.modelId.trim() === m.model_id;
                              return (
                                <button
                                  key={m.model_id}
                                  type="button"
                                  disabled={controlsDisabled}
                                  tabIndex={interactive && !submitting && !dialogOpen ? 0 : -1}
                                  className={`llm-chip${activeChip ? ' is-active' : ''}`}
                                  data-llm-catalog-model={m.model_id}
                                  aria-pressed={activeChip}
                                  onClick={() => {
                                    setCustomModelMode(false);
                                    onSelectCatalogModel(m.model_id);
                                  }}
                                >
                                  {m.model_id}
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              disabled={controlsDisabled}
                              tabIndex={interactive && !submitting && !dialogOpen ? 0 : -1}
                              className={`llm-chip llm-chip--custom${customModelMode ? ' is-active' : ''}`}
                              data-llm-custom-model-toggle="true"
                              aria-pressed={customModelMode}
                              onClick={handleEnableCustomModel}
                            >
                              自定义模型
                            </button>
                          </div>
                        ) : null}

                        {showModelInput ? (
                          <div className="llm-input-row">
                            <input
                              ref={modelInputRef}
                              id="llm-model-id-input"
                              type="text"
                              className={`llm-input${snapshot.modelId.length > 0 && !snapshot.modelIdValid ? ' is-invalid' : ''}`}
                              value={snapshot.modelId}
                              maxLength={LLM_MODEL_ID_MAX_LENGTH}
                              disabled={controlsDisabled}
                              tabIndex={interactive && !submitting && !dialogOpen ? 0 : -1}
                              autoComplete="off"
                              spellCheck={false}
                              placeholder={
                                hasCatalogModels
                                  ? '输入自定义 Model ID'
                                  : '输入目标接口支持的 Model ID'
                              }
                              data-llm-input="model-id"
                              onChange={(e) => onSetModelId(e.target.value)}
                            />
                          </div>
                        ) : null}

                        {snapshot.modelId.length > 0 && !snapshot.modelIdValid ? (
                          <p className="llm-field-hint llm-field-hint--err" role="alert">
                            模型名称需以字母或数字开头，仅允许字母、数字及 ._:/-，最长 192 字符。
                          </p>
                        ) : null}
                      </div>

                      {/* 02 · API Key with Dual-Bound Session & Encrypted Persistence Support */}
                      <div className="llm-field">
                        <div className="llm-section-label">
                          <label htmlFor="llm-api-key-input">API KEY · 密钥</label>
                          {savedBadgeText && !snapshot.editingSavedKey ? (
                            <span
                              className={`llm-key-badge${snapshot.credentialSource === 'persistent_encrypted' ? ' is-encrypted' : ''}`}
                              data-llm-saved-badge={snapshot.credentialSource}
                            >
                              {savedBadgeText}
                            </span>
                          ) : null}
                        </div>

                        {isSavedKeyMaskedView ? (
                          <div className="llm-saved-key-row" data-llm-saved-key-row="true">
                            <div className="llm-saved-key-mask" aria-label="已保存密钥（掩码隐藏）">
                              ••••••••••••••••••••••••
                            </div>
                            <button
                              type="button"
                              className="llm-key-toggle"
                              disabled={controlsDisabled || snapshot.credentialMutationBusy}
                              tabIndex={interactive && !submitting && !dialogOpen ? 0 : -1}
                              data-llm-action="edit-saved-key"
                              onClick={onStartEditSavedKey}
                            >
                              修改密钥
                            </button>
                            <button
                              type="button"
                              className="llm-key-toggle llm-key-toggle--subtle"
                              disabled={controlsDisabled || snapshot.credentialMutationBusy}
                              tabIndex={interactive && !submitting && !dialogOpen ? 0 : -1}
                              data-llm-action="clear-saved-key"
                              onClick={onClearCurrentKey}
                            >
                              清除
                            </button>
                          </div>
                        ) : snapshot.editingSavedKey ? (
                          <div className="llm-edit-key-block" data-llm-editing-key="true">
                            <div className="llm-key-row">
                              <input
                                ref={draftKeyInputRef}
                                id="llm-api-key-input"
                                type={showApiKey ? 'text' : 'password'}
                                className="llm-input llm-input--key"
                                value={localDraftKey}
                                maxLength={4096}
                                disabled={controlsDisabled || snapshot.credentialMutationBusy}
                                tabIndex={interactive && !submitting && !dialogOpen ? 0 : -1}
                                autoComplete="off"
                                spellCheck={false}
                                data-lpignore="true"
                                data-1p-ignore="true"
                                placeholder="输入新 API Key（点击保存后替换原密钥）"
                                data-llm-input="draft-api-key"
                                onChange={(e) => {
                                  const next = e.target.value;
                                  setLocalDraftKey(next);
                                  onSetDraftApiKey(next);
                                }}
                              />
                              <button
                                type="button"
                                className="llm-key-toggle"
                                disabled={controlsDisabled || localDraftKey.length === 0}
                                tabIndex={interactive && !submitting && !dialogOpen ? 0 : -1}
                                aria-pressed={showApiKey}
                                data-llm-action="toggle-api-key"
                                onClick={() => setShowApiKey((prev) => !prev)}
                              >
                                {showApiKey ? '隐藏' : '显示'}
                              </button>
                            </div>
                            <div className="llm-edit-key-actions">
                              <button
                                type="button"
                                className="llm-diag-btn llm-diag-btn--accent"
                                disabled={controlsDisabled || snapshot.credentialMutationBusy || !snapshot.hasDraftApiKey}
                                data-llm-action="save-edited-key"
                                onClick={onSaveEditedKey}
                              >
                                {snapshot.credentialMutationBusy ? '保存中…' : '保存新密钥'}
                              </button>
                              <button
                                type="button"
                                className="llm-diag-btn"
                                disabled={controlsDisabled || snapshot.credentialMutationBusy}
                                data-llm-action="cancel-edit-key"
                                onClick={onCancelEditSavedKey}
                              >
                                取消
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="llm-key-row">
                            <input
                              id="llm-api-key-input"
                              type={showApiKey ? 'text' : 'password'}
                              className="llm-input llm-input--key"
                              value={localApiKey}
                              maxLength={4096}
                              disabled={controlsDisabled}
                              tabIndex={interactive && !submitting && !dialogOpen ? 0 : -1}
                              autoComplete="off"
                              spellCheck={false}
                              data-lpignore="true"
                              data-1p-ignore="true"
                              placeholder="输入 API Key"
                              data-llm-input="api-key"
                              onChange={(e) => {
                                const next = e.target.value;
                                setLocalApiKey(next);
                                onSetApiKey(next);
                              }}
                              onBlur={onCommitApiKeyBlur}
                            />
                            <button
                              type="button"
                              className="llm-key-toggle"
                              disabled={controlsDisabled || localApiKey.length === 0}
                              tabIndex={interactive && !submitting && !dialogOpen ? 0 : -1}
                              aria-pressed={showApiKey}
                              data-llm-action="toggle-api-key"
                              onClick={() => setShowApiKey((prev) => !prev)}
                            >
                              {showApiKey ? '隐藏' : '显示'}
                            </button>
                          </div>
                        )}

                        <div className="llm-remember-row">
                          <label
                            className={`llm-remember-toggle${!secureAvailable ? ' is-unavailable' : ''}`}
                            data-llm-remember-toggle={secureAvailable ? 'available' : 'unavailable'}
                          >
                            <input
                              type="checkbox"
                              checked={snapshot.rememberKeyChecked}
                              disabled={controlsDisabled || !secureAvailable || snapshot.credentialMutationBusy}
                              tabIndex={interactive && secureAvailable && !submitting && !dialogOpen ? 0 : -1}
                              data-llm-remember-key-checkbox="true"
                              onChange={(e) => onSetRememberKey(e.target.checked)}
                            />
                            <span>在此设备上记住密钥</span>
                          </label>
                          <button
                            type="button"
                            className="llm-info-trigger"
                            aria-expanded={showSecurityDetails}
                            disabled={controlsDisabled}
                            tabIndex={interactive && !submitting && !dialogOpen ? 0 : -1}
                            data-llm-security-info-toggle="true"
                            onClick={() => setShowSecurityDetails((prev) => !prev)}
                          >
                            ? 说明
                          </button>
                        </div>

                        <p className="llm-field-hint" data-llm-remember-hint="true">
                          {rememberHintCopy}
                        </p>

                        {showSecurityDetails ? (
                          <p className="llm-security-detail" data-llm-security-detail="true">
                            厂商与接口地址独立绑定密钥，绝不跨厂商或跨网关共享；密钥不写入浏览器本地存储、日志、地址栏或 X-RAY。本机清除仅删除本地记录，不会在模型厂商平台撤销密钥。
                          </p>
                        ) : null}

                        {activeBanner ? (
                          <p
                            className={`llm-notice-banner is-${activeBanner.tone}`}
                            role="status"
                            aria-live="polite"
                            data-llm-storage-notice={activeBanner.tone}
                            data-llm-security-notice={snapshot.securityNotice ? 'true' : undefined}
                          >
                            {activeBanner.message}
                          </p>
                        ) : null}
                      </div>

                      {/* 03 (Conditional Required) · Custom API Endpoint */}
                      {snapshot.isCustomProvider ? (
                        <div className="llm-field" data-llm-custom-endpoint-required="true">
                          <div className="llm-section-label">
                            <label htmlFor="llm-base-url-input">ENDPOINT · 自定义接口地址</label>
                            <span className="llm-subtle-tag">必填</span>
                          </div>

                          <input
                            id="llm-base-url-input"
                            type="url"
                            className={`llm-input${snapshot.customBaseUrl.length > 0 && !snapshot.baseUrlValid ? ' is-invalid' : ''}`}
                            value={snapshot.customBaseUrl}
                            maxLength={512}
                            disabled={controlsDisabled}
                            tabIndex={interactive && !submitting && !dialogOpen ? 0 : -1}
                            autoComplete="off"
                            spellCheck={false}
                            placeholder="https://api.example.com/v1"
                            data-llm-input="base-url"
                            onChange={(e) => onSetCustomBaseUrl(e.target.value)}
                          />
                          <p className="llm-field-hint">
                            仅支持可公网访问的 HTTPS 接口地址（不支持本地或内网地址）。
                          </p>

                          {snapshot.requiresCustomEndpointConfirmation ? (
                            <label className="llm-confirm-box" data-llm-custom-confirm="true">
                              <input
                                type="checkbox"
                                checked={snapshot.allowCustomEndpoint}
                                disabled={controlsDisabled || !snapshot.baseUrlValid}
                                tabIndex={interactive && !submitting && !dialogOpen ? 0 : -1}
                                data-llm-checkbox="allow-custom-endpoint"
                                onChange={(e) => onSetAllowCustomEndpoint(e.target.checked)}
                              />
                              <span className="llm-confirm-box__text">
                                确认将 API Key 发送至{' '}
                                <code className="llm-confirm-box__target">
                                  {snapshot.effectiveEndpointPreview ?? '所填 HTTPS 地址'}
                                </code>
                              </span>
                            </label>
                          ) : null}
                        </div>
                      ) : null}

                      {/* 04 · Reasoning Effort */}
                      <div className="llm-field">
                        <div className="llm-section-label">
                          <span>REASONING · 推理强度</span>
                        </div>

                        {reasoningOptions.length > 0 ? (
                          <>
                            <div className="llm-reasoning-options" role="radiogroup" aria-label="推理强度选择">
                              <button
                                type="button"
                                role="radio"
                                aria-checked={snapshot.reasoningEffort === null}
                                disabled={controlsDisabled}
                                tabIndex={interactive && !submitting && !dialogOpen ? 0 : -1}
                                className={`llm-chip${snapshot.reasoningEffort === null ? ' is-active' : ''}`}
                                data-llm-reasoning="default"
                                onClick={() => onSetReasoningEffort(null)}
                              >
                                {formatReasoningChipLabel(null)}
                              </button>
                              {reasoningOptions.map((opt) => {
                                const active = snapshot.reasoningEffort === opt;
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    role="radio"
                                    aria-checked={active}
                                    disabled={controlsDisabled}
                                    tabIndex={interactive && !submitting && !dialogOpen ? 0 : -1}
                                    className={`llm-chip${active ? ' is-active' : ''}`}
                                    data-llm-reasoning={opt}
                                    onClick={() => onSetReasoningEffort(opt)}
                                  >
                                    {formatReasoningChipLabel(opt)}
                                  </button>
                                );
                              })}
                            </div>
                            <p className="llm-field-hint">较高推理强度可能增加响应时间与 API 费用。</p>
                          </>
                        ) : (
                          <div className="llm-reasoning-default-readout" data-llm-reasoning-default-only="true">
                            厂商默认
                          </div>
                        )}
                      </div>

                      {/* 05 · Collapsible Advanced Settings */}
                      <div className={`llm-advanced${advancedOpen ? ' is-open' : ''}`}>
                        <button
                          type="button"
                          className="llm-advanced__toggle"
                          aria-expanded={advancedOpen}
                          disabled={controlsDisabled}
                          tabIndex={interactive && !submitting && !dialogOpen ? 0 : -1}
                          data-llm-advanced-toggle="true"
                          onClick={() => setAdvancedOpen((prev) => !prev)}
                        >
                          <span className="llm-advanced__title">
                            <span>ADVANCED · 高级设置</span>
                            {!snapshot.isCustomProvider && snapshot.useCustomBaseUrl ? (
                              <span className="llm-subtle-tag">自定义地址</span>
                            ) : null}
                          </span>
                          <span className="llm-advanced__chevron" aria-hidden="true">
                            ›
                          </span>
                        </button>

                        {advancedOpen ? (
                          <div className="llm-advanced__body" data-llm-advanced-panel="true">
                            {/* Official Provider Endpoint Override */}
                            {!snapshot.isCustomProvider ? (
                              <div className="llm-advanced__group">
                                <div className="llm-advanced__sublabel">API 接口地址</div>
                                <div className="llm-segmented" role="group" aria-label="接口地址模式">
                                  <button
                                    type="button"
                                    disabled={controlsDisabled}
                                    className={`llm-segmented__btn${!snapshot.useCustomBaseUrl ? ' is-active' : ''}`}
                                    aria-pressed={!snapshot.useCustomBaseUrl}
                                    data-llm-endpoint-mode="official"
                                    onClick={() => onSetUseCustomBaseUrl(false)}
                                  >
                                    官方默认
                                  </button>
                                  <button
                                    type="button"
                                    disabled={controlsDisabled}
                                    className={`llm-segmented__btn${snapshot.useCustomBaseUrl ? ' is-active' : ''}`}
                                    aria-pressed={snapshot.useCustomBaseUrl}
                                    data-llm-endpoint-mode="custom"
                                    onClick={() => onSetUseCustomBaseUrl(true)}
                                  >
                                    自定义 HTTPS 地址
                                  </button>
                                </div>

                                {!snapshot.useCustomBaseUrl && provider.default_base_url ? (
                                  <div className="llm-readonly-url" data-llm-default-base-url={provider.default_base_url}>
                                    <code className="llm-readonly-url__val">{provider.default_base_url}</code>
                                  </div>
                                ) : (
                                  <div className="llm-custom-url-block">
                                    <input
                                      id="llm-base-url-input"
                                      type="url"
                                      className={`llm-input${snapshot.customBaseUrl.length > 0 && !snapshot.baseUrlValid ? ' is-invalid' : ''}`}
                                      value={snapshot.customBaseUrl}
                                      maxLength={512}
                                      disabled={controlsDisabled}
                                      autoComplete="off"
                                      spellCheck={false}
                                      placeholder="https://gateway.example/v1（仅限公网 HTTPS）"
                                      data-llm-input="base-url"
                                      onChange={(e) => onSetCustomBaseUrl(e.target.value)}
                                    />
                                    <p className="llm-field-hint">
                                      仅支持公网 HTTPS 域名（443 端口），禁止私网、localhost 或 HTTP。
                                    </p>
                                    {snapshot.requiresCustomEndpointConfirmation ? (
                                      <label className="llm-confirm-box" data-llm-custom-confirm="true">
                                        <input
                                          type="checkbox"
                                          checked={snapshot.allowCustomEndpoint}
                                          disabled={controlsDisabled || !snapshot.baseUrlValid}
                                          data-llm-checkbox="allow-custom-endpoint"
                                          onChange={(e) => onSetAllowCustomEndpoint(e.target.checked)}
                                        />
                                        <span className="llm-confirm-box__text">
                                          确认将 API Key 发送至{' '}
                                          <code className="llm-confirm-box__target">
                                            {snapshot.effectiveEndpointPreview ?? '待填写有效 HTTPS 地址'}
                                          </code>
                                        </span>
                                      </label>
                                    ) : null}
                                  </div>
                                )}
                              </div>
                            ) : null}

                            {/* Technical Metadata */}
                            <div className="llm-advanced__group">
                              <div className="llm-advanced__meta-line">
                                <span>接口协议</span>
                                <code>{formatProtocolBadge(provider.protocol)}</code>
                              </div>
                              <div className="llm-advanced__meta-line">
                                <span>端点类型</span>
                                <code>{snapshot.resolvedEndpointKind === 'official' ? '官方端点' : '自定义端点'}</code>
                              </div>
                            </div>

                            {/* Staged Diagnostics */}
                            <div className="llm-advanced__group" data-llm-advanced-diagnostics="true">
                              <div className="llm-advanced__diag-head">
                                <span className="llm-advanced__sublabel">分阶段诊断</span>
                                <span className="llm-advanced__diag-readout">
                                  静态：{diagnosticStageText(snapshot.staticStatus)} · 连接：
                                  {diagnosticStageText(snapshot.connectionStatus)} · 工具：
                                  {diagnosticStageText(snapshot.toolsStatus)}
                                  {snapshot.validationRttMs !== null ? ` · ${snapshot.validationRttMs}ms` : ''}
                                </span>
                              </div>
                              <div className="llm-diag-actions" role="group" aria-label="分阶段诊断操作">
                                <button
                                  type="button"
                                  className="llm-diag-btn"
                                  disabled={!snapshot.canRunStaticCheck || dialogOpen}
                                  data-llm-validate="static"
                                  onClick={() => onValidate('static')}
                                >
                                  {snapshot.activeValidationCheck === 'static' ? '校验中…' : '静态校验'}
                                </button>
                                <button
                                  type="button"
                                  className="llm-diag-btn"
                                  disabled={!snapshot.canRunConnectionCheck || dialogOpen}
                                  data-llm-validate="connection"
                                  onClick={() => onValidate('connection')}
                                >
                                  {snapshot.activeValidationCheck === 'connection' ? '测试中…' : '连接验证'}
                                </button>
                                <button
                                  type="button"
                                  className="llm-diag-btn"
                                  disabled={!canRunAdvancedTools}
                                  data-llm-validate="tools"
                                  onClick={onRequestToolsValidate}
                                >
                                  {snapshot.activeValidationCheck === 'tools' ? '探测中…' : '工具探测'}
                                </button>
                              </div>
                            </div>

                            {/* Low-Emphasis Personal Data Management */}
                            <div className="llm-advanced__group llm-advanced__group--data" data-llm-personal-data="true">
                              <div className="llm-advanced__diag-head">
                                <span className="llm-advanced__sublabel">个人数据管理</span>
                                <span className="llm-advanced__diag-readout">
                                  暂存 {snapshot.storedTempKeyCount} · 已保存 {snapshot.storedPersistentKeyCount}
                                </span>
                              </div>
                              <p className="llm-field-hint">
                                清除本机记录不会在模型厂商平台撤销 API Key，也不会终止已发送的上游请求。
                              </p>
                              <div className="llm-diag-actions" role="group" aria-label="个人数据管理操作">
                                <button
                                  type="button"
                                  className="llm-diag-btn"
                                  disabled={!canClearCurrentKey}
                                  data-llm-data-action="clear-current-key"
                                  onClick={onClearCurrentKey}
                                >
                                  清除当前密钥
                                </button>
                                <button
                                  type="button"
                                  className="llm-diag-btn"
                                  disabled={!canClearAllKeys}
                                  data-llm-data-action="clear-all-keys"
                                  onClick={() => onRequestDataConfirm('clear_all_keys')}
                                >
                                  清除全部密钥
                                </button>
                                <button
                                  type="button"
                                  className="llm-diag-btn"
                                  disabled={controlsDisabled || snapshot.credentialMutationBusy}
                                  data-llm-data-action="reset-preferences"
                                  onClick={() => onRequestDataConfirm('reset_preferences')}
                                >
                                  重置个人配置
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {/* Pinned Bottom Action Dock: Always Accessible Without Scrolling */}
                    <div className="llm-studio__action-dock">
                      <div
                        className={`llm-status-line is-${snapshot.unifiedValidationStatus}`}
                        role="status"
                        aria-live="polite"
                        data-llm-unified-status={snapshot.unifiedValidationStatus}
                      >
                        <span className="llm-status-line__dot" aria-hidden="true" />
                        <span className="llm-status-line__label">模型状态：</span>
                        <span className="llm-status-line__text">{statusText}</span>
                      </div>

                      {snapshot.validationErrorMessage ? (
                        <p
                          className="llm-dock-notice is-error"
                          role="alert"
                          data-llm-validation-error={snapshot.validationErrorCode ?? 'error'}
                        >
                          {snapshot.validationErrorMessage}
                        </p>
                      ) : snapshot.confirmErrorMessage ? (
                        <p
                          className="llm-dock-notice is-error"
                          role="alert"
                          data-llm-confirm-error={snapshot.confirmPhase}
                        >
                          {snapshot.confirmErrorMessage}
                        </p>
                      ) : submitting ? (
                        <p className="llm-dock-notice is-muted" role="status" data-llm-confirm-pending="true">
                          正在创建游戏会话并核验模型绑定…
                        </p>
                      ) : showUnverifiedLaunchNote ? (
                        <p className="llm-dock-notice is-muted" data-llm-unverified-launch-note="true">
                          未验证也可直接开始；运行对局将发起模型 API 请求并可能产生费用。
                        </p>
                      ) : null}

                      <div className="llm-dock-actions">
                        <button
                          type="button"
                          className="llm-action-btn llm-action-btn--secondary"
                          disabled={!snapshot.canRunUnifiedValidation || dialogOpen}
                          tabIndex={interactive && snapshot.canRunUnifiedValidation && !dialogOpen ? 0 : -1}
                          data-llm-validate-model="true"
                          onClick={onRequestUnifiedValidate}
                        >
                          {validateLabel}
                        </button>
                        <button
                          type="button"
                          className="llm-action-btn llm-action-btn--primary"
                          disabled={!snapshot.canConfirm || dialogOpen}
                          aria-disabled={!snapshot.canConfirm || dialogOpen}
                          tabIndex={snapshot.canConfirm && !dialogOpen ? 0 : -1}
                          data-llm-action="confirm"
                          onClick={onConfirm}
                        >
                          {confirmLabel}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>

        {/* Minimal Low-Emphasis Bottom Bar */}
        <footer className="llm-studio__footer" aria-label="返回与当前选择摘要">
          <div className="evolution-telemetry__rule" aria-hidden="true" />
          <div className="llm-studio__footer-row">
            <button
              type="button"
              className="evolution-btn evolution-btn--back"
              disabled={!snapshot.canBack || dialogOpen}
              tabIndex={snapshot.canBack && !dialogOpen ? 0 : -1}
              onClick={onBack}
              data-llm-action="back"
            >
              BACK · 返回
            </button>

            <div className="llm-footer-brief">
              <span className="llm-footer-brief__provider" data-llm-summary-provider={snapshot.selectedProviderId ?? ''}>
                {providerDisplay}
              </span>
              <span className="llm-footer-brief__sep" aria-hidden="true">
                /
              </span>
              <span
                className="llm-footer-brief__model"
                title={snapshot.modelId.trim() || undefined}
                data-llm-summary-model={snapshot.modelId.trim()}
              >
                {snapshot.modelId.trim() || '未选择模型'}
              </span>
              <span className="llm-footer-brief__sep" aria-hidden="true">
                ·
              </span>
              <span className="llm-footer-brief__status">{footerShortStatus(snapshot.unifiedValidationStatus)}</span>
            </div>
          </div>
        </footer>
      </div>

      {/* On-Demand Billable Probe Confirmation Modal */}
      {snapshot.pendingBillableConfirm ? (
        <div
          className="llm-dialog-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onCancelBillableValidate();
            }
          }}
        >
          <div
            className="llm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="llm-billable-dialog-title"
            aria-describedby="llm-billable-dialog-desc"
            data-llm-billable-dialog="true"
          >
            <p className="llm-dialog__eyebrow">VALIDATION NOTICE</p>
            <h3 id="llm-billable-dialog-title" className="llm-dialog__title">
              确认模型验证
            </h3>
            <p id="llm-billable-dialog-desc" className="llm-dialog__body">
              模型验证将发起一次模型探测调用，可能产生 API 费用。是否继续？
            </p>
            <div className="llm-dialog__actions">
              <button
                type="button"
                className="llm-action-btn llm-action-btn--secondary"
                data-llm-billable-cancel="true"
                onClick={onCancelBillableValidate}
              >
                取消
              </button>
              <button
                type="button"
                className="llm-action-btn llm-action-btn--primary"
                data-llm-billable-confirm="true"
                onClick={onConfirmBillableValidate}
              >
                确认验证
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Concise Confirmation Modal for Batch Personal Data Actions */}
      {snapshot.pendingDataConfirmAction ? (
        <div
          className="llm-dialog-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onCancelDataConfirm();
            }
          }}
        >
          <div
            className="llm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="llm-data-dialog-title"
            aria-describedby="llm-data-dialog-desc"
            data-llm-data-dialog={snapshot.pendingDataConfirmAction}
          >
            <p className="llm-dialog__eyebrow">PERSONAL DATA</p>
            <h3 id="llm-data-dialog-title" className="llm-dialog__title">
              {snapshot.pendingDataConfirmAction === 'clear_all_keys'
                ? '清除全部已保存密钥'
                : '重置个人配置'}
            </h3>
            <p id="llm-data-dialog-desc" className="llm-dialog__body">
              {snapshot.pendingDataConfirmAction === 'clear_all_keys'
                ? '将清除本机所有厂商及接口地址的暂存与已保存密钥。本机清除不会在模型厂商平台撤销您的 API Key，也不会终止已发送的上游请求。是否继续？'
                : '将把上次使用的厂商、模型、自定义地址与推理强度恢复为默认设置（不删除已保存的密钥）。是否继续？'}
            </p>
            <div className="llm-dialog__actions">
              <button
                type="button"
                className="llm-action-btn llm-action-btn--secondary"
                data-llm-data-cancel="true"
                onClick={onCancelDataConfirm}
              >
                取消
              </button>
              <button
                type="button"
                className="llm-action-btn llm-action-btn--primary"
                data-llm-data-confirm="true"
                onClick={onConfirmDataAction}
              >
                {snapshot.pendingDataConfirmAction === 'clear_all_keys' ? '确认清除' : '确认重置'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Synchronized 50% Optical Scan Beam matching Evolution Lab */}
      {isScanning && !snapshot.reducedMotion ? (
        <div
          className={`optical-scan-beam optical-scan-beam--${snapshot.scanMode}`}
          style={{
            left: `${beamLeftPct.toFixed(2)}%`,
            opacity: beamOpacity.toFixed(3),
          }}
          aria-hidden="true"
          data-optical-scan-beam="true"
        />
      ) : null}
    </section>
  );
}
