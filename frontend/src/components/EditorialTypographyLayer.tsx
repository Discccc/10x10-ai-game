import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  EDITORIAL_FONT_META,
  evaluateEditorialTypographyFrame,
  type NarrativeFrameSnapshot,
  type SingleActTypographyMotion,
  type TypographyConfig,
  type TypographyDiagnostics,
} from '../engine/editorialTypography';

export interface EditorialTypographyLayerHandle {
  readonly applyFrame: (frame: NarrativeFrameSnapshot) => void;
  readonly getDiagnostics: () => TypographyDiagnostics;
}

interface EditorialTypographyLayerProps {
  readonly config: TypographyConfig;
  readonly active: boolean;
}

const TEAM_MEMBERS_ORDERED = [
  '王建渝',
  '艾安旭',
  '刘雨恒',
  '李岩松',
  '王章策',
  '平怀霖',
] as const;

const MIND_MODES_HORIZONTAL = [
  'Human Player',
  'Linear Q-learning',
  'DeepSeek Agent',
] as const;

const GITHUB_REPO_LABEL = 'github.com/Discccc/10x10-ai-game';
const GITHUB_REPO_URL = 'https://github.com/Discccc/10x10-ai-game';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Computes viewport-harmonized typography scale factors derived from each act's
 * stable 3D sculpture screen envelope (never jittering per orbit frame!).
 */
function computeViewportUnitScales(vw: number, vh: number, cfg: TypographyConfig) {
  const g = cfg.globalScale;
  // Act 1: Left negative space (~42.5% vw) harmonized with right Double Helix
  const s1 = clamp(Math.min((vw * 0.425) / 440, (vh * 0.38) / 155), 0.98, 1.62) * g * cfg.act1Scale;
  // Act 2: Left negative space (~37.8% vw) harmonized with right macro P16 (~48% vh)
  const s2 = clamp(Math.min((vw * 0.378) / 440, (vh * 0.43) / 235), 0.92, 1.50) * g * cfg.act2Scale;
  // Act 3: Right negative space (~39.5% vw) harmonized with left Open Portal (~82% vh)
  const s3 = clamp(Math.min((vw * 0.395) / 460, (vh * 0.56) / 340), 0.94, 1.46) * g * cfg.act3Scale;
  return { s1, s2, s3 };
}

/**
 * F1.6.2 Editorial Typography Layer — Three-Act Monochrome Architectural Typography.
 *
 * - Strictly driven by BlockWallEngine's single F1.6.1 scroll progress via imperative DOM refs
 *   (ZERO per-frame React re-renders, ZERO duplicate scroll listeners, GPU transform + opacity only).
 * - Preserves exact verbatim user-confirmed copy across SPACE / MIND / ABOUT.
 * - Zero cards, borders, panels, underlines, decorative lines, or unapproved labels.
 * - Non-interactive text strictly has pointer-events: none (never blocks F1.4 disturbance);
 *   only the Act 3 GitHub Invertocat + repo link accepts clicks & keyboard focus while visible.
 */
export const EditorialTypographyLayer = forwardRef<
  EditorialTypographyLayerHandle,
  EditorialTypographyLayerProps
