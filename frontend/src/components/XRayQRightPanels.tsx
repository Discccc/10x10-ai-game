import type { BackendMove, BackendPieceShape } from '../engine/gameApiClient';
import {
  formatDecisionStatusBilingual,
  getQFeatureBilingual,
  XRAY_BILINGUAL,
} from '../engine/xrayBilingual';
import {
  computeContributionTotals,
  formatPlainQNumber,
  formatSignedQNumber,
  mapQValueToHeatmapColor,
  sameQAction,
  type QAnalysisObservationSnapshot,
  type QAnalysisRecordSource,
} from '../engine/xrayQAnalysis';
import type { XRayObservationContext } from '../engine/xrayView';

interface XRayQRightPanelsProps {
  readonly obs: XRayObservationContext;
  readonly qSnapshot: QAnalysisObservationSnapshot;
  readonly drawerExpanded: boolean;
  readonly onSelectRecordSource: (source: QAnalysisRecordSource) => void;
  readonly onLocateTop5: (action: BackendMove) => void;
  readonly onFocusAiSelected: () => void;
}

/** Miniature 4×4 SVG matching the exact real piece of the inspected action (§7.2). */
function InspectedPieceMiniSvg({
  piece,
  pieceIndex,
}: {
  readonly piece: BackendPieceShape | null;
  readonly pieceIndex: number;
}) {
  if (!piece || piece.length === 0) return null;
  let maxR = 0;
  let maxC = 0;
  for (const [r, c] of piece) {
    if (r > maxR) maxR = r;
    if (c > maxC) maxC = c;
  }
  const occupiedSet = new Set(piece.map(([r, c]) => `${r},${c}`));
  const shiftR = Math.floor((4 - (maxR + 1)) / 2);
  const shiftC = Math.floor((4 - (maxC + 1)) / 2);
  const cell = 8;
  const gap = 1.5;
  const pad = 3;
  const size = 4 * cell + 3 * gap + pad * 2;

  return (
    <div className="xray-q-hero-piece" data-xray-hero-piece={pieceIndex}>
      <svg
        className="xray-q-hero-piece__svg"
        viewBox={`0 0 ${size} ${size}`}
        aria-label={`当前分析方块 ${pieceIndex + 1} 形状预览`}
      >
        {Array.from({ length: 4 }, (_, gr) =>
          Array.from({ length: 4 }, (_, gc) => {
            const isCell = occupiedSet.has(`${gr - shiftR},${gc - shiftC}`);
            return (
              <rect
                key={`${gr}-${gc}`}
                x={pad + gc * (cell + gap)}
                y={pad + gr * (cell + gap)}
                width={cell}
                height={cell}
                rx="1"
                className={isCell ? 'xray-q-hero-piece__cell is-filled' : 'xray-q-hero-piece__cell is-bg'}
              />
            );
          })
        )}
      </svg>
    </div>
  );
}

/**
 * MC-010-P3.2-REV.1.3 & REV.1.4 — Right Column Scientific Dashboard & Energy Trajectory.
 *
 * - REV.1.3: Large current analyzed Q-value + miniature piece SVG + AI SELECTED vs INSPECTED role;
 *   6-dim rows (48px / 13px / 10px baseline, 2-decimal weights) on a single shared zero-axis scale;
 *   raw unrounded POSITIVE TOTAL / NEGATIVE TOTAL; permanent concise Chinese Bias note;
 *   mathematical formula display & bottom final Q calculation equation STRICTLY CLOSED.
 * - REV.1.4: Frameless horizontal `B — Energy Trajectory` Top 5 (48px pitch, 5px end node radius)
 *   strictly using GLOBAL [q_min, q_max] (NEVER Top 5 local range), white-green diamond for AI Selected,
 *   cyan dashed outer ring for Inspected, raw ΔQ & raw IEEE-754 TIED detection, PAUSED click-to-locate.
 */
