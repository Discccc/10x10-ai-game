import type { NarrativeActId } from './spatialNarrative';

/**
 * Per-frame narrative progress snapshot pushed directly from BlockWallEngine's
 * single requestAnimationFrame loop (zero duplicate scroll listeners, zero React re-renders).
 */
export interface NarrativeFrameSnapshot {
  readonly active: boolean;
  readonly progress: number;
  readonly act: NarrativeActId;
  readonly reducedMotion: boolean;
}

export type TypographyActMotionPhase = 'hidden' | 'entering' | 'holding' | 'exiting';

export interface SingleActTypographyMotion {
  readonly visible: boolean;
  readonly interactive: boolean;
  readonly opacity: number;
  readonly translateYPx: number;
  readonly phase: TypographyActMotionPhase;
}

export interface TypographyFrameEvaluation {
  readonly active: boolean;
  readonly progress: number;
  readonly act1: SingleActTypographyMotion;
  readonly act2: SingleActTypographyMotion;
  readonly act3: SingleActTypographyMotion;
}

/**
 * Verified local offline SIL OFL-1.1 Latin display font families bundled under /fonts/.
 */
export type EditorialDisplayFontId =
  | 'outfit'
  | 'instrument-sans'
  | 'manrope'
  | 'plus-jakarta-sans'
  | 'sora'
  | 'space-grotesk'
  | 'host-grotesk'
  | 'archivo'
  | 'urbanist'
  | 'inter';

export type EditorialFontWeight = 300 | 400 | 500 | 600;

export type TypographyPresetId =
  | 'rev1_recommended'
  | 'f162_baseline'
  | 'alt_swiss_space'
  | 'alt_nordic_host';

export interface EditorialFontOption {
  readonly id: EditorialDisplayFontId;
  readonly label: string;
  readonly cssFamily: string;
  readonly license: 'SIL OFL-1.1';
  readonly roleNote: string;
}

export const EDITORIAL_FONT_META: Readonly<Record<EditorialDisplayFontId, EditorialFontOption>> =
  Object.freeze({
    outfit: {
      id: 'outfit',
      label: 'Outfit (Arch Modern)',
      cssFamily: "'Outfit', 'Inter', 'Helvetica Neue', sans-serif",
      license: 'SIL OFL-1.1',
      roleNote: 'Act 1 Recommended — Geometric Architectural Modernism',
    },
    'instrument-sans': {
      id: 'instrument-sans',
      label: 'Instrument Sans (Swiss)',
      cssFamily: "'Instrument Sans', 'Inter', 'Helvetica Neue', sans-serif",
      license: 'SIL OFL-1.1',
      roleNote: 'Swiss Modernist Neo-Grotesk',
    },
    manrope: {
      id: 'manrope',
      label: 'Manrope (Nordic Arch)',
      cssFamily: "'Manrope', 'Inter', 'Helvetica Neue', sans-serif",
      license: 'SIL OFL-1.1',
      roleNote: 'Nordic Semi-Geometric Architectural Sans',
    },
    'plus-jakarta-sans': {
      id: 'plus-jakarta-sans',
      label: 'Plus Jakarta Sans (Studio)',
      cssFamily: "'Plus Jakarta Sans', 'Inter', 'Helvetica Neue', sans-serif",
      license: 'SIL OFL-1.1',
      roleNote: 'Geometric Modern Studio Display',
    },
    sora: {
      id: 'sora',
      label: 'Sora (AI Tech Brand)',
      cssFamily: "'Sora', 'Inter', 'Helvetica Neue', sans-serif",
      license: 'SIL OFL-1.1',
      roleNote: 'Act 2 Recommended — Contemporary AI & Digital Brand',
    },
    'space-grotesk': {
      id: 'space-grotesk',
      label: 'Space Grotesk (Tech)',
      cssFamily: "'Space Grotesk', 'Inter', 'Helvetica Neue', sans-serif",
      license: 'SIL OFL-1.1',
      roleNote: 'Engineered Tech Brand Neo-Grotesk',
    },
    'host-grotesk': {
      id: 'host-grotesk',
      label: 'Host Grotesk (Uniwidth)',
      cssFamily: "'Host Grotesk', 'Inter', 'Helvetica Neue', sans-serif",
      license: 'SIL OFL-1.1',
      roleNote: 'Sharp Uniwidth Contemporary Digital Grotesk',
    },
    archivo: {
      id: 'archivo',
      label: 'Archivo (Industrial)',
      cssFamily: "'Archivo', 'Inter', 'Helvetica Neue', sans-serif",
      license: 'SIL OFL-1.1',
      roleNote: 'Disciplined Industrial Neo-Grotesk',
    },
    urbanist: {
      id: 'urbanist',
      label: 'Urbanist (Studio Display)',
      cssFamily: "'Urbanist', 'Inter', 'Helvetica Neue', sans-serif",
      license: 'SIL OFL-1.1',
      roleNote: 'Act 3 Recommended — Expansive Digital Design Studio',
    },
    inter: {
      id: 'inter',
      label: 'Inter (F1.6.2 Baseline)',
      cssFamily: "'Inter', 'Helvetica Neue', 'Segoe UI', Arial, sans-serif",
      license: 'SIL OFL-1.1',
      roleNote: 'Original F1.6.2 Baseline Comparison',
    },
  });

