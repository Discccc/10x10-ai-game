import type { TerminalExitAction, TerminalUiSnapshot } from '../engine/terminalState';
import type { FormalGameMode } from '../engine/wallBlueprint';

interface TerminalResultPanelProps {
  readonly terminal: TerminalUiSnapshot;
  readonly onSelectExit: (action: TerminalExitAction) => void;
}

const MODE_DISPLAY_LABELS: Readonly<Record<FormalGameMode, string>> = {
  human: 'HUMAN PLAYER',
  q_learning: 'LINEAR Q-LEARNING',
  llm: 'DEEPSEEK LLM AGENT',
};

const EXIT_ITEMS: readonly {
  readonly action: TerminalExitAction;
  readonly index: '01' | '02' | '03';
  readonly label: string;
}[] = Object.freeze([
  { action: 'play_again', index: '01', label: 'PLAY AGAIN' },
  { action: 'change_mode', index: '02', label: 'CHANGE MODE' },
  { action: 'return_to_origin', index: '03', label: 'RETURN TO ORIGIN' },
]);

/**
 * P2.7-C Scientific Minimalism — Monochrome Architectural Terminal Result Panel.
 *
 * Strictly enforces:
 * - Zero card frames, zero borders, zero trophy/medal decorations, zero modal overlays.
 * - Left 35% width, 7% left margin, 100% text scale, 100% vertical spacing, standard density.
 * - Staggered reveal strictly starting 150ms into Phase 2 (`panelRevealActive`),
 *   interactive ONLY in `RESULT_IDLE` (`interactive`).
 * - Exact authoritative fields ONLY:
 *   `SESSION COMPLETE`, Mode Name, `FINAL SCORE`, `SUCCESSFUL MOVES`,
 *   `CLEARED LINES`, `FINAL OCCUPANCY`, and 3 pure-text numbered exits
 *   (`01 PLAY AGAIN`, `02 CHANGE MODE`, `03 RETURN TO ORIGIN`).
 * - Unified `450ms` `Drawer Retraction` (`is-retracting`): entire panel slides smoothly
 *   off-screen left along X as a single coherent body (never staggered fade or scale-out).
 */
export function TerminalResultPanel({
  terminal,
  onSelectExit,
}: TerminalResultPanelProps) {
  if (!terminal.visible || !terminal.snapshot) {
    return null;
  }

  const snap = terminal.snapshot;
  const formattedScore = snap.score.toLocaleString('en-US');
  const formattedMoves = String(snap.successfulSteps);
  const formattedLines = String(snap.clearedLines);
  const formattedOccupancy = `${snap.finalOccupancyPct}%`;

  const panelClasses = [
    'terminal-result-panel',
    terminal.panelRevealActive ? 'is-revealed' : '',
    terminal.interactive ? 'is-interactive' : '',
    terminal.drawerRetracting ? 'is-retracting' : '',
    terminal.reducedMotion ? 'is-reduced-motion' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <aside
      className={panelClasses}
      aria-label="对局结束结算信息"
      aria-hidden={!terminal.visible}
      data-terminal-result-panel="true"
      data-terminal-phase={terminal.phase}
      data-terminal-key={snap.terminalKey}
    >
      <div className="terminal-result-panel__inner">
        <header className="terminal-result-panel__header">
          <p className="terminal-result-panel__eyebrow" data-terminal-field="title">
            SESSION COMPLETE
          </p>
          <h2 className="terminal-result-panel__mode" data-terminal-field="mode">
            {MODE_DISPLAY_LABELS[snap.mode]}
          </h2>
        </header>

        <div className="terminal-result-panel__rule" aria-hidden="true" />

        <dl className="terminal-result-panel__metrics" aria-label="权威终局统计">
          <div className="terminal-metric terminal-metric--primary">
            <dt className="terminal-metric__label">FINAL SCORE</dt>
            <dd className="terminal-metric__value" data-terminal-field="final_score">
              {formattedScore}
            </dd>
          </div>

          <div className="terminal-metric-grid">
            <div className="terminal-metric">
              <dt className="terminal-metric__label">SUCCESSFUL MOVES</dt>
              <dd className="terminal-metric__value" data-terminal-field="successful_moves">
                {formattedMoves}
              </dd>
            </div>

            <div className="terminal-metric">
              <dt className="terminal-metric__label">CLEARED LINES</dt>
              <dd className="terminal-metric__value" data-terminal-field="cleared_lines">
                {formattedLines}
              </dd>
            </div>

            <div className="terminal-metric">
              <dt className="terminal-metric__label">FINAL OCCUPANCY</dt>
              <dd className="terminal-metric__value" data-terminal-field="final_occupancy">
                {formattedOccupancy}
              </dd>
            </div>
          </div>
        </dl>

        <div className="terminal-result-panel__rule" aria-hidden="true" />

        <nav className="terminal-result-panel__exits" aria-label="结算出口操作">
          {EXIT_ITEMS.map((item) => {
            const isActive = terminal.activeExitAction === item.action;
            const disabled = !terminal.interactive || terminal.exitPending;
            return (
              <button
                key={item.action}
                type="button"
                className={`terminal-exit-action${isActive ? ' is-selected' : ''}`}
                disabled={disabled}
                aria-disabled={disabled}
                tabIndex={terminal.interactive && !terminal.exitPending ? 0 : -1}
                data-terminal-exit={item.action}
                onClick={() => onSelectExit(item.action)}
              >
                <span className="terminal-exit-action__index">{item.index}</span>
                <span className="terminal-exit-action__label">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {terminal.exitErrorMessage ? (
          <p
            className="terminal-result-panel__error"
            role="status"
            aria-live="polite"
            data-terminal-error="true"
          >
            {terminal.exitErrorMessage}
          </p>
        ) : null}
      </div>
    </aside>
  );
}
