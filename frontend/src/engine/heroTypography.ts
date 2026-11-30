/**
 * MC-014A — R2-D NOCTURNAL LIGATURE (夜航连构 · 定制精修版)
 * Production Bespoke Cubic-Bezier SVG Typography Engine & Spatial Projection Math.
 *
 * Authoritative sources:
 * 1. User-exported locked parameter JSON (2026-11-27T20:19:07.585Z, directionId: "r2_ligature")
 * 2. Approved prototype implementation:
 *    - prototypes/typography-lab/glyphEngine.js
 *    - prototypes/typography-lab/app.js
 *    - prototypes/typography-lab/lab.css
 *    - prototypes/typography-lab/presets.js
 *
 * Zero runtime per-frame allocations: all bespoke SVG word geometries are built once
 * and cached immutably at module initialization. Only lightweight numeric viewport
 * transforms and idle sine float offsets are evaluated at runtime.
 */

export type HeroTypographyOcclusionMode = 'behind' | 'flush' | 'front';

export interface R2DTypographyParameters {
  readonly directionId: 'r2_ligature';
  readonly directionName: string;
  readonly copyEn: string;
  readonly copyZh: string;
  readonly copyZhTop: string;
  readonly copyZhBottom: string;
  readonly perspectiveAngleDeg: number;
  readonly perspectiveDepthPx: number;
  readonly skewDeg: number;
  readonly wordDislocationPx: number;
  readonly intraLetterDislocation: number;
  readonly globalScale: number;
  readonly glyphStretchY: number;
  readonly strokeWeight: number;
  readonly strokeExtension: number;
  readonly occlusionMode: HeroTypographyOcclusionMode;
  readonly occlusionOverlapPx: number;
  readonly textLuminance: number;
  readonly slowFloatEnabled: boolean;
  readonly floatAmplitude: number;
  /** Optical Taper (%) — 锥形透视收束 */
  readonly uniqueA: number;
  /** Ligature Conduit (%) — 连笔导流强度 (user-locked at 0) */
  readonly uniqueB: number;
  /** R2-D pitch tilt on flanking 3D planes (degrees, +2 left / -2 right) */
  readonly planePitchXDeg: number;
  /** R2-D right-flank wireframe-wedge duality ratio (VIS / IBLE.) */
  readonly rightHybridWireRatio: number;
  /** R2-D idle float angular frequency (rad/s) & right-plane phase lag (rad) */
  readonly floatAngularFreqRadPerSec: number;
  readonly floatRightPhaseOffsetRad: number;
}

/**
 * Locked formal R2-D NOCTURNAL LIGATURE design parameters (immutable single source of truth).
 * Strictly preserves user-chosen zero values (`intraLetterDislocation: 0`, `uniqueB: 0`).
 */
export const R2D_TYPOGRAPHY_CONFIG: R2DTypographyParameters = Object.freeze({
  directionId: 'r2_ligature',
  directionName: 'R2-D NOCTURNAL LIGATURE (夜航连构 · 定制精修版)',
  copyEn: 'MAKING INTELLIGENCE VISIBLE.',
  copyZh: '让智能，成为可观察的过程。',
  copyZhTop: '让智能，',
  copyZhBottom: '成为可观察的过程。',
  perspectiveAngleDeg: 42,
  perspectiveDepthPx: 960,
  skewDeg: -22,
  wordDislocationPx: 128,
  intraLetterDislocation: 0,
  globalScale: 1.02,
  glyphStretchY: 1.84,
  strokeWeight: 1.5,
  strokeExtension: 128,
  occlusionMode: 'behind',
  occlusionOverlapPx: 38,
  textLuminance: 0.94,
  slowFloatEnabled: true,
  floatAmplitude: 9,
  uniqueA: 60,
  uniqueB: 0,
  /** R2-D pitch tilt on flanking 3D planes (degrees, +2 left / -2 right) */
  planePitchXDeg: 2.0,
  /** Unified solid calligraphic fill on right flank (user visual acceptance revision: match left flank solid style) */
  rightHybridWireRatio: 0,
  floatAngularFreqRadPerSec: 0.72,
  floatRightPhaseOffsetRad: Math.PI * 0.65,
});

/** Reference prototype viewport metrics matching formal F1.1 Rev.2 1920×1080 framing */
export const R2D_REFERENCE_VIEWPORT = Object.freeze({
  width: 1920,
  height: 1080,
  monolithSizePx: 924,
  monolithHalfPx: 462,
  flankWidthPx: 498,
  monolithFillRatioDesktop: 0.855,
  monolithFillRatioPortrait: 0.84,
});

export interface HeroTypographyFrameSnapshot {
  readonly visible: boolean;
  readonly opacity: number;
  readonly floatTimeSec: number;
  readonly reducedMotion: boolean;
  readonly wallState: string;
}

export interface HeroTypographyDiagnostics {
  readonly directionId: 'r2_ligature';
  readonly visible: boolean;
  readonly opacity: number;
  readonly floatTimeSec: number;
  readonly floatLeftPx: number;
  readonly floatRightPx: number;
  readonly reducedMotion: boolean;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly monolithSizePx: number;
  readonly flankWidthPx: number;
  readonly planeScale: number;
  readonly orbitScale: number;
  readonly effectivePerspectivePx: number;
  readonly occlusionMode: HeroTypographyOcclusionMode;
  readonly occlusionOverlapPx: number;
  readonly effectiveOverlapPx: number;
  readonly uniqueA: number;
  readonly uniqueB: number;
  readonly intraLetterDislocation: number;
  readonly ligatureConduitCount: number;
  readonly sweptFootRendered: boolean;
  readonly opticalNeedleRendered: boolean;
  readonly copyEn: string;
  readonly copyZh: string;
}

