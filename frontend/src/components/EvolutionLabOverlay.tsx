import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  EVOLUTION_LAB_CONFIG,
  EVOLUTION_MODEL_TRACKS,
  type EvolutionLabSnapshot,
  type ScientificTelemetryBundle,
} from '../engine/evolutionLab';
import type { QModelCatalogItem, QModelId } from '../engine/gameApiClient';

interface EvolutionLabOverlayProps {
  readonly snapshot: EvolutionLabSnapshot;
  readonly onHoverModel: (modelId: QModelId | null) => void;
  readonly onSelectModel: (modelId: QModelId) => void;
  readonly onConfirmModel: () => void;
  readonly onBack: () => void;
  readonly onRetryCatalog: () => void;
}

const TELEMETRY_FADE_OUT_MS = 180;
const TELEMETRY_FADE_IN_MS = EVOLUTION_LAB_CONFIG.telemetrySwitchDurationMs - TELEMETRY_FADE_OUT_MS; // 270ms (total 450ms)

/**
 * MC-005.2-L4/L5 — EVOLUTION LAB Monochrome Scientific Evolution Space Overlay.
 *
 * Strictly enforces user-accepted L4.1–L4.6 design:
 * - Left: Two clean horizontal evolution tracks (V1 & V2: 1,000 — 5,000 — 10,000) with
 *   independent DEFAULT marker & SELECTED optical reticle, 1.20× pointer hover scale (no state mutation).
 * - Right: Transparent viewport window exposing the real 28-piece Three.js sculpture in the SAME WebGL scene.
 * - Bottom (28% viewport height): A1 Scientific Telemetry displaying strictly 3 metrics
 *   (`MEAN SCORE`, `AVG. SURVIVAL MOVES`, `SCORE ≥ 1000`) with 450ms fade-out / reveal (ZERO number interpolation).
 * - Optical Scan beam (50% intensity) synchronized with 1100ms bidirectional transitions & 750ms Optical Handoff.
 */
