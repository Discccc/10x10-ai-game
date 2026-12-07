import type {
  DeconstructOrigin,
  FormalGameMode,
  HoveredPieceInfo,
  ModeSelectionStateSnapshot,
  WallState,
} from '../engine/BlockWallEngine';
import type { MaterialTier } from '../engine/wallBlueprint';

interface HeroOverlayProps {
  readonly pieceCount: number;
  readonly wallState: WallState;
  readonly hoveredPiece: HoveredPieceInfo | null;
  readonly deconstructOrigin: DeconstructOrigin | null;
  readonly modeSelection: ModeSelectionStateSnapshot | null;
  readonly narrativeScrollProgress: number;
}

const MATERIAL_LABELS: Readonly<Record<MaterialTier, string>> = {
  obsidian: 'OBSIDIAN SLATE',
  graphite: 'SATIN GRAPHITE',
  glass: 'SMOKED GLASS',
  ceramic: 'ASH CERAMIC',
};

const FORMAL_MODE_LABELS: Readonly<Record<FormalGameMode, string>> = {
  human: 'HUMAN PLAYER',
  q_learning: 'LINEAR Q-LEARNING',
  llm: 'LLM AGENT',
};

export function HeroOverlay({
  pieceCount,
  wallState,
  hoveredPiece,
  deconstructOrigin,
  modeSelection,
  narrativeScrollProgress,
}: HeroOverlayProps) {
  // Phase 2.2 / 2.3: In formal gameplay states (`BOARD_STANDBY`, `RESONANCE_BOOT`,
  // `OPTICAL_FABRICATION`, `GAME_READY`), GameplayHud cleanly owns the screen margins
  // with zero overlap against homepage HeroOverlay chrome.
  if (
    wallState === 'EVOLUTION_SCAN_ENTER' ||
    wallState === 'EVOLUTION_LAB' ||
    wallState === 'EVOLUTION_SCAN_EXIT' ||
    wallState === 'EVOLUTION_HANDOFF' ||
    wallState === 'LLM_SCAN_ENTER' ||
    wallState === 'LLM_STUDIO' ||
    wallState === 'LLM_SCAN_EXIT' ||
    wallState === 'LLM_HANDOFF' ||
    wallState === 'BOARD_STANDBY' ||
    wallState === 'RESONANCE_BOOT' ||
    wallState === 'OPTICAL_FABRICATION' ||
    wallState === 'GAME_READY'
  ) {
    return null;
  }

  const hoveredEntryMode = modeSelection?.hoveredEntryMode ?? null;
  const selectedMode = modeSelection?.selectedMode ?? null;
  const confirmedMode = modeSelection?.confirmedMode ?? null;
  const panelOpen = wallState === 'MODE_PANEL_OPEN';
  const inNarrative = wallState === 'CLUSTER_IDLE' && narrativeScrollProgress > 0.05;
  const hideLeftForNegativeSpace = panelOpen || inNarrative;
  const hideRightForNegativeSpace = inNarrative;
  const hideScrollCueAtEnd = wallState === 'CLUSTER_IDLE' && narrativeScrollProgress > 0.90;

  return (
    <div className="hero-overlay">
      <header className="hero-nav">
        <a
          className="brand-mark"
          href="#top"
          onClick={(e) => e.preventDefault()}
          aria-label="10×10 AI Game 首页"
        >
          <svg
            className="brand-mark__icon"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
          >
            {/* Minimal asymmetric polyomino glyph (L-piece + isolated unit) */}
            <path
              d="M2.5 2.5H8.5V11.5H17.5V17.5H2.5V2.5Z"
              fill="currentColor"
            />
            <rect
              x="12"
              y="2.5"
              width="5.5"
              height="5.5"
              fill="currentColor"
              fillOpacity="0.42"
            />
          </svg>
          <span className="brand-mark__text">10×10</span>
        </a>

      </header>

      <footer className="hero-footer">
        <div className={`hero-statement${hideLeftForNegativeSpace ? ' is-hidden' : ''}`}>
          <h1 className="hero-statement__title">10×10 空间博弈实验场</h1>
          <p className="hero-statement__sub">
            十阶不规则多格方块与 AI 决策实验平台
          </p>
        </div>

        {(wallState === 'PHASE2_HANDOFF' || wallState === 'BOARD_CONSTRUCTING') &&
        confirmedMode ? (
          <div className="handoff-cue" aria-live="polite">
            <span className="handoff-cue__mode">
              {FORMAL_MODE_LABELS[confirmedMode]}
            </span>
            <span className="handoff-cue__meta">
              {wallState === 'BOARD_CONSTRUCTING'
                ? 'BOARD CONSTRUCTION · MATRIX ACTIVATION'
                : 'PHASE 2 HANDOFF · 24 EDGE + 4 CORNER READY'}
            </span>
          </div>
        ) : (
          <div
            className={`hero-scroll-cue${hideScrollCueAtEnd ? ' is-hidden' : ''}`}
            aria-hidden="true"
          >
            <span className="hero-scroll-cue__line" />
            <span className="hero-scroll-cue__label">Scroll</span>
          </div>
        )}

        <div
          className={`hero-status${hideRightForNegativeSpace ? ' is-hidden' : ''}`}
          aria-live="polite"
        >
          {wallState === 'WALL_DECONSTRUCTING' ? (
            <>
              <p className="hero-status__primary">
                <span className="hero-status__dot is-active" />
                <span>
                  RIPPLE WAVE · ORIGIN {deconstructOrigin?.pieceId ?? '—'}
                </span>
              </p>
              <p className="hero-status__hint">波纹传播解构中 · 按 R 可中断重构</p>
            </>
          ) : wallState === 'WALL_RECONSTRUCTING' ? (
            <>
              <p className="hero-status__primary">
                <span className="hero-status__dot is-active" />
                <span>RECONSTRUCTING · 10×10 MATRIX</span>
              </p>
              <p className="hero-status__hint">逆向三维归位与精密吸附闭合中</p>
            </>
          ) : wallState === 'CLUSTER_FORMING' ? (
            <>
              <p className="hero-status__primary">
                <span className="hero-status__dot is-active" />
                <span>ZERO-G SCULPTURE · FORMING</span>
              </p>
              <p className="hero-status__hint">空心圆角立方体收束成形中 · 按 R 逆向重构</p>
            </>
          ) : wallState === 'CLUSTER_IDLE' ? (
            <>
              <p className="hero-status__primary">
                <span className="hero-status__dot is-active" />
                <span>ZERO-G SCULPTURE · {pieceCount} BLOCKS</span>
              </p>
              <p className="hero-status__hint">移动光标扰动空间 · 点击集群展开模式入口</p>
            </>
          ) : wallState === 'CLUSTER_EXPANDING' ? (
            <>
              <p className="hero-status__primary">
                <span className="hero-status__dot is-active" />
                <span>SPATIAL EXPANSION · 3 ENTRIES</span>
              </p>
              <p className="hero-status__hint">空心壳层展开与真实模式方块就位中</p>
            </>
          ) : wallState === 'MODE_RETURNING' ? (
            <>
              <p className="hero-status__primary">
                <span className="hero-status__dot is-active" />
                <span>ORBITAL RETURN · CAPTURING</span>
              </p>
              <p className="hero-status__hint">回归实时失重集群轨道中 · 按 R 返回方碑</p>
            </>
          ) : wallState === 'CLUSTER_EXPANDED' ? (
            hoveredEntryMode ? (
              <>
                <p className="hero-status__primary">
                  <span className="hero-status__dot is-active" />
                  <span>
                    {modeSelection?.hoveredEntryPieceId} ·{' '}
                    {FORMAL_MODE_LABELS[hoveredEntryMode]}
                  </span>
                </p>
                <p className="hero-status__hint">点击该模式方块进入确认面板 · 按 R 返回方碑</p>
              </>
            ) : modeSelection?.returnZoneHovered ? (
              <>
                <p className="hero-status__primary">
                  <span className="hero-status__dot is-active" />
                  <span>ORBITAL RETURN · CENTRAL VOID</span>
                </p>
                <p className="hero-status__hint">点击中央空白区返回失重集群 · 按 R 返回方碑</p>
              </>
            ) : (
              <>
                <p className="hero-status__primary">
                  <span className="hero-status__dot is-active" />
                  <span>MODE SELECTION · 3 REAL ENTRIES</span>
                </p>
                <p className="hero-status__hint">悬停三个模式方块选择 · 点击中央空白返回集群</p>
              </>
            )
          ) : wallState === 'MODE_PANEL_OPEN' ? (
            <>
              <p className="hero-status__primary">
                <span className="hero-status__dot is-active" />
                <span>
                  MODE CONFIRM ·{' '}
                  {selectedMode ? FORMAL_MODE_LABELS[selectedMode] : 'SELECT'}
                </span>
              </p>
              <p className="hero-status__hint">左侧切换或确认模式 · 按 Esc 返回展开集群</p>
            </>
          ) : wallState === 'PHASE2_TRANSITIONING' ? (
            <>
              <p className="hero-status__primary">
                <span className="hero-status__dot is-active" />
                <span>
                  PERIMETER REORG ·{' '}
                  {confirmedMode ? FORMAL_MODE_LABELS[confirmedMode] : '28 BLOCKS'}
                </span>
              </p>
              <p className="hero-status__hint">离心释放与螺旋降维重组 24 边 + 4 角中</p>
            </>
          ) : wallState === 'PHASE2_HANDOFF' ? (
            <>
              <p className="hero-status__primary">
                <span className="hero-status__dot is-active" />
                <span>
                  PHASE 2 HANDOFF ·{' '}
                  {confirmedMode ? FORMAL_MODE_LABELS[confirmedMode] : 'READY'}
                </span>
              </p>
              <p className="hero-status__hint">24 边缘 + 4 角轮廓已就位 · 按 R 返回方碑</p>
            </>
          ) : wallState === 'BOARD_CONSTRUCTING' ? (
            <>
              <p className="hero-status__primary">
                <span className="hero-status__dot is-active" />
                <span>
                  BOARD CONSTRUCTING ·{' '}
                  {confirmedMode ? FORMAL_MODE_LABELS[confirmedMode] : '10×10'}
                </span>
              </p>
              <p className="hero-status__hint">差异化落地 · 对边共振构线与矩阵激活中</p>
            </>
          ) : wallState === 'WALL_DECONSTRUCTED' ? (
            <>
              <p className="hero-status__primary">
                <span className="hero-status__dot is-active" />
                <span>SPATIAL STATE · {pieceCount} BLOCKS</span>
              </p>
              <p className="hero-status__hint">三维解构完成 · 按 R 逆向重构方碑</p>
            </>
          ) : hoveredPiece ? (
            <>
              <p className="hero-status__primary">
                <span className="hero-status__dot is-active" />
                <span>
                  {hoveredPiece.id} / {hoveredPiece.cellCount} CELLS ·{' '}
                  {MATERIAL_LABELS[hoveredPiece.materialTier]}
                </span>
              </p>
              <p className="hero-status__hint">点击该方块作为波源触发解构</p>
            </>
          ) : (
            <>
              <p className="hero-status__primary">
                <span className="hero-status__dot" />
                <span>10×10 MATRIX · {pieceCount} BLOCKS</span>
              </p>
              <p className="hero-status__hint">移动光标感知深度 · 点击任意方块解构</p>
            </>
          )}
        </div>
      </footer>
    </div>
  );
}