export const ACT1_FONT_CANDIDATES: readonly EditorialDisplayFontId[] = [
  'outfit',
  'instrument-sans',
  'manrope',
  'plus-jakarta-sans',
  'inter',
];

export const ACT2_FONT_CANDIDATES: readonly EditorialDisplayFontId[] = [
  'sora',
  'space-grotesk',
  'host-grotesk',
  'archivo',
  'inter',
];

export const ACT3_FONT_CANDIDATES: readonly EditorialDisplayFontId[] = [
  'urbanist',
  'plus-jakarta-sans',
  'instrument-sans',
  'manrope',
  'inter',
];

/**
 * Centralized F1.6.2 / Rev.1 Editorial Typography Engineering Calibration Parameters.
 *
 * Strictly preserves:
 * - User-locked verbatim copy across SPACE / MIND / ABOUT
 * - User-locked compositional structures (Act 1 horizontal juxtaposition,
 *   Act 2 B-plan asymmetric offset + horizontal mode strip, Act 3 centered 4-layer stack)
 * - Unchanged F1.6.2 scroll entrance/exit timeline and vertical motion
 *
 * Font selection, weights, tracking, leading, and scale values below are engineering
 * calibration values pending user visual acceptance, exposed via Shift+L Dev Parameter Lab.
 */
export interface TypographyConfig {
  readonly presetId: TypographyPresetId | 'custom';

  // === Global vertical scroll motion (unchanged F1.6.2 The Drop vertical travel) ===
  readonly travelDistancePx: number;
  readonly globalScale: number;

  // Motion windows mapped onto the single F1.6.1 scroll progress [0..1]
  readonly act1EnterStart: number;
  readonly act1EnterEnd: number;
  readonly act1ExitStart: number;
  readonly act1ExitEnd: number;

  readonly act2EnterStart: number;
  readonly act2EnterEnd: number;
  readonly act2ExitStart: number;
  readonly act2ExitEnd: number;

  readonly act3EnterStart: number;
  readonly act3EnterEnd: number;

  // === Act 1: SPACE — Architectural Modernism ===
  readonly act1Font: EditorialDisplayFontId;
  readonly act1TitleWeight: EditorialFontWeight;
  readonly act1CoreWeight: EditorialFontWeight;
  readonly act1BodyWeight: EditorialFontWeight;
  readonly act1Scale: number;
  readonly act1TitleBasePx: number;
  readonly act1CoreBasePx: number;
  readonly act1BodyBasePx: number;
  readonly act1LeftPct: number;
  readonly act1TopPct: number;
  readonly act1TitleTrackingEm: number;
  readonly act1CoreTrackingEm: number;
  readonly act1BodyTrackingEm: number;
  readonly act1BodyLineHeight: number;

