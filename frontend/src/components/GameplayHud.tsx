import { useLayoutEffect, useState, type CSSProperties } from 'react';
import type { GameplayTelemetrySnapshot } from '../engine/cornerTelemetry';
import type {
  MatchSessionStatusSnapshot,
  WallState,
  XRayUiSnapshot,
} from '../engine/BlockWallEngine';
import { formatProviderCompactTag } from '../engine/llmStudio';
import type { FormalGameMode } from '../engine/wallBlueprint';

interface GameplayHudProps {
  readonly visible: boolean;
  readonly wallState: WallState;
  readonly terminalOpacity?: number;
  readonly telemetry: GameplayTelemetrySnapshot;
  readonly matchSession: MatchSessionStatusSnapshot;
  readonly xray?: XRayUiSnapshot;
  readonly projectInitializeAnchor: () => readonly [number, number] | undefined;
  readonly onInitializeMatch: () => void;
  readonly onRestart: () => void;
  readonly onRetryMoveState: () => void;
  readonly onExit: () => void;
  readonly onToggleAiPause: () => void;
  readonly onStepAiOnce: () => void;
  readonly onCycleAiSpeed: () => void;
  readonly onToggleXRay?: () => void;
  readonly onRecoverAiSession: () => void;
  readonly onChangeModel?: () => void;
}

const MODE_DISPLAY_LABELS: Readonly<Record<FormalGameMode, string>> = {
  human: 'HUMAN PLAYER',
  q_learning: 'LINEAR Q-LEARNING',
  llm: 'LLM AGENT',
};

/**
 * Phase 2.2 / 2.3 — Screen-Level Monochrome Industrial Global HUD.
 *
 * Strict separation of responsibilities (zero duplication of corner telemetry STATE/STEP/OCCUPANCY):
 * - Top-Left: MATERIAL MATRIX + current real formal game mode (plus honest SIM indicator ONLY in debug).
 * - Top-Right: SCORE in crisp tabular-nums monospace with inline progressive-bonus hook (no flying numbers).
 * - Bottom-Left: PAUSE (disabled before active play), RESTART (disabled before active play), EXIT (active smooth return).
 * - Bottom-Center (Phase 2.3): Minimal monochrome `INITIALIZE` trigger strictly during `BOARD_STANDBY`
 *   (switches to disabled status during `RESONANCE_BOOT` / `OPTICAL_FABRICATION`, hidden cleanly in `GAME_READY`;
 *   zero modals/popups; displays honest inline error + retry if real backend API fails).
 * - Bottom-Right (AI modes ONLY; completely hidden in Human Player mode): SINGLE STEP, SPEED, X-RAY.
 */