export interface WordGlyphData {
  readonly id: 'making' | 'intel' | 'ligence' | 'vis' | 'ible';
  readonly text: string;
  readonly viewBox: string;
  readonly baseWidthPx: number;
  readonly baseHeightPx: number;
  readonly ligatureConduitCount: number;
  readonly hasSweptFoot: boolean;
  readonly hasOpticalNeedle: boolean;
  readonly innerSvg: string;
}

export interface ResponsiveR2DLayout {
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly monolithSizePx: number;
  readonly monolithHalfPx: number;
  readonly flankWidthPx: number;
  /** Uniform crisp scale for left/right 498×1080 typography planes (no aspect distortion) */
  readonly planeScale: number;
  /** Uniform scale for the concentric orbital arcs backdrop */
  readonly orbitScale: number;
  readonly planeWidthPx: number;
  readonly planeHeightPx: number;
  readonly planeTopOffsetPx: number;
  readonly perspectivePx: number;
  readonly perspectiveOriginOffsetPx: number;
  readonly effectiveOverlapPx: number;
  readonly effectiveFloatAmplitudePx: number;
  readonly leftSlots: {
    readonly making: { readonly rightPx: number; readonly topPx: number; readonly skewYDeg: number };
    readonly intel: { readonly rightPx: number; readonly topPx: number; readonly skewYDeg: number };
    readonly ligence: { readonly rightPx: number; readonly topPx: number; readonly skewYDeg: number };
  };
  readonly rightSlots: {
    readonly vis: { readonly leftPx: number; readonly topPx: number; readonly skewYDeg: number };
    readonly ible: { readonly leftPx: number; readonly topPx: number; readonly skewYDeg: number };
    readonly zhGroup: {
      readonly leftPx: number;
      readonly topPx: number;
      readonly skewYDeg: number;
      readonly fontSizePx: number;
      readonly bottomMarginTopPx: number;
      readonly bottomMarginLeftPx: number;
    };
  };
}

const CHAR_WIDTHS: Readonly<Record<string, number>> = {
  M: 86,
  A: 68,
  K: 66,
  I: 28,
  N: 68,
  G: 70,
  T: 64,
  E: 58,
  L: 54,
  C: 66,
  V: 68,
  S: 62,
  B: 66,
  '.': 22,
};

const BASE_H = 100;

function fmt(n: number): string {
  return Number(n).toFixed(2);
}

/**
 * Exact luminance-to-achromatic-hex conversion verbatim from prototypes/typography-lab/app.js.
 */