  // === Act 2: MIND — Contemporary Tech Branding ===
  readonly act2Font: EditorialDisplayFontId;
  readonly act2TitleWeight: EditorialFontWeight;
  readonly act2CoreWeight: EditorialFontWeight;
  readonly act2BodyWeight: EditorialFontWeight;
  readonly act2Scale: number;
  readonly act2TitleBasePx: number;
  readonly act2CoreBasePx: number;
  readonly act2BodyBasePx: number;
  readonly act2LeftPct: number;
  readonly act2TopPct: number;
  readonly act2TitleTrackingEm: number;
  readonly act2CoreTrackingEm: number;
  readonly act2BodyTrackingEm: number;
  readonly act2BodyLineHeight: number;
  readonly act2ModesTrackingEm: number;

  // === Act 3: ABOUT — Digital Design Studio ===
  readonly act3Font: EditorialDisplayFontId;
  readonly act3TitleWeight: EditorialFontWeight;
  readonly act3TeamLabelWeight: EditorialFontWeight;
  readonly act3MemberWeight: EditorialFontWeight;
  readonly act3Scale: number;
  readonly act3TitleBasePx: number;
  readonly act3TeamLabelBasePx: number;
  readonly act3MemberBasePx: number;
  readonly act3CenterXPct: number;
  readonly act3TopPct: number;
  readonly act3TitleTrackingEm: number;
  readonly act3TeamLabelTrackingEm: number;
  readonly act3MemberTrackingEm: number;
  readonly act3MemberRowGapRatio: number;
  readonly act3MemberColGapEm: number;
}

export type TypographyConfigPatch = Partial<TypographyConfig>;

const SHARED_SCROLL_TIMING = Object.freeze({
  travelDistancePx: 112,
  globalScale: 1.0,
  act1EnterStart: 0.09,
  act1EnterEnd: 0.24,
  act1ExitStart: 0.37,
  act1ExitEnd: 0.49,
  act2EnterStart: 0.47,
  act2EnterEnd: 0.59,
  act2ExitStart: 0.72,
  act2ExitEnd: 0.83,
  act3EnterStart: 0.80,
  act3EnterEnd: 0.91,
});

/**
 * Original F1.6.2 Baseline preserved intact for live side-by-side comparison in Shift+L Lab.
 */
export const F162_BASELINE_TYPOGRAPHY_CONFIG: TypographyConfig = Object.freeze({
  presetId: 'f162_baseline',
  ...SHARED_SCROLL_TIMING,

  act1Font: 'inter',
  act1TitleWeight: 400,
  act1CoreWeight: 400,
  act1BodyWeight: 400,
  act1Scale: 1.0,
  act1TitleBasePx: 57,
  act1CoreBasePx: 18,
  act1BodyBasePx: 12,
  act1LeftPct: 5.8,
  act1TopPct: 50.0,
  act1TitleTrackingEm: -0.052,
  act1CoreTrackingEm: 0.015,
  act1BodyTrackingEm: 0.015,
  act1BodyLineHeight: 1.58,

  act2Font: 'inter',
  act2TitleWeight: 400,
  act2CoreWeight: 400,
  act2BodyWeight: 400,
  act2Scale: 1.0,
  act2TitleBasePx: 91,
  act2CoreBasePx: 21,
  act2BodyBasePx: 12,
  act2LeftPct: 5.8,
  act2TopPct: 49.0,
  act2TitleTrackingEm: -0.055,
  act2CoreTrackingEm: 0.015,
  act2BodyTrackingEm: 0.015,
  act2BodyLineHeight: 1.58,
  act2ModesTrackingEm: 0.005,

  act3Font: 'inter',
  act3TitleWeight: 400,
  act3TeamLabelWeight: 400,
  act3MemberWeight: 400,
  act3Scale: 1.0,
  act3TitleBasePx: 88,
  act3TeamLabelBasePx: 15,
  act3MemberBasePx: 23,
  act3CenterXPct: 72.5,
  act3TopPct: 50.0,
  act3TitleTrackingEm: -0.045,
  act3TeamLabelTrackingEm: 0.2,
  act3MemberTrackingEm: 0.087,
  act3MemberRowGapRatio: 1.65,
  act3MemberColGapEm: 3.15,
});

