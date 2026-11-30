import * as THREE from 'three';
import {
  BOARD_SIZE,
  MODE_ENTRY_BY_PIECE_ID,
  MODE_ENTRY_PIECES,
  type BlueprintPiece,
  type FormalGameMode,
  type ModeSelectionSlot,
} from './wallBlueprint';
import { CELL_SIZE } from './polyominoGeometry';
import {
  evaluateClusterSteadyPiece,
  ORBIT_ANGULAR_SPEED,
  quinticEase,
  type ClusterPerturbationLayer,
  type ClusterSlotDefinition,
  type HollowCubeClusterLayout,
} from './floatingCluster';
import { smoothstep } from './rippleDeconstruction';

/**
 * Centralized F1.5 — Spatial Expansion, Three Mode Entries, Two-Beat Panel Shift &
 * Phase 2 Perimeter Handoff configuration.
 *
 * Strictly distinguishes:
 * - CONFIRMED formal design parameters (from DD-009, DD-010, DD-013, DD-014, DD-022):
 *   - `entryHoverScale = 1.065` (strictly for hovered mode entries, NEVER for cluster expansion)
 *   - `entryHoverSwayPeriodSec = 8.0`
 *   - `modeEntries`: exact blueprint mapping P14 (upper-right / q_learning), P01 (lower-left / human), P04 (lower-right / llm)
 * - TENTATIVE engineering calibration parameters (first-pass Three.js calibration; reported explicitly):
 *   - `expansionDurationSec = 1.5` (first-round confirmed discussion value)
 *   - `expandedShellRadiusScale`, `expandedOrbitPeriodSec`, entry 3D anchors, panel right-shift ratio,
 *     `phase2TransitionDurationSec = 3.0` (Centrifugal Release + Spiral Descent), and 24-edge + 4-corner perimeter dims.
 */
export const MODE_SELECTION_CONFIG = Object.freeze({
  // === CONFIRMED formal parameters ===
  entryHoverScale: 1.065,
  entryHoverSwayPeriodSec: 8.0,

  // === TENTATIVE discussion / first-pass calibration parameters ===
  /** Spatial expansion duration (s) from live compact cluster pose to expanded shell + seated 3 entries */
  expansionDurationSec: 1.5,
  reducedMotionExpansionDurationSec: 0.42,
  /** True spatial radial spacing scale applied to the 25 ordinary pieces' shell positions (NOT Group.scale!) */
  expandedShellRadiusScale: 1.375,
  /** Slow background orbit period (s) for the 25 ordinary pieces along the expanded hollow rounded cube */
  expandedOrbitPeriodSec: 42.0,
  /** Subtle spatial disturbance attenuation for the 25 ordinary pieces during CLUSTER_EXPANDED (entries = 0) */
  expandedOrdinaryDisturbanceScale: 0.48,
  /** Gentle C2 rear-yield depth ceiling (world Z) preventing any orbiting ordinary piece from intruding behind front entries */
  ordinaryFrontClearanceZ: 6.1,
  /** Expanded cluster screen footprint trigger radius (fraction of viewport height from canvas center in CLUSTER_IDLE) */
  clusterCenterTriggerRadiusRatio: 0.36,

  // Mode entry seated micro-motion & hover light-catching poise
  entryIdleBobAmp: 0.085,
  entryIdleTiltRad: 0.036,
  entryHoverLiftZ: 0.34,
  entryHoverLightBiasPitchRad: -0.095, // tilts front face slightly toward upper-left key light [-7.5, 9.5, 13.5]
  entryHoverLightBiasYawRad: -0.105,
  entryHoverSwayYawAmpRad: 0.092,
  entryHoverSwayPitchAmpRad: 0.056,
  entryHoverSwayRollAmpRad: 0.03,
  entryHoverResponseRate: 9.5,

  // F1.5 Rev.1 Orbital Return (CLUSTER_EXPANDED -> MODE_RETURNING -> CLUSTER_IDLE)
  /** Reference overlapping Release -> Orbital Capture -> Momentum Merge total duration (s) */
  orbitalReturnDurationSec: 1.6,
  reducedMotionOrbitalReturnDurationSec: 0.42,
  /**
   * Expanded invisible oblique-triangle hit area threshold relative to the live P14/P01/P04 triangle
   * (hit-area expansion only: slightly widens all 3 edges while strictly excluding the 3 real entry boxes).
   */
  orbitalReturnBarycentricMargin: -0.05,
  /** Tight CSS px exclusion padding around all 3 projected mode-entry 3D boxes (zero click interception) */
  orbitalReturnEntrySafePaddingPx: 8,
  /** Restrained coupled entry poise when hovering the central return void */
  orbitalReturnCoupledInwardPull: 0.15,
  orbitalReturnCoupledDepthPull: -0.16,
  orbitalReturnCoupledTiltRad: 0.038,

  // Two-Beat Mode Selection Panel transition (F1.5.4)
  /** Beat 1 cluster right-shift + subtle centrifugal spread duration (s) */
  panelShiftDurationSec: 0.62,
  reducedMotionPanelShiftDurationSec: 0.24,
  /** Subtle centrifugal radial spread added to the 25 ordinary pieces when panel opens */
  panelCentrifugalSpread: 0.035,
  /** World +X shift as a fraction of viewport half-width at z = 0 (calibrated for 1920×1080, 1440×900, 1280×800) */
  panelRightShiftHalfWidthRatio: 0.255,
  /** Subtle forward poise for the currently pre-selected mode entry inside MODE_PANEL_OPEN */
  panelSelectedForwardZ: 0.46,
  panelSelectedScale: 1.045,
  panelUnselectedRecedeZ: -0.08,

  // Phase 2 Handoff: Centrifugal Release + Spiral Descent -> 24 Edge + 4 Corner Perimeter (F1.5.5 + P2.3 Task A + P2.5 §21)
  /** Graceful centrifugal release + spiral descent duration (s) with crisp cubic arrival */
  phase2TransitionDurationSec: 2.75,
  /**
   * Seamless continuous handoff lead time (s) when autoStartBoardConstruction is enabled:
   * P2.5 §21 tightened ONLY this airborne-square-to-first-drop pause (0.08 -> 0.16s) so the
   * airborne square registers crisply (<0.35 u) while eliminating sluggish stagnant hover before drop.
   */
  phase2AutoHandoffAdvanceSec: 0.16,
  reducedMotionPhase2DurationSec: 0.55,
  /** Open zero-gravity reaction field tentative 70° top-down camera elevation */
  phase2CameraElevationDeg: 70.0,
  /** Camera orbit distance (FOV 26°) cleanly framing the full 24-edge + 4-corner perimeter across desktop aspect ratios */
  phase2CameraDistance: 67.5,
  /** Horizontal distance from origin to the 4 edge lines of 6 pieces each (leaves wide central 10×10 hollow field) */
  phase2EdgeOffset: 11.15,
  /** Half-span along each 6-piece edge (center-to-center spacing = 2 * 7.85 / 5 = 3.14 u; 3.30 u clearance to corners) */
  phase2EdgeHalfSpan: 7.85,
  /** Corner stabilizer X/Z offset (4 real 3-cell L-brackets framing the 4 corners cleanly aligned with edges) */
  phase2CornerOffset: 11.55,
  /** Subtle vertical elevation of the 4 corner stabilizers above the edge plane */
  phase2CornerLiftY: 0.6,
  /** Quiet zero-G hover amplitude in settled PHASE2_HANDOFF */
  phase2IdleHoverAmp: 0.065,
});

export const EXPANDED_ORBIT_ANGULAR_SPEED =
  (Math.PI * 2) / MODE_SELECTION_CONFIG.expandedOrbitPeriodSec;

export const MODE_ENTRY_ID_SET: ReadonlySet<string> = new Set(
  MODE_ENTRY_PIECES.map((entry) => entry.pieceId)
);

export interface FormalModeDescriptor {
  readonly mode: FormalGameMode;
  readonly pieceId: string;
  readonly indexLabel: string;
  readonly name: string;
  readonly subtitle: string;
  readonly description: string;
  readonly selectionSlot: ModeSelectionSlot;
}

/**
 * Strictly the 3 formal game modes (DD-002 / F1.5.4) with honest, accurate architectural descriptions.
 * Zero fabricated metrics, zero AI vs AI mode, zero decorative bloat.
 */
export const FORMAL_MODE_DESCRIPTORS: readonly FormalModeDescriptor[] = Object.freeze([
  {
    mode: 'human',
    pieceId: 'P01',
    indexLabel: '01',
    name: 'Human Player',
    subtitle: 'MANUAL SPATIAL PLAY',
    description:
      '亲自操控十阶不规则多格方块放置，在开放式失重反应场中完成空间规划与满行满列清除。',
    selectionSlot: 'lower-left',
  },
  {
    mode: 'q_learning',
    pieceId: 'P14',
    indexLabel: '02',
    name: 'Linear Q-learning',
    subtitle: 'VALUE-BASED RL AGENT',
    description:
      '基于 6 维状态特征与线性动作价值函数 Q(s, a) 的强化学习智能体，逐一评估合法落点并执行决策。',
    selectionSlot: 'upper-right',
  },
  {
    mode: 'llm',
    pieceId: 'P04',
    indexLabel: '03',
    name: 'DeepSeek LLM Agent',
    subtitle: 'TOOL-CALLING AGENT',
    description:
      '大语言模型读取棋盘观测状态，通过结构化工具调用与合法性校验闭环完成落子决策。',
    selectionSlot: 'lower-right',
  },
]);

export interface ModeEntryAnchor {
  readonly pieceId: string;
  readonly mode: FormalGameMode;
  readonly modeLabel: string;
  readonly indexLabel: string;
  readonly subtitle: string;
  readonly selectionSlot: ModeSelectionSlot;
  readonly targetPos: THREE.Vector3;
  readonly baseQuat: THREE.Quaternion;
  readonly idlePhase: number;
  readonly idleFreqHz: number;
  readonly labelOffsetCss: readonly [number, number];
}

export interface ModeEntryScreenProjection {
  readonly pieceId: string;
  readonly mode: FormalGameMode;
  readonly modeLabel: string;
  readonly indexLabel: string;
  readonly subtitle: string;
  readonly selectionSlot: ModeSelectionSlot;
  readonly visible: boolean;
  readonly opacity: number;
  readonly hovered: boolean;
  readonly selected: boolean;
  readonly centerCssX: number;
  readonly centerCssY: number;
  readonly hitCssX: number;
  readonly hitCssY: number;
  readonly labelCssX: number;
  readonly labelCssY: number;
  readonly screenBox: {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
    readonly width: number;
    readonly height: number;
  };
  readonly scale: number;
}