export function XRayQRightPanels({
  obs,
  qSnapshot,
  drawerExpanded,
  onSelectRecordSource,
  onLocateTop5,
  onFocusAiSelected,
}: XRayQRightPanelsProps) {
  const activeRecord = qSnapshot.activeRecord;
  const indexed = activeRecord?.indexed ?? null;
  const analysis = indexed?.analysis ?? null;
  const inspectedAction = qSnapshot.inspectedAction;
  const inspectedScored = qSnapshot.inspectedScored;
  const actualSelected = qSnapshot.actualSelectedAction;
  const isInspectingAiSelected =
    Boolean(inspectedAction && actualSelected && sameQAction(inspectedAction, actualSelected));
  const isPaused = obs.runState === 'paused';

  const statusBilingual = formatDecisionStatusBilingual(obs.decisionStatus);
  const hasCurrent = Boolean(qSnapshot.currentSlot);
  const hasLastCommitted = Boolean(qSnapshot.lastCommittedSlot);
  const showDualTabs =
    hasCurrent &&
    hasLastCommitted &&
    qSnapshot.currentSlot?.decisionId !== qSnapshot.lastCommittedSlot?.decisionId;

  // Single unified zero-axis symmetric scale across all 6 rows (raw unrounded contributions)
  let maxAbsContrib = 0;
  if (inspectedScored) {
    for (let i = 0; i < 6; i++) {
      const a = Math.abs(inspectedScored.contributions[i]);
      if (a > maxAbsContrib) maxAbsContrib = a;
    }
  }
  const allContribsZero = inspectedScored !== null && maxAbsContrib <= 1e-12;
  const contributionTotals = inspectedScored
    ? computeContributionTotals(inspectedScored.contributions)
    : null;

  const inspectedPieceShape =
    analysis && inspectedAction
      ? (analysis.state.available_pieces[inspectedAction.piece_index] ?? null)
      : null;

  const isInspectedInTop5 = Boolean(
    indexed &&
      inspectedAction &&
      indexed.energyTrajectory.some((entry) => sameQAction(entry.action, inspectedAction))
  );

  const durationDisplay =
    analysis?.decision_duration_ms !== null && analysis?.decision_duration_ms !== undefined
      ? `${analysis.decision_duration_ms.toFixed(2)} ms`
      : obs.decisionDurationMs !== null
        ? `${obs.decisionDurationMs.toFixed(2)} ms`
        : '—';

  const qMin = analysis?.q_min ?? null;
  const qMax = analysis?.q_max ?? null;

  return (
    <>
      {/* Authoritative Identity + Current vs Last Committed Record Strip */}
      <div className="xray-identity-strip xray-q-identity xray-q-identity--rev1" data-xray-identity="true">
        <div className="xray-q-source-row">
          <button
            type="button"
            className={`xray-q-source-tab${qSnapshot.activeSource === 'current' ? ' is-active' : ''}`}
            disabled={!isPaused || !hasCurrent}
            onClick={() => onSelectRecordSource('current')}
            data-xray-q-source-btn="current"
          >
            <span>CURRENT</span>
            <span className="xray-zh-inline">{XRAY_BILINGUAL.currentDecision.zh}</span>
          </button>
          <button
            type="button"
            className={`xray-q-source-tab${qSnapshot.activeSource === 'last_committed' ? ' is-active' : ''}`}
            disabled={!isPaused || !hasLastCommitted}
            onClick={() => onSelectRecordSource('last_committed')}
            data-xray-q-source-btn="last_committed"
          >
            <span>COMMITTED</span>
            <span className="xray-zh-inline">{XRAY_BILINGUAL.lastCommitted.zh}</span>
          </button>
        </div>

        {!showDualTabs && hasLastCommitted && hasCurrent ? (
          <div className="xray-q-shared-note">
            当前与最近成功提交指向同一步 · {XRAY_BILINGUAL.readOnlyAnalysis.zh}
          </div>
        ) : null}

        <div className="xray-q-meta-grid xray-q-meta-grid--rev1">
          <div className="xray-kv">
            <span className="xray-kv__k">
              MODEL <em className="xray-zh-k">{XRAY_BILINGUAL.model.zh}</em>
            </span>
            <span
              className="xray-kv__v"
              data-xray-field="model-id"
              data-xray-q-model={analysis?.model?.model_id ?? obs.model?.model_id ?? ''}
            >
              {(analysis?.model?.model_id ?? obs.model?.model_id ?? '—').toUpperCase()}
            </span>
          </div>
          <div className="xray-kv">
            <span className="xray-kv__k">
              STATE <em className="xray-zh-k">状态</em>
            </span>
            <span className="xray-kv__v" data-xray-field="decision-status">
              {statusBilingual.en} · {statusBilingual.compactZh ?? statusBilingual.zh}
            </span>
          </div>
          <div className="xray-kv">
            <span className="xray-kv__k">
              VER <em className="xray-zh-k">输入/当前</em>
            </span>
            <span
              className={`xray-kv__v${qSnapshot.isHistoricalBoard ? ' is-historical-ver' : ''}`}
              data-xray-field="version-pair"
            >
              v{analysis ? analysis.state_version : (obs.decisionStateVersion ?? '—')} / v
              {obs.stateVersion ?? 0}
            </span>
          </div>
          <div className="xray-kv">
            <span className="xray-kv__k">
              TIME <em className="xray-zh-k">{XRAY_BILINGUAL.decisionDuration.compactZh}</em>
            </span>
            <span className="xray-kv__v" data-xray-field="decision-duration">
              {durationDisplay}
            </span>
          </div>
        </div>
      </div>

      {/* Main Split: Top = REV.1.3 6-Dim Mathematical Dashboard | Bottom = REV.1.4 Energy Trajectory */}
      <div className="xray-right-split xray-q-right-split xray-q-right-split--rev1">
        {/* REV.1.3 — 6-Dim Feature Mathematical Analysis Dashboard (NO formula display, NO bottom equation!) */}
        <section
          className="xray-slot-panel xray-slot-panel--top xray-q-feature-panel xray-q-feature-panel--rev1"
          data-xray-section="feature-analysis"
          data-xray-formula-closed="true"
        >
          <div className="xray-q-sec-head">
            <div className="xray-subhead">
              <span>6-DIM FEATURES</span>
              <span className="xray-zh-sub">六维特征数学分析</span>
            </div>
            {qSnapshot.canInspectFreely && actualSelected && !isInspectingAiSelected ? (
              <button
                type="button"
                className="xray-q-back-ai-btn"
                onClick={onFocusAiSelected}
                data-xray-q-action="focus-ai-selected"
              >
                回到 AI 实选
              </button>
            ) : null}
          </div>

          {qSnapshot.hasModelBindingFailure && !analysis ? (
            <div className="xray-q-state-box is-error" data-xray-q-state="model-binding-invalid">
              <strong>MODEL BINDING INVALID · 对局模型绑定已失效，请新建对局</strong>
              <p>当前会话模型绑定已失效，未提交决策已停止分析跟随。</p>
            </div>
          ) : activeRecord?.status === 'error' && activeRecord.error && !analysis ? (
            <div
              className={`xray-q-state-box${activeRecord.error.retryable ? ' is-waiting' : ' is-error'}`}
              data-xray-q-state={activeRecord.error.code}
            >
              <strong>
                {activeRecord.error.en} · {activeRecord.error.zh}
              </strong>
              <p>{activeRecord.error.detailZh}</p>
            </div>
          ) : !analysis ? (
            <div className="xray-q-state-box is-waiting" data-xray-q-state="waiting">
              <strong>
                {XRAY_BILINGUAL.waitingForAnalysis.en} · {XRAY_BILINGUAL.waitingForAnalysis.zh}
              </strong>
              <p>
                {obs.decisionId
                  ? '正在读取真实后端 Q-analysis 决策分析数据…'
                  : '当前尚无已生成的 Q-learning 决策记录（恢复运行或单步后自动更新）。'}
              </p>
            </div>
          ) : analysis.legal_count === 0 ? (
            <div className="xray-q-state-box is-empty" data-xray-q-state="no-legal-actions">
              <strong>
                {XRAY_BILINGUAL.noLegalActions.en} · {XRAY_BILINGUAL.noLegalActions.zh}
              </strong>
              <p>当前三候选槽共有 0 个合法动作，无 Q 值与特征贡献可展示。</p>
            </div>
          ) : qSnapshot.hoveredInvalidAnchor ? (
            <div className="xray-q-state-box is-empty" data-xray-q-state="invalid-anchor">
              <strong>
                {XRAY_BILINGUAL.invalidAnchor.en} · {XRAY_BILINGUAL.invalidAnchor.zh}
              </strong>
              <p>
                锚点（行 {qSnapshot.hoveredInvalidAnchor.row + 1}，列{' '}
                {qSnapshot.hoveredInvalidAnchor.col + 1}）无法放置方块{' '}
                {qSnapshot.activeSlotIndex + 1}，不存在对应 Q 值与特征贡献。
              </p>
            </div>
          ) : inspectedAction && inspectedScored && contributionTotals ? (
            <>
              {/* Hero Strip: Miniature Piece + AI Selected vs Inspected Role + Large Prominent Q-Value */}
              <div className="xray-q-rev1-hero" data-xray-q-focus-strip="true">
                <div className="xray-q-rev1-hero__left">
                  <InspectedPieceMiniSvg
                    piece={inspectedPieceShape}
                    pieceIndex={inspectedAction.piece_index}
                  />
                  <div className="xray-q-focus-badges">
                    <span
                      className={`xray-q-role-badge${isInspectingAiSelected ? ' is-ai' : ' is-inspect'}`}
                      data-xray-q-focus-role={isInspectingAiSelected ? 'ai_selected' : 'inspected'}
                    >
                      {isInspectingAiSelected
                        ? `${XRAY_BILINGUAL.aiSelectedAction.en} · ${XRAY_BILINGUAL.aiSelectedAction.zh}`
                        : `${XRAY_BILINGUAL.inspectedAction.en} · 当前观察`}
                    </span>
                    <span className="xray-q-focus-coord" data-xray-q-focus-coord="true">
                      方块 {inspectedAction.piece_index + 1} · 行 {inspectedAction.anchor_row + 1} 列{' '}
                      {inspectedAction.anchor_col + 1}
                    </span>
                    {!isInspectingAiSelected && actualSelected ? (
                      <span className="xray-q-ai-ref-note" data-xray-q-ai-ref="true">
                        AI实际选择: 方块 {actualSelected.piece_index + 1}（行{' '}
                        {actualSelected.anchor_row + 1} 列 {actualSelected.anchor_col + 1}）
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="xray-q-rev1-hero__q">
                  <span className="xray-q-focus-q__label">
                    {isInspectingAiSelected ? 'AI实选 Q值' : '当前观察 Q值'}
                  </span>
                  <strong
                    className={`xray-q-rev1-hero__val${isInspectingAiSelected ? ' is-ai' : ' is-inspect'}`}
                    data-xray-q-focus-value={String(inspectedScored.q_value)}
                  >
                    {formatPlainQNumber(inspectedScored.q_value, 2)}
                  </strong>
                </div>
              </div>

              {/* Column Header with Permanent Bilingual Labels */}
              <div className="xray-q-feat-head xray-q-feat-head--rev1" aria-hidden="true">
                <span>特征 Feature</span>
                <span>权重 W</span>
                <span>特征值 Φ</span>
                <span>统一零轴贡献条</span>
                <span>贡献</span>
              </div>

              {/* 6-Dim Signed Zero-Axis Rows (48px row / 13px text / 10px bar baseline, 2-decimal weights) */}
              <div className="xray-q-feat-list xray-q-feat-list--rev1" data-xray-q-feature-list="true">
                {analysis.feature_names.map((rawName, idx) => {
                  const spec = getQFeatureBilingual(rawName);
                  const w = analysis.weights[idx];
                  const phi = inspectedScored.features[idx];
                  const contrib = inspectedScored.contributions[idx];
                  const isZero = Math.abs(contrib) <= 1e-12;
                  const pct =
                    allContribsZero || isZero || maxAbsContrib <= 1e-12
                      ? 0
                      : Math.min(100, (Math.abs(contrib) / maxAbsContrib) * 100);
                  const dirClass = isZero ? 'is-zero' : contrib > 0 ? 'is-pos' : 'is-neg';

                  return (
                    <div
                      key={rawName}
                      className={`xray-q-feat-row xray-q-feat-row--rev1 ${dirClass}`}
                      data-xray-feature-key={rawName}
                      data-xray-feature-weight={String(w)}
                      data-xray-feature-weight-display={formatPlainQNumber(w, 2)}
                      data-xray-feature-value={String(phi)}
                      data-xray-feature-contrib={String(contrib)}
                      data-xray-feature-bar-pct={String(pct)}
                    >
                      <div className="xray-q-feat-name">
                        <span className="xray-q-feat-name__zh">{spec.zh}</span>
                        <span className="xray-q-feat-name__en">{spec.en}</span>
                      </div>
                      <span className="xray-q-feat-num" data-xray-feature-w-cell="true">
                        {formatPlainQNumber(w, 2)}
                      </span>
                      <span className="xray-q-feat-num" data-xray-feature-phi-cell="true">
                        {formatPlainQNumber(phi, 2)}
                      </span>
                      <div className="xray-q-bar-track xray-q-bar-track--rev1" aria-hidden="true">
                        <span className="xray-q-bar-zero" />
                        {!isZero && contrib < 0 ? (
                          <span
                            className="xray-q-bar-fill is-neg"
                            style={{ width: `${pct * 0.5}%` }}
                          />
                        ) : null}
                        {!isZero && contrib > 0 ? (
                          <span
                            className="xray-q-bar-fill is-pos"
                            style={{ width: `${pct * 0.5}%` }}
                          />
                        ) : null}
                      </div>
                      <span
                        className={`xray-q-feat-contrib ${dirClass}`}
                        data-xray-feature-contrib-cell="true"
                      >
                        {formatSignedQNumber(contrib, 2)}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Raw Unrounded POSITIVE TOTAL & NEGATIVE TOTAL Summary Strip (§7.5) */}
              <div className="xray-q-totals-strip" data-xray-q-totals="true">
                <div className="xray-q-total-item is-pos">
                  <div className="xray-q-total-item__labels">
                    <span className="xray-q-total-item__en">{XRAY_BILINGUAL.positiveTotal.en}</span>
                    <span className="xray-q-total-item__zh">{XRAY_BILINGUAL.positiveTotal.zh}</span>
                  </div>
                  <strong
                    className="xray-q-total-item__v"
                    data-xray-positive-total={String(contributionTotals.positiveTotal)}
                  >
                    {contributionTotals.hasPositive
                      ? formatSignedQNumber(contributionTotals.positiveTotal, 2)
                      : '0.00'}
                  </strong>
                </div>
                <div className="xray-q-total-item is-neg">
                  <div className="xray-q-total-item__labels">
                    <span className="xray-q-total-item__en">{XRAY_BILINGUAL.negativeTotal.en}</span>
                    <span className="xray-q-total-item__zh">{XRAY_BILINGUAL.negativeTotal.zh}</span>
                  </div>
                  <strong
                    className="xray-q-total-item__v"
                    data-xray-negative-total={String(contributionTotals.negativeTotal)}
                  >
                    {contributionTotals.hasNegative
                      ? formatPlainQNumber(contributionTotals.negativeTotal, 2)
                      : '0.00'}
                  </strong>
                </div>
              </div>

              {/* Unified Scale Caption + Permanent Concise Chinese Bias Explanation (§7.4 & §7.6) */}
              <div className="xray-q-feat-foot xray-q-feat-foot--rev1">
                <span>
                  {XRAY_BILINGUAL.negativeContribution.zh}(←) / 0 /{' '}
                  {XRAY_BILINGUAL.positiveContribution.zh}(→)
                </span>
                <span data-xray-contrib-scale={String(maxAbsContrib)}>
                  {allContribsZero
                    ? '六项贡献均为 0'
                    : `统一尺度 ±${formatPlainQNumber(maxAbsContrib, 2)}`}
                </span>
              </div>
              <p className="xray-q-bias-note" data-xray-bias-note="true">
                {XRAY_BILINGUAL.biasExplanationNote}
              </p>
            </>
          ) : (
            <div className="xray-q-state-box is-empty" data-xray-q-state="slot-no-action">
              <strong>当前方块槽无合法动作</strong>
              <p>请切换至其他包含合法动作的候选槽，或点击下方能量轨迹定位候选动作。</p>
            </div>
          )}
        </section>

        {/* REV.1.4 — Frameless `B — Energy Trajectory` Top 5 (GLOBAL [q_min, q_max] scale!) */}
        <section
          className="xray-slot-panel xray-slot-panel--bottom xray-q-traj-panel"
          data-xray-section="top5-actions"
          data-xray-energy-trajectory="true"
        >
          <div className="xray-q-sec-head">
            <div className="xray-subhead">
              <span>{XRAY_BILINGUAL.energyTrajectory.en} · TOP 5</span>
              <span className="xray-zh-sub">{XRAY_BILINGUAL.energyTrajectory.zh} · 前五优选</span>
            </div>
            <span className="xray-q-top5-hint">
              {qSnapshot.canInspectFreely ? '暂停可点击定位' : '实时跟随中'}
            </span>
          </div>

          <div className="xray-q-traj-scale-note" data-xray-traj-scale-note="true">
            {XRAY_BILINGUAL.trajectoryScaleNote}
          </div>

          {!analysis ? (
            <p className="xray-pending-copy" data-xray-pending="q-top5">
              {XRAY_BILINGUAL.waitingForAnalysis.zh}（就绪后展示全局前五能量轨迹）
            </p>
          ) : indexed && indexed.energyTrajectory.length === 0 ? (
            <p className="xray-pending-copy" data-xray-q-top5-empty="true">
              {XRAY_BILINGUAL.noLegalActions.en} · {XRAY_BILINGUAL.noLegalActions.zh}
            </p>
          ) : indexed ? (
            <>
              {/* Global [q_min, q_max] Axis Reference Strip */}
              <div className="xray-q-traj-axis" data-xray-traj-global-axis="true">
                <span>
                  GLOBAL MIN {qMin !== null ? formatPlainQNumber(qMin, 2) : '—'}
                </span>
                <span>
                  {indexed.allQEqual
                    ? `${XRAY_BILINGUAL.allQEqual.en} · ${XRAY_BILINGUAL.allQEqual.zh}`
                    : '全局 Q 值刻度（与热力图一致）'}
                </span>
                <span>
                  GLOBAL MAX {qMax !== null ? formatPlainQNumber(qMax, 2) : '—'}
                </span>
              </div>

              <div className="xray-q-traj-list" data-xray-q-top5-list="true">
                {indexed.energyTrajectory.map((entry) => {
                  const isInspectedRow = sameQAction(entry.action, inspectedAction);
                  const colorSample = mapQValueToHeatmapColor(entry.scored.q_value, qMin, qMax);
                  // Map globalNormalizedT in [0, 1] into SVG viewBox X range [10, 230] inside 240×20 box
                  // so 5px node + 8.5px dashed outer ring never clip at left/right boundaries.
                  const xLeft = 10;
                  const xRight = 230;
                  const nodeX = xLeft + entry.globalNormalizedT * (xRight - xLeft);
                  const strokeColor = entry.isAllQEqual
                    ? '#eaba38'
                    : entry.isAiSelected
                      ? '#6cf0a8'
                      : colorSample.borderCss;
                  const diamondR = 6.2; // Visual radius equivalent to 5px circular node

                  return (
                    <button
                      key={`${entry.rank}-${entry.action.piece_index}-${entry.action.anchor_row}-${entry.action.anchor_col}`}
                      type="button"
                      className={`xray-q-traj-row${entry.isAiSelected ? ' is-ai-selected' : ''}${isInspectedRow ? ' is-inspected' : ''}${entry.isRawTied ? ' is-tied' : ''}`}
                      disabled={!qSnapshot.canInspectFreely}
                      onClick={() => onLocateTop5(entry.action)}
                      data-xray-top5-rank={entry.rank}
                      data-xray-top5-piece={entry.action.piece_index}
                      data-xray-top5-anchor={`${entry.action.anchor_row},${entry.action.anchor_col}`}
                      data-xray-top5-q={String(entry.scored.q_value)}
                      data-xray-top5-ai={entry.isAiSelected ? 'true' : 'false'}
                      data-xray-traj-t={String(entry.globalNormalizedT)}
                      data-xray-traj-delta-q={String(entry.deltaQ)}
                      data-xray-traj-tied={entry.isRawTied ? 'true' : 'false'}
                      data-xray-traj-inspected={isInspectedRow ? 'true' : 'false'}
                      data-xray-traj-all-equal={entry.isAllQEqual ? 'true' : 'false'}
                    >
                      <div className="xray-q-traj-row__meta">
                        <span className="xray-q-traj-row__left">
                          <span className="xray-q-traj-rank">#{entry.rank}</span>
                          <span className="xray-q-traj-coord">
                            方块{entry.action.piece_index + 1} · 行{entry.action.anchor_row + 1}列
                            {entry.action.anchor_col + 1}
                          </span>
                          {entry.isAiSelected ? (
                            <em className="xray-q-traj-tag is-ai" data-xray-traj-ai-badge="true">
                              AI实选
                            </em>
                          ) : null}
                          {isInspectedRow ? (
                            <em className="xray-q-traj-tag is-inspect" data-xray-traj-inspect-badge="true">
                              观察
                            </em>
                          ) : null}
                          {entry.isRawTied ? (
                            <em className="xray-q-traj-tag is-tied" data-xray-traj-tied-badge="true">
                              {XRAY_BILINGUAL.tied.en} {XRAY_BILINGUAL.tied.zh}
                            </em>
                          ) : null}
                        </span>

                        <span className="xray-q-traj-row__nums">
                          <strong className="xray-q-traj-q" data-xray-traj-q-text="true">
                            {formatPlainQNumber(entry.scored.q_value, 2)}
                          </strong>
                          <span className="xray-q-traj-delta" data-xray-traj-delta-text="true">
                            ΔQ {formatPlainQNumber(entry.deltaQ, 2)}
                          </span>
                        </span>
                      </div>

                      {/* Frameless Horizontal Scientific Energy Rail + 5px End Node */}
                      <div className="xray-q-traj-track" aria-hidden="true">
                        <svg
                          className="xray-q-traj-svg"
                          viewBox="0 0 240 20"
                          preserveAspectRatio="none"
                        >
                          {/* Subtle reference baseline rail & global ticks */}
                          <line
                            x1={xLeft}
                            y1="10"
                            x2={xRight}
                            y2="10"
                            stroke="rgba(116, 198, 255, 0.22)"
                            strokeWidth="1.4"
                          />
                          <line x1={xLeft} y1="6" x2={xLeft} y2="14" stroke="rgba(116, 198, 255, 0.28)" strokeWidth="1" />
                          <line x1="120" y1="7" x2="120" y2="13" stroke="rgba(116, 198, 255, 0.18)" strokeWidth="1" />
                          <line x1={xRight} y1="6" x2={xRight} y2="14" stroke="rgba(116, 198, 255, 0.28)" strokeWidth="1" />

                          {/* Energy trajectory line from global min to node position */}
                          <line
                            x1={xLeft}
                            y1="10"
                            x2={nodeX}
                            y2="10"
                            stroke={strokeColor}
                            strokeWidth={entry.isAiSelected ? '2.6' : '2'}
                            strokeLinecap="round"
                          />
                        </svg>

                        {/* Aspect-ratio-true HTML/SVG end node overlay so circles & diamonds never stretch! */}
                        <span
                          className="xray-q-traj-node-anchor"
                          style={{
                            left: `${((nodeX) / 240) * 100}%`,
                          }}
                        >
                          <svg
                            className="xray-q-traj-node-svg"
                            width="20"
                            height="20"
                            viewBox="0 0 20 20"
                          >
                            {isInspectedRow ? (
                              <circle
                                cx="10"
                                cy="10"
                                r="8.5"
                                fill="none"
                                stroke="#58f0ff"
                                strokeWidth="1.5"
                                strokeDasharray="3 2.2"
                                data-xray-traj-inspect-ring="true"
                              />
                            ) : null}
                            {entry.isAiSelected ? (
                              <polygon
                                points={`10,${10 - diamondR} ${10 + diamondR},10 10,${10 + diamondR} ${10 - diamondR},10`}
                                fill="#ecfff5"
                                stroke="#38e68c"
                                strokeWidth="1.6"
                                data-xray-traj-ai-diamond="true"
                              />
                            ) : (
                              <circle
                                cx="10"
                                cy="10"
                                r="5"
                                fill="#081e3b"
                                stroke={strokeColor}
                                strokeWidth="2"
                                data-xray-traj-circle="true"
                              />
                            )}
                          </svg>
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {inspectedAction && !isInspectedInTop5 ? (
                <div className="xray-q-traj-outside-note" data-xray-traj-outside-top5="true">
                  当前观察动作（方块 {inspectedAction.piece_index + 1} · 行{' '}
                  {inspectedAction.anchor_row + 1} 列 {inspectedAction.anchor_col + 1}）不在全局前五中
                </div>
              ) : null}

              <div className="xray-q-traj-legend" aria-hidden="true">
                <span className="xray-q-traj-legend__item">
                  <i className="xray-q-traj-swatch is-diamond" />
                  <span>AI实选</span>
                </span>
                <span className="xray-q-traj-legend__item">
                  <i className="xray-q-traj-swatch is-ring" />
                  <span>当前观察</span>
                </span>
                <span className="xray-q-traj-legend__item">
                  <span>ΔQ 距最优分差</span>
                </span>
              </div>
            </>
          ) : null}
        </section>
      </div>

      {/* XR.6 Adaptive Detail Drawer (40% Right Space — High-Precision Raw Table WITHOUT Formula/Equation!) */}
      {drawerExpanded ? (
        <section
          className="xray-drawer-slot xray-q-drawer-detail xray-q-drawer-detail--rev1"
          data-xray-drawer-content="true"
          aria-label="Q-learning 只读详情分析区"
        >
          <div className="xray-subhead">
            <span>Q-ANALYSIS DETAIL · 40%</span>
            <span className="xray-zh-sub">真实决策元数据与原始精度明细</span>
          </div>

          {analysis && indexed ? (
            <div className="xray-q-drawer-body">
              <div className="xray-q-drawer-kv-grid">
                <div className="xray-kv">
                  <span className="xray-kv__k">STRATEGY 策略</span>
                  <span className="xray-kv__v">
                    {XRAY_BILINGUAL.strategyGreedy.en} · {XRAY_BILINGUAL.strategyGreedy.zh}
                  </span>
                </div>
                <div className="xray-kv">
                  <span className="xray-kv__k">DECISION ID 决策编号</span>
                  <span className="xray-kv__v">{analysis.decision_id.slice(0, 12)}</span>
                </div>
                <div className="xray-kv">
                  <span className="xray-kv__k">MODEL SHA256 指纹</span>
                  <span className="xray-kv__v">
                    {analysis.model ? analysis.model.sha256.slice(0, 12) : '—'}
                  </span>
                </div>
                <div className="xray-kv">
                  <span className="xray-kv__k">SLOT COUNTS 三槽合法数</span>
                  <span className="xray-kv__v">
                    [{analysis.slot_counts[0]} / {analysis.slot_counts[1]} /{' '}
                    {analysis.slot_counts[2]}] · 共 {analysis.legal_count}
                  </span>
                </div>
                <div className="xray-kv">
                  <span className="xray-kv__k">MATH AUDIT 数值校验</span>
                  <span className="xray-kv__v">
                    {indexed.mathAudit.consistent
                      ? `通过 (最大偏差 ${indexed.mathAudit.maxSumError.toExponential(1)})`
                      : '存在数值偏差'}
                  </span>
                </div>
                <div className="xray-kv">
                  <span className="xray-kv__k">INDEXING 坐标口径</span>
                  <span className="xray-kv__v">
                    显示 1–10 / 后端 0–9
                    {inspectedAction
                      ? ` · (${inspectedAction.piece_index},${inspectedAction.anchor_row},${inspectedAction.anchor_col})`
                      : ''}
                  </span>
                </div>
              </div>

              {inspectedScored ? (
                <div className="xray-q-drawer-precision">
                  <div className="xray-q-drawer-precision__head">
                    原始高精度数值（当前Q值: {inspectedScored.q_value.toFixed(6)}）
                  </div>
                  <div className="xray-q-drawer-precision__rows xray-q-drawer-precision__rows--rev1">
                    {analysis.feature_names.map((rawName, i) => {
                      const spec = getQFeatureBilingual(rawName);
                      return (
                        <div key={rawName} className="xray-q-drawer-prec-row">
                          <span>{spec.zh}</span>
                          <span>
                            权重 {analysis.weights[i].toFixed(4)} · 特征{' '}
                            {inspectedScored.features[i].toFixed(4)} · 贡献{' '}
                            {formatSignedQNumber(inspectedScored.contributions[i], 4)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="xray-pending-copy">
              {XRAY_BILINGUAL.waitingForAnalysis.zh}（当前无完整 Q-analysis 记录可展开展示）
            </p>
          )}
        </section>
      ) : null}
    </>
  );
}