export function GameplayHud({
  visible,
  wallState,
  terminalOpacity = 1,
  telemetry,
  matchSession,
  xray,
  projectInitializeAnchor,
  onInitializeMatch,
  onRestart,
  onRetryMoveState,
  onExit,
  onToggleAiPause,
  onStepAiOnce,
  onCycleAiSpeed,
  onToggleXRay,
  onRecoverAiSession,
  onChangeModel,
}: GameplayHudProps) {
  const mode = telemetry.mode ?? matchSession.mode;
  const isAiMode = mode === 'q_learning' || mode === 'llm';
  const isStandby = wallState === 'BOARD_STANDBY';
  const isBooting = wallState === 'RESONANCE_BOOT';
  const isFabricating = wallState === 'OPTICAL_FABRICATION';
  const [finishedFeedback, setFinishedFeedback] = useState<string | null>(null);
  const [initializeAnchor, setInitializeAnchor] = useState<readonly [number, number]>();
  const initializeSucceeded = wallState === 'GAME_READY' &&
    matchSession.initializeFeedback === true && matchSession.gameId !== finishedFeedback &&
    (!xray || xray.viewState === 'NORMAL');
  const isInitialFabrication = isFabricating && matchSession.phase === 'fabricating';
  const showInitDock = isStandby || isBooting || isInitialFabrication || initializeSucceeded;
  const showBoardStatus = showInitDock || (isFabricating && matchSession.phase === 'refilling');
  useLayoutEffect(() => {
    if (!showBoardStatus) return;
    const measure = () => setInitializeAnchor(projectInitializeAnchor());
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [showBoardStatus, projectInitializeAnchor]);
  const initAnchorStyle = initializeAnchor && {
    '--init-board-center': `${initializeAnchor[0]}px`,
    '--init-board-edge': `${initializeAnchor[1]}px`,
  } as CSSProperties;
  const initDisabled = !isStandby || matchSession.phase === 'booting' || matchSession.phase === 'fabricating';
  const ai = matchSession.ai;
  const aiLive = ai?.runState === 'active' || ai?.runState === 'paused';
  const aiFailedFallback = ai?.runState === 'failed' && !ai.error && !ai.decision?.failure;
  const canControl = !!aiLive && !ai.changingControl && !ai.checking && !ai.error;
  const canStep = canControl && ai.runState === 'paused' && !ai.singleStep;
  const canRestart = matchSession.gameId !== null && !matchSession.isSimulated &&
    (wallState === 'GAME_READY' || isFabricating);
  const canChangeModel =
    isAiMode &&
    Boolean(onChangeModel) &&
    (wallState === 'BOARD_STANDBY' || wallState === 'OPTICAL_FABRICATION' || wallState === 'GAME_READY');
  const showMoveStatus = wallState === 'GAME_READY' && mode === 'human' &&
    (matchSession.moveMessage !== null || matchSession.moveStatus === 'checking');

  const initBusy = isBooting || isInitialFabrication;
  const initButtonLabel = initializeSucceeded ? 'INITIALIZED' : isBooting
    ? 'RESONANCE BOOT…'
    : isInitialFabrication
      ? 'FABRICATING…'
      : matchSession.phase === 'error'
        ? 'RETRY INITIALIZE'
        : 'INITIALIZE';

  const initStatus = initializeSucceeded ? 'BOARD READY · 棋盘就绪'
    : isFabricating ? 'OPTICAL FABRICATION · 候选制造'
    : isBooting ? 'INITIALIZING · 正在初始化'
    : matchSession.phase === 'error' ? 'INITIALIZATION ERROR · 初始化失败'
    : 'BOARD STANDBY · 棋盘待机';

  const isTerminalRetracting = wallState === 'TERMINAL_ASCENSION';
  const xrayActive = Boolean(xray?.active);
  const xrayBlueVisor =
    xray?.viewState === 'ENTERING_XRAY' ||
    xray?.viewState === 'XRAY' ||
    (xray?.viewState === 'EXITING_XRAY' && (xray?.transitionProgress ?? 1) < 0.72);
  const canToggleXRay = Boolean(isAiMode && xray?.canToggle && onToggleXRay);
  const xrayButtonLabel =
    xray?.viewState === 'ENTERING_XRAY'
      ? 'SCANNING…'
      : xray?.viewState === 'EXITING_XRAY'
        ? 'EXITING…'
        : xray?.viewState === 'XRAY'
          ? 'EXIT X-RAY'
          : 'X-RAY';

  const hudInlineStyle =
    isTerminalRetracting || terminalOpacity < 0.999
      ? { opacity: Math.max(0, Math.min(1, terminalOpacity)), pointerEvents: 'none' as const }
      : undefined;

  return (
    <div
      className={`gameplay-hud${visible ? ' is-visible' : ''}${isTerminalRetracting ? ' is-terminal-retracting' : ''}${xrayBlueVisor ? ' is-xray-blue' : ''}`}
      style={hudInlineStyle}
      inert={!visible || isTerminalRetracting}
      aria-hidden={!visible || isTerminalRetracting}
      data-gameplay-hud="true"
      data-hud-xray-state={xray?.viewState ?? 'NORMAL'}
    >
      <div className="gameplay-hud__top">
        {/* Top-Left: Brand identity + active real mode */}
        <div className="hud-corner hud-corner--tl" data-hud-zone="top-left">
          <div className="hud-eyebrow-row">
            <span className="hud-eyebrow">MATERIAL MATRIX</span>
            {telemetry.isSimulatedDebug || matchSession.isSimulated ? (
              <span className="hud-sim-tag" title="DEBUG 模拟遥测数据">
                SIM
              </span>
            ) : null}
          </div>
          <div className="hud-mode-row">
            <span className="hud-mode-dot" aria-hidden="true" />
            <span className="hud-mode-name">
              {mode ? MODE_DISPLAY_LABELS[mode] : 'STANDBY'}
            </span>
            {mode === 'q_learning' && matchSession.model ? (
              <span
                className="hud-model-tag"
                data-hud-model-id={matchSession.model.model_id}
                title={matchSession.model.display_name}
              >
                {matchSession.model.model_id.toUpperCase()}
              </span>
            ) : null}
            {mode === 'llm' && matchSession.llm ? (
              <span className="hud-llm-meta" data-hud-llm-binding="true">
                <span
                  className="hud-model-tag hud-model-tag--provider"
                  data-hud-llm-provider={matchSession.llm.provider_id}
                >
                  {formatProviderCompactTag(matchSession.llm.provider_id)}
                </span>
                <span
                  className="hud-model-tag hud-model-tag--llm-model"
                  data-hud-llm-model={matchSession.llm.model_id}
                  title={matchSession.llm.model_id}
                >
                  {matchSession.llm.model_id}
                </span>
                {matchSession.llm.reasoning_effort ? (
                  <span
                    className="hud-model-tag hud-model-tag--effort"
                    data-hud-llm-reasoning={matchSession.llm.reasoning_effort}
                  >
                    {matchSession.llm.reasoning_effort.toUpperCase()}
                  </span>
                ) : null}
                {matchSession.llm.endpoint_kind === 'custom' &&
                matchSession.llm.provider_id !== 'custom' ? (
                  <span className="hud-model-tag hud-model-tag--custom" data-hud-llm-endpoint="custom">
                    CUSTOM
                  </span>
                ) : null}
              </span>
            ) : null}
            {canChangeModel ? (
              <button
                type="button"
                className="hud-change-model-btn"
                onClick={onChangeModel}
                data-hud-action="change-model"
                tabIndex={visible ? 0 : -1}
                title="关闭当前对局并切换模型或厂商配置"
              >
                CHANGE MODEL · 切换模型
              </button>
            ) : null}
          </div>
        </div>

        {/* Top-Right: Authoritative score + future progressive bonus hook */}
        <div className="hud-corner hud-corner--tr" data-hud-zone="top-right">
          <span className="hud-eyebrow">SCORE</span>
          <div className="hud-score-row">
            {telemetry.scoreBonusDelta && telemetry.scoreBonusDelta > 0 ? (
              <span
                key={telemetry.scoreBonusSeq}
                className="hud-score-bonus"
                aria-live="polite"
              >
                +{telemetry.scoreBonusDelta}
              </span>
            ) : null}
            <span className="hud-score-value">{telemetry.score}</span>
          </div>
        </div>
      </div>

      {showBoardStatus ? (
        <div className="hud-init-dock hud-initialize" data-hud-zone="bottom-center" style={initAnchorStyle}
          data-init-state={showInitDock
            ? initializeSucceeded ? 'success' : initBusy ? 'busy' : matchSession.phase === 'error' ? 'error' : 'standby'
            : undefined}>
          <p className="hud-initialize__status" role="status">{initStatus}</p>
          {isStandby && matchSession.phase === 'error' && matchSession.errorMessage ? (
            <p className="hud-init-error" role="status" aria-live="polite" data-hud-error="true">
              {matchSession.errorMessage}
            </p>
          ) : null}
          {showInitDock && <button
            type="button"
            className="hud-btn hud-initialize__button"
            disabled={initDisabled}
            aria-busy={initBusy}
            aria-disabled={initDisabled}
            onClick={onInitializeMatch}
            data-hud-action="initialize"
            onAnimationEnd={event => {
              if (event.target === event.currentTarget && event.animationName === 'hud-initialize-success') {
                setFinishedFeedback(matchSession.gameId);
              }
            }}
            tabIndex={visible && !initDisabled ? 0 : -1}
          >
            <span className="hud-control__labels">
              <span>{initButtonLabel}</span>
              <span lang="zh-CN">{initializeSucceeded ? '初始化完成' : '初始化实验'}</span>
            </span>
          </button>}
        </div>
      ) : null}

      {ai?.error || ai?.checking || ai?.decision?.failure || aiFailedFallback ? (
        <div className="hud-init-dock" data-hud-zone="bottom-center">
          <p className="hud-init-error hud-move-status" role="status">
            {ai?.checking
              ? '正在核对后端对局状态…'
              : ai?.error ?? ai?.decision?.failure?.message ?? '对局已因异常终止，请新建对局'}
          </p>
          {ai?.canRecover && !ai.checking && aiLive ? (
            <button type="button" className="hud-btn hud-btn--init hud-btn--active"
              data-hud-action="check-ai-state" onClick={onRecoverAiSession}>
              CHECK GAME STATE
            </button>
          ) : null}
        </div>
      ) : null}

      {showMoveStatus ? (
        <div className="hud-init-dock" data-hud-zone="bottom-center">
          <p className="hud-init-error hud-move-status" role="status">
            {matchSession.moveStatus === 'checking' ? '正在核对后端对局状态…' : matchSession.moveMessage}
          </p>
          {matchSession.moveStatus === 'unsynced' ? (
            <button
              type="button"
              className="hud-btn hud-btn--init hud-btn--active"
              data-hud-action="check-state"
              onClick={onRetryMoveState}
            >
              CHECK GAME STATE
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="gameplay-hud__bottom">
        {/* Bottom-Left: Session controls */}
        <div className="hud-corner hud-corner--bl" data-hud-zone="bottom-left">
          <div className="hud-control-strip hud-control-rail" role="group" aria-label="对局控制">
            <button
              type="button"
              className={`hud-btn${canControl ? ' hud-btn--active' : ''}`}
              disabled={!canControl}
              aria-busy={ai?.changingControl ?? false}
              data-hud-action="pause"
              onClick={onToggleAiPause}
              tabIndex={visible && canControl ? 0 : -1}
            >
              <span className="hud-control__labels"><span>{ai?.runState === 'paused' ? 'RESUME' : 'PAUSE'}</span>
                <span lang="zh-CN">{ai?.changingControl ? '正在同步' : ai?.runState === 'paused' ? '继续运行' : '暂停'}</span>
              </span>
            </button>
            <button
              type="button"
              className={`hud-btn${canRestart ? ' hud-btn--active' : ''}`}
              disabled={!canRestart}
              title={canRestart ? '重开对局' : '对局启动后可用'}
              onClick={onRestart}
              data-hud-action="restart"
              tabIndex={visible && canRestart ? 0 : -1}
            >
              <span className="hud-control__labels"><span>RESTART</span><span lang="zh-CN">重新开始</span></span>
            </button>
            <button
              type="button"
              className="hud-btn hud-btn--active"
              onClick={onExit}
              data-hud-action="exit"
              title="返回首页 10×10 初始方碑"
              tabIndex={visible ? 0 : -1}
            >
              <span className="hud-control__labels"><span>EXIT</span><span lang="zh-CN">退出对局</span></span>
            </button>
          </div>
        </div>

        {/* Bottom-Right: AI-exclusive controls (STRICTLY hidden in Human Player mode!) */}
        {isAiMode ? (
          <div className="hud-corner hud-corner--br" data-hud-zone="bottom-right">
            <div className="hud-control-strip hud-optical-controls" role="group" aria-label="AI 运行与分析控制">
              <button
                type="button"
                className={`hud-btn${canStep ? ' hud-btn--active' : ''}`}
                disabled={!canStep}
                aria-busy={Boolean(ai?.singleStep)}
                data-hud-action="single-step"
                onClick={onStepAiOnce}
                tabIndex={visible && canStep ? 0 : -1}
              >
                <span className="hud-control__labels"><span>SINGLE STEP</span><span lang="zh-CN">单步执行</span></span>
              </button>
              <button
                type="button"
                className={`hud-btn${aiLive ? ' hud-btn--active' : ''}`}
                disabled={!aiLive}
                data-hud-action="speed"
                onClick={onCycleAiSpeed}
                tabIndex={visible && aiLive ? 0 : -1}
              >
                <span className="hud-control__labels"><span>SPEED · {(ai?.speed ?? 1).toFixed(1)}×</span><span lang="zh-CN">运行速度</span></span>
              </button>
              <button
                type="button"
                className={`hud-btn hud-scanner${canToggleXRay ? ' hud-btn--active' : ''}${xrayActive ? ' hud-btn--xray-on' : ''}`}
                disabled={!canToggleXRay}
                aria-disabled={!canToggleXRay}
                aria-pressed={xrayActive}
                aria-busy={xray?.viewState === 'ENTERING_XRAY' || xray?.viewState === 'EXITING_XRAY'}
                data-hud-action="xray"
                onClick={onToggleXRay}
                title={
                  xrayActive
                    ? '退出 X-RAY（Digital Reality Collapse 恢复三维材质视图）'
                    : canToggleXRay
                      ? '进入 X-RAY 只读 AI 分析观察视图（不自动暂停对局）'
                      : '对局初始化启动后可用'
                }
                tabIndex={visible && canToggleXRay ? 0 : -1}
              >
                <span className="hud-scanner__reticle" aria-hidden="true" />
                <span className="hud-control__labels"><span>{xrayButtonLabel}</span>
                  <span lang="zh-CN">{xrayActive && xray?.viewState !== 'ENTERING_XRAY' ? '退出透视' : '决策透视'}</span>
                </span>
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