export interface ModeEntryInlayMesh {
  readonly pieceId: string;
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshPhysicalMaterial>;
  readonly texture: THREE.CanvasTexture;
  readonly baseEnvIntensity: number;
}

export interface ExpansionEntryTrack {
  readonly pieceId: string;
  readonly slotIndex: number;
  readonly anchor: ModeEntryAnchor;
  readonly startPos: THREE.Vector3;
  readonly startQuat: THREE.Quaternion;
  readonly startTheta: number;
  readonly deltaTheta: number;
  readonly startRho: number;
  readonly endRho: number;
  readonly outwardArcBoost: number;
  readonly verticalArcBoost: number;
  readonly startY: number;
  readonly endY: number;
}

export interface ExpansionOrdinaryTrack {
  readonly slotIndex: number;
  readonly startOffsetPos: THREE.Vector3;
  readonly startOffsetRotVec: THREE.Vector3;
}

export interface ExpansionRuntimePlan {
  readonly durationSec: number;
  readonly reducedMotion: boolean;
  readonly entryTracks: readonly ExpansionEntryTrack[];
  readonly ordinaryStartResidual: ReadonlyMap<number, ExpansionOrdinaryTrack>;
  elapsed: number;
}

export interface OrbitalReturnZoneDiagnostics {
  readonly active: boolean;
  readonly pointerHovered: boolean;
  readonly pointerInSafeTriangle: boolean;
  readonly occludedByPieceId: string | null;
  readonly centroidCss: readonly [number, number];
  readonly suggestedBlankCss: readonly [number, number];
  readonly triangleVerticesCss: readonly [
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
  ];
  readonly innerSafeVerticesCss: readonly [
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
  ];
  readonly barycentricMargin: number;
  readonly entrySafePaddingPx: number;
  readonly minClearanceToEntryBoxPx: number;
  readonly triangleAreaPx2: number;
}

export interface OrbitalReturnEntryTrack {
  readonly pieceId: string;
  readonly slotIndex: number;
  readonly delaySec: number;
  readonly captureDurationSec: number;
  readonly startPos: THREE.Vector3;
  readonly startQuat: THREE.Quaternion;
  readonly startScale: number;
  readonly startEnvBoost: number;
  readonly startTheta: number;
  readonly startRho: number;
  readonly startY: number;
  readonly plannedDeltaTheta: number;
  readonly outwardArcBoost: number;
  readonly verticalArcBoost: number;
}

export interface OrbitalReturnOrdinaryTrack {
  readonly slotIndex: number;
  readonly delaySec: number;
  readonly durationSec: number;
  readonly startOffsetPos: THREE.Vector3;
  readonly startOffsetRotVec: THREE.Vector3;
}

export interface OrbitalReturnPlan {
  readonly durationSec: number;
  readonly reducedMotion: boolean;
  readonly startOrbitAngle: number;
  readonly startMicroTime: number;
  readonly entryTracks: readonly OrbitalReturnEntryTrack[];
  readonly ordinaryTracks: ReadonlyMap<number, OrbitalReturnOrdinaryTrack>;
  elapsed: number;
}

export type PerimeterRole = 'corner' | 'edge';
export type PerimeterZone = 'TL' | 'TR' | 'BL' | 'BR' | 'TOP' | 'RIGHT' | 'BOTTOM' | 'LEFT';

export interface Phase2PerimeterSlot {
  readonly pieceId: string;
  readonly slotIndex: number;
  readonly role: PerimeterRole;
  readonly zone: PerimeterZone;
  readonly orderInZone: number;
  readonly cornerLabel: 'STATE' | 'STEP' | 'OCCUPANCY' | 'COMPUTE' | null;
  readonly targetPos: THREE.Vector3;
  readonly targetQuat: THREE.Quaternion;
  readonly hoverPhase: number;
}

export interface Phase2StagingPose {
  readonly stagingPos: THREE.Vector3;
  readonly stagingQuat: THREE.Quaternion;
}

export interface Phase2TransitionTrack {
  readonly pieceId: string;
  readonly slotIndex: number;
  readonly startPos: THREE.Vector3;
  readonly startQuat: THREE.Quaternion;
  readonly startScale: number;
  readonly target: Phase2PerimeterSlot;
  readonly endPos: THREE.Vector3;
  readonly endQuat: THREE.Quaternion;
  readonly delay: number;
  readonly duration: number;
  readonly spiralSweepRad: number;
  readonly centrifugalRadiusBoost: number;
  readonly heightArcOffset: number;
  readonly startTheta: number;
  readonly startRho: number;
  readonly endTheta: number;
  readonly endRho: number;
}

export interface Phase2TransitionPlan {
  readonly mode: FormalGameMode;
  readonly tracks: readonly Phase2TransitionTrack[];
  readonly totalDurationSec: number;
  readonly reducedMotion: boolean;
  readonly startCamPos: THREE.Vector3;
  readonly startLookAt: THREE.Vector3;
  readonly targetCamPos: THREE.Vector3;
  readonly targetLookAt: THREE.Vector3;
  elapsed: number;
  handoffTime: number;
}

export interface ModeSelectionStateSnapshot {
  readonly expansionProgress: number;
  readonly expansionDurationSec: number;
  readonly returnProgress: number;
  readonly returnDurationSec: number;
  readonly returnZoneHovered: boolean;
  readonly panelShiftProgress: number;
  readonly panelOpen: boolean;
  readonly hoveredEntryMode: FormalGameMode | null;
  readonly hoveredEntryPieceId: string | null;
  readonly selectedMode: FormalGameMode | null;
  readonly confirmedMode: FormalGameMode | null;
  readonly phase2Progress: number;
  readonly phase2DurationSec: number;
  readonly perimeterSummary: {
    readonly totalPieces: number;
    readonly edgeCount: number;
    readonly cornerCount: number;
    readonly perEdgeCounts: Readonly<Record<'TOP' | 'RIGHT' | 'BOTTOM' | 'LEFT', number>>;
    readonly cornerPieceIds: Readonly<Record<'TL' | 'TR' | 'BL' | 'BR', string>>;
  };
}

/** Deterministic FNV-1a hash in [0, 1) keyed by piece ID + salt. */
function deterministicUnit(id: string, salt: number): number {
  let h = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995) >>> 0;
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/**
 * Builds the 3 front-side asymmetric tilted triangle anchors for P14 (upper-right),
 * P01 (lower-left), and P04 (lower-right), strictly bound to `MODE_ENTRY_PIECES`.
 */
export function buildModeEntryAnchors(): readonly ModeEntryAnchor[] {
  const byMode = new Map(FORMAL_MODE_DESCRIPTORS.map((d) => [d.mode, d]));

  return MODE_ENTRY_PIECES.map((mapping) => {
    const desc = byMode.get(mapping.mode)!;

    if (mapping.selectionSlot === 'upper-right') {
      // P14 — Linear Q-learning (upper-right apex of asymmetric tilted triangle)
      return {
        pieceId: mapping.pieceId,
        mode: mapping.mode,
        modeLabel: mapping.modeLabel,
        indexLabel: desc.indexLabel,
        subtitle: desc.subtitle,
        selectionSlot: mapping.selectionSlot,
        targetPos: new THREE.Vector3(3.4, 2.55, 8.25),
        baseQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.11, -0.19, -0.055, 'YXZ')),
        idlePhase: 0.4,
        idleFreqHz: 0.11,
        labelOffsetCss: [0, 14],
      };
    }

    if (mapping.selectionSlot === 'lower-left') {
      // P01 — Human Player (lower-left mid-low anchor, asymmetric height vs P04)
      return {
        pieceId: mapping.pieceId,
        mode: mapping.mode,
        modeLabel: mapping.modeLabel,
        indexLabel: desc.indexLabel,
        subtitle: desc.subtitle,
        selectionSlot: mapping.selectionSlot,
        targetPos: new THREE.Vector3(-3.85, -1.45, 8.1),
        baseQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.08, 0.21, 0.055, 'YXZ')),
        idlePhase: 2.35,
        idleFreqHz: 0.095,
        labelOffsetCss: [0, 14],
      };
    }

    // P04 — DeepSeek LLM Agent (lower-right anchor completing asymmetric tilted triangle)
    return {
      pieceId: mapping.pieceId,
      mode: mapping.mode,
      modeLabel: mapping.modeLabel,
      indexLabel: desc.indexLabel,
      subtitle: desc.subtitle,
      selectionSlot: mapping.selectionSlot,
      targetPos: new THREE.Vector3(3.7, -1.95, 8.35),
      baseQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.1, -0.21, -0.065, 'YXZ')),
      idlePhase: 4.15,
      idleFreqHz: 0.102,
      labelOffsetCss: [0, 14],
    };
  });
}

/**
 * Computes the exact largest solid rectangular patch on the front face of each mode entry piece
 * (in piece-local pivot space) and creates a flush polished-metallic micro-engraving inlay (DD-010).
 * Hidden (`visible = false`, `opacity = 0`) during F1.1–F1.4 so accepted baselines are 100% untouched.
 */
