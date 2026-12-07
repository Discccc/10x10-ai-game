import type { CSSProperties } from 'react';
import { FORMAL_MODE_DESCRIPTORS } from '../engine/modeSelection';
import type { EvolutionScanMode } from '../engine/evolutionLab';
import type { FormalGameMode } from '../engine/wallBlueprint';

interface ModeSelectionPanelProps {
  readonly open: boolean;
  readonly selectedMode: FormalGameMode | null;
  readonly scanMode?: EvolutionScanMode;
  readonly scanProgress?: number;
  readonly onSelectMode: (mode: FormalGameMode) => void;
  readonly onBack: () => void;
  readonly onConfirm: () => void;
}

/**
 * F1.5.4 + L4.1 — Two-Beat Monochrome Editorial Mode Selection Panel.
 * Enters on the left side after Beat 1 right-shifts the 3D sculpture;
 * strictly lists ONLY the 3 formal game modes with honest descriptions,
 * a back/cancel control, and an independent confirmation CTA.
 * L4.1: When Linear Q-learning is selected, CTA switches to `SELECT MODEL`
 * entering EVOLUTION LAB via 1100ms Optical Scan (no Quick Start bypass).
 */
export function ModeSelectionPanel({
  open,
  selectedMode,
  scanMode = 'none',
  scanProgress = 0,
  onSelectMode,
  onBack,
  onConfirm,
}: ModeSelectionPanelProps) {
  const isScanTransition = scanMode === 'enter' || scanMode === 'exit';
  const visible = open || isScanTransition;
  const interactive = open && !isScanTransition;
  const p = Math.max(0, Math.min(1, scanProgress));

  let scanClipStyle: CSSProperties | undefined;
  if (scanMode === 'enter' || scanMode === 'exit') {
    const beamVw = scanMode === 'enter' ? p * 100 : (1 - p) * 100;
    scanClipStyle = {
      clipPath: `inset(0 0 0 max(0px, calc(${beamVw.toFixed(2)}vw - var(--gutter-x))))`,
      pointerEvents: 'none',
    };
  }

  const isQLearning = selectedMode === 'q_learning';
  const isLlm = selectedMode === 'llm';
  const confirmLabel = isQLearning
    ? 'SELECT MODEL'
    : isLlm
      ? 'CONFIGURE LLM'
      : '确认进入模式';
  const confirmActionAttr = isQLearning
    ? 'select-model'
    : isLlm
      ? 'configure-llm'
      : 'start-mode';

  return (
    <aside
      className={`mode-panel${visible ? ' is-open' : ''}${isScanTransition ? ' is-scan-transition' : ''}`}
      style={scanClipStyle}
      aria-label="实验模式选择面板"
      aria-hidden={!visible}
    >
      <div className="mode-panel__inner">
        <header className="mode-panel__header">
          <p className="mode-panel__eyebrow">MODE SELECTION · 03 FORMAL MODES</p>
          <h2 className="mode-panel__title">选择实验模式</h2>
        </header>

        <div className="mode-panel__list" role="radiogroup" aria-label="正式游戏模式列表">
          {FORMAL_MODE_DESCRIPTORS.map((item) => {
            const isSelected = selectedMode === item.mode;
            return (
              <button
                key={item.mode}
                type="button"
                role="radio"
                aria-checked={isSelected}
                tabIndex={interactive ? 0 : -1}
                disabled={!interactive}
                className={`mode-option${isSelected ? ' is-selected' : ''}`}
                data-mode={item.mode}
                onClick={() => onSelectMode(item.mode)}
              >
                <div className="mode-option__top">
                  <span className="mode-option__index">
                    {item.indexLabel} · {item.pieceId}
                  </span>
                  <span className="mode-option__tag">{item.subtitle}</span>
                </div>
                <div className="mode-option__name-row">
                  <span className="mode-option__name">{item.name}</span>
                  <span className="mode-option__indicator" aria-hidden="true" />
                </div>
                <p className="mode-option__desc">{item.description}</p>
              </button>
            );
          })}
        </div>

        <footer className="mode-panel__actions">
          <button
            type="button"
            className="mode-panel__back"
            tabIndex={interactive ? 0 : -1}
            disabled={!interactive}
            onClick={onBack}
          >
            返回集群
          </button>
          <button
            type="button"
            className="mode-panel__confirm"
            tabIndex={interactive ? 0 : -1}
            disabled={!interactive || !selectedMode}
            data-mode-confirm-action={confirmActionAttr}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </footer>
      </div>
    </aside>
  );
}
