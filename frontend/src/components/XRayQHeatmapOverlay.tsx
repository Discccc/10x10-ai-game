import type { CSSProperties } from 'react';
import { XRAY_BILINGUAL } from '../engine/xrayBilingual';
import {
  formatPlainQNumber,
  mapQValueToHeatmapColor,
  Q_HEATMAP_COLORS,
  sameQAction,
  type QAnalysisObservationSnapshot,
} from '../engine/xrayQAnalysis';
import type { XRayBoardScreenRect, XRayViewState } from '../engine/xrayView';

interface XRayQHeatmapOverlayProps {
  readonly viewState: XRayViewState;
  readonly boardScreenRect: XRayBoardScreenRect | null | undefined;
  readonly qSnapshot: QAnalysisObservationSnapshot;
  readonly onHoverAnchor: (row: number | null, col: number | null) => void;
}

/**
 * Computes responsive in-cell Q-value font size mapped to the confirmed 11px prototype baseline
 * so every real legal anchor stays centered, legible, and unclipped across 1280×800 / 1440×900 / 1920×1080
 * in both default (53%) and drawer-expanded (42%) center columns.
 */
function resolveCellQFontSizePx(boardWidthPx: number): number {
  const cellPx = boardWidthPx / 10;
  if (cellPx >= 54) return 11;
  if (cellPx >= 48) return 10;
  return 9;
}

/**
 * MC-010-P3.2-REV.1.1 — Low-Saturation Numeric Q-Value Field Overlay.
 *
 * - 32% low-saturation Red -> Yellow -> Green scientific fill intensity (shared global [q_min, q_max]).
 * - Permanent 2-decimal Q-value inside EVERY real legal anchor cell (no hover required, never hides negative or 0.00).
 * - Deep Blue illegal anchors (never show fake numbers) & Blue-Grey occupied cells with layered occupied+legal overlap.
 * - AI Actual Selected: white high-contrast frame + non-occluding top-right `AI` corner badge.
 * - Inspected Action: cyan frame (`#58f0ff`) + exact irregular polyomino cyan dashed footprint outline (never bounding box).
 * - Mounted inside `.xray-dom-stage` so it participates natively in XR.7 live SVG `<feDisplacementMap>` collapse.
 */