export function createModeEntrySurfaceInlay(
  piece: BlueprintPiece,
  frontZ: number
): ModeEntryInlayMesh | null {
  const mapping = MODE_ENTRY_BY_PIECE_ID[piece.id];
  if (!mapping) return null;

  // Compute exact piece centroid in grid coordinates matching polyominoGeometry.ts
  let sumX = 0;
  let sumY = 0;
  for (const { row, col } of piece.cells) {
    sumX += col + 0.5;
    sumY += BOARD_SIZE - 1 - row + 0.5;
  }
  const originX = sumX / piece.cells.length;
  const originY = sumY / piece.cells.length;

  // Exact solid sub-rectangles verified against F1.2 Rev.4 blueprint cells (zero overhang off irregular edges):
  // - P01 (Human Player): Row 0 cols 0..3 -> solid 4×1 horizontal bar
  // - P14 (Linear Q-learning): Row 6 cols 2..4 -> solid 3×1 horizontal bar
  // - P04 (DeepSeek LLM Agent): Rows 2..3 cols 8..9 -> solid 2×2 central square core
  let rectMinCol = 0;
  let rectMaxCol = 0;
  let rectMinRow = 0;
  let rectMaxRow = 0;
  let lines: readonly string[] = [];
  let indexMark = '';
  let canvasW = 512;
  let canvasH = 144;

  if (piece.id === 'P01') {
    rectMinCol = 0;
    rectMaxCol = 3;
    rectMinRow = 0;
    rectMaxRow = 0;
    indexMark = '01';
    lines = ['HUMAN PLAYER'];
    canvasW = 640;
    canvasH = 160;
  } else if (piece.id === 'P14') {
    rectMinCol = 2;
    rectMaxCol = 4;
    rectMinRow = 6;
    rectMaxRow = 6;
    indexMark = '02';
    lines = ['Q-LEARNING'];
    canvasW = 540;
    canvasH = 180;
  } else if (piece.id === 'P04') {
    rectMinCol = 8;
    rectMaxCol = 9;
    rectMinRow = 2;
    rectMaxRow = 3;
    indexMark = '03';
    lines = ['DEEPSEEK', 'LLM AGENT'];
    canvasW = 420;
    canvasH = 420;
  } else {
    return null;
  }

  const colsSpan = rectMaxCol - rectMinCol + 1;
  const rowsSpan = rectMaxRow - rectMinRow + 1;
  const rectCenterGridX = (rectMinCol + rectMaxCol + 1) * 0.5;
  // Convert top-down row range to Y-up grid space
  const rectCenterGridY = BOARD_SIZE - (rectMinRow + rectMaxRow + 1) * 0.5;

  const localX = (rectCenterGridX - originX) * CELL_SIZE;
  const localY = (rectCenterGridY - originY) * CELL_SIZE;
  const insetMargin = 0.16;
  const planeW = Math.max(0.4, colsSpan * CELL_SIZE - insetMargin * 2);
  const planeH = Math.max(0.4, rowsSpan * CELL_SIZE - insetMargin * 2);

  // Render high-contrast monochrome metallic mask onto an offscreen canvas (alpha channel = brushed engraving)
  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, canvasW, canvasH);

    // Subtle precision hairline top/bottom framing marks (Swiss industrial engraving)
    ctx.strokeStyle = 'rgba(235, 237, 242, 0.42)';
    ctx.lineWidth = 2.5;
    const padX = Math.round(canvasW * 0.06);
    const padY = Math.round(canvasH * 0.14);
    const tickLen = Math.round(Math.min(canvasW, canvasH) * 0.14);

    // Four minimal corner precision ticks
    ctx.beginPath();
    ctx.moveTo(padX, padY + tickLen);
    ctx.lineTo(padX, padY);
    ctx.lineTo(padX + tickLen, padY);

    ctx.moveTo(canvasW - padX - tickLen, padY);
    ctx.lineTo(canvasW - padX, padY);
    ctx.lineTo(canvasW - padX, padY + tickLen);

    ctx.moveTo(padX, canvasH - padY - tickLen);
    ctx.lineTo(padX, canvasH - padY);
    ctx.lineTo(padX + tickLen, canvasH - padY);

    ctx.moveTo(canvasW - padX - tickLen, canvasH - padY);
    ctx.lineTo(canvasW - padX, canvasH - padY);
    ctx.lineTo(canvasW - padX, canvasH - padY - tickLen);
    ctx.stroke();

    // Brushed metallic directional gradient fill (catches specular reflection naturally without emissive glow)
    const grad = ctx.createLinearGradient(0, 0, canvasW, canvasH);
    grad.addColorStop(0.0, 'rgba(246, 247, 250, 0.96)');
    grad.addColorStop(0.45, 'rgba(210, 213, 220, 0.88)');
    grad.addColorStop(1.0, 'rgba(242, 244, 248, 0.96)');
    ctx.fillStyle = grad;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (lines.length === 1) {
      const fontSize = Math.round(canvasH * 0.34);
      ctx.font = `500 ${fontSize}px "IBM Plex Mono", "Geist", system-ui, sans-serif`;
      ctx.fillText(`${indexMark} · ${lines[0]}`, canvasW * 0.5, canvasH * 0.52);
    } else {
      // 2×2 core layout (P04)
      ctx.font = `500 ${Math.round(canvasH * 0.11)}px "IBM Plex Mono", monospace`;
      ctx.fillStyle = 'rgba(225, 228, 235, 0.72)';
      ctx.fillText(`MODE ${indexMark}`, canvasW * 0.5, canvasH * 0.31);

      ctx.fillStyle = grad;
      ctx.font = `600 ${Math.round(canvasH * 0.155)}px "IBM Plex Mono", "Geist", system-ui, sans-serif`;
      ctx.fillText(lines[0], canvasW * 0.5, canvasH * 0.51);
      ctx.font = `500 ${Math.round(canvasH * 0.125)}px "IBM Plex Mono", "Geist", system-ui, sans-serif`;
      ctx.fillText(lines[1], canvasW * 0.5, canvasH * 0.69);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  const baseEnvIntensity = 2.65;
  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#eef0f5'),
    map: texture,
    transparent: true,
    opacity: 0,
    roughness: 0.07,
    metalness: 0.94,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 1.0,
    envMapIntensity: baseEnvIntensity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const geometry = new THREE.PlaneGeometry(planeW, planeH);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `${piece.id}_inlay`;
  mesh.position.set(localX, localY, frontZ + 0.0045);
  mesh.visible = false;
  mesh.raycast = () => {};

  return {
    pieceId: piece.id,
    mesh,
    texture,
    baseEnvIntensity,
  };
}

/**
 * Evaluates an ordinary piece's pose on the expanded hollow rounded-cube shell (zero GC).
 * Preserves exact Rev.2 Controlled Asymmetry orientation offsets & individual micro-motion,
 * scales ONLY true spatial shell radius (`shellScale`) — NEVER piece physical scale — and
 * applies a subtle C2 rear-yield depth envelope behind the 3 front mode anchors for 0 OBB overlap.
 */
const _zeroPerturb: ClusterPerturbationLayer = {
  offsetPos: new THREE.Vector3(0, 0, 0),
  offsetQuat: new THREE.Quaternion(),
  linearVel: new THREE.Vector3(0, 0, 0),
  angularVel: new THREE.Vector3(0, 0, 0),
};

export function evaluateExpandedOrdinaryPiece(
  slot: ClusterSlotDefinition,
  perturbation: ClusterPerturbationLayer | null,
  orbitAxis: THREE.Vector3,
  orbitAngle: number,
  microTime: number,
  shellRadiusScale: number,
  worldOffsetX: number,
  reducedMotion: boolean,
  entryAnchors: readonly ModeEntryAnchor[],
  outPosition: THREE.Vector3,
  outQuaternion: THREE.Quaternion,
  localMotionScale = 1.0
): void {
  evaluateClusterSteadyPiece(
    slot,
    _zeroPerturb,
    orbitAxis,
    orbitAngle,
    microTime,
    localMotionScale,
    reducedMotion,
    outPosition,
    outQuaternion
  );

  // Genuine spatial expansion via radial slot spacing (piece geometry remains strictly 1.0×)
  outPosition.multiplyScalar(shellRadiusScale);

  // Layer optional subtle F1.4 disturbance for ordinary pieces ONLY (zero fighting with mode entries)
  if (perturbation) {
    outPosition.add(perturbation.offsetPos);
    outQuaternion.premultiply(perturbation.offsetQuat).normalize();
  }

  // Smooth C2 rear-yield clearance when an orbiting ordinary piece passes directly behind one of
  // the 3 seated front mode anchors, guaranteeing 0 OBB overlaps & clean front/back occlusion across 360°
  const maxAllowedZ = MODE_SELECTION_CONFIG.ordinaryFrontClearanceZ;
  if (outPosition.z > maxAllowedZ - 1.4) {
    let rearPush = 0;
    for (let a = 0; a < entryAnchors.length; a++) {
      const anchorPos = entryAnchors[a].targetPos;
      const dx = outPosition.x - anchorPos.x;
      const dy = outPosition.y - anchorPos.y;
      const xyDist = Math.hypot(dx, dy);
      if (xyDist < 4.9) {
        const proximity = 1 - smoothstep(1.4, 4.9, xyDist);
        const targetZ = maxAllowedZ - 0.85 * proximity;
        const need = Math.max(0, outPosition.z - targetZ);
        if (need > rearPush) rearPush = need;
      }
    }
    if (rearPush > 0) {
      outPosition.z -= rearPush;
    }
  }

  outPosition.x += worldOffsetX;
}

/**
 * Computes a continuous, collision-safe, primarily lateral 3D expansion plan starting directly
 * from every piece's LIVE runtime world position and quaternion (including live 25s orbit &
 * active F1.4 spatial disturbance — zero snap/reset to a fixed start frame).
 */