>(function EditorialTypographyLayer({ config, active }, ref) {
  const act1StageRef = useRef<HTMLElement | null>(null);
  const act1InnerRef = useRef<HTMLDivElement | null>(null);
  const act2StageRef = useRef<HTMLElement | null>(null);
  const act2InnerRef = useRef<HTMLDivElement | null>(null);
  const act3StageRef = useRef<HTMLElement | null>(null);
  const act3InnerRef = useRef<HTMLDivElement | null>(null);
  const githubLinkRef = useRef<HTMLAnchorElement | null>(null);

  const configRef = useRef<TypographyConfig>(config);
  configRef.current = config;

  const lastFrameRef = useRef<NarrativeFrameSnapshot>({
    active: false,
    progress: 0,
    act: 'COMPACT_CUBE',
    reducedMotion: false,
  });

  const lastDiagRef = useRef<TypographyDiagnostics>({
    active: false,
    progress: 0,
    presetId: config.presetId,
    fonts: {
      act1: config.act1Font,
      act2: config.act2Font,
      act3: config.act3Font,
    },
    act1: { visible: false, interactive: false, opacity: 0, translateYPx: 112, phase: 'hidden' },
    act2: { visible: false, interactive: false, opacity: 0, translateYPx: 112, phase: 'hidden' },
    act3: { visible: false, interactive: false, opacity: 0, translateYPx: 112, phase: 'hidden' },
    githubInteractive: false,
  });

  const [viewport, setViewport] = useState<{ readonly w: number; readonly h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const applyActDom = (
    stageEl: HTMLElement | null,
    innerEl: HTMLDivElement | null,
    motion: SingleActTypographyMotion,
    linkEl?: HTMLAnchorElement | null
  ) => {
    if (!stageEl || !innerEl) return;
    if (!motion.visible || motion.opacity <= 0.005) {
      stageEl.style.visibility = 'hidden';
      stageEl.setAttribute('aria-hidden', 'true');
      innerEl.style.opacity = '0';
      innerEl.style.transform = `translate3d(0, ${motion.translateYPx}px, 0)`;
    } else {
      stageEl.style.visibility = 'visible';
      stageEl.setAttribute('aria-hidden', 'false');
      innerEl.style.opacity = String(motion.opacity);
      innerEl.style.transform = `translate3d(0, ${motion.translateYPx}px, 0)`;
    }
    if (linkEl) {
      const canInteract = motion.visible && motion.interactive;
      linkEl.style.pointerEvents = canInteract ? 'auto' : 'none';
      linkEl.tabIndex = canInteract ? 0 : -1;
      linkEl.setAttribute('aria-hidden', canInteract ? 'false' : 'true');
    }
  };

  const applyFrameNow = (frame: NarrativeFrameSnapshot) => {
    lastFrameRef.current = frame;
    const evalRes = evaluateEditorialTypographyFrame(frame, configRef.current);
    applyActDom(act1StageRef.current, act1InnerRef.current, evalRes.act1);
    applyActDom(act2StageRef.current, act2InnerRef.current, evalRes.act2);
    applyActDom(act3StageRef.current, act3InnerRef.current, evalRes.act3, githubLinkRef.current);

    const cfg = configRef.current;
    lastDiagRef.current = {
      active: evalRes.active,
      progress: evalRes.progress,
      presetId: cfg.presetId,
      fonts: {
        act1: cfg.act1Font,
        act2: cfg.act2Font,
        act3: cfg.act3Font,
      },
      act1: evalRes.act1,
      act2: evalRes.act2,
      act3: evalRes.act3,
      githubInteractive: evalRes.act3.visible && evalRes.act3.interactive,
    };
  };

  // Immediately re-apply current frame whenever Parameter Lab edits config or active state changes
  useEffect(() => {
    if (!active) {
      applyFrameNow({
        active: false,
        progress: 0,
        act: 'COMPACT_CUBE',
        reducedMotion: lastFrameRef.current.reducedMotion,
      });
    } else {
      applyFrameNow(lastFrameRef.current);
    }
  }, [config, active]);

  useImperativeHandle(
    ref,
    () => ({
      applyFrame: applyFrameNow,
      getDiagnostics: () => lastDiagRef.current,
    }),
    []
  );

  const { s1, s2, s3 } = computeViewportUnitScales(viewport.w, viewport.h, config);
  const a1FontCss = EDITORIAL_FONT_META[config.act1Font].cssFamily;
  const a2FontCss = EDITORIAL_FONT_META[config.act2Font].cssFamily;
  const a3FontCss = EDITORIAL_FONT_META[config.act3Font].cssFamily;

  const layerVars = {
    '--ed-s1': String(s1),
    '--ed-s2': String(s2),
    '--ed-s3': String(s3),

    '--ed-a1-font': a1FontCss,
    '--ed-a1-left': `${config.act1LeftPct}%`,
    '--ed-a1-top': `${config.act1TopPct}%`,
    '--ed-a1-title-weight': String(config.act1TitleWeight),
    '--ed-a1-title-size': `${(config.act1TitleBasePx * s1).toFixed(2)}px`,
    '--ed-a1-title-track': `${config.act1TitleTrackingEm}em`,
    '--ed-a1-core-weight': String(config.act1CoreWeight),
    '--ed-a1-core-size': `${(config.act1CoreBasePx * s1).toFixed(2)}px`,
    '--ed-a1-core-track': `${config.act1CoreTrackingEm}em`,
    '--ed-a1-body-weight': String(config.act1BodyWeight),
    '--ed-a1-body-size': `${(config.act1BodyBasePx * s1).toFixed(2)}px`,
    '--ed-a1-body-track': `${config.act1BodyTrackingEm}em`,
    '--ed-a1-body-lh': String(config.act1BodyLineHeight),
    '--ed-a1-gap-x': `${(26 * s1).toFixed(1)}px`,
    '--ed-a1-core-gap': `${(12 * s1).toFixed(1)}px`,

    '--ed-a2-font': a2FontCss,
    '--ed-a2-left': `${config.act2LeftPct}%`,
    '--ed-a2-top': `${config.act2TopPct}%`,
    '--ed-a2-width': `${(440 * s2).toFixed(1)}px`,
    '--ed-a2-title-weight': String(config.act2TitleWeight),
    '--ed-a2-title-size': `${(config.act2TitleBasePx * s2).toFixed(2)}px`,
    '--ed-a2-title-track': `${config.act2TitleTrackingEm}em`,
    '--ed-a2-indent': `${(144 * s2).toFixed(1)}px`,
    '--ed-a2-core-weight': String(config.act2CoreWeight),
    '--ed-a2-core-size': `${(config.act2CoreBasePx * s2).toFixed(2)}px`,
    '--ed-a2-core-track': `${config.act2CoreTrackingEm}em`,
    '--ed-a2-body-weight': String(config.act2BodyWeight),
    '--ed-a2-body-size': `${(config.act2BodyBasePx * s2).toFixed(2)}px`,
    '--ed-a2-body-track': `${config.act2BodyTrackingEm}em`,
    '--ed-a2-body-lh': String(config.act2BodyLineHeight),
    '--ed-a2-modes-mt': `${(28 * s2).toFixed(1)}px`,
    '--ed-a2-modes-track': `${config.act2ModesTrackingEm}em`,

    '--ed-a3-font': a3FontCss,
    '--ed-a3-cx': `${config.act3CenterXPct}%`,
    '--ed-a3-top': `${config.act3TopPct}%`,
    '--ed-a3-title-weight': String(config.act3TitleWeight),
    '--ed-a3-title-size': `${(config.act3TitleBasePx * s3).toFixed(2)}px`,
    '--ed-a3-title-track': `${config.act3TitleTrackingEm}em`,
    '--ed-a3-team-weight': String(config.act3TeamLabelWeight),
    '--ed-a3-team-size': `${(config.act3TeamLabelBasePx * s3).toFixed(2)}px`,
    '--ed-a3-team-track': `${config.act3TeamLabelTrackingEm}em`,
    '--ed-a3-member-weight': String(config.act3MemberWeight),
    '--ed-a3-member-size': `${(config.act3MemberBasePx * s3).toFixed(2)}px`,
    '--ed-a3-member-track': `${config.act3MemberTrackingEm}em`,
    '--ed-a3-member-lh': String(config.act3MemberRowGapRatio),
    '--ed-a3-member-col-gap': `${config.act3MemberColGapEm}em`,
    '--ed-a3-gh-icon': `${(21 * s3).toFixed(1)}px`,
    '--ed-a3-gh-text': `${(13 * s3).toFixed(2)}px`,
  } as CSSProperties;

  return (
    <div
      className="editorial-layer"
      style={layerVars}
      aria-label="三幕空间叙事编辑式排版层"
    >
      {/* ACT 1 — SPACE: Horizontal Juxtaposition (Left pure-black negative space) */}
      <section
        ref={act1StageRef}
        className="editorial-act editorial-act--space"
        aria-hidden="true"
        data-narrative-act="space"
      >
        <div className="editorial-act__clip">
          <div ref={act1InnerRef} className="editorial-act__motion">
            <div className="editorial-space">
              <h2 className="editorial-space__title">SPACE</h2>
              <div className="editorial-space__copy">
                <p className="editorial-space__core">
                  <span>有限空间，</span>
                  <span>无限选择。</span>
                </p>
                <p className="editorial-space__body">
                  <span>在 10×10 的矩阵中，通过方块</span>
                  <span>的放置与消除，不断重构空间。</span>
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ACT 2 — MIND: B-Plan Asymmetric Offset Composition (Left pure-black negative space) */}
      <section
        ref={act2StageRef}
        className="editorial-act editorial-act--mind"
        aria-hidden="true"
        data-narrative-act="mind"
      >
        <div className="editorial-act__clip">
          <div ref={act2InnerRef} className="editorial-act__motion">
            <div className="editorial-mind">
              <h2 className="editorial-mind__title">MIND</h2>
              <div className="editorial-mind__offset">
                <p className="editorial-mind__core">同一规则，不同智能。</p>
                <p className="editorial-mind__body">
                  <span>三种决策方式，三种思考路径。</span>
                  <span>在有限的空间中，探索不同的策略。</span>
                </p>
              </div>
              <ul className="editorial-mind__modes" aria-label="三种决策模式">
                {MIND_MODES_HORIZONTAL.map((modeName) => (
                  <li key={modeName} className="editorial-mind__mode-item">
                    {modeName}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ACT 3 — ABOUT: Four-Layer Centered Vertical Stack (Right pure-black negative space) */}
      <section
        ref={act3StageRef}
        className="editorial-act editorial-act--about"
        aria-hidden="true"
        data-narrative-act="about"
      >
        <div className="editorial-act__clip">
          <div ref={act3InnerRef} className="editorial-act__motion">
            <div className="editorial-about">
              <h2 className="editorial-about__title">ABOUT</h2>
              <p className="editorial-about__label">TEAM MEMBERS</p>
              <ul className="editorial-about__members" aria-label="团队成员名单">
                {TEAM_MEMBERS_ORDERED.map((name) => (
                  <li key={name} className="editorial-about__member">
                    {name}
                  </li>
                ))}
              </ul>
              <a
                ref={githubLinkRef}
                className="editorial-about__github"
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                tabIndex={-1}
                aria-hidden="true"
                aria-label="打开 GitHub 仓库 github.com/Discccc/10x10-ai-game（新标签页）"
              >
                {/* Official monochrome GitHub Invertocat mark (local crisp vector SVG) */}
                <svg
                  className="editorial-about__github-icon"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M12 1.27a11 11 0 00-3.48 21.46c.55.09.73-.28.73-.55v-1.84c-3.03.64-3.67-1.46-3.67-1.46-.55-1.29-1.28-1.65-1.28-1.65-.92-.65.1-.65.1-.65 1.1 0 1.73 1.1 1.73 1.1.92 1.65 2.57 1.2 3.21.92a2.16 2.16 0 01.64-1.47c-2.47-.27-5.04-1.19-5.04-5.5 0-1.1.46-2.1 1.2-2.84a3.76 3.76 0 010-2.93s.91-.28 3.11 1.1c1.8-.49 3.7-.49 5.5 0 2.1-1.38 3.02-1.1 3.02-1.1a3.76 3.76 0 010 2.93c.83.74 1.2 1.74 1.2 2.94 0 4.21-2.57 5.13-5.04 5.4.45.37.82.92.82 2.02v3.03c0 .27.1.64.73.55A11 11 0 0012 1.27"
                  />
                </svg>
                <span className="editorial-about__github-text">{GITHUB_REPO_LABEL}</span>
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
});