/**
 * F1.6.2 Rev.1 Recommended Modern Typography System (Engineering Trial Default):
 * - Act 1 SPACE: Outfit 500 (Architectural Modernism — crisp circular C, taut S, geometric A)
 * - Act 2 MIND:  Sora 500 (Contemporary Tech Branding — wide grounded M, angular N, beveled D)
 * - Act 3 ABOUT: Urbanist 500 (Digital Design Studio — expansive calm O/U studio poise)
 * - Chinese:     Local offline Noto Sans SC 500 (core) / 300 (light body) / 400 (equal 6 members)
 */
export const REV1_RECOMMENDED_TYPOGRAPHY_CONFIG: TypographyConfig = Object.freeze({
  presetId: 'rev1_recommended',
  ...SHARED_SCROLL_TIMING,

  // Act 1 SPACE — Architectural Modernism
  act1Font: 'outfit',
  act1TitleWeight: 500,
  act1CoreWeight: 500,
  act1BodyWeight: 300,
  act1Scale: 1.0,
  act1TitleBasePx: 63,
  act1CoreBasePx: 18.5,
  act1BodyBasePx: 12,
  act1LeftPct: 5.8,
  act1TopPct: 50.0,
  act1TitleTrackingEm: -0.028,
  act1CoreTrackingEm: 0.035,
  act1BodyTrackingEm: 0.025,
  act1BodyLineHeight: 1.68,

  // Act 2 MIND — Contemporary Tech Branding
  act2Font: 'sora',
  act2TitleWeight: 500,
  act2CoreWeight: 500,
  act2BodyWeight: 300,
  act2Scale: 1.0,
  act2TitleBasePx: 88,
  act2CoreBasePx: 21,
  act2BodyBasePx: 12,
  act2LeftPct: 5.8,
  act2TopPct: 49.0,
  act2TitleTrackingEm: -0.036,
  act2CoreTrackingEm: 0.035,
  act2BodyTrackingEm: 0.025,
  act2BodyLineHeight: 1.68,
  act2ModesTrackingEm: 0.015,

  // Act 3 ABOUT — Digital Design Studio
  act3Font: 'urbanist',
  act3TitleWeight: 500,
  act3TeamLabelWeight: 500,
  act3MemberWeight: 400,
  act3Scale: 1.0,
  act3TitleBasePx: 92,
  act3TeamLabelBasePx: 14,
  act3MemberBasePx: 22.5,
  act3CenterXPct: 72.5,
  act3TopPct: 50.0,
  act3TitleTrackingEm: -0.014,
  act3TeamLabelTrackingEm: 0.28,
  act3MemberTrackingEm: 0.11,
  act3MemberRowGapRatio: 1.68,
  act3MemberColGapEm: 3.25,
});

/**
 * Curated Alternative Preset 1: Swiss Architectural + Space Grotesk Tech + Studio Jakarta
 */
export const ALT_SWISS_SPACE_TYPOGRAPHY_CONFIG: TypographyConfig = Object.freeze({
  ...REV1_RECOMMENDED_TYPOGRAPHY_CONFIG,
  presetId: 'alt_swiss_space',
  act1Font: 'instrument-sans',
  act1TitleBasePx: 62,
  act1TitleTrackingEm: -0.038,
  act2Font: 'space-grotesk',
  act2TitleBasePx: 92,
  act2TitleTrackingEm: -0.035,
  act3Font: 'plus-jakarta-sans',
  act3TitleWeight: 400,
  act3TitleBasePx: 90,
  act3TitleTrackingEm: -0.022,
});

/**
 * Curated Alternative Preset 2: Nordic Arch Manrope + Uniwidth Host Grotesk + Plus Jakarta Studio
 */