export function buildSpatialExpansionPlan(
  layout: HollowCubeClusterLayout,
  livePositions: readonly THREE.Vector3[],
  liveQuaternions: readonly THREE.Quaternion[],
  orbitAngle: number,
  microTime: number,
  entryAnchors: readonly ModeEntryAnchor[],
  reducedMotion: boolean
): ExpansionRuntimePlan {
  const durationSec = reducedMotion
    ? MODE_SELECTION_CONFIG.reducedMotionExpansionDurationSec
    : MODE_SELECTION_CONFIG.expansionDurationSec;

  const anchorByPieceId = new Map(entryAnchors.map((a) => [a.pieceId, a]));
  const entryTracks: ExpansionEntryTrack[] = [];
  const ordinaryStartResidual = new Map<number, ExpansionOrdinaryTrack>();

  const tmpBasePos = new THREE.Vector3();
  const tmpBaseQuat = new THREE.Quaternion();
  const tmpInvBaseQuat = new THREE.Quaternion();
  const tmpRelQuat = new THREE.Quaternion();

  for (let i = 0; i < layout.slots.length; i++) {
    const slot = layout.slots[i];
    const startPos = livePositions[i].clone();
    const startQuat = liveQuaternions[i].clone().normalize();
    const anchor = anchorByPieceId.get(slot.pieceId);

    if (anchor) {
      // Cylindrical lateral orbital trajectory around Y axis so pieces currently in the rear
      // hemisphere sweep cleanly around the OUTSIDE of the expanding hollow cube to the front!
      // Distinct lateral flank preference & radial corridor tiers per entry prevent P01/P04 crossings
      // from any 360° starting orbit phase.
      const startTheta = Math.atan2(startPos.x, startPos.z);
      const endTheta = Math.atan2(anchor.targetPos.x, anchor.targetPos.z);
      let deltaTheta = endTheta - startTheta;
      while (deltaTheta > Math.PI) deltaTheta -= Math.PI * 2;
      while (deltaTheta < -Math.PI) deltaTheta += Math.PI * 2;

      // Dedicated flank routing when sweeping from rear hemisphere:
      // P01 (lower-left) prefers the -X left flank; P04 (lower-right) & P14 (upper-right) prefer +X right flank.
      if (Math.abs(deltaTheta) > Math.PI * 0.68) {
        if (anchor.selectionSlot === 'lower-left' && deltaTheta > 0) {
          deltaTheta -= Math.PI * 2;
        } else if (anchor.selectionSlot !== 'lower-left' && deltaTheta < 0) {
          deltaTheta += Math.PI * 2;
        }
      }

      const startRho = Math.hypot(startPos.x, startPos.z);
      const endRho = Math.hypot(anchor.targetPos.x, anchor.targetPos.z);
      const angularRatio = Math.min(1, Math.abs(deltaTheta) / Math.PI);
      const corridorBase =
        anchor.selectionSlot === 'upper-right'
          ? 1.15
          : anchor.selectionSlot === 'lower-left'
            ? 1.35
            : 1.9;
      const outwardArcBoost = reducedMotion ? 0.45 : corridorBase + angularRatio * 2.55;
      const verticalArcBoost = reducedMotion
        ? 0
        : anchor.selectionSlot === 'upper-right'
          ? 0.9
          : anchor.selectionSlot === 'lower-left'
            ? 1.55
            : -1.45;

      entryTracks.push({
        pieceId: slot.pieceId,
        slotIndex: i,
        anchor,
        startPos,
        startQuat,
        startTheta,
        deltaTheta,
        startRho,
        endRho,
        outwardArcBoost,
        verticalArcBoost,
        startY: startPos.y,
        endY: anchor.targetPos.y,
      });
    } else {
      // Record exact live disturbance residual relative to undisturbed compact orbit at t = 0
      // so the residual decays seamlessly to 0 across the 1.5s expansion with zero frame-0 jump!
      evaluateClusterSteadyPiece(
        slot,
        _zeroPerturb,
        layout.orbitAxis,
        orbitAngle,
        microTime,
        1.0,
        reducedMotion,
        tmpBasePos,
        tmpBaseQuat
      );

      const startOffsetPos = startPos.clone().sub(tmpBasePos);
      tmpInvBaseQuat.copy(tmpBaseQuat).invert();
      tmpRelQuat.copy(startQuat).multiply(tmpInvBaseQuat).normalize();
      if (tmpRelQuat.w < 0) {
        tmpRelQuat.set(-tmpRelQuat.x, -tmpRelQuat.y, -tmpRelQuat.z, -tmpRelQuat.w);
      }
      const sinHalf = Math.hypot(tmpRelQuat.x, tmpRelQuat.y, tmpRelQuat.z);
      const startOffsetRotVec = new THREE.Vector3();
      if (sinHalf > 1e-6) {
        const ang = 2 * Math.atan2(sinHalf, tmpRelQuat.w);
        const factor = ang / sinHalf;
        startOffsetRotVec.set(
          tmpRelQuat.x * factor,
          tmpRelQuat.y * factor,
          tmpRelQuat.z * factor
        );
      }

      ordinaryStartResidual.set(i, {
        slotIndex: i,
        startOffsetPos,
        startOffsetRotVec,
      });
    }
  }

  return {
    durationSec,
    reducedMotion,
    entryTracks,
    ordinaryStartResidual,
    elapsed: 0,
  };
}

// Pre-allocated scratch objects for zero-GC evaluation across F1.5 states
const _swayEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _swayQuat = new THREE.Quaternion();
const _resAxis = new THREE.Vector3();
const _resQuat = new THREE.Quaternion();

/**
 * Evaluates a single mode entry piece during `CLUSTER_EXPANDING` (zero GC).
 */
export function evaluateExpansionEntryTrack(
  track: ExpansionEntryTrack,
  progress: number,
  outPosition: THREE.Vector3,
  outQuaternion: THREE.Quaternion
): void {
  const s = quinticEase(progress);
  const arcBell = Math.sin(Math.PI * s);

  const theta = track.startTheta + track.deltaTheta * s;
  const rho = THREE.MathUtils.lerp(track.startRho, track.endRho, s) + arcBell * track.outwardArcBoost;
  const y = THREE.MathUtils.lerp(track.startY, track.endY, s) + arcBell * track.verticalArcBoost;

  outPosition.set(Math.sin(theta) * rho, y, Math.cos(theta) * rho);
  outQuaternion.copy(track.startQuat).slerp(track.anchor.baseQuat, s).normalize();
}

/**
 * Evaluates an ordinary piece during `CLUSTER_EXPANDING` (zero GC), smoothly expanding radial
 * spacing `1.0 -> expandedShellRadiusScale` while decaying live F1.4 disturbance residuals to 0.
 */
export function evaluateExpansionOrdinaryPiece(
  slot: ClusterSlotDefinition,
  residual: ExpansionOrdinaryTrack | undefined,
  orbitAxis: THREE.Vector3,
  orbitAngle: number,
  microTime: number,
  progress: number,
  reducedMotion: boolean,
  entryAnchors: readonly ModeEntryAnchor[],
  outPosition: THREE.Vector3,
  outQuaternion: THREE.Quaternion
): void {
  const s = quinticEase(progress);
  const shellScale = THREE.MathUtils.lerp(1.0, MODE_SELECTION_CONFIG.expandedShellRadiusScale, s);

  evaluateClusterSteadyPiece(
    slot,
    _zeroPerturb,
    orbitAxis,
    orbitAngle,
    microTime,
    1.0,
    reducedMotion,
    outPosition,
    outQuaternion
  );
  outPosition.multiplyScalar(shellScale);

  // Smoothly blend out any live F1.4 disturbance offset carried in from CLUSTER_IDLE
  const residualFade = Math.pow(1 - s, 2.2);
  if (residual && residualFade > 1e-4) {
    outPosition.addScaledVector(residual.startOffsetPos, residualFade);
    const rotLen = residual.startOffsetRotVec.length() * residualFade;
    if (rotLen > 1e-6) {
      _resAxis.copy(residual.startOffsetRotVec).normalize();
      _resQuat.setFromAxisAngle(_resAxis, rotLen);
      outQuaternion.premultiply(_resQuat).normalize();
    }
  }

  // Smoothly engage the front rear-yield clearance envelope as the 3 entries arrive at the front
  if (s > 0.35) {
    const yieldWeight = smoothstep(0.35, 0.92, s);
    const maxAllowedZ = MODE_SELECTION_CONFIG.ordinaryFrontClearanceZ;
    if (outPosition.z > maxAllowedZ - 1.2) {
      let rearPush = 0;
      for (let a = 0; a < entryAnchors.length; a++) {
        const anchorPos = entryAnchors[a].targetPos;
        const xyDist = Math.hypot(outPosition.x - anchorPos.x, outPosition.y - anchorPos.y);
        if (xyDist < 4.2) {
          const proximity = 1 - smoothstep(1.2, 4.2, xyDist);
          const targetZ = maxAllowedZ - 0.65 * proximity;
          const need = Math.max(0, outPosition.z - targetZ);
          if (need > rearPush) rearPush = need;
        }
      }
      outPosition.z -= rearPush * yieldWeight;
    }
  }
}

/**
 * Evaluates a seated mode entry piece (`P14`, `P01`, `P04`) during `CLUSTER_EXPANDED`
 * and `MODE_PANEL_OPEN` (zero GC):
 * - Controlled idle micro-float & subtle poise when unhovered.
 * - Confirmed `1.065×` hover scale + `8.0s` active light-catching sway toward the upper-left key light.
 * - Smooth right-shift + subtle selected emphasis when `MODE_PANEL_OPEN` is active.
 */
export function evaluateSeatedModeEntry(
  anchor: ModeEntryAnchor,
  liveTime: number,
  hoverAmount: number,
  hoverSwayPhase: number,
  panelShiftProgress: number,
  worldOffsetX: number,
  selectedEmphasis: number, // 0..1 (1 when this mode is pre-selected in MODE_PANEL_OPEN)
  panelOpenWeight: number, // 0..1
  reducedMotion: boolean,
  outPosition: THREE.Vector3,
  outQuaternion: THREE.Quaternion,
  returnZoneHoverAmount = 0
): { readonly scale: number; readonly envBoost: number } {
  const cfg = MODE_SELECTION_CONFIG;
  const h = THREE.MathUtils.clamp(hoverAmount, 0, 1);
  const rh = reducedMotion ? 0 : THREE.MathUtils.clamp(returnZoneHoverAmount, 0, 1) * (1 - panelOpenWeight);

  // Subtle idle zero-G micro-float (damped under reduced motion)
  const omegaIdle = Math.PI * 2 * anchor.idleFreqHz;
  const bobY = reducedMotion ? 0 : Math.sin(liveTime * omegaIdle + anchor.idlePhase) * cfg.entryIdleBobAmp;
  const bobX = reducedMotion
    ? 0
    : Math.cos(liveTime * omegaIdle * 0.73 + anchor.idlePhase) * cfg.entryIdleBobAmp * 0.45;
  const bobZ = reducedMotion
    ? 0
    : Math.sin(liveTime * omegaIdle * 0.61 + anchor.idlePhase * 1.3) * cfg.entryIdleBobAmp * 0.55;

  // Restrained coupled poise when hovering the central Orbital Return void:
  // entries gently draw slightly inward & relax in depth toward the hollow cluster core.
  const triCenterX = 1.083;
  const triCenterY = -0.283;
  const dirToCenterX = triCenterX - anchor.targetPos.x;
  const dirToCenterY = triCenterY - anchor.targetPos.y;
  const dirLen = Math.hypot(dirToCenterX, dirToCenterY) || 1;
  const coupledX = (dirToCenterX / dirLen) * cfg.orbitalReturnCoupledInwardPull * rh;
  const coupledY = (dirToCenterY / dirLen) * cfg.orbitalReturnCoupledInwardPull * rh;
  const coupledZ = cfg.orbitalReturnCoupledDepthPull * rh;

  // Panel selection poise: selected entry advances slightly forward, non-selected gently recedes
  const panelDepthDelta =
    panelOpenWeight *
    THREE.MathUtils.lerp(cfg.panelUnselectedRecedeZ, cfg.panelSelectedForwardZ, selectedEmphasis);

  // Subtle scale-in radial tightening when right-shifted so all 3 entries frame nicely in the right 64%
  const localShiftScaleX = 1 - panelShiftProgress * 0.08;

  outPosition.set(
    anchor.targetPos.x * localShiftScaleX + worldOffsetX + bobX + coupledX,
    anchor.targetPos.y + bobY + coupledY,
    anchor.targetPos.z + bobZ + h * cfg.entryHoverLiftZ + panelDepthDelta + coupledZ
  );

  // Orientation: seated architectural cant + idle micro-poise + confirmed 8s light-catching sway on hover/selection
  const swayWeight = Math.max(h, panelOpenWeight * selectedEmphasis * 0.68);
  const swayOmega = (Math.PI * 2) / cfg.entryHoverSwayPeriodSec; // Exact 8.0s period!
  const swayAngle = hoverSwayPhase * swayOmega;

  const idlePitch = reducedMotion ? 0 : Math.sin(liveTime * omegaIdle * 0.85 + anchor.idlePhase) * cfg.entryIdleTiltRad;
  const idleYaw = reducedMotion
    ? 0
    : Math.cos(liveTime * omegaIdle * 0.67 + anchor.idlePhase) * cfg.entryIdleTiltRad;

  const activePitch = reducedMotion
    ? cfg.entryHoverLightBiasPitchRad * 0.5
    : cfg.entryHoverLightBiasPitchRad + Math.sin(swayAngle) * cfg.entryHoverSwayPitchAmpRad;
  const activeYaw = reducedMotion
    ? cfg.entryHoverLightBiasYawRad * 0.5
    : cfg.entryHoverLightBiasYawRad + Math.cos(swayAngle) * cfg.entryHoverSwayYawAmpRad;
  const activeRoll = reducedMotion
    ? 0
    : Math.sin(swayAngle * 0.5 + 0.6) * cfg.entryHoverSwayRollAmpRad;

  const coupledYaw = -(dirToCenterX / dirLen) * cfg.orbitalReturnCoupledTiltRad * rh;
  const coupledPitch = (dirToCenterY / dirLen) * cfg.orbitalReturnCoupledTiltRad * rh;

  _swayEuler.set(
    idlePitch * (1 - swayWeight) + activePitch * swayWeight + coupledPitch,
    idleYaw * (1 - swayWeight) + activeYaw * swayWeight + coupledYaw,
    activeRoll * swayWeight,
    'YXZ'
  );
  _swayQuat.setFromEuler(_swayEuler);
  outQuaternion.copy(anchor.baseQuat).multiply(_swayQuat).normalize();

  // Confirmed 1.065× hover scale (strictly on hovered entry; gentle 1.045× poise when pre-selected in panel)
  const hoverTargetScale = 1 + (cfg.entryHoverScale - 1) * h;
  const panelSelectedScale = 1 + (cfg.panelSelectedScale - 1) * panelOpenWeight * selectedEmphasis;
  const scale = Math.max(hoverTargetScale, panelSelectedScale);

  const envBoost = Math.min(1, h * 0.92 + panelOpenWeight * selectedEmphasis * 0.55 + rh * 0.14);
  return { scale, envBoost };
}

