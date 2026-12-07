import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { BackendMove, BackendPieceShape } from '../engine/gameApiClient';
import {
  formatRunStateBilingual,
  XRAY_BILINGUAL,
} from '../engine/xrayBilingual';
import {
  formatPlainQNumber,
  QAnalysisObservationController,
  type QAnalysisObservationSnapshot,
  type QAnalysisRecordSource,
  type QSlotDisplayStats,
} from '../engine/xrayQAnalysis';
import { XRAY_CONFIG, type XRayUiSnapshot } from '../engine/xrayView';
import {
  LlmEnvironmentLabel, LlmGhostOverlay, LlmObservationSummary, useLlmXRay, XRayLlmTracePanel,
} from './XRayLlmTrace';
import { XRayQHeatmapOverlay } from './XRayQHeatmapOverlay';
import { XRayQRightPanels } from './XRayQRightPanels';

interface XRayAnalysisOverlayProps {
  readonly snapshot: XRayUiSnapshot;
  readonly onToggleDrawer: () => void;
}

/**
 * Renders a restrained 4×4 scientific micro-grid with the exact real piece shape/orientation
 * (never rotated, flipped, or substituted).
 */
function PieceMicroGrid4x4({
  piece,
  slotIndex,
  isAiSelectedSlot,
  isActiveSlot,
}: {
  readonly piece: BackendPieceShape;
  readonly slotIndex: number;
  readonly isAiSelectedSlot: boolean;
  readonly isActiveSlot: boolean;
}) {
  let maxR = 0;
  let maxC = 0;
  for (const [r, c] of piece) {
    if (r > maxR) maxR = r;
    if (c > maxC) maxC = c;
  }
  const rows = maxR + 1;
  const cols = maxC + 1;
  const occupiedSet = new Set(piece.map(([r, c]) => `${r},${c}`));
  const shiftR = Math.floor((4 - rows) / 2);
  const shiftC = Math.floor((4 - cols) / 2);
  const cell = 15;
  const gap = 2;
  const pad = 5;
  const size = 4 * cell + 3 * gap + pad * 2; // 76px native coordinate box matching REV.1.2 baseline!

  return (
    <div
      className={`xray-slot-rev1__preview${isAiSelectedSlot ? ' is-ai' : ''}${isActiveSlot ? ' is-active' : ''}`}
      data-xray-microgrid="4x4"
    >
      <svg
        className="xray-slot-rev1__svg"
        viewBox={`0 0 ${size} ${size}`}
        aria-label={`候选方块 ${slotIndex + 1}（${piece.length} 格，4×4 微型网格）`}
      >
        {Array.from({ length: 4 }, (_, gr) =>
          Array.from({ length: 4 }, (_, gc) => {
            const pr = gr - shiftR;
            const pc = gc - shiftC;
            const isCell = occupiedSet.has(`${pr},${pc}`);
            return (
              <rect
                key={`${gr}-${gc}`}
                x={pad + gc * (cell + gap)}
                y={pad + gr * (cell + gap)}
                width={cell}
                height={cell}
                rx="1.5"
                className={isCell ? 'xray-slot-rev1__cell is-filled' : 'xray-slot-rev1__cell is-bg'}
              />
            );
          })
        )}
      </svg>
    </div>
  );
}

/**
 * REV.1.2 Candidate Analysis Card (Q-learning) & Preserved P3.1 Candidate Preview (LLM).
 * - Internal side-by-side layout: left 4×4 micro-grid + right MAX Q / LEGAL ANCHORS / CELLS / GLOBAL RANK.
 * - Bottom fixed-denominator `/100` legal anchor ratio bar (100 potential anchors on 10×10 board).
 * - Distinct low-brightness dashed EMPTY SLOT vs valid-piece-with-0-legal-anchors state.
 */