export function XRayQHeatmapOverlay({
  viewState,
  boardScreenRect,
  qSnapshot,
  onHoverAnchor,
}: XRayQHeatmapOverlayProps) {
  const activeRecord = qSnapshot.activeRecord;
  const indexed = activeRecord?.indexed ?? null;
  const analysis = indexed?.analysis ?? null;
  const isSettled = viewState === 'XRAY';

  // Exact polyomino cell set for the currently inspected (or AI-selected) action on the active slot
  const footprintCells = new Set<string>();
  const activeSlot = qSnapshot.activeSlotIndex;
  const focusAction = qSnapshot.inspectedAction;
  if (analysis && focusAction && focusAction.piece_index === activeSlot) {
    const pieceShape = analysis.state.available_pieces[activeSlot];
    if (pieceShape) {
      for (const [dr, dc] of pieceShape) {
        const rr = focusAction.anchor_row + dr;
        const cc = focusAction.anchor_col + dc;
        if (rr >= 0 && rr < 10 && cc >= 0 && cc < 10) {
          footprintCells.add(`${rr},${cc}`);
        }
      }
    }
  }

  const slotGrid = indexed?.slotGrids[activeSlot] ?? null;
  const activeSlotPiece = analysis?.state.available_pieces[activeSlot] ?? null;
  const activeSlotLegalCount = analysis?.slot_counts[activeSlot] ?? 0;
  const showInteractiveGrid = Boolean(boardScreenRect && analysis && slotGrid && viewState !== 'NORMAL');

  const cellQFontPx = boardScreenRect ? resolveCellQFontSizePx(boardScreenRect.width) : 11;
  const boardStyle: CSSProperties | undefined = boardScreenRect
    ? ({
        left: `${boardScreenRect.left}px`,
        top: `${boardScreenRect.top}px`,
        width: `${boardScreenRect.width}px`,
        height: `${boardScreenRect.height}px`,
        '--xray-q-cell-font-px': `${cellQFontPx}px`,
      } as CSSProperties)
    : undefined;

  const qMin = analysis?.q_min ?? null;
  const qMax = analysis?.q_max ?? null;
  const qMid = qMin !== null && qMax !== null ? (qMin + qMax) / 2 : null;
  const hasRange = analysis !== null && analysis.legal_count > 0 && qMin !== null && qMax !== null;
  const allEqual = Boolean(indexed?.allQEqual);
  const actualSelected = qSnapshot.actualSelectedAction;
  const aiSelectedInOtherSlot =
    Boolean(actualSelected && actualSelected.piece_index !== activeSlot);

  return (
    <>
      {/* 1. Projected 10×10 Numeric Q-Value Field aligned 1:1 with the real Three.js board */}
      {showInteractiveGrid && boardStyle && analysis && slotGrid ? (
        <div
          className={`xray-q-board-plane xray-q-board-plane--rev1${qSnapshot.canInspectFreely && isSettled ? ' is-inspectable' : ''}${qSnapshot.isHistoricalBoard ? ' is-historical' : ''}`}
          style={boardStyle}
          data-xray-q-heatmap="true"
          data-xray-q-fill-alpha={String(Q_HEATMAP_COLORS.fillAlpha)}
          data-xray-q-cell-font-px={String(cellQFontPx)}
          data-xray-q-slot={activeSlot}
          data-xray-q-input-version={analysis.state_version}
          data-xray-q-historical={qSnapshot.isHistoricalBoard ? 'true' : 'false'}
          data-xray-q-decision-id={analysis.decision_id}
          data-xray-q-legal-count={analysis.legal_count}
          data-xray-q-slot-legal-count={activeSlotLegalCount}
          onMouseLeave={() => {
            if (qSnapshot.canInspectFreely) onHoverAnchor(null, null);
          }}
        >
          {/* Compact row/col coordinate indices along top & left rim (1–10 display) */}
          <div className="xray-q-axis xray-q-axis--cols" aria-hidden="true">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((c) => (
              <span key={c}>{c}</span>
            ))}
          </div>
          <div className="xray-q-axis xray-q-axis--rows" aria-hidden="true">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((r) => (
              <span key={r}>{r}</span>
            ))}
          </div>

          <div className="xray-q-grid-10x10">
            {Array.from({ length: 10 }, (_, row) =>
              Array.from({ length: 10 }, (_, col) => {
                // Strictly use `analysis.state.board` (decision input snapshot), NEVER newer live board!
                const isOccupied = analysis.state.board[row][col] === 1;
                const scored = slotGrid[row][col];
                const isLegal = scored !== null;
                const isOverlapAnchor = isOccupied && isLegal;

                const isAiSelected =
                  isLegal &&
                  sameQAction(
                    { piece_index: activeSlot, anchor_row: row, anchor_col: col },
                    actualSelected
                  );
                const isInspected =
                  isLegal &&
                  sameQAction(
                    { piece_index: activeSlot, anchor_row: row, anchor_col: col },
                    focusAction
                  );
                const isFootprint = footprintCells.has(`${row},${col}`);
                const isHoveredInvalid =
                  qSnapshot.hoveredInvalidAnchor?.row === row &&
                  qSnapshot.hoveredInvalidAnchor?.col === col;

                const colorSample = isLegal
                  ? mapQValueToHeatmapColor(scored.q_value, qMin, qMax)
                  : null;

                // Exact outer perimeter edges for irregular polyomino cyan dashed outline (never a bounding box!)
                const fpTop = isFootprint && !footprintCells.has(`${row - 1},${col}`);
                const fpRight = isFootprint && !footprintCells.has(`${row},${col + 1}`);
                const fpBottom = isFootprint && !footprintCells.has(`${row + 1},${col}`);
                const fpLeft = isFootprint && !footprintCells.has(`${row},${col - 1}`);
                const fpEdgesCode = isFootprint
                  ? `${fpTop ? 't' : ''}${fpRight ? 'r' : ''}${fpBottom ? 'b' : ''}${fpLeft ? 'l' : ''}`
                  : '';

                const cellStyle: CSSProperties = isOverlapAnchor
                  ? {
                      backgroundColor: Q_HEATMAP_COLORS.occupiedCellFill,
                      borderColor: colorSample?.borderCss ?? Q_HEATMAP_COLORS.occupiedCellBorder,
                    }
                  : isOccupied
                    ? {
                        backgroundColor: Q_HEATMAP_COLORS.occupiedCellFill,
                        borderColor: Q_HEATMAP_COLORS.occupiedCellBorder,
                      }
                    : isLegal && colorSample
                      ? {
                          backgroundColor: colorSample.fillCss,
                          borderColor: colorSample.borderCss,
                        }
                      : {
                          backgroundColor: Q_HEATMAP_COLORS.invalidAnchorFill,
                          borderColor: Q_HEATMAP_COLORS.invalidAnchorBorder,
                        };

                return (
                  <div
                    key={`${row}-${col}`}
                    className={`xray-q-cell xray-q-cell--rev1${isLegal ? ' is-legal' : ' is-illegal'}${isOccupied ? ' is-occupied' : ''}${isOverlapAnchor ? ' is-overlap-anchor' : ''}${isFootprint ? ' is-footprint-rev1' : ''}${isAiSelected ? ' is-ai-selected' : ''}${isInspected ? ' is-inspected' : ''}${isAiSelected && isInspected ? ' is-both-selected' : ''}${isHoveredInvalid ? ' is-invalid-hover' : ''}`}
                    style={cellStyle}
                    data-xray-q-cell={`${row},${col}`}
                    data-xray-q-legal={isLegal ? 'true' : 'false'}
                    data-xray-q-occupied={isOccupied ? 'true' : 'false'}
                    data-xray-q-overlap={isOverlapAnchor ? 'true' : 'false'}
                    data-xray-q-value={isLegal ? String(scored.q_value) : ''}
                    data-xray-q-footprint={isFootprint ? 'true' : 'false'}
                    data-xray-q-footprint-edges={fpEdgesCode}
                    data-xray-ai-selected-cell={isAiSelected ? 'true' : 'false'}
                    data-xray-inspected-cell={isInspected ? 'true' : 'false'}
                    onMouseEnter={() => {
                      if (qSnapshot.canInspectFreely && isSettled) {
                        onHoverAnchor(row, col);
                      }
                    }}
                  >
                    {/* Layered inner Q-color chip when a legal anchor sits over an occupied board cell (§5.4) */}
                    {isOverlapAnchor && colorSample ? (
                      <span
                        className="xray-q-cell__overlap-chip"
                        style={{
                          backgroundColor: colorSample.fillCss,
                          borderColor: colorSample.borderCss,
                        }}
                      />
                    ) : null}

                    {/* Exact irregular polyomino cyan dashed outline (never obscures centered Q label!) */}
                    {isFootprint ? (
                      <span
                        className="xray-q-cell__footprint-outline"
                        style={{
                          borderTop: fpTop ? '2px dashed #58f0ff' : '1px dashed rgba(88, 240, 255, 0.24)',
                          borderRight: fpRight ? '2px dashed #58f0ff' : '1px dashed rgba(88, 240, 255, 0.24)',
                          borderBottom: fpBottom ? '2px dashed #58f0ff' : '1px dashed rgba(88, 240, 255, 0.24)',
                          borderLeft: fpLeft ? '2px dashed #58f0ff' : '1px dashed rgba(88, 240, 255, 0.24)',
                        }}
                        aria-hidden="true"
                      />
                    ) : null}

                    {/* Non-occluding top-right AI corner badge (strictly keeps centered Q-value clear!) */}
                    {isAiSelected ? (
                      <span
                        className="xray-q-cell__corner-badge is-ai"
                        data-xray-ai-corner-badge="true"
                        aria-label="AI实际选择"
                      >
                        AI
                      </span>
                    ) : null}

                    {/* Non-occluding top-left cyan corner tick when inspected */}
                    {isInspected ? (
                      <span
                        className="xray-q-cell__corner-badge is-inspect"
                        data-xray-inspect-corner-badge="true"
                        aria-label="当前观察"
                      >
                        看
                      </span>
                    ) : null}

                    {/* Permanent 2-decimal Q-value inside EVERY real legal anchor cell (§5.2) */}
                    {isLegal ? (
                      <span
                        className="xray-q-cell__val"
                        data-xray-q-label="true"
                        data-xray-q-label-cell={`${row},${col}`}
                      >
                        {formatPlainQNumber(scored.q_value, 2)}
                      </span>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>

          {/* Empty slot / Zero legal actions clear inline banner over board rim (never hides board structure) */}
          {analysis.legal_count === 0 ? (
            <div className="xray-q-board-notice is-empty-space" data-xray-q-notice="no-legal-actions">
              <span>{XRAY_BILINGUAL.noLegalActions.en} · {XRAY_BILINGUAL.noLegalActions.zh}</span>
            </div>
          ) : activeSlotPiece === null ? (
            <div className="xray-q-board-notice" data-xray-q-notice="empty-slot">
              <span>{XRAY_BILINGUAL.emptySlot.en} · 方块 {activeSlot + 1} 为空槽位（无合法落点）</span>
            </div>
          ) : activeSlotLegalCount === 0 ? (
            <div className="xray-q-board-notice" data-xray-q-notice="slot-zero-legal">
              <span>PIECE {activeSlot + 1} · 方块 {activeSlot + 1} 当前无合法落点</span>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 2. Permanent Bilingual Bottom Color Scale Legend + Historical Version Strip inside Center Column */}
      <div className="xray-q-legend-dock" data-xray-q-legend="true">
        {qSnapshot.isHistoricalBoard && analysis ? (
          <div className="xray-q-history-banner" data-xray-q-history-banner="true">
            <span className="xray-q-history-banner__en">HISTORICAL INPUT</span>
            <span className="xray-q-history-banner__zh">
              {XRAY_BILINGUAL.historicalBoardWarning} · 输入 v{analysis.state_version} / 当前 v
              {qSnapshot.liveStateVersion ?? analysis.state_version}
            </span>
          </div>
        ) : null}

        {qSnapshot.hoveredInvalidAnchor ? (
          <div className="xray-q-invalid-pill" data-xray-q-invalid-hover="true">
            <span>
              {XRAY_BILINGUAL.invalidAnchor.en} · {XRAY_BILINGUAL.invalidAnchor.zh}（行{' '}
              {qSnapshot.hoveredInvalidAnchor.row + 1}，列 {qSnapshot.hoveredInvalidAnchor.col + 1}）·
              该锚点不可放置当前方块
            </span>
          </div>
        ) : null}

        <div className="xray-q-legend-bar">
          <div className="xray-q-legend-scale">
            <span className="xray-q-legend-end is-low">
              <i className="xray-q-swatch is-low" />
              <span>{XRAY_BILINGUAL.lowQ.zh}</span>
              <strong data-xray-q-min={qMin !== null ? String(qMin) : ''}>
                {hasRange ? formatPlainQNumber(qMin) : '—'}
              </strong>
            </span>

            <div className="xray-q-gradient-wrap">
              <div className={`xray-q-gradient-bar${allEqual ? ' is-tied' : ''}`} />
              <span className="xray-q-gradient-mid">
                {allEqual
                  ? `${XRAY_BILINGUAL.allQEqual.en} · ${XRAY_BILINGUAL.allQEqual.zh}`
                  : hasRange && qMid !== null
                    ? `${XRAY_BILINGUAL.midQ.zh} ${formatPlainQNumber(qMid)} · 32%低饱和数值场`
                    : analysis?.legal_count === 0
                      ? XRAY_BILINGUAL.noLegalActions.zh
                      : XRAY_BILINGUAL.waitingForAnalysis.zh}
              </span>
            </div>

            <span className="xray-q-legend-end is-high">
              <strong data-xray-q-max={qMax !== null ? String(qMax) : ''}>
                {hasRange ? formatPlainQNumber(qMax) : '—'}
              </strong>
              <span>{XRAY_BILINGUAL.highQ.zh}</span>
              <i className="xray-q-swatch is-high" />
            </span>
          </div>

          <div className="xray-q-legend-semantics">
            <span className="xray-q-sem-chip">
              <i className="xray-q-swatch is-invalid" />
              <span>{XRAY_BILINGUAL.invalidAnchor.zh}</span>
            </span>
            <span className="xray-q-sem-chip">
              <i className="xray-q-swatch is-occupied" />
              <span>{XRAY_BILINGUAL.occupied.zh}</span>
            </span>
            <span className="xray-q-sem-chip">
              <i className="xray-q-swatch is-ai-box" />
              <span>{XRAY_BILINGUAL.aiSelectedAction.en} {XRAY_BILINGUAL.aiSelectedAction.zh}</span>
            </span>
            <span className="xray-q-sem-chip">
              <i className="xray-q-swatch is-inspect-box" />
              <span>{XRAY_BILINGUAL.inspectedAction.zh} / 虚线落点</span>
            </span>
            {aiSelectedInOtherSlot && actualSelected ? (
              <span className="xray-q-sem-chip is-ai-other-slot" data-xray-ai-other-slot="true">
                AI实选在方块 {actualSelected.piece_index + 1}（行 {actualSelected.anchor_row + 1} 列{' '}
                {actualSelected.anchor_col + 1}）
              </span>
            ) : null}
            <span className="xray-q-not-winrate" data-xray-q-disclaimer="true">
              {XRAY_BILINGUAL.qNotWinRateNote}
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