/**
 * Evaluates whether a screen-space CSS coordinate falls inside the safe central triangle
 * dynamically spanned by the 3 real mode entries (`P14`, `P01`, `P04`), strictly excluding
 * all 3 projected entry bounding boxes + `orbitalReturnEntrySafePaddingPx`.
 */
export function evaluateOrbitalReturnZone(
  projections: readonly ModeEntryScreenProjection[],
  pointerCssX: number | null,
  pointerCssY: number | null
): {
  readonly validTriangle: boolean;
  readonly pointerInSafeTriangle: boolean;
  readonly centroidCss: readonly [number, number];
  readonly triangleVerticesCss: readonly [
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
  ];
  readonly innerSafeVerticesCss: readonly [
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
  ];
  readonly minClearanceToEntryBoxPx: number;
  readonly triangleAreaPx2: number;
} {
  const zeroVerts: readonly [
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
  ] = [
    [0, 0],
    [0, 0],
    [0, 0],
  ];
  if (projections.length < 3) {
    return {
      validTriangle: false,
      pointerInSafeTriangle: false,
      centroidCss: [0, 0],
      triangleVerticesCss: zeroVerts,
      innerSafeVerticesCss: zeroVerts,
      minClearanceToEntryBoxPx: 0,
      triangleAreaPx2: 0,
    };
  }

  const pA = projections.find((p) => p.pieceId === 'P14') ?? projections[0];
  const pB = projections.find((p) => p.pieceId === 'P01') ?? projections[1];
  const pC = projections.find((p) => p.pieceId === 'P04') ?? projections[2];

  const ax = pA.centerCssX;
  const ay = pA.centerCssY;
  const bx = pB.centerCssX;
  const by = pB.centerCssY;
  const cx = pC.centerCssX;
  const cy = pC.centerCssY;

  const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  const area = Math.abs(det) * 0.5;
  if (Math.abs(det) < 1e-3) {
    return {
      validTriangle: false,
      pointerInSafeTriangle: false,
      centroidCss: [(ax + bx + cx) / 3, (ay + by + cy) / 3],
      triangleVerticesCss: [
        [ax, ay],
        [bx, by],
        [cx, cy],
      ],
      innerSafeVerticesCss: zeroVerts,
      minClearanceToEntryBoxPx: 0,
      triangleAreaPx2: 0,
    };
  }

  const gx = (ax + bx + cx) / 3;
  const gy = (ay + by + cy) / 3;
  const margin = MODE_SELECTION_CONFIG.orbitalReturnBarycentricMargin;
  const pad = MODE_SELECTION_CONFIG.orbitalReturnEntrySafePaddingPx;

  // Inner safe triangle vertices where one barycentric weight = 1 - 2*margin and the other two = margin
  const wMax = 1 - 2 * margin;
  const innerA: readonly [number, number] = [
    Math.round((wMax * ax + margin * bx + margin * cx) * 10) / 10,
    Math.round((wMax * ay + margin * by + margin * cy) * 10) / 10,
  ];
  const innerB: readonly [number, number] = [
    Math.round((margin * ax + wMax * bx + margin * cx) * 10) / 10,
    Math.round((margin * ay + wMax * by + margin * cy) * 10) / 10,
  ];
  const innerC: readonly [number, number] = [
    Math.round((margin * ax + margin * bx + wMax * cx) * 10) / 10,
    Math.round((margin * ay + margin * by + wMax * cy) * 10) / 10,
  ];

  // Distance from a point to a padded entry screen bounding box (positive = strictly outside box)
  const distToBox = (px: number, py: number, box: ModeEntryScreenProjection['screenBox']) => {
    const dx = Math.max(box.minX - px, 0, px - box.maxX);
    const dy = Math.max(box.minY - py, 0, py - box.maxY);
    return Math.hypot(dx, dy);
  };

  let minCentroidClearance = Infinity;
  for (const p of [pA, pB, pC]) {
    const d = distToBox(gx, gy, p.screenBox);
    if (d < minCentroidClearance) minCentroidClearance = d;
  }

  let pointerInSafeTriangle = false;
  if (pointerCssX !== null && pointerCssY !== null) {
    const l1 = ((by - cy) * (pointerCssX - cx) + (cx - bx) * (pointerCssY - cy)) / det;
    const l2 = ((cy - ay) * (pointerCssX - cx) + (ax - cx) * (pointerCssY - cy)) / det;
    const l3 = 1 - l1 - l2;
    if (l1 >= margin && l2 >= margin && l3 >= margin) {
      let clearOfAllBoxes = true;
      for (const p of [pA, pB, pC]) {
        // Strictly protect each mode entry's real 3D screen bounding box (+ tight safety pad) without
        // carving away the open oblique central triangle beneath non-interactive captions.
        const dx = Math.max(
          p.screenBox.minX - pad - pointerCssX,
          0,
          pointerCssX - (p.screenBox.maxX + pad)
        );
        const dy = Math.max(
          p.screenBox.minY - pad - pointerCssY,
          0,
          pointerCssY - (p.screenBox.maxY + pad)
        );
        if (dx === 0 && dy === 0) {
          clearOfAllBoxes = false;
          break;
        }
      }
      pointerInSafeTriangle = clearOfAllBoxes;
    }
  }

  return {
    validTriangle: true,
    pointerInSafeTriangle,
    centroidCss: [Math.round(gx * 10) / 10, Math.round(gy * 10) / 10],
    triangleVerticesCss: [
      [Math.round(ax * 10) / 10, Math.round(ay * 10) / 10],
      [Math.round(bx * 10) / 10, Math.round(by * 10) / 10],
      [Math.round(cx * 10) / 10, Math.round(cy * 10) / 10],
    ],
    innerSafeVerticesCss: [innerA, innerB, innerC],
    minClearanceToEntryBoxPx: Math.round(minCentroidClearance * 10) / 10,
    triangleAreaPx2: Math.round(area * 10) / 10,
  };
}

/** Exact closed-form integral of quinticEase(p) from 0 to p1: p1^6 - 3*p1^5 + 2.5*p1^4. */
function integrateQuintic(p1: number): number {
  const t = THREE.MathUtils.clamp(p1, 0, 1);
  const t2 = t * t;
  const t4 = t2 * t2;
  return t4 * (t2 - 3 * t + 2.5);
}

/**
 * Builds the F1.5 Rev.1 Orbital Return plan (`CLUSTER_EXPANDED -> MODE_RETURNING -> CLUSTER_IDLE`)
 * starting seamlessly from every piece's LIVE runtime world pose (0.0000 u frame-0 jump) and targeting
 * the LIVE continuously orbiting F1.3 Rev.2 compact hollow cube (NEVER a saved static pre-expand pose!).
 */