export const ALT_NORDIC_HOST_TYPOGRAPHY_CONFIG: TypographyConfig = Object.freeze({
  ...REV1_RECOMMENDED_TYPOGRAPHY_CONFIG,
  presetId: 'alt_nordic_host',
  act1Font: 'manrope',
  act1TitleBasePx: 62,
  act1TitleTrackingEm: -0.036,
  act2Font: 'host-grotesk',
  act2TitleBasePx: 90,
  act2TitleTrackingEm: -0.04,
  act3Font: 'plus-jakarta-sans',
  act3TitleWeight: 500,
  act3TitleBasePx: 88,
  act3TitleTrackingEm: -0.024,
});

export const TYPOGRAPHY_PRESETS: Readonly<Record<TypographyPresetId, TypographyConfig>> =
  Object.freeze({
    rev1_recommended: REV1_RECOMMENDED_TYPOGRAPHY_CONFIG,
    f162_baseline: F162_BASELINE_TYPOGRAPHY_CONFIG,
    alt_swiss_space: ALT_SWISS_SPACE_TYPOGRAPHY_CONFIG,
    alt_nordic_host: ALT_NORDIC_HOST_TYPOGRAPHY_CONFIG,
  });

export const DEFAULT_TYPOGRAPHY_CONFIG: TypographyConfig = REV1_RECOMMENDED_TYPOGRAPHY_CONFIG;