function CandidateAnalysisCard({
  piece,
  slotIndex,
  isQLearning,
  stat,
  hasAnalysis,
  isActiveSlot,
  isAiSelectedSlot,
  selectable,
  compactMode,
  onSelect,
}: {
  readonly piece: BackendPieceShape | null;
  readonly slotIndex: number;
  readonly isQLearning: boolean;
  readonly stat: QSlotDisplayStats | null;
  readonly hasAnalysis: boolean;
  readonly isActiveSlot: boolean;
  readonly isAiSelectedSlot: boolean;
  readonly selectable: boolean;
  readonly compactMode: boolean;
  readonly onSelect?: () => void;
}) {
  const slotLabelEn = `P${slotIndex + 1}`;
  const slotLabelFullEn = `SLOT ${slotIndex}`;
  const slotLabelZh = `${XRAY_BILINGUAL.piece.zh}${slotIndex + 1}`;
  const isEmptySlot = !piece || piece.length === 0;
  const cellCount = piece ? piece.length : 0;
  const legalCount = stat ? stat.legalCount : null;
  const isZeroLegal = !isEmptySlot && hasAnalysis && legalCount === 0;
  const ratioPct = stat ? Math.min(100, Math.max(0, stat.legalRatioTo100 * 100)) : 0;

  if (!isQLearning) {
    // Reuse the exact candidate shape and orientation in LLM mode.
    return (
      <div
        className={`xray-slot${isEmptySlot ? ' is-empty' : ' is-present'}`}
        data-xray-candidate-slot={slotIndex}
        data-xray-candidate-present={isEmptySlot ? 'false' : 'true'}
        data-xray-candidate-cells={cellCount}
      >
        <div className="xray-slot__head">
          <span className="xray-slot__id">
            {slotLabelFullEn} <em className="xray-zh-inline">槽位 {slotIndex}</em>
          </span>
          <span className="xray-slot__meta">
            {isEmptySlot ? XRAY_BILINGUAL.emptySlot.zh : `${cellCount} CELLS · 格`}
          </span>
        </div>
        {isEmptySlot ? (
          <div className="xray-slot__empty-box">
            {XRAY_BILINGUAL.emptySlot.en} · {XRAY_BILINGUAL.emptySlot.zh}
          </div>
        ) : (
          <div className="xray-slot__svg-wrap">
            <PieceMicroGrid4x4
              piece={piece}
              slotIndex={slotIndex}
              isAiSelectedSlot={false}
              isActiveSlot={false}
            />
          </div>
        )}
      </div>
    );
  }

  const classes = [
    'xray-slot',
    'xray-slot-rev1',
    isEmptySlot ? 'is-empty is-empty-dashed' : 'is-present',
    isZeroLegal ? 'is-zero-legal' : '',
    isActiveSlot ? 'is-selected-slot' : '',
    isAiSelectedSlot ? 'is-ai-slot' : '',
    selectable ? 'is-interactive' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type="button"
      className={classes}
      disabled={!selectable}
      onClick={onSelect}
      data-xray-candidate-slot={slotIndex}
      data-xray-candidate-present={isEmptySlot ? 'false' : 'true'}
      data-xray-candidate-empty-slot={isEmptySlot ? 'true' : 'false'}
      data-xray-candidate-zero-legal={isZeroLegal ? 'true' : 'false'}
      data-xray-candidate-cells={cellCount}
      data-xray-candidate-legal-count={legalCount ?? ''}
      data-xray-candidate-max-q={stat?.maxQ !== null && stat?.maxQ !== undefined ? String(stat.maxQ) : ''}
      data-xray-candidate-global-rank={
        stat?.globalRank !== null && stat?.globalRank !== undefined ? String(stat.globalRank) : ''
      }
      data-xray-candidate-ratio-100={stat ? String(stat.legalRatioTo100) : ''}
    >
      {/* Top Row: Slot Identity + Independent Coexisting AI / Inspect Badges */}
      <div className="xray-slot-rev1__head">
        <span className="xray-slot-rev1__id">
          {compactMode ? slotLabelEn : slotLabelFullEn}{' '}
          <em className="xray-zh-inline">{slotLabelZh}</em>
        </span>
        <span className="xray-slot-rev1__badges">
          {isAiSelectedSlot ? (
            <span className="xray-q-mini-tag is-ai" data-xray-slot-ai="true">
              {compactMode ? 'AI' : 'AI实选'}
            </span>
          ) : null}
          {isActiveSlot ? (
            <span className="xray-q-mini-tag is-inspect" data-xray-slot-active="true">
              {compactMode ? '观' : '观察中'}
            </span>
          ) : null}
          {isZeroLegal ? (
            <span className="xray-q-mini-tag is-zero" data-xray-slot-zero-legal="true">
              无合法
            </span>
          ) : null}
        </span>
      </div>

      {isEmptySlot ? (
        /* Low-brightness dashed Empty Slot (NEVER fakes MAX Q, Global Rank, or 0% bar!) */
        <div className="xray-slot-rev1__empty" data-xray-slot-empty-banner="true">
          <span className="xray-slot-rev1__empty-en">{XRAY_BILINGUAL.emptySlot.en}</span>
          <span className="xray-slot-rev1__empty-zh">{XRAY_BILINGUAL.emptySlot.zh}（已放置）</span>
        </div>
      ) : (
        <>
          {/* Side-by-Side Internal Layout: Left 4×4 Micro-Grid | Right Real Analysis Metrics */}
          <div className="xray-slot-rev1__body" data-xray-slot-side-by-side="true">
            <PieceMicroGrid4x4
              piece={piece}
              slotIndex={slotIndex}
              isAiSelectedSlot={isAiSelectedSlot}
              isActiveSlot={isActiveSlot}
            />

            <div className="xray-slot-rev1__metrics">
              <div className="xray-slot-rev1__metric is-maxq">
                <span className="xray-slot-rev1__m-k">
                  {compactMode ? '最高Q' : `${XRAY_BILINGUAL.maxQ.en} ${XRAY_BILINGUAL.maxQ.zh}`}
                </span>
                <strong
                  className={`xray-slot-rev1__m-v${isZeroLegal || !hasAnalysis ? ' is-muted' : ''}`}
                  data-xray-slot-max-q-text="true"
                >
                  {!hasAnalysis
                    ? '等待中'
                    : stat?.maxQ !== null && stat?.maxQ !== undefined
                      ? formatPlainQNumber(stat.maxQ, 2)
                      : '不可用'}
                </strong>
              </div>

              <div className="xray-slot-rev1__metric-grid">
                <div className="xray-slot-rev1__metric">
                  <span className="xray-slot-rev1__m-k">
                    <span className="xray-m-k--wide">{XRAY_BILINGUAL.legalAnchors.zh}</span>
                    <span className="xray-m-k--compact">锚点</span>
                  </span>
                  <span className="xray-slot-rev1__m-v" data-xray-slot-legal-text="true">
                    {hasAnalysis && legalCount !== null ? legalCount : '—'}
                  </span>
                </div>
                <div className="xray-slot-rev1__metric">
                  <span className="xray-slot-rev1__m-k">
                    <span className="xray-m-k--wide">{XRAY_BILINGUAL.cells.zh}</span>
                    <span className="xray-m-k--compact">格数</span>
                  </span>
                  <span className="xray-slot-rev1__m-v" data-xray-slot-cells-text="true">
                    {cellCount}
                  </span>
                </div>
                <div className="xray-slot-rev1__metric">
                  <span className="xray-slot-rev1__m-k">
                    <span className="xray-m-k--wide">{XRAY_BILINGUAL.globalRank.zh}</span>
                    <span className="xray-m-k--compact">排名</span>
                  </span>
                  <span className="xray-slot-rev1__m-v is-rank" data-xray-slot-rank-text="true">
                    {stat?.globalRank !== null && stat?.globalRank !== undefined
                      ? `#${stat.globalRank}`
                      : '—'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Fixed-Denominator /100 Legal Anchor Ratio Bar (strictly slot_counts[i] / 100) */}
          <div className="xray-slot-rev1__ratio" data-xray-slot-ratio-bar="true">
            <div className="xray-slot-rev1__ratio-head">
              <span className="xray-slot-rev1__ratio-label">
                {isZeroLegal ? XRAY_BILINGUAL.noLegalActions.zh : '锚点占比 /100'}
              </span>
              <span className="xray-slot-rev1__ratio-val">
                {hasAnalysis && legalCount !== null ? `${legalCount}/100` : '—/100'}
              </span>
            </div>
            <div className="xray-slot-rev1__ratio-track" aria-hidden="true">
              <span
                className={`xray-slot-rev1__ratio-fill${isZeroLegal ? ' is-zero' : ''}`}
                style={{ width: `${hasAnalysis ? ratioPct : 0}%` }}
              />
            </div>
          </div>
        </>
      )}
    </button>
  );
}