export function buildOrbitalReturnPlan(
  layout: HollowCubeClusterLayout,
  livePositions: readonly THREE.Vector3[],
  liveQuaternions: readonly THREE.Quaternion[],
  liveScales: readonly number[],
  liveEnvBoosts: readonly number[],
  orbitAngle: number,
  microTime: number,
  reducedMotion: boolean
): OrbitalReturnPlan {
  const cfg = MODE_SELECTION_CONFIG;
  const durationSec = reducedMotion
    ? cfg.reducedMotionOrbitalReturnDurationSec
    : cfg.orbitalReturnDurationSec;

  const entryTracks: OrbitalReturnEntryTrack[] = [];
  const ordinaryTracks = new Map<number, OrbitalReturnOrdinaryTrack>();

  const tmpBasePos = new THREE.Vector3();
  const tmpBaseQuat = new THREE.Quaternion();
  const tmpInvBaseQuat = new THREE.Quaternion();
  const tmpRelQuat = new THREE.Quaternion();
  const tmpArrivePos = new THREE.Vector3();
  const tmpArriveQuat = new THREE.Quaternion();

  // Overlapping staggered arrival fractions: outer 25-piece shell contracts cleanly first while
  // the 3 entries arc outside and lock into their open sockets during Momentum Merge
  const entrySchedule: Readonly<Record<string, { readonly delayFrac: number; readonly endFrac: number }>> = {
    P14: { delayFrac: 0.02, endFrac: 0.92 },
    P01: { delayFrac: 0.045, endFrac: 0.96 },
    P04: { delayFrac: 0.07, endFrac: 1.0 },
  };

  for (let i = 0; i < layout.slots.length; i++) {
    const slot = layout.slots[i];
    const startPos = livePositions[i].clone();
    const startQuat = liveQuaternions[i].clone().normalize();
    const mapping = MODE_ENTRY_BY_PIECE_ID[slot.pieceId];

    if (mapping) {
      const sched = entrySchedule[slot.pieceId] ?? { delayFrac: 0.02, endFrac: 0.96 };
      const delaySec = reducedMotion ? 0 : durationSec * sched.delayFrac;
      const arrivalSec = reducedMotion ? durationSec : durationSec * sched.endFrac;
      const captureDurationSec = Math.max(0.18, arrivalSec - delaySec);

      // Predict exact continuous orbitAngle & microTime at this entry's arrival moment
      const arriveP = durationSec > 0 ? arrivalSec / durationSec : 1;
      const deltaOrbit = reducedMotion
        ? 0
        : durationSec *
          (EXPANDED_ORBIT_ANGULAR_SPEED * arriveP +
            (ORBIT_ANGULAR_SPEED - EXPANDED_ORBIT_ANGULAR_SPEED) * integrateQuintic(arriveP));
      const arriveOrbitAngle = orbitAngle + deltaOrbit;
      const arriveMicroTime = reducedMotion ? microTime : microTime + arrivalSec;

      evaluateClusterSteadyPiece(
        slot,
        _zeroPerturb,
        layout.orbitAxis,
        arriveOrbitAngle,
        arriveMicroTime,
        1.0,
        reducedMotion,
        tmpArrivePos,
        tmpArriveQuat
      );

      const startTheta = Math.atan2(startPos.x, startPos.z);
      const startRho = Math.hypot(startPos.x, startPos.z);
      const arriveTheta = Math.atan2(tmpArrivePos.x, tmpArrivePos.z);

      let plannedDeltaTheta = arriveTheta - startTheta;
      while (plannedDeltaTheta > Math.PI) plannedDeltaTheta -= Math.PI * 2;
      while (plannedDeltaTheta < -Math.PI) plannedDeltaTheta += Math.PI * 2;

      // Dedicated outside-flank routing when returning to a rear-hemisphere live slot so P01/P04/P14
      // never dive through the hollow core or cross each other from any 360° starting phase!
      if (Math.abs(plannedDeltaTheta) > Math.PI * 0.62) {
        if (mapping.selectionSlot === 'lower-left' && plannedDeltaTheta > 0) {
          plannedDeltaTheta -= Math.PI * 2;
        } else if (mapping.selectionSlot !== 'lower-left' && plannedDeltaTheta < 0) {
          plannedDeltaTheta += Math.PI * 2;
        }
      }

      const angularRatio = Math.min(1, Math.abs(plannedDeltaTheta) / Math.PI);
      const laneRadialBase =
        mapping.selectionSlot === 'upper-right'
          ? 1.5
          : mapping.selectionSlot === 'lower-left'
            ? 2.05
            : 2.95;
      const outwardArcBoost = reducedMotion ? 0.45 : laneRadialBase + angularRatio * 2.95;
      const verticalArcBoost = reducedMotion
        ? 0
        : mapping.selectionSlot === 'upper-right'
          ? 1.55
          : mapping.selectionSlot === 'lower-left'
            ? 1.95
            : -2.05;

      entryTracks.push({
        pieceId: slot.pieceId,
        slotIndex: i,
        delaySec,
        captureDurationSec,
        startPos,
        startQuat,
        startScale: liveScales[i],
        startEnvBoost: liveEnvBoosts[i],
        startTheta,
        startRho,
        startY: startPos.y,
        plannedDeltaTheta,
        outwardArcBoost,
        verticalArcBoost,
      });
    } else {
      // Snapshot exact live residual relative to undisturbed expanded shell at t = 0
      // (absorbs both active F1.4 disturbance & front rear-yield offset for 0.0000 u frame-0 continuity!)
      evaluateClusterSteadyPiece(
        slot,
        _zeroPerturb,
        layout.orbitAxis,
        orbitAngle,
        microTime,
        1.0,
        reducedMotion,
        tmpBasePos,
        tmpBaseQuat
      );
      tmpBasePos.multiplyScalar(cfg.expandedShellRadiusScale);

      const startOffsetPos = startPos.clone().sub(tmpBasePos);
      tmpInvBaseQuat.copy(tmpBaseQuat).invert();
      tmpRelQuat.copy(startQuat).multiply(tmpInvBaseQuat).normalize();
      if (tmpRelQuat.w < 0) {
        tmpRelQuat.set(-tmpRelQuat.x, -tmpRelQuat.y, -tmpRelQuat.z, -tmpRelQuat.w);
      }
      const sinHalf = Math.hypot(tmpRelQuat.x, tmpRelQuat.y, tmpRelQuat.z);
      const startOffsetRotVec = new THREE.Vector3();
      if (sinHalf > 1e-6) {
        const ang = 2 * Math.atan2(sinHalf, tmpRelQuat.w);
        const factor = ang / sinHalf;
        startOffsetRotVec.set(
          tmpRelQuat.x * factor,
          tmpRelQuat.y * factor,
          tmpRelQuat.z * factor
        );
      }

      // Gentle deterministic stagger: 25 ordinary pieces contract briskly onto the compact shell (~76-86%)
      // so the outer orbital corridor clears completely before the 3 entries dive in for Momentum Merge!
      const delaySec = reducedMotion ? 0 : deterministicUnit(slot.pieceId, 941) * durationSec * 0.06;
      const ordDurationSec = reducedMotion
        ? durationSec
        : Math.max(0.25, durationSec * (0.74 + deterministicUnit(slot.pieceId, 953) * 0.1) - delaySec);

      ordinaryTracks.set(i, {
        slotIndex: i,
        delaySec,
        durationSec: Math.min(durationSec - delaySec, ordDurationSec),
        startOffsetPos,
        startOffsetRotVec,
      });
    }
  }

  return {
    durationSec,
    reducedMotion,
    startOrbitAngle: orbitAngle,
    startMicroTime: microTime,
    entryTracks,
    ordinaryTracks,
    elapsed: 0,
  };
}

const _liveOrbitalTargetPos = new THREE.Vector3();
const _liveOrbitalTargetQuat = new THREE.Quaternion();

/**
 * Evaluates a returning mode entry piece (`P14`, `P01`, `P04`) during `MODE_RETURNING` (zero GC):
 * - Beat 1 (Release): sheds hover scale (`1.065 -> 1.0`) and entry highlight smoothly from live pose.
 * - Beat 2 (Orbital Capture): sweeps along a dedicated outside-shell cylindrical 3D arc directly toward
 *   its LIVE moving F1.3 Rev.2 slot on the continuously advancing 25s orbit.
 * - Beat 3 (Momentum Merge): `quinticEase` zero-derivative arrival matches live orbital position,
 *   linear velocity, quaternion, and angular velocity with C1/C2 continuity; early arrivers immediately
 *   ride the live 25s orbit seamlessly.
 */
export function evaluateOrbitalReturnEntryTrack(
  slot: ClusterSlotDefinition,
  track: OrbitalReturnEntryTrack,
  orbitAxis: THREE.Vector3,
  orbitAngle: number,
  microTime: number,
  elapsed: number,
  reducedMotion: boolean,
  outPosition: THREE.Vector3,
  outQuaternion: THREE.Quaternion
): { readonly scale: number; readonly envBoost: number; readonly merged: boolean } {
  evaluateClusterSteadyPiece(
    slot,
    _zeroPerturb,
    orbitAxis,
    orbitAngle,
    microTime,
    1.0,
    reducedMotion,
    _liveOrbitalTargetPos,
    _liveOrbitalTargetQuat
  );

  const u = THREE.MathUtils.clamp((elapsed - track.delaySec) / track.captureDurationSec, 0, 1);

  if (u >= 1) {
    outPosition.copy(_liveOrbitalTargetPos);
    outQuaternion.copy(_liveOrbitalTargetQuat);
    return { scale: 1.0, envBoost: 0, merged: true };
  }

  const s = quinticEase(u);
  const scale = THREE.MathUtils.lerp(track.startScale, 1.0, smoothstep(0.0, 0.34, u));

  if (reducedMotion) {
    outPosition.lerpVectors(track.startPos, _liveOrbitalTargetPos, s);
    outQuaternion.copy(track.startQuat).slerp(_liveOrbitalTargetQuat, s).normalize();
    return { scale, envBoost: 0, merged: false };
  }

  // Unwrap live target azimuth closest to plannedDeltaTheta (branch-cut-free continuous sweep!)
  const liveTargetTheta = Math.atan2(_liveOrbitalTargetPos.x, _liveOrbitalTargetPos.z);
  const liveTargetRho = Math.hypot(_liveOrbitalTargetPos.x, _liveOrbitalTargetPos.z);
  const baseDelta = liveTargetTheta - track.startTheta;
  let bestDelta = baseDelta;
  let bestDiff = Math.abs(baseDelta - track.plannedDeltaTheta);
  for (const k of [-1, 1, -2, 2]) {
    const cand = baseDelta + k * Math.PI * 2;
    const diff = Math.abs(cand - track.plannedDeltaTheta);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestDelta = cand;
    }
  }

  const sinPiS = Math.max(0, Math.sin(Math.PI * s));
  const arcBell = sinPiS;
  const theta = track.startTheta + bestDelta * s;
  const rho = THREE.MathUtils.lerp(track.startRho, liveTargetRho, s) + arcBell * track.outwardArcBoost;
  const y =
    THREE.MathUtils.lerp(track.startY, _liveOrbitalTargetPos.y, s) +
    sinPiS * track.verticalArcBoost;

  outPosition.set(Math.sin(theta) * rho, y, Math.cos(theta) * rho);
  outQuaternion.copy(track.startQuat).slerp(_liveOrbitalTargetQuat, s).normalize();

  const releaseFade = track.startEnvBoost * (1 - smoothstep(0.0, 0.3, u));
  const mergeCatch = u > 0.58 ? Math.sin(smoothstep(0.58, 0.96, u) * Math.PI) * 0.14 : 0;
  return { scale, envBoost: Math.max(releaseFade, mergeCatch), merged: false };
}

/**
 * Evaluates an ordinary piece during `MODE_RETURNING` (zero GC), contracting radial spacing
 * `expandedShellRadiusScale -> 1.0` smoothly onto its exact live F1.3 Rev.2 compact orbit while
 * dissolving any snapshotted expansion/disturbance residual to exact zero.
 */