export interface TypographyDiagnostics {
  readonly active: boolean;
  readonly progress: number;
  readonly presetId: TypographyConfig['presetId'];
  readonly fonts: {
    readonly act1: EditorialDisplayFontId;
    readonly act2: EditorialDisplayFontId;
    readonly act3: EditorialDisplayFontId;
  };
  readonly act1: SingleActTypographyMotion;
  readonly act2: SingleActTypographyMotion;
  readonly act3: SingleActTypographyMotion;
  readonly githubInteractive: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function sanitizeFontId(
  v: unknown,
  fallback: EditorialDisplayFontId
): EditorialDisplayFontId {
  if (typeof v === 'string' && v in EDITORIAL_FONT_META) {
    return v as EditorialDisplayFontId;
  }
  return fallback;
}

function sanitizeWeight(
  v: unknown,
  fallback: EditorialFontWeight
): EditorialFontWeight {
  if (v === 300 || v === 400 || v === 500 || v === 600) return v;
  if (typeof v === 'number' && Number.isFinite(v)) {
    const snapped = Math.round(v / 100) * 100;
    if (snapped <= 300) return 300;
    if (snapped === 400) return 400;
    if (snapped === 500) return 500;
    return 600;
  }
  return fallback;
}

function easeOutCubic(u: number): number {
  const t = clamp(u, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

function easeInCubic(u: number): number {
  const t = clamp(u, 0, 1);
  return t * t * t;
}

function easeInOutQuad(u: number): number {
  const t = clamp(u, 0, 1);
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function evalActVerticalMotion(
  progress: number,
  enterStart: number,
  enterEnd: number,
  exitStart: number | null,
  exitEnd: number | null,
  travelPx: number,
  reducedMotion: boolean
): SingleActTypographyMotion {
  const effTravel = reducedMotion ? travelPx * 0.14 : travelPx;

  if (progress <= enterStart) {
    return {
      visible: false,
      interactive: false,
      opacity: 0,
      translateYPx: effTravel,
      phase: 'hidden',
    };
  }

  if (progress < enterEnd) {
    const u = (progress - enterStart) / Math.max(0.001, enterEnd - enterStart);
    const posE = easeOutCubic(u);
    const opE = easeInOutQuad(clamp(u * 1.18, 0, 1));
    return {
      visible: opE > 0.008,
      interactive: opE >= 0.7,
      opacity: Math.round(opE * 1000) / 1000,
      translateYPx: Math.round((1 - posE) * effTravel * 100) / 100,
      phase: 'entering',
    };
  }

  if (exitStart === null || exitEnd === null || progress <= exitStart) {
    return {
      visible: true,
      interactive: true,
      opacity: 1,
      translateYPx: 0,
      phase: 'holding',
    };
  }

  if (progress < exitEnd) {
    const u = (progress - exitStart) / Math.max(0.001, exitEnd - exitStart);
    const posE = easeInCubic(u);
    const opE = 1 - easeInOutQuad(clamp(u * 1.12, 0, 1));
    return {
      visible: opE > 0.008,
      interactive: opE >= 0.7,
      opacity: Math.round(opE * 1000) / 1000,
      translateYPx: Math.round(-posE * effTravel * 100) / 100,
      phase: 'exiting',
    };
  }

  return {
    visible: false,
    interactive: false,
    opacity: 0,
    translateYPx: -effTravel,
    phase: 'hidden',
  };
}

/**
 * Evaluates exact vertical displacement & opacity for all 3 editorial acts
 * strictly from the single F1.6.1 `smoothScrollProgress` source (unchanged from F1.6.2).
 */
export function evaluateEditorialTypographyFrame(
  frame: NarrativeFrameSnapshot,
  config: TypographyConfig
): TypographyFrameEvaluation {
  if (!frame.active) {
    const hidden: SingleActTypographyMotion = {
      visible: false,
      interactive: false,
      opacity: 0,
      translateYPx: config.travelDistancePx,
      phase: 'hidden',
    };
    return {
      active: false,
      progress: 0,
      act1: hidden,
      act2: hidden,
      act3: hidden,
    };
  }

  const p = clamp(frame.progress, 0, 1);
  const travel = config.travelDistancePx;
  const rm = frame.reducedMotion;

  const act1 = evalActVerticalMotion(
    p,
    config.act1EnterStart,
    config.act1EnterEnd,
    config.act1ExitStart,
    config.act1ExitEnd,
    travel,
    rm
  );

  const act2 = evalActVerticalMotion(
    p,
    config.act2EnterStart,
    config.act2EnterEnd,
    config.act2ExitStart,
    config.act2ExitEnd,
    travel,
    rm
  );

  const act3 = evalActVerticalMotion(
    p,
    config.act3EnterStart,
    config.act3EnterEnd,
    null,
    null,
    travel,
    rm
  );

  return {
    active: true,
    progress: Math.round(p * 1000) / 1000,
    act1,
    act2,
    act3,
  };
}

export function sanitizeTypographyConfigPatch(
  prev: TypographyConfig,
  patch: TypographyConfigPatch
): TypographyConfig {
  const num = (key: keyof TypographyConfig, lo: number, hi: number): number => {
    const candidate = patch[key];
    const base = prev[key] as number;
    return clamp(typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : base, lo, hi);
  };

  const a1s = num('act1EnterStart', 0.04, 0.22);
  const a1e = clamp(num('act1EnterEnd', 0.08, 0.34), a1s + 0.04, 0.34);
  const a1xs = clamp(num('act1ExitStart', 0.24, 0.46), a1e + 0.02, 0.46);
  const a1xe = clamp(num('act1ExitEnd', 0.32, 0.56), a1xs + 0.04, 0.56);

  const a2s = num('act2EnterStart', 0.38, 0.56);
  const a2e = clamp(num('act2EnterEnd', 0.44, 0.68), a2s + 0.04, 0.68);
  const a2xs = clamp(num('act2ExitStart', 0.56, 0.80), a2e + 0.02, 0.80);
  const a2xe = clamp(num('act2ExitEnd', 0.64, 0.90), a2xs + 0.04, 0.90);

  const a3s = num('act3EnterStart', 0.72, 0.88);
  const a3e = clamp(num('act3EnterEnd', 0.78, 0.98), a3s + 0.04, 0.98);

  const nextPresetId: TypographyConfig['presetId'] =
    patch.presetId && (patch.presetId === 'custom' || patch.presetId in TYPOGRAPHY_PRESETS)
      ? patch.presetId
      : 'custom';

  return Object.freeze({
    presetId: nextPresetId,
    travelDistancePx: num('travelDistancePx', 24, 240),
    globalScale: num('globalScale', 0.75, 1.35),

    act1EnterStart: a1s,
    act1EnterEnd: a1e,
    act1ExitStart: a1xs,
    act1ExitEnd: a1xe,

    act2EnterStart: a2s,
    act2EnterEnd: a2e,
    act2ExitStart: a2xs,
    act2ExitEnd: a2xe,

    act3EnterStart: a3s,
    act3EnterEnd: a3e,

    act1Font: sanitizeFontId(patch.act1Font, prev.act1Font),
    act1TitleWeight: sanitizeWeight(patch.act1TitleWeight, prev.act1TitleWeight),
    act1CoreWeight: sanitizeWeight(patch.act1CoreWeight, prev.act1CoreWeight),
    act1BodyWeight: sanitizeWeight(patch.act1BodyWeight, prev.act1BodyWeight),
    act1Scale: num('act1Scale', 0.7, 1.4),
    act1TitleBasePx: num('act1TitleBasePx', 36, 92),
    act1CoreBasePx: num('act1CoreBasePx', 12, 32),
    act1BodyBasePx: num('act1BodyBasePx', 9, 20),
    act1LeftPct: num('act1LeftPct', 2.5, 16),
    act1TopPct: num('act1TopPct', 30, 70),
    act1TitleTrackingEm: num('act1TitleTrackingEm', -0.1, 0.06),
    act1CoreTrackingEm: num('act1CoreTrackingEm', -0.02, 0.14),
    act1BodyTrackingEm: num('act1BodyTrackingEm', -0.02, 0.12),
    act1BodyLineHeight: num('act1BodyLineHeight', 1.2, 2.2),

    act2Font: sanitizeFontId(patch.act2Font, prev.act2Font),
    act2TitleWeight: sanitizeWeight(patch.act2TitleWeight, prev.act2TitleWeight),
    act2CoreWeight: sanitizeWeight(patch.act2CoreWeight, prev.act2CoreWeight),
    act2BodyWeight: sanitizeWeight(patch.act2BodyWeight, prev.act2BodyWeight),
    act2Scale: num('act2Scale', 0.7, 1.4),
    act2TitleBasePx: num('act2TitleBasePx', 52, 130),
    act2CoreBasePx: num('act2CoreBasePx', 14, 36),
    act2BodyBasePx: num('act2BodyBasePx', 9, 20),
    act2LeftPct: num('act2LeftPct', 2.5, 16),
    act2TopPct: num('act2TopPct', 30, 70),
    act2TitleTrackingEm: num('act2TitleTrackingEm', -0.1, 0.06),
    act2CoreTrackingEm: num('act2CoreTrackingEm', -0.02, 0.14),
    act2BodyTrackingEm: num('act2BodyTrackingEm', -0.02, 0.12),
    act2BodyLineHeight: num('act2BodyLineHeight', 1.2, 2.2),
    act2ModesTrackingEm: num('act2ModesTrackingEm', -0.02, 0.1),

    act3Font: sanitizeFontId(patch.act3Font, prev.act3Font),
    act3TitleWeight: sanitizeWeight(patch.act3TitleWeight, prev.act3TitleWeight),
    act3TeamLabelWeight: sanitizeWeight(patch.act3TeamLabelWeight, prev.act3TeamLabelWeight),
    act3MemberWeight: sanitizeWeight(patch.act3MemberWeight, prev.act3MemberWeight),
    act3Scale: num('act3Scale', 0.7, 1.4),
    act3TitleBasePx: num('act3TitleBasePx', 52, 130),
    act3TeamLabelBasePx: num('act3TeamLabelBasePx', 10, 26),
    act3MemberBasePx: num('act3MemberBasePx', 14, 36),
    act3CenterXPct: num('act3CenterXPct', 60, 84),
    act3TopPct: num('act3TopPct', 30, 70),
    act3TitleTrackingEm: num('act3TitleTrackingEm', -0.1, 0.06),
    act3TeamLabelTrackingEm: num('act3TeamLabelTrackingEm', 0.06, 0.45),
    act3MemberTrackingEm: num('act3MemberTrackingEm', 0.0, 0.22),
    act3MemberRowGapRatio: num('act3MemberRowGapRatio', 1.15, 2.4),
    act3MemberColGapEm: num('act3MemberColGapEm', 1.4, 6.0),
  });
}