/**
 * MC-009-P3.1 + MC-010-P3.2 + REV.1 — Authoritative Read-Only X-RAY Analysis Space (XR.2 / XR.4 / XR.6).
 *
 * - Preserves exact 14% / 53% / 25% / 8% default & 10% / 42% / 40% / 8% (420ms) drawer ratios.
 * - Q-learning mode presents REV.1.1–REV.1.4 scientific visualizations driven by one single
 *   authoritative Q-analysis record (zero recomputation, zero authority mutation).
 * - LLM mode observes the public execution trace and projects read-only tool targets.
 */
export function XRayAnalysisOverlay({ snapshot, onToggleDrawer }: XRayAnalysisOverlayProps) {
  const llm = useLlmXRay(snapshot);
  const controllerRef = useRef<QAnalysisObservationController | null>(null);
  const [qSnapshot, setQSnapshot] = useState<QAnalysisObservationSnapshot | null>(null);

  if (!controllerRef.current) {
    controllerRef.current = new QAnalysisObservationController((next) => {
      setQSnapshot(next);
    });
  }

  const latestQObsRef = useRef(snapshot.observation);
  latestQObsRef.current = snapshot.observation;

  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    ctrl.sync(snapshot.active, latestQObsRef.current);
  }, [
    snapshot.active,
    snapshot.observation.mode,
    snapshot.observation.gameId,
    snapshot.observation.lifecycleId,
    snapshot.observation.runState,
    snapshot.observation.stateVersion,
    snapshot.observation.decisionId,
    snapshot.observation.decisionStateVersion,
    snapshot.observation.decisionStatus,
    snapshot.observation.lastCommitDecisionId,
    snapshot.observation.lastCommitFromVersion,
    snapshot.observation.hasModelBindingFailure,
  ]);

  useEffect(() => {
    return () => {
      controllerRef.current?.dispose();
      controllerRef.current = null;
    };
  }, []);

  const handleSelectSlot = useCallback((slotIndex: 0 | 1 | 2) => {
    controllerRef.current?.selectCandidateSlot(slotIndex);
  }, []);

  const handleHoverAnchor = useCallback((row: number | null, col: number | null) => {
    controllerRef.current?.hoverAnchor(row, col);
  }, []);

  const handleLocateTop5 = useCallback((action: BackendMove) => {
    controllerRef.current?.locateTop5Action(action);
  }, []);

  const handleSelectRecordSource = useCallback((source: QAnalysisRecordSource) => {
    controllerRef.current?.selectRecordSource(source);
  }, []);

  const handleFocusAiSelected = useCallback(() => {
    controllerRef.current?.focusAiSelectedAction();
  }, []);

  if (!snapshot.active) return null;

  const obs = snapshot.observation;
  const isQLearning = obs.mode === 'q_learning';
  const isLlm = obs.mode === 'llm';
  if (!isQLearning && !isLlm) return null;

  const liveQSnapshot = qSnapshot ?? controllerRef.current.getSnapshot();
  const activeIndexed = isQLearning ? (liveQSnapshot.activeRecord?.indexed ?? null) : null;
  const activeAnalysis = activeIndexed?.analysis ?? null;

  const isEntering = snapshot.viewState === 'ENTERING_XRAY';
  const isExiting = snapshot.viewState === 'EXITING_XRAY';
  const isSettled = snapshot.viewState === 'XRAY';

  // Smooth fade synchronized with XR.1 Hybrid Scan enter & XR.7 Digital Reality Collapse exit
  const overlayOpacity = isEntering
    ? Math.max(0, Math.min(1, (snapshot.transitionProgress - 0.18) / 0.72))
    : isExiting
      ? Math.max(0, Math.min(1, 1 - snapshot.transitionProgress * 1.15))
      : 1;

  const layout = snapshot.drawerExpanded
    ? XRAY_CONFIG.confirmed.layoutExpanded
    : XRAY_CONFIG.confirmed.layoutDefault;

  const rootStyle = {
    '--xray-left-w': `${layout.leftPct}vw`,
    '--xray-center-w': `${layout.centerPct}vw`,
    '--xray-right-w': `${layout.rightPct}vw`,
    '--xray-drawer-ms': `${snapshot.reducedMotion ? XRAY_CONFIG.provisional.reducedMotionDrawerMs : XRAY_CONFIG.confirmed.drawerTransitionMs}ms`,
    opacity: overlayOpacity,
  } as CSSProperties;

  const runBilingual = formatRunStateBilingual(obs.runState);
  // Strictly source candidate slots, occupancy, executed steps & version from `activeAnalysis` when Q-analysis is active!
  const displayedPieces = isLlm ? llm.pieces : activeAnalysis ? activeAnalysis.state.available_pieces : obs.availablePieces;
  const displayedOccupied = activeAnalysis ? activeAnalysis.occupied_cells : obs.occupiedCells;
  const displayedSteps = activeAnalysis ? activeAnalysis.successful_steps : obs.successfulSteps;
  const displayedVersion = activeAnalysis ? activeAnalysis.state_version : (obs.stateVersion ?? 0);

  return (
    <section
      className={`xray-overlay${isSettled ? ' is-settled' : ''}${snapshot.drawerExpanded ? ' is-drawer-expanded' : ''}${snapshot.reducedMotion ? ' is-reduced-motion' : ''}`}
      style={rootStyle}
      aria-label="X-RAY 只读 AI 分析空间"
      data-xray-overlay="true"
      data-xray-view-state={snapshot.viewState}
      data-xray-mode={obs.mode}
      data-xray-drawer={snapshot.drawerExpanded ? 'expanded' : 'default'}
      data-xray-layout={`${layout.leftPct}/${layout.centerPct}/${layout.rightPct}/${layout.gutterPct}`}
    >
      {/* Projected 10×10 Numeric Q-Value Field Overlay aligned 1:1 with the real Three.js board */}
      {isQLearning ? (
        <XRayQHeatmapOverlay
          viewState={snapshot.viewState}
          boardScreenRect={snapshot.boardScreenRect}
          qSnapshot={liveQSnapshot}
          onHoverAnchor={handleHoverAnchor}
        />
      ) : <LlmGhostOverlay view={llm} snapshot={snapshot} />}

      <div className="xray-grid">
        {/* LEFT COLUMN (14% default / 10% expanded) */}
        <aside className="xray-col xray-col--left" data-xray-col="left">
          <header className="xray-panel-header">
            <div className="xray-panel-header__titles">
              <span className="xray-panel-header__title">
                {isQLearning ? XRAY_BILINGUAL.actionSpace.en : XRAY_BILINGUAL.observation.en}
              </span>
              <span className="xray-panel-header__zh">
                {isQLearning ? XRAY_BILINGUAL.actionSpace.zh : XRAY_BILINGUAL.observation.zh}
              </span>
            </div>
            <span className="xray-panel-header__tag" data-xray-run-badge={runBilingual.en}>
              {runBilingual.en} · {snapshot.drawerExpanded ? runBilingual.compactZh : runBilingual.zh}
            </span>
          </header>

          {isQLearning ? (
            <div className="xray-left-subcap">
              <span>{XRAY_BILINGUAL.availablePieces.zh}</span>
              <span>{liveQSnapshot.canInspectFreely ? '暂停可切槽' : '只读跟随'}</span>
            </div>
          ) : null}

          {displayedPieces && <div className="xray-candidates xray-candidates--rev1" data-xray-candidates="true">
            {([0, 1, 2] as const).map((slotIdx) => (
              <CandidateAnalysisCard
                key={slotIdx}
                slotIndex={slotIdx}
                piece={displayedPieces[slotIdx] ?? null}
                isQLearning={isQLearning}
                stat={activeIndexed ? activeIndexed.slotStats[slotIdx] : null}
                hasAnalysis={Boolean(activeAnalysis)}
                isActiveSlot={isQLearning && liveQSnapshot.activeSlotIndex === slotIdx}
                isAiSelectedSlot={
                  isQLearning && liveQSnapshot.actualSelectedAction?.piece_index === slotIdx
                }
                selectable={isQLearning && isSettled && liveQSnapshot.canInspectFreely}
                compactMode={snapshot.drawerExpanded}
                onSelect={() => handleSelectSlot(slotIdx)}
              />
            ))}
          </div>}

          {isQLearning ? (
            <div className="xray-left-denom-note" data-xray-denom-note="true">
              {XRAY_BILINGUAL.anchorDenominatorNote}
            </div>
          ) : null}

          {isQLearning ? <div className="xray-env-summary xray-env-summary--rev1" data-xray-env-summary="true">
            <div className="xray-kv">
              <span className="xray-kv__k">
                OCC <em className="xray-zh-k">{snapshot.drawerExpanded ? '占用' : XRAY_BILINGUAL.occupancy.zh}</em>
              </span>
              <span className="xray-kv__v" data-xray-field="occupancy">
                {displayedOccupied}%
              </span>
            </div>
            <div className="xray-kv">
              <span className="xray-kv__k">
                STEPS <em className="xray-zh-k">{snapshot.drawerExpanded ? '步数' : XRAY_BILINGUAL.executedSteps.zh}</em>
              </span>
              <span className="xray-kv__v" data-xray-field="steps">
                {displayedSteps}
              </span>
            </div>
            {isQLearning ? (
              <div className="xray-kv">
                <span className="xray-kv__k">
                  LEGAL <em className="xray-zh-k">{snapshot.drawerExpanded ? '总合法' : XRAY_BILINGUAL.totalLegalActions.zh}</em>
                </span>
                <span
                  className={`xray-kv__v${activeAnalysis ? '' : ' is-pending'}`}
                  data-xray-field="legal-count"
                >
                  {activeAnalysis ? activeAnalysis.legal_count : '等待中'}
                </span>
              </div>
            ) : null}
            <div className="xray-kv">
              <span className="xray-kv__k">
                VER <em className="xray-zh-k">
                  {liveQSnapshot.isHistoricalBoard
                    ? snapshot.drawerExpanded ? '历史' : '历史输入版'
                    : snapshot.drawerExpanded ? '版本' : XRAY_BILINGUAL.observationVersion.zh}
                </em>
              </span>
              <span
                className={`xray-kv__v${liveQSnapshot.isHistoricalBoard ? ' is-historical-ver' : ''}`}
                data-xray-field="version"
              >
                v{displayedVersion}
              </span>
            </div>
          </div> : <LlmObservationSummary view={llm} snapshot={snapshot} />}
        </aside>

        {/* CENTER COLUMN (53% default / 42% expanded) — Transparent aperture directly framing the real 90° Three.js board */}
        <div className="xray-col xray-col--center" data-xray-col="center">
          <div className="xray-center-bar">
            <span className="xray-center-bar__title">
              {isQLearning
                ? `${XRAY_BILINGUAL.qValueField.en} · ${XRAY_BILINGUAL.qValueField.zh}`
                : `${XRAY_BILINGUAL.environment.en} · ${XRAY_BILINGUAL.environment.zh}`}
            </span>
            <span className="xray-center-bar__sep" aria-hidden="true">
              ·
            </span>
            <span className="xray-center-bar__status">
              {isQLearning
                ? activeAnalysis
                  ? `方块 ${liveQSnapshot.activeSlotIndex + 1} 合法锚点 ${activeAnalysis.slot_counts[liveQSnapshot.activeSlotIndex]} / 总合法 ${activeAnalysis.legal_count}（${XRAY_BILINGUAL.readOnlyAnalysis.zh}）`
                  : `${XRAY_BILINGUAL.waitingForAnalysis.zh}（实时权威 10×10 棋盘）`
                : <LlmEnvironmentLabel view={llm} snapshot={snapshot} />}
            </span>
          </div>
          <div className="xray-center-aperture" aria-hidden="true" />
        </div>

        {/* RIGHT COLUMN (25% default / 40% expanded) */}
        <aside className="xray-col xray-col--right" data-xray-col="right">
          <header className="xray-panel-header">
            <div className="xray-panel-header__titles">
              <span className="xray-panel-header__title">
                {isQLearning ? XRAY_BILINGUAL.featureAnalysis.en : XRAY_BILINGUAL.agentTrace.en}
              </span>
              <span className="xray-panel-header__zh">
                {isQLearning ? XRAY_BILINGUAL.featureAnalysis.zh : XRAY_BILINGUAL.agentTrace.zh}
              </span>
            </div>
            <button
              type="button"
              className="xray-drawer-btn"
              disabled={!isSettled}
              onClick={onToggleDrawer}
              data-xray-action="toggle-drawer"
              aria-expanded={snapshot.drawerExpanded}
              title="切换自适应详情抽屉空间分配（14/53/25 ↔ 10/42/40，不暂停对局）"
            >
              {snapshot.drawerExpanded
                ? `${XRAY_BILINGUAL.detailCollapse.en} ${XRAY_BILINGUAL.detailCollapse.zh}`
                : `${XRAY_BILINGUAL.detailExpand.en} ${XRAY_BILINGUAL.detailExpand.zh}`}
            </button>
          </header>

          {isQLearning ? (
            <XRayQRightPanels
              obs={obs}
              qSnapshot={liveQSnapshot}
              drawerExpanded={snapshot.drawerExpanded}
              onSelectRecordSource={handleSelectRecordSource}
              onLocateTop5={handleLocateTop5}
              onFocusAiSelected={handleFocusAiSelected}
            />
          ) : <XRayLlmTracePanel view={llm} snapshot={snapshot} />}
        </aside>
      </div>
    </section>
  );
}