export function evaluateOrbitalReturnOrdinaryPiece(
  slot: ClusterSlotDefinition,
  track: OrbitalReturnOrdinaryTrack | undefined,
  orbitAxis: THREE.Vector3,
  orbitAngle: number,
  microTime: number,
  elapsed: number,
  totalDurationSec: number,
  reducedMotion: boolean,
  outPosition: THREE.Vector3,
  outQuaternion: THREE.Quaternion
): void {
  const delay = track ? track.delaySec : 0;
  const dur = track ? track.durationSec : totalDurationSec;
  const u = dur > 0 ? THREE.MathUtils.clamp((elapsed - delay) / dur, 0, 1) : 1;
  const s = quinticEase(u);
  const shellScale = THREE.MathUtils.lerp(MODE_SELECTION_CONFIG.expandedShellRadiusScale, 1.0, s);

  evaluateClusterSteadyPiece(
    slot,
    _zeroPerturb,
    orbitAxis,
    orbitAngle,
    microTime,
    1.0,
    reducedMotion,
    outPosition,
    outQuaternion
  );
  outPosition.multiplyScalar(shellScale);

  const residualFade = Math.pow(1 - s, 1.8);
  if (track && residualFade > 1e-4) {
    outPosition.addScaledVector(track.startOffsetPos, residualFade);
    const rotLen = track.startOffsetRotVec.length() * residualFade;
    if (rotLen > 1e-6) {
      _resAxis.copy(track.startOffsetRotVec).normalize();
      _resQuat.setFromAxisAngle(_resAxis, rotLen);
      outQuaternion.premultiply(_resQuat).normalize();
    }
  }
}

/**
 * Computes the deterministic Phase 2 handoff perimeter layout for ALL 28 original blueprint pieces:
 * - Exactly 4 Corner Stabilizers (`P02` TL/STATE, `P10` TR/STEP, `P24` BL/OCCUPANCY, `P21` BR/COMPUTE)
 *   — four real 3-cell L-brackets framing the 4 corners of the open zero-gravity reaction field!
 * - Exactly 24 Edge Resonance Units (6 per side: TOP `-Z`, RIGHT `+X`, BOTTOM `+Z`, LEFT `-X`)
 *   oriented flat in the XZ reaction plane (`+Y` facing the 70° camera) with their narrower span
 *   aligned parallel to each edge so all 28 pieces have wide, zero-OBB-overlap spacing.
 */
export function buildPhase2PerimeterLayout(
  pieces: readonly BlueprintPiece[]
): readonly Phase2PerimeterSlot[] {
  const cfg = MODE_SELECTION_CONFIG;

  const cornerAssignments: Readonly<
    Record<
      string,
      {
        readonly zone: 'TL' | 'TR' | 'BL' | 'BR';
        readonly label: 'STATE' | 'STEP' | 'OCCUPANCY' | 'COMPUTE';
        readonly x: number;
        readonly z: number;
        readonly yaw: number;
      }
    >
  > = {
    P02: { zone: 'TL', label: 'STATE', x: -cfg.phase2CornerOffset, z: -cfg.phase2CornerOffset, yaw: 0 },
    P10: { zone: 'TR', label: 'STEP', x: cfg.phase2CornerOffset, z: -cfg.phase2CornerOffset, yaw: Math.PI * 0.5 },
    P24: { zone: 'BL', label: 'OCCUPANCY', x: -cfg.phase2CornerOffset, z: cfg.phase2CornerOffset, yaw: -Math.PI * 0.5 },
    P21: { zone: 'BR', label: 'COMPUTE', x: cfg.phase2CornerOffset, z: cfg.phase2CornerOffset, yaw: Math.PI },
  };

  // Helper: compute piece bounding-box width (cols) and height (rows) and wall centroid angle
  const pieceMeta = pieces.map((piece, slotIndex) => {
    let minR = Infinity;
    let maxR = -Infinity;
    let minC = Infinity;
    let maxC = -Infinity;
    let sumX = 0;
    let sumY = 0;
    for (const { row, col } of piece.cells) {
      if (row < minR) minR = row;
      if (row > maxR) maxR = row;
      if (col < minC) minC = col;
      if (col > maxC) maxC = col;
      sumX += col + 0.5 - BOARD_SIZE * 0.5;
      sumY += BOARD_SIZE - 1 - row + 0.5 - BOARD_SIZE * 0.5;
    }
    const cols = maxC - minC + 1;
    const rows = maxR - minR + 1;
    const cx = sumX / piece.cells.length;
    const cy = sumY / piece.cells.length;
    return { piece, slotIndex, cols, rows, cx, cy, angle: Math.atan2(cy, cx) };
  });

  // Base flat-in-XZ orientation: rotate local +Z front face -> world +Y upward toward 70° camera
  const flatUpQuat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    -Math.PI * 0.5
  );

  const slotsByIndex = new Array<Phase2PerimeterSlot>(pieces.length);
  const edgeCandidates: typeof pieceMeta = [];

  for (const meta of pieceMeta) {
    const corner = cornerAssignments[meta.piece.id];
    if (corner) {
      const yawQuat = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        corner.yaw
      );
      const q = yawQuat.multiply(flatUpQuat).normalize();
      slotsByIndex[meta.slotIndex] = {
        pieceId: meta.piece.id,
        slotIndex: meta.slotIndex,
        role: 'corner',
        zone: corner.zone,
        orderInZone: 0,
        cornerLabel: corner.label,
        targetPos: new THREE.Vector3(corner.x, cfg.phase2CornerLiftY, corner.z),
        targetQuat: q,
        hoverPhase: deterministicUnit(meta.piece.id, 701) * Math.PI * 2,
      };
    } else {
      edgeCandidates.push(meta);
    }
  }

  // Partition the remaining 24 edge pieces into 4 balanced groups of 6 by wall quadrant/angle
  // (starting from top-left going clockwise: TOP 6, RIGHT 6, BOTTOM 6, LEFT 6).
  // Sort deterministically by clockwise angle from top-left (-3π/4 -> +5π/4 in wall XY).
  edgeCandidates.sort((a, b) => {
    const cwA = (Math.atan2(a.cx, a.cy) + Math.PI * 2.25) % (Math.PI * 2);
    const cwB = (Math.atan2(b.cx, b.cy) + Math.PI * 2.25) % (Math.PI * 2);
    return cwA - cwB;
  });

  // Ensure the three 3×3 wide pieces (if present) never sit adjacent inside the same 6-slot side
  // by spreading any adjacent 3×3 pair with a clean deterministic swap.
  const isWide3x3 = (m: (typeof pieceMeta)[number]) => Math.min(m.cols, m.rows) >= 3;
  for (let side = 0; side < 4; side++) {
    const base = side * 6;
    for (let k = 0; k < 5; k++) {
      if (isWide3x3(edgeCandidates[base + k]) && isWide3x3(edgeCandidates[base + k + 1])) {
        const swapTarget = ((side + 1) % 4) * 6 + ((k + 2) % 6);
        const tmp = edgeCandidates[base + k + 1];
        edgeCandidates[base + k + 1] = edgeCandidates[swapTarget];
        edgeCandidates[swapTarget] = tmp;
      }
    }
  }

  const sides: readonly ('TOP' | 'RIGHT' | 'BOTTOM' | 'LEFT')[] = ['TOP', 'RIGHT', 'BOTTOM', 'LEFT'];
  const perSideCount = 6;

  for (let s = 0; s < sides.length; s++) {
    const zone = sides[s];
    for (let k = 0; k < perSideCount; k++) {
      const idx = s * perSideCount + k;
      const meta = edgeCandidates[idx];
      if (!meta) continue;

      const u = perSideCount > 1 ? k / (perSideCount - 1) : 0.5;
      const along = THREE.MathUtils.lerp(-cfg.phase2EdgeHalfSpan, cfg.phase2EdgeHalfSpan, u);

      let x = 0;
      let z = 0;
      let edgeAlongX = false;

      if (zone === 'TOP') {
        x = along;
        z = -cfg.phase2EdgeOffset;
        edgeAlongX = true;
      } else if (zone === 'RIGHT') {
        x = cfg.phase2EdgeOffset;
        z = along;
        edgeAlongX = false;
      } else if (zone === 'BOTTOM') {
        x = -along;
        z = cfg.phase2EdgeOffset;
        edgeAlongX = true;
      } else {
        x = -cfg.phase2EdgeOffset;
        z = -along;
        edgeAlongX = false;
      }

      // Orient each piece flat in XZ with its NARROWER span parallel to the edge
      // (local +X maps to world +X at yaw=0, local +Y maps to world -Z at yaw=0).
      // So if edgeAlongX: we want narrower axis along world X -> if cols > rows, rotate 90° around Y!
      // If edgeAlongZ: we want narrower axis along world Z -> if rows > cols, rotate 90° around Y!
      const needQuarterTurn = edgeAlongX ? meta.cols > meta.rows : meta.rows > meta.cols;
      const sideBaseYaw =
        zone === 'TOP' ? 0 : zone === 'RIGHT' ? -Math.PI * 0.5 : zone === 'BOTTOM' ? Math.PI : Math.PI * 0.5;
      // Align narrower local dimension parallel to the edge while keeping architectural consistency
      const yaw = needQuarterTurn ? Math.PI * 0.5 : 0;
      // Pick 0 or π based on sideBaseYaw parity so relief faces align outward coherently
      const finalYaw = yaw + (Math.round(sideBaseYaw / Math.PI) % 2 !== 0 ? Math.PI : 0);

      const yawQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), finalYaw);
      const targetQuat = yawQuat.multiply(flatUpQuat).normalize();

      slotsByIndex[meta.slotIndex] = {
        pieceId: meta.piece.id,
        slotIndex: meta.slotIndex,
        role: 'edge',
        zone,
        orderInZone: k,
        cornerLabel: null,
        targetPos: new THREE.Vector3(x, 0, z),
        targetQuat,
        hoverPhase: deterministicUnit(meta.piece.id, 733) * Math.PI * 2,
      };
    }
  }

  return slotsByIndex;
}

/**
 * Computes the open-field ~70° top-down camera vantage that frames the entire 24-edge + 4-corner
 * perimeter cleanly without clipping across 1920×1080, 1440×900, and 1280×800 viewports.
 */
export function computePhase2CameraPosition(aspect: number, outPos: THREE.Vector3): THREE.Vector3 {
  const elevRad = THREE.MathUtils.degToRad(MODE_SELECTION_CONFIG.phase2CameraElevationDeg);
  // Gently widen distance on narrower viewports so horizontal corners stay comfortably framed
  const aspectFactor = aspect < 1.5 ? 1.5 / Math.max(0.8, aspect) : 1.0;
  const dist = MODE_SELECTION_CONFIG.phase2CameraDistance * aspectFactor;
  return outPos.set(0, Math.sin(elevRad) * dist, Math.cos(elevRad) * dist);
}