export function EvolutionLabOverlay({
  snapshot,
  onHoverModel,
  onSelectModel,
  onConfirmModel,
  onBack,
  onRetryCatalog,
}: EvolutionLabOverlayProps) {
  const [displayedTelemetry, setDisplayedTelemetry] = useState<ScientificTelemetryBundle>(
    snapshot.telemetry
  );
  const [telemetryPhase, setTelemetryPhase] = useState<'idle' | 'fading-out' | 'fading-in'>('idle');
  const fadeTimerRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const lastTelemetryKeyRef = useRef<string>(
    `${snapshot.telemetry.modelId ?? 'none'}|${snapshot.telemetry.meanScore.display}|${snapshot.telemetry.avgSurvivalMoves.display}|${snapshot.telemetry.scoreGe1000.display}`
  );

  // Clean up any pending 450ms telemetry transition timers on unmount or hide
  useEffect(() => {
    return () => {
      if (fadeTimerRef.current !== null) window.clearTimeout(fadeTimerRef.current);
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
    };
  }, []);

  // L4.3: 450ms cross-fade (180ms fade-out old -> exact real swap -> 270ms reveal new);
  // triggered strictly by real selected-model telemetry change (NEVER hover, NEVER number interpolation).
  useEffect(() => {
    const nextKey = `${snapshot.telemetry.modelId ?? 'none'}|${snapshot.telemetry.meanScore.display}|${snapshot.telemetry.avgSurvivalMoves.display}|${snapshot.telemetry.scoreGe1000.display}`;
    if (nextKey === lastTelemetryKeyRef.current) return;

    const prevWasEmpty = displayedTelemetry.modelId === null;
    lastTelemetryKeyRef.current = nextKey;

    if (fadeTimerRef.current !== null) {
      window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }

    if (snapshot.reducedMotion || prevWasEmpty || !snapshot.active) {
      setDisplayedTelemetry(snapshot.telemetry);
      setTelemetryPhase('idle');
      return;
    }

    setTelemetryPhase('fading-out');
    fadeTimerRef.current = window.setTimeout(() => {
      fadeTimerRef.current = null;
      setDisplayedTelemetry(snapshot.telemetry);
      setTelemetryPhase('fading-in');
      settleTimerRef.current = window.setTimeout(() => {
        settleTimerRef.current = null;
        setTelemetryPhase('idle');
      }, TELEMETRY_FADE_IN_MS);
    }, TELEMETRY_FADE_OUT_MS);
  }, [snapshot.telemetry, snapshot.reducedMotion, snapshot.active, displayedTelemetry.modelId]);

  if (!snapshot.active) {
    return null;
  }

  const modelsById = new Map<QModelId, QModelCatalogItem>(
    snapshot.models.map((m) => [m.model_id, m])
  );
  const selectedItem = snapshot.selectedModelId
    ? (modelsById.get(snapshot.selectedModelId) ?? null)
    : null;

  const isScanning = snapshot.scanMode !== 'none';
  const scanP = Math.max(0, Math.min(1, snapshot.scanProgress));

  // Synchronized clip-path reveal/conceal driven by real scanProgress (1100ms enter/exit, 750ms handoff)
  let surfaceClipStyle: CSSProperties | undefined;
  let beamLeftPct = -10;
  let beamOpacity = 0;

  if (snapshot.scanMode === 'enter') {
    const revealRightInset = Math.max(0, (1 - scanP) * 100);
    surfaceClipStyle = {
      clipPath: `inset(0 ${revealRightInset.toFixed(2)}% 0 0)`,
    };
    beamLeftPct = scanP * 100;
    beamOpacity =
      Math.sin(scanP * Math.PI) * EVOLUTION_LAB_CONFIG.opticalScanIntensity;
  } else if (snapshot.scanMode === 'exit') {
    const concealRightInset = Math.min(100, scanP * 100);
    surfaceClipStyle = {
      clipPath: `inset(0 ${concealRightInset.toFixed(2)}% 0 0)`,
    };
    beamLeftPct = (1 - scanP) * 100;
    beamOpacity =
      Math.sin(scanP * Math.PI) * EVOLUTION_LAB_CONFIG.opticalScanIntensity;
  } else if (snapshot.scanMode === 'handoff') {
    const exitP = Math.min(1, scanP / 0.72);
    const topInset = exitP * 100;
    surfaceClipStyle = {
      clipPath: `inset(0 0 ${topInset.toFixed(2)}% 0)`,
      opacity: Math.max(0, 1 - exitP * 1.1),
    };
    beamLeftPct = exitP * 100;
    beamOpacity =
      Math.sin(exitP * Math.PI) * EVOLUTION_LAB_CONFIG.opticalHandoffIntensity;
  }

  const confirmLabel =
    snapshot.confirmPhase === 'submitting'
      ? 'CREATING SESSION…'
      : snapshot.confirmPhase === 'unknown'
        ? 'RECONFIRM MODEL'
        : 'CONFIRM MODEL';

  const defaultUnavailableNotice =
    snapshot.catalogStatus === 'ready' &&
    snapshot.defaultModelId !== null &&
    !snapshot.defaultModelAvailable &&
    snapshot.selectedModelId === null;

  const selectedUnavailableNotice =
    snapshot.catalogStatus === 'ready' &&
    snapshot.selectedModelId !== null &&
    !snapshot.selectedModelAvailable;

  return (
    <section
      className={`evolution-lab${snapshot.interactive ? ' is-interactive' : ''}${isScanning ? ' is-scanning' : ''}${snapshot.reducedMotion ? ' is-reduced-motion' : ''}`}
      aria-label="EVOLUTION LAB 科研演化空间"
      data-evolution-lab="true"
      data-scan-mode={snapshot.scanMode}
      data-catalog-status={snapshot.catalogStatus}
      data-selected-model={snapshot.selectedModelId ?? ''}
      data-default-model={snapshot.defaultModelId ?? ''}
      data-confirm-phase={snapshot.confirmPhase}
      data-resonance-active={snapshot.resonanceActive ? 'true' : 'false'}
    >
      <div className="evolution-lab__surface" style={surfaceClipStyle}>
        {/* Main Upper Workspace: Left Evolution Tracks + Open Right Viewport for Real 28-Piece 3D Sculpture */}
        <div className="evolution-lab__upper">
          <div className="evolution-lab__left">
            <header className="evolution-lab__header">
              <p className="evolution-lab__eyebrow">EVOLUTION LAB</p>
              <h2 className="evolution-lab__subtitle">Intelligence in evolution.</h2>
              <p className="evolution-lab__archive-label">MODEL ARCHIVE</p>
            </header>

            {snapshot.catalogStatus === 'loading' ? (
              <div className="evolution-lab__state-box" role="status" aria-live="polite" data-lab-catalog-notice="loading">
                <span className="evolution-lab__state-dot" aria-hidden="true" />
                <span>LOADING MODEL ARCHIVE FROM /api/models/q-learning…</span>
              </div>
            ) : snapshot.catalogStatus === 'error' ||
              snapshot.catalogStatus === 'contract_error' ||
              snapshot.catalogStatus === 'manifest_unavailable' ? (
              <div className="evolution-lab__state-box is-error" role="status" aria-live="polite" data-lab-catalog-notice={snapshot.catalogStatus}>
                <p className="evolution-lab__state-msg">
                  {snapshot.catalogErrorMessage ?? '无法加载模型目录，请重试。'}
                </p>
                <button
                  type="button"
                  className="evolution-lab__retry-btn"
                  disabled={!snapshot.interactive}
                  onClick={onRetryCatalog}
                  data-lab-action="retry-catalog"
                >
                  RETRY CATALOG
                </button>
              </div>
            ) : (
              <div
                className="evolution-tracks"
                role="radiogroup"
                aria-label="Linear Q-learning 六模型演化轨迹"
              >
                {EVOLUTION_MODEL_TRACKS.map((row) => (
                  <div
                    key={row.family}
                    className="evolution-track-row"
                    data-track-family={row.family}
                  >
                    <div className="evolution-track-row__label">{row.label}</div>
                    <div className="evolution-track-row__rail">
                      <span className="evolution-track-row__line" aria-hidden="true" />
                      {row.slots.map((slot) => {
                        const item = modelsById.get(slot.modelId) ?? null;
                        const isAvailable = Boolean(item && item.available);
                        const isDefault = Boolean(
                          item && item.is_default && snapshot.defaultModelId === slot.modelId
                        );
                        const isSelected = snapshot.selectedModelId === slot.modelId;
                        const isHovered = snapshot.hoveredModelId === slot.modelId;
                        const isDisabled =
                          !snapshot.interactive ||
                          !isAvailable ||
                          snapshot.confirmPhase === 'submitting';

                        return (
                          <button
                            key={slot.modelId}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            aria-disabled={isDisabled}
                            disabled={isDisabled}
                            tabIndex={snapshot.interactive && isAvailable ? 0 : -1}
                            className={[
                              'evolution-node',
                              isSelected ? 'is-selected' : '',
                              isDefault ? 'is-default' : '',
                              !isAvailable ? 'is-unavailable' : '',
                              isHovered && isAvailable ? 'is-hovered' : '',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            data-model-id={slot.modelId}
                            data-model-family={slot.family}
                            data-model-available={isAvailable ? 'true' : 'false'}
                            data-model-default={isDefault ? 'true' : 'false'}
                            data-model-selected={isSelected ? 'true' : 'false'}
                            onMouseEnter={() => {
                              if (snapshot.interactive && isAvailable) {
                                onHoverModel(slot.modelId);
                              }
                            }}
                            onMouseLeave={() => {
                              if (snapshot.hoveredModelId === slot.modelId) {
                                onHoverModel(null);
                              }
                            }}
                            onClick={() => {
                              if (!isDisabled) {
                                onSelectModel(slot.modelId);
                              }
                            }}
                          >
                            <span className="evolution-node__reticle" aria-hidden="true">
                              <span className="evolution-node__ring" />
                              <span className="evolution-node__core" />
                            </span>
                            <span className="evolution-node__episodes">
                              {slot.episodesLabel}
                            </span>
                            <span className="evolution-node__tags">
                              {isDefault ? (
                                <span
                                  className="evolution-node__tag evolution-node__tag--default"
                                  data-node-default-badge="true"
                                >
                                  DEFAULT
                                </span>
                              ) : null}
                              {!isAvailable ? (
                                <span
                                  className="evolution-node__tag evolution-node__tag--unavail"
                                  data-node-unavailable-badge="true"
                                >
                                  UNAVAILABLE
                                </span>
                              ) : null}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Honest availability & selection status notices (never silent swap) */}
            {defaultUnavailableNotice ? (
              <p
                className="evolution-lab__notice"
                role="status"
                aria-live="polite"
                data-lab-notice="default-unavailable"
              >
                默认模型 {snapshot.defaultModelId} 当前不可用，请手动选择其他可用模型。
              </p>
            ) : null}

            {selectedUnavailableNotice ? (
              <p
                className="evolution-lab__notice is-warn"
                role="status"
                aria-live="polite"
                data-lab-notice="selected-unavailable"
              >
                当前已选模型 {snapshot.selectedModelId} 已不可用（{selectedItem?.unavailable_reason ?? 'unavailable'}），请重新选择可用模型。
              </p>
            ) : null}

            {snapshot.catalogStatus === 'ready' && selectedItem ? (
              <div className="evolution-lab__selected-meta" data-lab-selected-meta="true">
                <span className="evolution-lab__meta-id">{selectedItem.model_id.toUpperCase()}</span>
                <span className="evolution-lab__meta-sep" aria-hidden="true">/</span>
                <span className="evolution-lab__meta-steps">
                  {selectedItem.training_steps.toLocaleString('en-US')} STEPS
                </span>
              </div>
            ) : null}
          </div>
        </div>

        {/* L4.3 A1 Scientific Telemetry — Exact 28% Viewport Height Band */}
        <footer
          className="evolution-telemetry"
          aria-label="A1 Scientific Telemetry"
          data-evolution-telemetry="true"
          data-telemetry-model={displayedTelemetry.modelId ?? ''}
          data-telemetry-phase={telemetryPhase}
        >
          <div className="evolution-telemetry__rule" aria-hidden="true" />

          <div className="evolution-telemetry__grid">
            <div className="evolution-telemetry__metrics" role="region" aria-label="模型独立评估遥测指标">
              {[
                displayedTelemetry.meanScore,
                displayedTelemetry.avgSurvivalMoves,
                displayedTelemetry.scoreGe1000,
              ].map((metric) => (
                <div
                  key={metric.key}
                  className="evolution-metric"
                  data-metric-key={metric.key}
                  data-metric-available={metric.available ? 'true' : 'false'}
                  data-metric-source={metric.sourceField}
                >
                  <span className="evolution-metric__label">{metric.label}</span>
                  <span
                    className={`evolution-metric__value${
                      telemetryPhase === 'fading-out' ? ' is-fading-out' : ''
                    }${!metric.available ? ' is-unavailable' : ''}`}
                    data-metric-value={metric.key}
                  >
                    {metric.display}
                  </span>
                </div>
              ))}
            </div>

            <div className="evolution-telemetry__controls">
              <div className="evolution-telemetry__left-actions">
                <button
                  type="button"
                  className="evolution-btn evolution-btn--back"
                  disabled={!snapshot.canBack}
                  tabIndex={snapshot.canBack ? 0 : -1}
                  onClick={onBack}
                  data-lab-action="back"
                >
                  BACK
                </button>
              </div>

              <div className="evolution-telemetry__right-actions">
                {snapshot.confirmErrorMessage ? (
                  <p
                    className="evolution-confirm-status"
                    role="status"
                    aria-live="polite"
                    data-lab-confirm-error={snapshot.confirmPhase}
                  >
                    {snapshot.confirmErrorMessage}
                  </p>
                ) : snapshot.confirmPhase === 'submitting' ? (
                  <p
                    className="evolution-confirm-status is-pending"
                    role="status"
                    aria-live="polite"
                    data-lab-confirm-pending="true"
                  >
                    正在向后端建立权威会话并核验 {snapshot.submittingModelId}…
                  </p>
                ) : null}

                <button
                  type="button"
                  className="evolution-btn evolution-btn--confirm"
                  disabled={!snapshot.canConfirm}
                  aria-disabled={!snapshot.canConfirm}
                  tabIndex={snapshot.canConfirm ? 0 : -1}
                  onClick={onConfirmModel}
                  data-lab-action="confirm"
                >
                  {confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </footer>
      </div>

      {/* L4.5 / L4.6 Optical Scan Beam (50% optical intensity hairline + feathered luminous veil) */}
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