export function luminanceToHex(lum: number): string {
  const t = Math.max(0.22, Math.min(0.95, lum));
  const v = Math.round(t * 255);
  const r = Math.max(12, v - 2);
  const g = Math.max(12, v - 1);
  const b = Math.min(244, v + 3);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export const R2D_COLORS = Object.freeze({
  baseColor: luminanceToHex(R2D_TYPOGRAPHY_CONFIG.textLuminance),
  accentColor: luminanceToHex(Math.min(0.95, R2D_TYPOGRAPHY_CONFIG.textLuminance + 0.08)),
  zhColor: '#ffffff',
});

interface GlyphPaths {
  readonly stems: readonly string[];
  readonly hairlines: readonly string[];
}

/**
 * Verbatim port of `buildCalligraphicGlyph` from prototypes/typography-lab/glyphEngine.js.
 * Produces clean, unified cubic/quadratic Bezier contours with zero detached corner wedges.
 */
function buildCalligraphicGlyph(
  ch: string,
  opts: { readonly stemWidth: number; readonly hairThickness: number }
): GlyphPaths {
  const W = CHAR_WIDTHS[ch] ?? 64;
  const H = BASE_H;
  const sw = opts.stemWidth;
  const thin = opts.hairThickness;

  const stems: string[] = [];
  const hairlines: string[] = [];

  const rect = (x: number, y: number, w: number, h: number) =>
    `M${fmt(x)},${fmt(y)} L${fmt(x + w)},${fmt(y)} L${fmt(x + w)},${fmt(y + h)} L${fmt(x)},${fmt(y + h)} Z`;

  const diag = (x1: number, y1: number, x2: number, y2: number, w: number) =>
    `M${fmt(x1)},${fmt(y1)} L${fmt(x1 + w)},${fmt(y1)} L${fmt(x2 + w)},${fmt(y2)} L${fmt(x2)},${fmt(y2)} Z`;

  switch (ch) {
    case 'I': {
      const xL = (W - sw * 0.88) / 2;
      const xR = xL + sw * 0.88;
      const fl = 3.6;
      const fh = Math.max(4.5, thin * 1.1);
      stems.push(
        [
          `M ${fmt(xL - fl)} 0`,
          `L ${fmt(xR + fl)} 0`,
          `Q ${fmt(xR)} ${fmt(fh * 0.55)}, ${fmt(xR)} ${fmt(fh)}`,
          `L ${fmt(xR)} ${fmt(H - fh)}`,
          `Q ${fmt(xR)} ${fmt(H - fh * 0.55)}, ${fmt(xR + fl)} ${fmt(H)}`,
          `L ${fmt(xL - fl)} ${fmt(H)}`,
          `Q ${fmt(xL)} ${fmt(H - fh * 0.55)}, ${fmt(xL)} ${fmt(H - fh)}`,
          `L ${fmt(xL)} ${fmt(fh)}`,
          `Q ${fmt(xL)} ${fmt(fh * 0.55)}, ${fmt(xL - fl)} 0`,
          'Z',
        ].join(' ')
      );
      break;
    }

    case '.': {
      const r = Math.max(7.2, Math.min(10.5, sw * 0.5));
      const cx = W / 2;
      const cy = H - r;
      stems.push(
        `M${fmt(cx - r)},${fmt(cy)} A${fmt(r)},${fmt(r)} 0 1,0 ${fmt(cx + r)},${fmt(cy)} A${fmt(r)},${fmt(r)} 0 1,0 ${fmt(cx - r)},${fmt(cy)} Z`
      );
      break;
    }

    case 'L': {
      const tipH = Math.max(8, thin * 1.9);
      stems.push(
        [
          'M 0 0',
          `L ${fmt(sw)} 0`,
          `L ${fmt(sw)} ${fmt(H - thin)}`,
          `L ${fmt(W - 4)} ${fmt(H - thin)}`,
          `Q ${fmt(W + 1)} ${fmt(H - thin)}, ${fmt(W + 3)} ${fmt(H - tipH)}`,
          `L ${fmt(W + 5)} ${fmt(H - tipH)}`,
          `L ${fmt(W + 2)} ${fmt(H)}`,
          `L 0 ${fmt(H)}`,
          'Z',
        ].join(' ')
      );
      break;
    }

    case 'T': {
      const mid = (W - sw) / 2;
      hairlines.push(rect(0, 0, W, thin));
      stems.push(rect(mid, thin * 0.25, sw, H - thin * 0.25));
      break;
    }

    case 'E': {
      stems.push(rect(0, 0, sw, H));
      hairlines.push(rect(0, 0, W, thin));
      hairlines.push(rect(0, 48 - thin / 2, W * 0.78, thin));
      hairlines.push(rect(0, H - thin, W, thin));
      break;
    }

    case 'A': {
      const leftThin = Math.max(thin * 1.4, sw * 0.42);
      const rightThick = sw * 0.96;
      const apex = W * 0.5;
      hairlines.push(diag(apex - leftThin * 0.45, -1, 0, H, leftThin));
      stems.push(diag(apex - rightThick * 0.35, -1, W - rightThick, H, rightThick));
      hairlines.push(rect(W * 0.19, 62, W * 0.62, thin));
      break;
    }

    case 'V': {
      const leftThick = sw * 0.96;
      const rightThin = Math.max(thin * 1.4, sw * 0.42);
      const bot = W * 0.5;
      stems.push(diag(0, 0, bot - leftThick * 0.52, H + 1, leftThick));
      hairlines.push(diag(W - rightThin, 0, bot - rightThin * 0.3, H + 1, rightThin));
      break;
    }

    case 'N': {
      const thinStem = Math.max(thin * 1.38, sw * 0.42);
      const diagW = sw * 0.92;
      hairlines.push(rect(0, 0, thinStem, H));
      hairlines.push(rect(W - thinStem, 0, thinStem, H));
      stems.push(diag(thinStem * 0.2, 0, W - diagW - thinStem * 0.2, H, diagW));
      break;
    }

    case 'M': {
      const leftThin = Math.max(thin * 1.38, sw * 0.42);
      const rightThick = sw * 0.95;
      const midX = W / 2;
      const dropY = 88;
      hairlines.push(rect(0, 0, leftThin, H));
      stems.push(diag(leftThin * 0.25, 0, midX - sw * 0.42, dropY, sw * 0.86));
      hairlines.push(
        diag(midX - leftThin * 0.3, dropY, W - rightThick * 0.75, 0, leftThin * 1.05)
      );
      stems.push(rect(W - rightThick, 0, rightThick, H));
      break;
    }

    case 'K': {
      const jY = 52;
      const armThin = Math.max(thin * 1.38, sw * 0.42);
      stems.push(rect(0, 0, sw, H));
      hairlines.push(diag(W - armThin * 1.1, 0, sw * 0.82, jY, armThin));
      stems.push(diag(sw * 0.85, jY - 5, W - sw * 0.96, H, sw * 0.96));
      break;
    }

    case 'C': {
      const rx = sw;
      const ry = Math.max(thin * 1.25, sw * 0.54);
      const xR = W * 0.94;
      const xInnerR = xR - rx * 0.72;
      stems.push(
        [
          `M ${fmt(xR)} 28`,
          `C ${fmt(xR)} 8, ${fmt(W * 0.76)} -2, ${fmt(W * 0.52)} -2`,
          `C ${fmt(W * 0.16)} -2, 0 18, 0 50`,
          `C 0 82, ${fmt(W * 0.16)} 102, ${fmt(W * 0.52)} 102`,
          `C ${fmt(W * 0.76)} 102, ${fmt(xR)} 92, ${fmt(xR)} 72`,
          `L ${fmt(xInnerR)} 70`,
          `C ${fmt(xInnerR)} 84, ${fmt(W * 0.7)} ${fmt(H - ry)}, ${fmt(W * 0.52)} ${fmt(H - ry)}`,
          `C ${fmt(rx * 1.1)} ${fmt(H - ry)}, ${fmt(rx)} ${fmt(H * 0.76)}, ${fmt(rx)} 50`,
          `C ${fmt(rx)} ${fmt(H * 0.24)}, ${fmt(rx * 1.1)} ${fmt(ry)}, ${fmt(W * 0.52)} ${fmt(ry)}`,
          `C ${fmt(W * 0.7)} ${fmt(ry)}, ${fmt(xInnerR)} 16, ${fmt(xInnerR)} 30`,
          'Z',
        ].join(' ')
      );
      break;
    }

    case 'G': {
      const rx = sw;
      const ry = Math.max(thin * 1.25, sw * 0.54);
      const xR = W * 0.94;
      const xInnerR = xR - rx * 0.72;
      const barTop = 52;
      const barBot = barTop + thin * 1.15;
      stems.push(
        [
          `M ${fmt(xR)} 26`,
          `C ${fmt(xR)} 8, ${fmt(W * 0.76)} -2, ${fmt(W * 0.52)} -2`,
          `C ${fmt(W * 0.16)} -2, 0 18, 0 50`,
          `C 0 82, ${fmt(W * 0.16)} 102, ${fmt(W * 0.52)} 102`,
          `C ${fmt(W * 0.78)} 102, ${fmt(W * 0.96)} 90, ${fmt(W * 0.96)} 68`,
          `L ${fmt(W * 0.96)} ${fmt(barTop)}`,
          `L ${fmt(W * 0.5)} ${fmt(barTop)}`,
          `L ${fmt(W * 0.5)} ${fmt(barBot)}`,
          `L ${fmt(W * 0.96 - rx * 0.85)} ${fmt(barBot)}`,
          `L ${fmt(W * 0.96 - rx * 0.85)} 68`,
          `C ${fmt(W * 0.96 - rx * 0.85)} 84, ${fmt(W * 0.7)} ${fmt(H - ry)}, ${fmt(W * 0.52)} ${fmt(H - ry)}`,
          `C ${fmt(rx * 1.1)} ${fmt(H - ry)}, ${fmt(rx)} ${fmt(H * 0.76)}, ${fmt(rx)} 50`,
          `C ${fmt(rx)} ${fmt(H * 0.24)}, ${fmt(rx * 1.1)} ${fmt(ry)}, ${fmt(W * 0.52)} ${fmt(ry)}`,
          `C ${fmt(W * 0.7)} ${fmt(ry)}, ${fmt(xInnerR)} 16, ${fmt(xInnerR)} 28`,
          'Z',
        ].join(' ')
      );
      break;
    }

    case 'S': {
      const ry = Math.max(thin * 1.2, sw * 0.52);
      stems.push(
        [
          `M ${fmt(W * 0.92)} 24`,
          `C ${fmt(W * 0.9)} 6, ${fmt(W * 0.74)} -2, ${fmt(W * 0.48)} -2`,
          `C ${fmt(W * 0.16)} -2, ${fmt(W * 0.04)} 10, ${fmt(W * 0.04)} 27`,
          `C ${fmt(W * 0.04)} 45, ${fmt(W * 0.22)} 52, ${fmt(W * 0.48)} 56`,
          `C ${fmt(W * 0.72)} 60, ${fmt(W * 0.8)} 64, ${fmt(W * 0.8)} 74`,
          `C ${fmt(W * 0.8)} 85, ${fmt(W * 0.68)} ${fmt(H - ry)}, ${fmt(W * 0.48)} ${fmt(H - ry)}`,
          `C ${fmt(W * 0.26)} ${fmt(H - ry)}, ${fmt(W * 0.18)} 82, ${fmt(W * 0.17)} 70`,
          'L 0 72',
          `C 0 92, ${fmt(W * 0.18)} 102, ${fmt(W * 0.48)} 102`,
          `C ${fmt(W * 0.82)} 102, ${fmt(W * 0.98)} 90, ${fmt(W * 0.98)} 72`,
          `C ${fmt(W * 0.98)} 52, ${fmt(W * 0.78)} 44, ${fmt(W * 0.5)} 40`,
          `C ${fmt(W * 0.26)} 36, ${fmt(W * 0.2)} 32, ${fmt(W * 0.2)} 24`,
          `C ${fmt(W * 0.2)} 14, ${fmt(W * 0.3)} ${fmt(ry)}, ${fmt(W * 0.48)} ${fmt(ry)}`,
          `C ${fmt(W * 0.68)} ${fmt(ry)}, ${fmt(W * 0.75)} 16, ${fmt(W * 0.76)} 26`,
          'Z',
        ].join(' ')
      );
      break;
    }

    case 'B': {
      const ry = Math.max(thin * 1.15, sw * 0.5);
      const midY = 48;
      const topR = W * 0.92;
      const botR = W * 0.98;
      const outer = [
        `M 0 0 L ${fmt(W * 0.54)} 0`,
        `C ${fmt(topR * 0.86)} 0, ${fmt(topR)} 8, ${fmt(topR)} 24`,
        `C ${fmt(topR)} 38, ${fmt(topR * 0.84)} ${fmt(midY - 2)}, ${fmt(W * 0.68)} ${fmt(midY)}`,
        `C ${fmt(botR * 0.86)} ${fmt(midY + 2)}, ${fmt(botR)} 60, ${fmt(botR)} 75`,
        `C ${fmt(botR)} 92, ${fmt(botR * 0.86)} 100, ${fmt(W * 0.56)} 100`,
        'L 0 100 Z',
      ].join(' ');
      const c1x = sw;
      const c1R = topR - sw * 0.92;
      const topCounter = [
        `M ${fmt(c1x)} ${fmt(ry)} L ${fmt(W * 0.5)} ${fmt(ry)}`,
        `C ${fmt(c1R)} ${fmt(ry)}, ${fmt(c1R)} ${fmt(midY - ry * 0.85)}, ${fmt(W * 0.5)} ${fmt(midY - ry * 0.85)}`,
        `L ${fmt(c1x)} ${fmt(midY - ry * 0.85)} Z`,
      ].join(' ');
      const c2R = botR - sw * 0.96;
      const botCounter = [
        `M ${fmt(c1x)} ${fmt(midY + ry * 0.85)} L ${fmt(W * 0.52)} ${fmt(midY + ry * 0.85)}`,
        `C ${fmt(c2R)} ${fmt(midY + ry * 0.85)}, ${fmt(c2R)} ${fmt(H - ry)}, ${fmt(W * 0.52)} ${fmt(H - ry)}`,
        `L ${fmt(c1x)} ${fmt(H - ry)} Z`,
      ].join(' ');
      stems.push(`${outer} ${topCounter} ${botCounter}`);
      break;
    }

    default:
      stems.push(rect(0, 0, W, H));
  }

  return { stems, hairlines };
}

interface WordBuildSpec {
  readonly id: WordGlyphData['id'];
  readonly text: string;
  readonly tracking: number;
  readonly taperDirection: -1 | 0 | 1;
  readonly hybridWireRatio: number;
  readonly ligatures: boolean;
  readonly sweptFoot: boolean;
  readonly opticalNeedle: 'left' | 'right' | 'diag-left' | false;
  readonly fontSizeScale: number;
}

function buildWordGlyphData(spec: WordBuildSpec, params: R2DTypographyParameters): WordGlyphData {
  const {
    strokeWeight,
    glyphStretchY,
    intraLetterDislocation,
    strokeExtension,
    uniqueA,
    uniqueB,
  } = params;

  const baseColor = R2D_COLORS.accentColor;
  const accentColor = R2D_COLORS.accentColor;
  const stemWidth = 17.2 * strokeWeight;
  const hairThickness = 5.8 * strokeWeight;

  const chars = [...spec.text];
  const n = chars.length;
  const layouts: {
    readonly ch: string;
    readonly i: number;
    readonly x: number;
    readonly baseW: number;
    readonly wScaled: number;
    readonly localScaleY: number;
    readonly localScaleX: number;
  }[] = [];
  let cursorX = 0;

  for (let i = 0; i < n; i++) {
    const ch = chars[i];
    const baseW = CHAR_WIDTHS[ch] ?? 64;
    let localScaleY = glyphStretchY;
    let localScaleX = 1.0;

    if (spec.taperDirection !== 0) {
      const taperStrength = Math.max(0, Math.min(0.62, uniqueA / 100));
      const t = n > 1 ? i / (n - 1) : 0.5;
      const factor =
        spec.taperDirection < 0
          ? 1 + taperStrength * (0.62 - 1.24 * t)
          : 1 + taperStrength * (-0.62 + 1.24 * t);
      localScaleY *= Math.max(0.54, factor);
      localScaleX *= Math.max(0.75, 0.88 + 0.12 * factor);
    }

    const wScaled = baseW * localScaleX;
    layouts.push({ ch, i, x: cursorX, baseW, wScaled, localScaleY, localScaleX });
    const nextIsDot = chars[i + 1] === '.';
    cursorX +=
      wScaled +
      (nextIsDot ? spec.tracking * 0.45 : ch === 'I' ? spec.tracking * 0.92 : spec.tracking);
  }

  const totalW = Math.max(10, cursorX - spec.tracking);
  const maxH = BASE_H * glyphStretchY * 1.44;
  const viewTop = -24;
  const viewH = maxH + 54;

  let content = '';
  let ligatureConduitCount = 0;
  let hasSweptFoot = false;
  let hasOpticalNeedle = false;

  // Inter-letter ligature conduits strictly honor uniqueB (at locked uniqueB = 0, strength = 0 -> 0 conduits)
  if (spec.ligatures) {
    const strength = Math.max(0, Math.min(1, uniqueB / 100));
    if (strength > 0.08) {
      const strokeW = Math.max(2.2, hairThickness * (0.6 + 0.65 * strength));
      for (let i = 0; i < layouts.length - 1; i++) {
        const cur = layouts[i];
        const nxt = layouts[i + 1];
        const pair = cur.ch + nxt.ch;
        const yC = (BASE_H * glyphStretchY - BASE_H * cur.localScaleY) * 0.5;
        const yN = (BASE_H * glyphStretchY - BASE_H * nxt.localScaleY) * 0.5;
        if (pair === 'MA' || pair === 'TE' || pair === 'BL') {
          const x1 = cur.x + cur.wScaled * 0.85;
          const y1 = yC + BASE_H * cur.localScaleY * 0.98;
          const x2 = nxt.x + nxt.wScaled * 0.15;
          const y2 = yN + BASE_H * nxt.localScaleY * 0.98;
          const cx = (x1 + x2) * 0.5;
          const cy = Math.max(y1, y2) + 14 * strength;
          content += `<path d="M ${fmt(x1)} ${fmt(y1)} Q ${fmt(cx)} ${fmt(cy)}, ${fmt(x2)} ${fmt(y2)}" fill="none" stroke="${accentColor}" stroke-width="${fmt(strokeW)}" opacity="${fmt(0.55 + 0.4 * strength)}"/>`;
          ligatureConduitCount += 1;
        } else if (pair === 'KI' || pair === 'NG' || pair === 'GE' || pair === 'VI') {
          const x1 = cur.x + cur.wScaled * 0.72;
          const y1 = yC + BASE_H * cur.localScaleY * 0.52;
          const x2 = nxt.x + nxt.wScaled * 0.25;
          const y2 = yN + BASE_H * nxt.localScaleY * 0.52;
          content += `<line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="${accentColor}" stroke-width="${fmt(strokeW * 0.9)}" opacity="${fmt(0.45 + 0.45 * strength)}"/>`;
          ligatureConduitCount += 1;
        }
      }
    }
  }

  // R2-D sweeping calligraphic L-tail ribbon running beneath E.
  if (spec.sweptFoot && layouts.length >= 2) {
    const lItem = layouts.find((l) => l.ch === 'L');
    const last = layouts[layouts.length - 1];
    if (lItem) {
      const yL =
        (BASE_H * glyphStretchY - BASE_H * lItem.localScaleY) * 0.5 + BASE_H * lItem.localScaleY;
      const yEnd =
        (BASE_H * glyphStretchY - BASE_H * last.localScaleY) * 0.5 +
        BASE_H * last.localScaleY +
        12;
      content += `<path data-r2d-feature="swept-foot" d="M ${fmt(lItem.x)} ${fmt(yL)} Q ${fmt((lItem.x + last.x) * 0.5)} ${fmt(yEnd + 10)}, ${fmt(last.x + last.wScaled)} ${fmt(yEnd)}" fill="none" stroke="${accentColor}" stroke-width="${fmt(hairThickness * 0.85)}" opacity="0.82"/>`;
      hasSweptFoot = true;
    }
  }

  for (const item of layouts) {
    const { ch, i, x, localScaleX, localScaleY } = item;
    const { stems, hairlines } = buildCalligraphicGlyph(ch, { stemWidth, hairThickness });
    const yOffset = (BASE_H * glyphStretchY - BASE_H * localScaleY) * 0.5;
    const dis = intraLetterDislocation;
    const skewAngle = -9;

    const allStemD = stems.join(' ');
    const allHairD = hairlines.join(' ');
    const stemShiftY = (i % 2 === 0 ? 1 : -1) * (dis * 0.3);
    const hairShiftX = (i % 2 === 0 ? -1 : 1) * (dis * 0.42);
    const wire = Math.max(0, Math.min(1, spec.hybridWireRatio));

    if (wire > 0.05) {
      const massOpacity = Math.max(0.06, 1 - wire * 0.88);
      content += `<g transform="translate(${fmt(x)}, ${fmt(yOffset + stemShiftY)}) scale(${fmt(localScaleX)}, ${fmt(localScaleY)}) skewX(${skewAngle})">`;
      if (allStemD) {
        content += `<path d="${allStemD}" fill="${baseColor}" fill-opacity="${fmt(massOpacity)}" stroke="${accentColor}" stroke-width="1.55" fill-rule="evenodd"/>`;
      }
      if (allHairD) {
        content += `<path d="${allHairD}" fill="${accentColor}" fill-rule="nonzero" transform="translate(${fmt(hairShiftX)}, 0)"/>`;
      }
      content += '</g>';
    } else {
      content += `<g transform="translate(${fmt(x)}, ${fmt(yOffset + stemShiftY)}) scale(${fmt(localScaleX)}, ${fmt(localScaleY)}) skewX(${skewAngle})">`;
      if (allStemD) {
        content += `<path d="${allStemD}" fill="${baseColor}" fill-rule="evenodd"/>`;
      }
      if (allHairD) {
        content += `<path d="${allHairD}" fill="${accentColor}" fill-rule="nonzero" transform="translate(${fmt(hairShiftX)}, 0)"/>`;
      }
      content += '</g>';
    }
  }

  // Optical pointer needle extending from IBLE. toward the central monolith
  if (spec.opticalNeedle && strokeExtension > 4) {
    const len = strokeExtension * 2.0;
    const ny = BASE_H * glyphStretchY * 0.5;
    const dy = spec.opticalNeedle === 'diag-left' ? len * 0.38 : 0;
    const xStart = spec.opticalNeedle === 'right' ? totalW + 10 : -len - 10;
    const xEnd = spec.opticalNeedle === 'right' ? totalW + len + 10 : -10;
    const yStart = spec.opticalNeedle === 'right' ? ny : ny + dy;
    const yEnd = ny;
    const dotX = spec.opticalNeedle === 'right' ? xEnd : xStart;
    const dotY = spec.opticalNeedle === 'right' ? yEnd : yStart;
    content += `<line data-r2d-feature="optical-needle" x1="${fmt(xStart)}" y1="${fmt(yStart)}" x2="${fmt(xEnd)}" y2="${fmt(yEnd)}" stroke="${accentColor}" stroke-width="1.35" opacity="0.78"/>`;
    content += `<circle cx="${fmt(dotX)}" cy="${fmt(dotY)}" r="3.0" fill="none" stroke="${accentColor}" stroke-width="1.35" opacity="0.92"/>`;
    hasOpticalNeedle = true;
  }

  return Object.freeze({
    id: spec.id,
    text: spec.text,
    viewBox: `0 ${viewTop} ${fmt(totalW)} ${fmt(viewH)}`,
    baseWidthPx: totalW * spec.fontSizeScale,
    baseHeightPx: viewH * spec.fontSizeScale,
    ligatureConduitCount,
    hasSweptFoot,
    hasOpticalNeedle,
    innerSvg: content,
  });
}

/**
 * Immutable cached R2-D SVG glyph bundle — generated ONCE per session (never per frame).
 */
export const R2D_CACHED_WORDS = Object.freeze({
  making: buildWordGlyphData(
    {
      id: 'making',
      text: 'MAKING',
      tracking: 8,
      taperDirection: -1,
      hybridWireRatio: 0,
      ligatures: true,
      sweptFoot: false,
      opticalNeedle: false,
      fontSizeScale: 0.77 * R2D_TYPOGRAPHY_CONFIG.globalScale,
    },
    R2D_TYPOGRAPHY_CONFIG
  ),
  intel: buildWordGlyphData(
    {
      id: 'intel',
      text: 'INTEL',
      tracking: 8,
      taperDirection: -1,
      hybridWireRatio: 0,
      ligatures: true,
      sweptFoot: false,
      opticalNeedle: false,
      fontSizeScale: 0.86 * R2D_TYPOGRAPHY_CONFIG.globalScale,
    },
    R2D_TYPOGRAPHY_CONFIG
  ),
  ligence: buildWordGlyphData(
    {
      id: 'ligence',
      text: 'LIGENCE',
      tracking: 6.5,
      taperDirection: -1,
      hybridWireRatio: 0,
      ligatures: true,
      sweptFoot: false,
      opticalNeedle: false,
      fontSizeScale: 0.71 * R2D_TYPOGRAPHY_CONFIG.globalScale,
    },
    R2D_TYPOGRAPHY_CONFIG
  ),
  vis: buildWordGlyphData(
    {
      id: 'vis',
      text: 'VIS',
      tracking: 9,
      taperDirection: 1,
      hybridWireRatio: R2D_TYPOGRAPHY_CONFIG.rightHybridWireRatio,
      ligatures: true,
      sweptFoot: false,
      opticalNeedle: false,
      fontSizeScale: 1.2 * R2D_TYPOGRAPHY_CONFIG.globalScale,
    },
    R2D_TYPOGRAPHY_CONFIG
  ),
  ible: buildWordGlyphData(
    {
      id: 'ible',
      text: 'IBLE.',
      tracking: 8,
      taperDirection: 1,
      hybridWireRatio: R2D_TYPOGRAPHY_CONFIG.rightHybridWireRatio,
      ligatures: true,
      sweptFoot: true,
      opticalNeedle: 'left',
      fontSizeScale: 0.98 * R2D_TYPOGRAPHY_CONFIG.globalScale,
    },
    R2D_TYPOGRAPHY_CONFIG
  ),
});

export const R2D_TOTAL_LIGATURE_CONDUITS =
  R2D_CACHED_WORDS.making.ligatureConduitCount +
  R2D_CACHED_WORDS.intel.ligatureConduitCount +
  R2D_CACHED_WORDS.ligence.ligatureConduitCount +
  R2D_CACHED_WORDS.vis.ligatureConduitCount +
  R2D_CACHED_WORDS.ible.ligatureConduitCount;

/**
 * Computes exact monolith-hinge-locked responsive layout for any desktop viewport.
 *
 * Mathematical guarantees:
 * - At 1920×1080 (16:9): planeScale === 1.000, flankWidth === 498px, monolith === 924px —
 *   100.0% coordinate parity with the user-approved R2-D prototype.
 * - At 1366×768 (16:9): uniform proportional match (planeScale ≈ 0.711).
 * - At 1440×900 & 1280×800 (16:10): left & right 3D hinges stay pinned to the REAL 3D
 *   monolith's left/right boundaries (`monolithHalfPx`) while `planeScale = min(scaleY, scaleFlank)`
 *   and `perspective-origin` offsets preserve exact 42° perspective geometry, exact 1.84× aspect
 *   ratio, exact scaled occlusionOverlapPx, and zero outer-edge or 4-corner-UI clipping.
 */
export function computeResponsiveR2DLayout(
  viewportWidth: number,
  viewportHeight: number,
  params: R2DTypographyParameters = R2D_TYPOGRAPHY_CONFIG
): ResponsiveR2DLayout {
  const vw = Math.max(320, viewportWidth);
  const vh = Math.max(320, viewportHeight);
  const aspect = vw / vh;

  // Match BlockWallEngine.handleResize() exact F1.1 Rev.2 framing fill ratio (0.855 desktop / 0.84 portrait)
  const fillRatio =
    aspect < 1
      ? R2D_REFERENCE_VIEWPORT.monolithFillRatioPortrait
      : R2D_REFERENCE_VIEWPORT.monolithFillRatioDesktop;
  const monolithSizePx = Math.min(vh * fillRatio, vw * Math.min(0.88, fillRatio));
  const monolithHalfPx = monolithSizePx * 0.5;
  const flankWidthPx = Math.max(0, (vw - monolithSizePx) * 0.5);

  const scaleY = vh / R2D_REFERENCE_VIEWPORT.height;
  const scaleFlank = flankWidthPx / R2D_REFERENCE_VIEWPORT.flankWidthPx;

  // Exact 1:1 on 1920x1080 (498.3 / 498 -> min(1.0, 1.0006) = 1.0); fit cleanly on 16:10 without clipping
  const planeScale = Math.max(0.28, Math.min(scaleY, scaleFlank));
  const orbitScale = Math.max(0.28, scaleY);

  const planeWidthPx = R2D_REFERENCE_VIEWPORT.flankWidthPx * planeScale;
  const planeHeightPx = R2D_REFERENCE_VIEWPORT.height * planeScale;
  const planeTopOffsetPx = (vh - planeHeightPx) * 0.5;

  // Scale CSS perspective depth & perspective-origin offset identically with planeScale
  // so perspective magnification P / (P - z) stays invariant across every desktop aspect ratio.
  const perspectivePx = params.perspectiveDepthPx * planeScale;
  const perspectiveOriginOffsetPx = R2D_REFERENCE_VIEWPORT.monolithHalfPx * planeScale;

  // Verbatim prototype formulas from prototypes/typography-lab/app.js (lines 156-168, 466-498)
  const insetRef =
    params.occlusionMode === 'flush'
      ? -16
      : params.occlusionMode === 'behind'
        ? params.occlusionOverlapPx
        : params.occlusionOverlapPx * 0.75;
  const dis = params.wordDislocationPx;
  const skew = params.skewDeg;
  const gs = params.globalScale;
  const unitH = params.glyphStretchY * 100 * gs;

  const makingTopRef = 194;
  const intelTopRef = makingTopRef + unitH * 1.18;
  const ligenceTopRef = intelTopRef + unitH * 0.96 + dis * 0.2;

  // Lift VIS slightly (170 vs 210) so solid S and solid L maintain a crisp black separation channel
  // while keeping IBLE. and the staggered Chinese group locked at their exact original vertical anchor.
  const visTopRef = 170;
  const ibleTopRef = 210 + unitH * 1.3 + dis * 0.24;
  const rightSkewDeg = Number((-skew * 0.9).toFixed(1));
  const zhRightTopRef = ibleTopRef + unitH * 1.3;
  const zhRightLeftRef = 22 + dis * 0.24 - insetRef * 0.35;

  const s = planeScale;

  return {
    viewportWidth: vw,
    viewportHeight: vh,
    monolithSizePx,
    monolithHalfPx,
    flankWidthPx,
    planeScale: s,
    orbitScale,
    planeWidthPx,
    planeHeightPx,
    planeTopOffsetPx,
    perspectivePx,
    perspectiveOriginOffsetPx,
    effectiveOverlapPx: insetRef * s,
    effectiveFloatAmplitudePx: params.floatAmplitude * s,
    leftSlots: {
      making: {
        rightPx: (22 - insetRef * 0.6) * s,
        topPx: makingTopRef * s,
        skewYDeg: skew,
      },
      intel: {
        rightPx: (20 + dis * 0.28 - insetRef * 0.35) * s,
        topPx: intelTopRef * s,
        skewYDeg: Number((skew * 0.72).toFixed(1)),
      },
      ligence: {
        rightPx: (14 - insetRef * 0.7) * s,
        topPx: ligenceTopRef * s,
        skewYDeg: Number((skew * 0.72).toFixed(1)),
      },
    },
    rightSlots: {
      vis: {
        leftPx: (14 - insetRef * 0.5) * s,
        topPx: visTopRef * s,
        skewYDeg: rightSkewDeg,
      },
      ible: {
        leftPx: (20 + dis * 0.24 - insetRef * 0.35) * s,
        topPx: ibleTopRef * s,
        skewYDeg: rightSkewDeg,
      },
      zhGroup: {
        leftPx: zhRightLeftRef * s,
        topPx: zhRightTopRef * s,
        skewYDeg: rightSkewDeg,
        fontSizePx: 23 * s,
        bottomMarginTopPx: 8 * s,
        bottomMarginLeftPx: 74 * s,
      },
    },
  };
}

/**
 * Evaluates exact R2-D idle sine float offsets (verbatim from prototypes/typography-lab/app.js).
 */
export function evaluateHeroTypographyFloat(
  floatTimeSec: number,
  effectiveAmplitudePx: number,
  reducedMotion: boolean,
  params: R2DTypographyParameters = R2D_TYPOGRAPHY_CONFIG
): { readonly leftPx: number; readonly rightPx: number } {
  if (!params.slowFloatEnabled || reducedMotion || effectiveAmplitudePx <= 0) {
    return { leftPx: 0, rightPx: 0 };
  }
  const omega = params.floatAngularFreqRadPerSec;
  return {
    leftPx: Math.sin(floatTimeSec * omega) * effectiveAmplitudePx,
    rightPx: Math.sin(floatTimeSec * omega + params.floatRightPhaseOffsetRad) * effectiveAmplitudePx,
  };
}