/**
 * Builds the tentative ~3.0s Centrifugal Release + Spiral Descent choreography (F1.5.5)
 * from every piece's live runtime world pose (including right-shifted panel state) into the
 * exact 24-edge + 4-corner perimeter layout.
 */
export function buildPhase2TransitionPlan(
  mode: FormalGameMode,
  perimeterSlots: readonly Phase2PerimeterSlot[],
  livePositions: readonly THREE.Vector3[],
  liveQuaternions: readonly THREE.Quaternion[],
  liveScales: readonly number[],
  currentCamPos: THREE.Vector3,
  currentLookAt: THREE.Vector3,
  aspect: number,
  reducedMotion: boolean,
  stagingPoses?: readonly Phase2StagingPose[],
  cameraOverride?: { readonly position: THREE.Vector3; readonly lookAt: THREE.Vector3 }
): Phase2TransitionPlan {
  const cfg = MODE_SELECTION_CONFIG;
  const totalDurationSec = reducedMotion
    ? cfg.reducedMotionPhase2DurationSec
    : cfg.phase2TransitionDurationSec;

  const tracks: Phase2TransitionTrack[] = [];

  for (let i = 0; i < perimeterSlots.length; i++) {
    const target = perimeterSlots[i];
    const staging = stagingPoses?.[i];
    const endPos = staging ? staging.stagingPos.clone() : target.targetPos.clone();
    const endQuat = staging ? staging.stagingQuat.clone().normalize() : target.targetQuat.clone();
    const startPos = livePositions[i].clone();
    const startQuat = liveQuaternions[i].clone().normalize();
    const startScale = liveScales[i];

    // Staggered seating ("随机错时落地" spirit from DD-017) with zone-banded spiral altitudes
    // and radial lanes to minimize mid-flight spiral crossings while preserving dramatic 3D choreography.
    const hDelay = deterministicUnit(target.pieceId, 809);
    const delay = reducedMotion ? hDelay * 0.05 : hDelay * 0.24;
    const duration = Math.max(0.35, totalDurationSec - delay);

    const startTheta = Math.atan2(startPos.x, startPos.z);
    const startRho = Math.hypot(startPos.x, startPos.z);
    const endTheta = Math.atan2(endPos.x, endPos.z);
    const endRho = Math.hypot(endPos.x, endPos.z);

    // Inherit positive orbit direction: smooth continuous spiral sweep ending strictly at endTheta (mod 2π)
    let deltaTheta = endTheta - startTheta;
    while (deltaTheta < 0) deltaTheta += Math.PI * 2;
    const spiralSweepRad = reducedMotion
      ? deltaTheta > Math.PI
        ? deltaTheta - Math.PI * 2
        : deltaTheta
      : deltaTheta < Math.PI * 0.65
        ? deltaTheta + Math.PI * 2
        : deltaTheta;

    // Distinct vertical & radial spiral lanes per zone + parity inside each 6-slot side
    const zoneIdx =
      target.role === 'corner'
        ? 4
        : target.zone === 'TOP'
          ? 0
          : target.zone === 'RIGHT'
            ? 1
            : target.zone === 'BOTTOM'
              ? 2
              : 3;
    const parity = target.orderInZone % 2;
    const centrifugalRadiusBoost = reducedMotion
      ? 0.4
      : 2.2 + zoneIdx * 0.65 + parity * 1.15 + deterministicUnit(target.pieceId, 823) * 0.45;
    const heightArcOffset = reducedMotion
      ? 0.2
      : (zoneIdx - 2) * 1.45 + (parity === 0 ? 0.75 : -0.75) + (deterministicUnit(target.pieceId, 839) - 0.5) * 0.35;

    tracks.push({
      pieceId: target.pieceId,
      slotIndex: i,
      startPos,
      startQuat,
      startScale,
      target,
      endPos,
      endQuat,
      delay,
      duration,
      spiralSweepRad,
      centrifugalRadiusBoost,
      heightArcOffset,
      startTheta,
      startRho,
      endTheta,
      endRho,
    });
  }

  return {
    mode,
    tracks,
    totalDurationSec,
    reducedMotion,
    startCamPos: currentCamPos.clone(),
    startLookAt: currentLookAt.clone(),
    targetCamPos: cameraOverride
      ? cameraOverride.position.clone()
      : computePhase2CameraPosition(aspect, new THREE.Vector3()),
    targetLookAt: cameraOverride
      ? cameraOverride.lookAt.clone()
      : new THREE.Vector3(0, 0, 0),
    elapsed: 0,
    handoffTime: 0,
  };
}

/**
 * Evaluates a single piece along its Centrifugal Release + Spiral Descent trajectory (zero GC).
 */
export function evaluatePhase2TransitionPiece(
  track: Phase2TransitionTrack,
  elapsed: number,
  reducedMotion: boolean,
  outPosition: THREE.Vector3,
  outQuaternion: THREE.Quaternion
): { readonly scale: number; readonly envBoost: number } {
  const u = THREE.MathUtils.clamp((elapsed - track.delay) / track.duration, 0, 1);

  if (reducedMotion) {
    const s = quinticEase(u);
    outPosition.lerpVectors(track.startPos, track.endPos, s);
    outQuaternion.copy(track.startQuat).slerp(track.endQuat, s).normalize();
    const scale = THREE.MathUtils.lerp(track.startScale, 1.0, s);
    return { scale, envBoost: 0 };
  }

  // Three overlapping beats with crisp cubic-out arrival (eliminates sluggish 500ms motionless quintic tail):
  // - Centrifugal radial lift peaks early-mid (u ~ 0.30)
  // - Azimuthal spiral winds smoothly with ease-in-out
  // - Vertical descent arrives cleanly into the elevated pre-landing poise ready for immediate landing handoff
  const sPos = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) * 0.5;
  const sSpiral = Math.pow(sPos, 0.94);
  const centrifugalBell = Math.sin(Math.pow(u, 0.78) * Math.PI);
  const heightBell = Math.sin(u * Math.PI);

  // Smoothly blend from exact Cartesian startPos (preserving right-shifted X!) into cylindrical spiral
  const spiralTheta = track.startTheta + track.spiralSweepRad * sSpiral;
  const spiralRho =
    THREE.MathUtils.lerp(track.startRho, track.endRho, sPos) +
    centrifugalBell * track.centrifugalRadiusBoost;
  const spiralX = Math.sin(spiralTheta) * spiralRho;
  const spiralZ = Math.cos(spiralTheta) * spiralRho;
  const spiralY =
    THREE.MathUtils.lerp(track.startPos.y, track.endPos.y, sPos) +
    heightBell * track.heightArcOffset;

  // Exact endpoints at u=0 and u=1 (zero discontinuity at transition start & exact precision staging!)
  const endpointBlend = smoothstep(0.0, 0.12, u) * (1 - smoothstep(0.88, 1.0, u));
  const linearX = THREE.MathUtils.lerp(track.startPos.x, track.endPos.x, sPos);
  const linearY = THREE.MathUtils.lerp(track.startPos.y, track.endPos.y, sPos);
  const linearZ = THREE.MathUtils.lerp(track.startPos.z, track.endPos.z, sPos);

  outPosition.set(
    THREE.MathUtils.lerp(linearX, spiralX, endpointBlend),
    THREE.MathUtils.lerp(linearY, spiralY, endpointBlend),
    THREE.MathUtils.lerp(linearZ, spiralZ, endpointBlend)
  );

  // Smooth shortest-arc quaternion alignment completing slightly before final staging (u -> 0.92)
  const qU = quinticEase(Math.min(1, u / 0.92));
  outQuaternion.copy(track.startQuat).slerp(track.endQuat, qU).normalize();

  // Gently normalize any 1.065× / 1.045× scale back to exact 1.0 early in centrifugal release
  const scale = THREE.MathUtils.lerp(track.startScale, 1.0, smoothstep(0, 0.35, u));

  // Subtle monochrome bevel rim catch at arrival
  const seatCatch = u > 0.78 && u < 1.0 ? Math.sin(((u - 0.78) / 0.22) * Math.PI) * 0.22 : 0;
  return { scale, envBoost: seatCatch };
}

/**
 * Evaluates a piece's serene settled hover inside `PHASE2_HANDOFF` (zero GC).
 * Uses optional Differential Landing `stagingPose` when supplied so `PHASE2_HANDOFF -> BOARD_CONSTRUCTING`
 * inherits exact elevated poise with 0.0000 u discontinuity.
 */
export function evaluatePhase2HandoffPiece(
  slot: Phase2PerimeterSlot,
  handoffTime: number,
  reducedMotion: boolean,
  outPosition: THREE.Vector3,
  outQuaternion: THREE.Quaternion,
  stagingPose?: Phase2StagingPose
): void {
  const basePos = stagingPose ? stagingPose.stagingPos : slot.targetPos;
  const baseQuat = stagingPose ? stagingPose.stagingQuat : slot.targetQuat;
  const amp = reducedMotion
    ? 0
    : slot.role === 'corner'
      ? MODE_SELECTION_CONFIG.phase2IdleHoverAmp * 1.25
      : MODE_SELECTION_CONFIG.phase2IdleHoverAmp;
  const dy = reducedMotion ? 0 : Math.sin(handoffTime * 0.95 + slot.hoverPhase) * amp;
  outPosition.set(basePos.x, basePos.y + dy, basePos.z);
  outQuaternion.copy(baseQuat);
}

/** Summarizes the 24-edge + 4-corner perimeter layout for verification & telemetry. */
export function summarizePerimeterLayout(
  perimeterSlots: readonly Phase2PerimeterSlot[]
): ModeSelectionStateSnapshot['perimeterSummary'] {
  const perEdgeCounts: Record<'TOP' | 'RIGHT' | 'BOTTOM' | 'LEFT', number> = {
    TOP: 0,
    RIGHT: 0,
    BOTTOM: 0,
    LEFT: 0,
  };
  const cornerPieceIds: Record<'TL' | 'TR' | 'BL' | 'BR', string> = {
    TL: '',
    TR: '',
    BL: '',
    BR: '',
  };
  let edgeCount = 0;
  let cornerCount = 0;

  for (const s of perimeterSlots) {
    if (s.role === 'corner') {
      cornerCount += 1;
      cornerPieceIds[s.zone as 'TL' | 'TR' | 'BL' | 'BR'] = s.pieceId;
    } else {
      edgeCount += 1;
      perEdgeCounts[s.zone as 'TOP' | 'RIGHT' | 'BOTTOM' | 'LEFT'] += 1;
    }
  }

  return {
    totalPieces: perimeterSlots.length,
    edgeCount,
    cornerCount,
    perEdgeCounts,
    cornerPieceIds,
  };
}
