import * as THREE from 'three';
import {
  BOARD_CELL_SIZE,
  BOARD_GRID_SIZE,
  BOARD_HALF_SPAN,
  logicalToWorldCellCenter,
  type OpposingResonancePair,
  type PeripheralOrientationRecord,
} from './boardConstruction';
import type { Phase2PerimeterSlot } from './modeSelection';
import { smoothstep } from './rippleDeconstruction';
import type { FormalGameMode } from './wallBlueprint';
import type {
  DestructionMaterialId,
  MaterialDestructionSystem,
} from './materialDestruction';

export interface ResonanceClearanceConfig {
  /** Confirmed (DD-019): total center-out awakening propagation duration across 10 cells (0..120ms) */
  readonly awakeningDurationMs: number;
  /** Confirmed (DD-019): number of semicircular waves per endpoint (3 waves) */
  readonly rippleCount: number;
  /** Confirmed (DD-019): first semicircular wave travel time to mapped peripheral piece (170ms) */
  readonly firstWaveArriveMs: number;
  /** Confirmed (DD-019): interval between consecutive semicircular waves (95ms) */
  readonly rippleIntervalMs: number;
  /** Confirmed (DD-019): semicircular wave highlight intensity (0.75 = 75%) */
  readonly rippleIntensity: number;
  /** Confirmed (DD-019): primary peripheral reception wobble angle (8°) */
  readonly wobbleAngleDeg: number;
  /** Confirmed (DD-019): wobble damping factor (0.55) */
  readonly wobbleDamping: number;
  /** Confirmed (DD-019): wobble phase duration (140ms, overlaps waves 2 & 3) */
  readonly wobbleDurationMs: number;
  /** Confirmed (DD-019): A Magnetic Alignment duration (260ms) */
  readonly alignmentDurationMs: number;
  /** Confirmed (DD-019): temporary inward shift during Magnetic Alignment (0.65 cells) */
  readonly alignmentInwardCells: number;
  /** Confirmed (DD-023): Layer-1 adjacent auxiliary coupling strength (0.70 = 70%) */
  readonly auxLayer1Strength: number;
  /** Tentative (DD-023): Layer-2 adjacent auxiliary coupling strength (0.35 = 35%) */
  readonly auxLayer2Strength: number;
  /** Engineering trial: subtle auxiliary inward pulse (cells at 100% aux) */
  readonly auxInwardCells: number;
  /** Engineering trial: subtle auxiliary micro-wobble angle (deg at 100% aux) */
  readonly auxWobbleDeg: number;
  /** Confirmed (DD-023): C-scheme cross-group stagger (60ms; same-group strictly 0ms) */
  readonly groupStaggerMs: number;
  /** Engineering trial: max cumulative cross-group stagger cap (ms) */
  readonly maxGroupStaggerMs: number;
  /** Prototype default (DD-019 D-scheme): reverse energy convergence from edges to center (250ms) */
  readonly reverseConvergeMs: number;
  /** Prototype default (DD-019 D-scheme): reverse convergence intensity (0.65 = 65%) */
  readonly reverseIntensity: number;
  /** Prototype default (DD-019 D-scheme): reverse wavefront width (0.60 cells) */
  readonly reverseWavefrontCells: number;
  /** Prototype default (DD-019 D-scheme): center-out destruction wave duration (187.5ms) */
  readonly outwardDestructionMs: number;
  /** Engineering trial: peripheral smooth restoration to exact original restOrientation (360ms) */
  readonly peripheralRecoveryMs: number;
}

export type ResonanceClearanceConfigPatch = Partial<ResonanceClearanceConfig>;

export const RESONANCE_CLEARANCE_DEFAULTS: ResonanceClearanceConfig = Object.freeze({
  awakeningDurationMs: 120,
  rippleCount: 3,
  firstWaveArriveMs: 170,
  rippleIntervalMs: 95,
  rippleIntensity: 0.75,
  wobbleAngleDeg: 8.0,
  wobbleDamping: 0.55,
  wobbleDurationMs: 140,
  alignmentDurationMs: 260,
  alignmentInwardCells: 0.65,
  auxLayer1Strength: 0.7,
  auxLayer2Strength: 0.35,
  auxInwardCells: 0.14,
  auxWobbleDeg: 2.8,
  groupStaggerMs: 60,
  maxGroupStaggerMs: 240,
  reverseConvergeMs: 250,
  reverseIntensity: 0.65,
  reverseWavefrontCells: 0.6,
  outwardDestructionMs: 187.5,
  peripheralRecoveryMs: 360,
});

/**
 * Confirmed DD-023 6-Group Balanced Edge Mapping for 10 lines (0-based indices 0..9):
 * Group 0: [0]      (Line 1)
 * Group 1: [1, 2]   (Lines 2–3)
 * Group 2: [3, 4]   (Lines 4–5)
 * Group 3: [5, 6]   (Lines 6–7)
 * Group 4: [7, 8]   (Lines 8–9)
 * Group 5: [9]      (Line 10)
 */
export const PERIPHERAL_LINE_TO_GROUP: readonly number[] = Object.freeze([
  0, 1, 1, 2, 2, 3, 3, 4, 4, 5,
]);

export const PERIPHERAL_GROUP_LINES: readonly (readonly number[])[] = Object.freeze([
  Object.freeze([0]),
  Object.freeze([1, 2]),
  Object.freeze([3, 4]),
  Object.freeze([5, 6]),
  Object.freeze([7, 8]),
  Object.freeze([9]),
]);

/** Deterministic center-out group stagger priority (engineering trial order for C-scheme 60ms stagger). */
const GROUP_STAGGER_PRIORITY: readonly number[] = Object.freeze([2, 3, 1, 4, 0, 5]);

export interface PeripheralMappingAuditRow {
  readonly axis: 'row' | 'col';
  readonly groupIndex: number;
  readonly pairId: string;
  readonly logicalLines: readonly number[];
  readonly pieceA: { readonly pieceId: string; readonly zone: string; readonly orderInZone: number };
  readonly pieceB: { readonly pieceId: string; readonly zone: string; readonly orderInZone: number };
  readonly layer1AuxPieceIds: readonly string[];
  readonly layer2AuxPieceIds: readonly string[];
}

export interface ClearanceEventInput {
  readonly clearedRows: readonly number[];
  readonly clearedCols: readonly number[];
  /** Length-100 material ledger captured BEFORE cleared cells become 0 */
  readonly preClearMaterials: readonly (DestructionMaterialId | null)[];
  readonly scoreGained: number;
  readonly totalScoreBefore: number;
  readonly totalScoreAfter: number;
  readonly sourceMode: FormalGameMode | 'lab';
  readonly isSimulated: boolean;
  readonly reducedMotion: boolean;
  readonly onCellVisualDetach?: (row: number, col: number) => void;
  readonly onLineScorePulse?: (displayScore: number, delta: number, lineId: string) => void;
  readonly onBoardSafeRelease?: () => void;
  readonly onComplete?: () => void;
}

export interface ClearanceDiagnostics {
  readonly active: boolean;
  readonly phase:
    | 'IDLE'
    | 'AWAKENING'
    | 'RIPPLES'
    | 'WOBBLE_ALIGN'
    | 'REVERSE_CONVERGE'
    | 'DESTRUCTION_WAVE'
    | 'RECOVERING';
  readonly elapsedMs: number;
  readonly estimatedSafeReleaseMs: number;
  readonly estimatedTotalMs: number;
  readonly boardReleased: boolean;
  readonly clearedRows: readonly number[];
  readonly clearedCols: readonly number[];
  readonly uniqueTargetCellCount: number;
  readonly intersectionCellCount: number;
  readonly detachedCellCount: number;
  readonly destructionTriggeredCellCount: number;
  readonly duplicateDestructionAttemptsBlocked: number;
  readonly activeChannelCount: number;
  readonly primaryPieceIds: readonly string[];
  readonly layer1AuxPieceIds: readonly string[];
  readonly layer2AuxPieceIds: readonly string[];
  readonly cornerStabilizerPulse: number;
  readonly maxPeripheralRestRecoveryErrorDeg: number;
  readonly auxiliaryStraightenedCount: number;
  readonly runCount: number;
  readonly sourceMode: FormalGameMode | 'lab' | null;
  readonly isSimulated: boolean;
}

interface LineChannelRuntime {
  readonly id: string;
  readonly axis: 'row' | 'col';
  readonly lineIndex: number;
  readonly groupIndex: number;
  readonly pair: OpposingResonancePair;
  readonly groupDelaySec: number;
  readonly tAwakenStart: number;
  readonly tAwakenEnd: number;
  readonly tWave1Arrive: number;
  readonly tWobbleEnd: number;
  readonly tAlignEnd: number;
  readonly tReverseEnd: number;
  readonly tOutwardEnd: number;
  readonly lineCoordWorld: number; // fixed Z for row, fixed X for col
  readonly endpointNegPos: THREE.Vector3; // (-7.2, y, z) or (x, y, -7.2)
  readonly endpointPosPos: THREE.Vector3; // (+7.2, y, z) or (x, y, +7.2)
  readonly scoreAward: number;
  scoreAwarded: boolean;
}

interface UniqueCellClearTask {
  readonly key: number;
  readonly row: number;
  readonly col: number;
  readonly material: DestructionMaterialId;
  readonly isIntersection: boolean;
  readonly channels: LineChannelRuntime[];
  readonly firstTriggerSec: number;
  readonly secondTriggerSec: number | null;
  readonly waveDirX: number;
  readonly waveDirZ: number;
  destructionTriggered: boolean;
  detached: boolean;
  superpositionTriggered: boolean;
  superpositionPulseStartSec: number | null;
}

interface PeripheralResponseTrack {
  readonly slotIndex: number;
  readonly pieceId: string;
  readonly role: 'edge' | 'corner';
  readonly zone: Phase2PerimeterSlot['zone'];
  readonly orderInZone: number;
  readonly basePos: THREE.Vector3;
  readonly restYawRad: number;
  readonly regularQuat: THREE.Quaternion;
  readonly inwardDir: THREE.Vector3;
  // Live response scheduling per clear choreography
  isPrimary: boolean;
  primaryStartWobbleSec: number;
  primaryAlignStartSec: number;
  primaryAlignEndSec: number;
  primaryHoldEndSec: number;
  primaryRecoveryEndSec: number;
  wobbleSign: number;
  // Auxiliary Max-Influence coupling (strictly NEVER straightens!)
  auxStrength: number;
  auxStartSec: number;
  auxEndSec: number;
  // Live evaluated yaw & offset for audits
  liveYawRad: number;
  liveInwardOffset: number;
  straightenedViolation: boolean;
}

interface SemicircleRippleSlot {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
}

interface ReverseBeamSlot {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
}

const MAX_SEMICIRCLE_EMITTERS = 28; // Up to 14 simultaneous lines × 2 endpoints
const MAX_LINE_BEAMS = 16; // Up to 16 simultaneous row+col channels

function createSemicircleRippleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uTimes: { value: new THREE.Vector4(-1, -1, -1, -1) }, // Up to 4 wave normalized progresses
      uWave5: { value: -1 },
      uIntensity: { value: 0.75 },
      uColor: { value: new THREE.Color('#eef2fa') },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec4 uTimes;
      uniform float uWave5;
      uniform float uIntensity;
      uniform vec3 uColor;

      // Evaluates one directional semicircular water-like wave expanding along local +X (u in [0,1], v in [-1,1])
      float evalWave(vec2 q, float r, float t) {
        if (t < 0.0 || t > 1.0) return 0.0;
        // Semicircle front strictly in q.x >= 0 half-plane with smooth angular edge fade
        float ang = atan(abs(q.y), max(0.0001, q.x));
        float semiMask = 1.0 - smoothstep(1.18, 1.54, ang);
        float frontR = mix(0.06, 0.96, 1.0 - pow(1.0 - t, 1.65));
        float width = mix(0.045, 0.078, t);
        float crest = exp(-pow((r - frontR) / width, 2.0));
        float wake = exp(-pow((r - (frontR - 0.09)) / (width * 1.4), 2.0)) * 0.28 * smoothstep(0.12, 0.35, t);
        float env = smoothstep(0.0, 0.09, t) * (1.0 - smoothstep(0.68, 1.0, t));
        return (crest + wake) * semiMask * env;
      }

      void main() {
        // Local plane covers x in [0, R], y in [-R, R] so origin sits at real endpoint cell center!
        vec2 q = vec2(vUv.x, vUv.y * 2.0 - 1.0);
        float r = length(q);
        if (q.x < 0.0 || r > 1.0) discard;

        float sum = 0.0;
        sum = max(sum, evalWave(q, r, uTimes.x));
        sum = max(sum, evalWave(q, r, uTimes.y));
        sum = max(sum, evalWave(q, r, uTimes.z));
        sum = max(sum, evalWave(q, r, uTimes.w));
        sum = max(sum, evalWave(q, r, uWave5));

        float alpha = clamp(sum * uIntensity * 0.88, 0.0, 0.92);
        if (alpha <= 0.008) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

function createReverseLineBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uMode: { value: 0 }, // 1 = inward converge, 2 = outward destruction wave
      uProgress: { value: 0 },
      uIntensity: { value: 0.65 },
      uWavefrontNorm: { value: 0.06 }, // 0.60 cells / 10 cells = 0.06
      uCenterFlash: { value: 0 },
      uColor: { value: new THREE.Color('#f0f4fc') },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uMode;
      uniform float uProgress;
      uniform float uIntensity;
      uniform float uWavefrontNorm;
      uniform float uCenterFlash;
      uniform vec3 uColor;

      void main() {
        // vUv.x in [0, 1] spans opposing peripheral edge -> board -> opposing peripheral edge
        // d = symmetric distance from line center in [0, 1]
        float d = abs(vUv.x * 2.0 - 1.0);
        float crossBand = 1.0 - smoothstep(0.18, 0.50, abs(vUv.y - 0.5));
        float alpha = 0.0;

        if (uMode > 0.5 && uMode < 1.5) {
          // Reverse convergence: twin pulses traveling inward from d=1.0 -> d=0.0
          float front = 1.0 - clamp(uProgress, 0.0, 1.0);
          float dist = abs(d - front);
          float w = max(0.035, uWavefrontNorm * 1.45);
          float head = exp(-pow(dist / w, 2.0));
          float tail = smoothstep(front + w * 2.8, front, d) * step(front, d) * 0.34;
          float env = smoothstep(0.0, 0.1, uProgress) * (1.0 - smoothstep(0.88, 1.0, uProgress) * 0.25);
          alpha = (head + tail) * crossBand * env * uIntensity * 0.92;
        } else if (uMode >= 1.5) {
          // Outward destruction wave: expanding symmetrically from center d=0.0 -> d=0.82 (board endpoints)
          float front = clamp(uProgress, 0.0, 1.0) * 0.84;
          float dist = abs(d - front);
          float w = max(0.04, uWavefrontNorm * 1.35);
          float head = exp(-pow(dist / w, 2.0)) * 1.08;
          float core = exp(-pow(d / 0.12, 2.0)) * (1.0 - smoothstep(0.0, 0.36, uProgress)) * 0.72;
          float env = 1.0 - smoothstep(0.82, 1.0, uProgress);
          alpha = (head + core) * crossBand * env * min(1.0, uIntensity * 1.15);
        }

        if (uCenterFlash > 0.01) {
          float centerGlow = exp(-pow(d / 0.13, 2.0)) * crossBand * uCenterFlash * 0.95;
          alpha = max(alpha, centerGlow);
        }

        if (alpha <= 0.008) discard;
        gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.96));
      }
    `,
  });
}

/**
 * Phase 2.5 (P2.5.1–P2.5.3) — Causal Board Resonance Clearance Choreography System.
 *
 * Reusable across Human, Linear Q-learning, and DeepSeek LLM Agent modes:
 * Center dual-cell awakening (0–120ms) -> Directional 3-wave endpoint semicircular ripples (170ms / 95ms)
 * -> Primary 8° reception wobble (140ms) + A Magnetic Alignment (260ms, 0.65 cells inward to regularResonanceOrientation)
 * -> Layered auxiliary coupling (70% L1 / 35% L2, Max Influence, strictly NEVER straightens)
 * -> Reverse D-scheme energy convergence (250ms) -> Center-out destruction wavefront (187.5ms)
 * -> Unique deduplicated per-cell material destruction -> Smooth exact restOrientation recovery!
 */
export class ResonanceClearanceSystem {
  public readonly group = new THREE.Group();

  private config: ResonanceClearanceConfig = { ...RESONANCE_CLEARANCE_DEFAULTS };
  private readonly destruction: MaterialDestructionSystem;
  private readonly pairsByKey = new Map<string, OpposingResonancePair>();
  private readonly edgeTrackByZoneOrder = new Map<string, PeripheralResponseTrack>();
  private readonly tracks: PeripheralResponseTrack[];
  private readonly mappingAudit: readonly PeripheralMappingAuditRow[];

  // Pooled 100-cell optical awakening / superposition highlight plates (1 draw call only while clearing)
  private readonly cellGlowGeo: THREE.PlaneGeometry;
  private readonly cellGlowMat: THREE.MeshBasicMaterial;
  private readonly cellGlowMesh: THREE.InstancedMesh;

  // Pooled endpoint semicircular waves (28 slots, hidden when idle -> 0 draw calls)
  private readonly rippleGeo: THREE.PlaneGeometry;
  private readonly rippleSlots: SemicircleRippleSlot[] = [];

  // Pooled reverse convergence & center-out destruction wave bands (16 slots, hidden when idle)
  private readonly beamGeo: THREE.PlaneGeometry;
  private readonly beamSlots: ReverseBeamSlot[] = [];

  // Runtime state for active choreography
  private active = false;
  private reducedMotion = false;
  private elapsedSec = 0;
  private estimatedSafeReleaseSec = 0;
  private estimatedTotalSec = 0;
  private boardReleased = false;
  private completeFired = false;
  private runCount = 0;
  private currentSourceMode: FormalGameMode | 'lab' | null = null;
  private currentIsSimulated = false;

  private clearedRows: number[] = [];
  private clearedCols: number[] = [];
  private channels: LineChannelRuntime[] = [];
  private uniqueCells: UniqueCellClearTask[] = [];
  private primaryPieceIds: string[] = [];
  private layer1AuxPieceIds: string[] = [];
  private layer2AuxPieceIds: string[] = [];
  private detachedCellCount = 0;
  private destructionTriggeredCellCount = 0;
  private duplicateAttemptsBlocked = 0;
  private cornerStabilizerPulse = 0;
  private runningDisplayScore = 0;
  private authoritativeFinalScore = 0;

  private onCellVisualDetach?: (row: number, col: number) => void;
  private onLineScorePulse?: (displayScore: number, delta: number, lineId: string) => void;
  private onBoardSafeRelease?: () => void;
  private onComplete?: () => void;

  // Zero-GC scratch objects
  private readonly tmpMat4 = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly zeroMat4 = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(
    perimeterSlots: readonly Phase2PerimeterSlot[],
    orientations: readonly PeripheralOrientationRecord[],
    opposingPairs: readonly OpposingResonancePair[],
    destruction: MaterialDestructionSystem
  ) {
    this.group.name = 'Phase25_ResonanceClearanceGroup';
    this.group.visible = false;
    this.destruction = destruction;

    for (const pair of opposingPairs) {
      this.pairsByKey.set(`${pair.axis}:${pair.index}`, pair);
    }

    // Build per-piece peripheral tracks reusing exact P2.1 Rev.1 restOrientation & regularResonanceOrientation
    this.tracks = perimeterSlots.map((slot, idx) => {
      const rec = orientations[idx];
      const inwardDir = new THREE.Vector3(0, 0, 0);
      if (slot.zone === 'TOP') inwardDir.set(0, 0, 1);
      else if (slot.zone === 'BOTTOM') inwardDir.set(0, 0, -1);
      else if (slot.zone === 'LEFT') inwardDir.set(1, 0, 0);
      else if (slot.zone === 'RIGHT') inwardDir.set(-1, 0, 0);

      const track: PeripheralResponseTrack = {
        slotIndex: idx,
        pieceId: slot.pieceId,
        role: slot.role,
        zone: slot.zone,
        orderInZone: slot.orderInZone,
        basePos: slot.targetPos.clone(),
        restYawRad: rec.restYawRad,
        regularQuat: rec.regularResonanceOrientation.clone(),
        inwardDir,
        isPrimary: false,
        primaryStartWobbleSec: 0,
        primaryAlignStartSec: 0,
        primaryAlignEndSec: 0,
        primaryHoldEndSec: 0,
        primaryRecoveryEndSec: 0,
        wobbleSign: idx % 2 === 0 ? 1 : -1,
        auxStrength: 0,
        auxStartSec: 0,
        auxEndSec: 0,
        liveYawRad: rec.restYawRad,
        liveInwardOffset: 0,
        straightenedViolation: false,
      };
      if (slot.role === 'edge') {
        this.edgeTrackByZoneOrder.set(`${slot.zone}:${slot.orderInZone}`, track);
      }
      return track;
    });

    this.mappingAudit = this.buildPeripheralMappingAudit();

    // 1. Pooled 100-cell optical awakening & intersection superposition glow plane
    this.cellGlowGeo = new THREE.PlaneGeometry(BOARD_CELL_SIZE * 0.94, BOARD_CELL_SIZE * 0.94);
    this.cellGlowGeo.rotateX(-Math.PI * 0.5);
    this.cellGlowMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.cellGlowMesh = new THREE.InstancedMesh(this.cellGlowGeo, this.cellGlowMat, 100);
    this.cellGlowMesh.name = 'ResonanceClearance_CellAwakening';
    this.cellGlowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cellGlowMesh.frustumCulled = false;
    this.cellGlowMesh.raycast = () => {};
    for (let i = 0; i < 100; i++) {
      this.cellGlowMesh.setMatrixAt(i, this.zeroMat4);
      this.cellGlowMesh.setColorAt(i, new THREE.Color(0x000000));
    }
    this.cellGlowMesh.instanceMatrix.needsUpdate = true;
    if (this.cellGlowMesh.instanceColor) this.cellGlowMesh.instanceColor.needsUpdate = true;
    this.group.add(this.cellGlowMesh);

    // 2. Pooled directional semicircular endpoint wave planes
    // Spans x in [0, radius] (shifted +0.5*radius so pivot sits right on real endpoint cell center!)
    const rippleRadius = 4.65; // Reaches cleanly from endpoint cell (±7.2) to mapped peripheral piece (±11.15)
    this.rippleGeo = new THREE.PlaneGeometry(rippleRadius, rippleRadius * 2);
    this.rippleGeo.translate(rippleRadius * 0.5, 0, 0);
    this.rippleGeo.rotateX(-Math.PI * 0.5);
    for (let i = 0; i < MAX_SEMICIRCLE_EMITTERS; i++) {
      const mat = createSemicircleRippleMaterial();
      const mesh = new THREE.Mesh(this.rippleGeo, mat);
      mesh.name = `ResonanceClearance_SemiRipple_${i}`;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      this.group.add(mesh);
      this.rippleSlots.push({ mesh });
    }

    // 3. Pooled reverse convergence & center-out destruction wave planes
    const beamSpan = 21.8; // Bridges cleanly from opposing peripheral edge (±10.9) across full 16u board
    this.beamGeo = new THREE.PlaneGeometry(beamSpan, BOARD_CELL_SIZE * 0.96);
    this.beamGeo.rotateX(-Math.PI * 0.5);
    for (let i = 0; i < MAX_LINE_BEAMS; i++) {
      const mat = createReverseLineBeamMaterial();
      const mesh = new THREE.Mesh(this.beamGeo, mat);
      mesh.name = `ResonanceClearance_LineWave_${i}`;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      this.group.add(mesh);
      this.beamSlots.push({ mesh });
    }
  }

  private buildPeripheralMappingAudit(): PeripheralMappingAuditRow[] {
    const out: PeripheralMappingAuditRow[] = [];
    for (const axis of ['row', 'col'] as const) {
      const pairAxis = axis === 'row' ? 'horizontal' : 'vertical';
      for (let g = 0; g < 6; g++) {
        const pair = this.pairsByKey.get(`${pairAxis}:${g}`);
        if (!pair) continue;
        const tA = this.tracks[pair.slotIndexA];
        const tB = this.tracks[pair.slotIndexB];
        const l1: string[] = [];
        const l2: string[] = [];
        for (const t of [tA, tB]) {
          for (const d of [-1, 1]) {
            const nb = this.edgeTrackByZoneOrder.get(`${t.zone}:${t.orderInZone + d}`);
            if (nb) l1.push(nb.pieceId);
          }
          for (const d of [-2, 2]) {
            const nb = this.edgeTrackByZoneOrder.get(`${t.zone}:${t.orderInZone + d}`);
            if (nb) l2.push(nb.pieceId);
          }
        }
        out.push({
          axis,
          groupIndex: g,
          pairId: pair.pairId,
          logicalLines: PERIPHERAL_GROUP_LINES[g],
          pieceA: { pieceId: tA.pieceId, zone: tA.zone, orderInZone: tA.orderInZone },
          pieceB: { pieceId: tB.pieceId, zone: tB.zone, orderInZone: tB.orderInZone },
          layer1AuxPieceIds: l1,
          layer2AuxPieceIds: l2,
        });
      }
    }
    return out;
  }

  public getPeripheralMappingTable(): readonly PeripheralMappingAuditRow[] {
    return this.mappingAudit;
  }

  public getConfig(): ResonanceClearanceConfig {
    return { ...this.config };
  }

  public updateConfig(patch: ResonanceClearanceConfigPatch): ResonanceClearanceConfig {
    this.config = {
      ...this.config,
      ...patch,
      awakeningDurationMs: THREE.MathUtils.clamp(
        patch.awakeningDurationMs ?? this.config.awakeningDurationMs,
        40,
        360
      ),
      rippleCount: THREE.MathUtils.clamp(
        Math.round(patch.rippleCount ?? this.config.rippleCount),
        1,
        5
      ),
      firstWaveArriveMs: THREE.MathUtils.clamp(
        patch.firstWaveArriveMs ?? this.config.firstWaveArriveMs,
        60,
        400
      ),
      rippleIntervalMs: THREE.MathUtils.clamp(
        patch.rippleIntervalMs ?? this.config.rippleIntervalMs,
        30,
        220
      ),
      rippleIntensity: THREE.MathUtils.clamp(
        patch.rippleIntensity ?? this.config.rippleIntensity,
        0.15,
        1.0
      ),
      wobbleAngleDeg: THREE.MathUtils.clamp(
        patch.wobbleAngleDeg ?? this.config.wobbleAngleDeg,
        0,
        18
      ),
      wobbleDamping: THREE.MathUtils.clamp(
        patch.wobbleDamping ?? this.config.wobbleDamping,
        0.15,
        0.95
      ),
      wobbleDurationMs: THREE.MathUtils.clamp(
        patch.wobbleDurationMs ?? this.config.wobbleDurationMs,
        50,
        320
      ),
      alignmentDurationMs: THREE.MathUtils.clamp(
        patch.alignmentDurationMs ?? this.config.alignmentDurationMs,
        100,
        520
      ),
      alignmentInwardCells: THREE.MathUtils.clamp(
        patch.alignmentInwardCells ?? this.config.alignmentInwardCells,
        0.1,
        1.2
      ),
      auxLayer1Strength: THREE.MathUtils.clamp(
        patch.auxLayer1Strength ?? this.config.auxLayer1Strength,
        0,
        1.0
      ),
      auxLayer2Strength: THREE.MathUtils.clamp(
        patch.auxLayer2Strength ?? this.config.auxLayer2Strength,
        0,
        1.0
      ),
      groupStaggerMs: THREE.MathUtils.clamp(
        patch.groupStaggerMs ?? this.config.groupStaggerMs,
        0,
        160
      ),
      reverseConvergeMs: THREE.MathUtils.clamp(
        patch.reverseConvergeMs ?? this.config.reverseConvergeMs,
        80,
        520
      ),
      reverseIntensity: THREE.MathUtils.clamp(
        patch.reverseIntensity ?? this.config.reverseIntensity,
        0.15,
        1.0
      ),
      reverseWavefrontCells: THREE.MathUtils.clamp(
        patch.reverseWavefrontCells ?? this.config.reverseWavefrontCells,
        0.2,
        1.4
      ),
      outwardDestructionMs: THREE.MathUtils.clamp(
        patch.outwardDestructionMs ?? this.config.outwardDestructionMs,
        60,
        420
      ),
      peripheralRecoveryMs: THREE.MathUtils.clamp(
        patch.peripheralRecoveryMs ?? this.config.peripheralRecoveryMs,
        120,
        640
      ),
    };
    return this.getConfig();
  }

  public resetConfig(): ResonanceClearanceConfig {
    this.config = { ...RESONANCE_CLEARANCE_DEFAULTS };
    return this.getConfig();
  }

  /**
   * Reusable mode-agnostic entry point for board resonance clearance choreography.
   * Handles single row, single col, multi-row, multi-col, row+col intersection deduplication,
   * 6-group peripheral coupling, D-scheme reverse release, and 4-material destruction!
   */
  public startClearance(input: ClearanceEventInput): boolean {
    const validRows = Array.from(
      new Set(input.clearedRows.filter((r) => Number.isInteger(r) && r >= 0 && r < BOARD_GRID_SIZE))
    ).sort((a, b) => a - b);
    const validCols = Array.from(
      new Set(input.clearedCols.filter((c) => Number.isInteger(c) && c >= 0 && c < BOARD_GRID_SIZE))
    ).sort((a, b) => a - b);

    if (validRows.length === 0 && validCols.length === 0) {
      return false;
    }

    this.resetPeripheralSchedules();
    this.hideAllVisualPools();

    this.active = true;
    this.reducedMotion = input.reducedMotion;
    this.elapsedSec = 0;
    this.boardReleased = false;
    this.completeFired = false;
    this.runCount += 1;
    this.currentSourceMode = input.sourceMode;
    this.currentIsSimulated = input.isSimulated;
    this.clearedRows = validRows;
    this.clearedCols = validCols;
    this.detachedCellCount = 0;
    this.destructionTriggeredCellCount = 0;
    this.duplicateAttemptsBlocked = 0;
    this.cornerStabilizerPulse = 0;
    this.runningDisplayScore = input.totalScoreBefore;
    this.authoritativeFinalScore = input.totalScoreAfter;
    this.onCellVisualDetach = input.onCellVisualDetach;
    this.onLineScorePulse = input.onLineScorePulse;
    this.onBoardSafeRelease = input.onBoardSafeRelease;
    this.onComplete = input.onComplete;

    const cfg = this.config;
    const tScale = input.reducedMotion ? 0.34 : 1.0;
    const awakenSec = (cfg.awakeningDurationMs / 1000) * tScale;
    const wave1Sec = (cfg.firstWaveArriveMs / 1000) * tScale;
    const wobbleSec = (cfg.wobbleDurationMs / 1000) * tScale;
    const alignSec = (cfg.alignmentDurationMs / 1000) * tScale;
    const revSec = (cfg.reverseConvergeMs / 1000) * tScale;
    const outSec = (cfg.outwardDestructionMs / 1000) * tScale;
    const recSec = (cfg.peripheralRecoveryMs / 1000) * tScale;
    const staggerSec = (cfg.groupStaggerMs / 1000) * tScale;
    const maxStaggerSec = (cfg.maxGroupStaggerMs / 1000) * tScale;

    // Assign C-scheme group staggers independently per axis (same group = 0ms; distinct groups = 60ms)
    const buildGroupDelayMap = (lines: readonly number[]): Map<number, number> => {
      const groupsPresent = Array.from(new Set(lines.map((l) => PERIPHERAL_LINE_TO_GROUP[l])));
      groupsPresent.sort(
        (a, b) => GROUP_STAGGER_PRIORITY.indexOf(a) - GROUP_STAGGER_PRIORITY.indexOf(b)
      );
      const map = new Map<number, number>();
      groupsPresent.forEach((g, rank) => {
        map.set(g, Math.min(maxStaggerSec, rank * staggerSec));
      });
      return map;
    };

    const rowGroupDelays = buildGroupDelayMap(validRows);
    const colGroupDelays = buildGroupDelayMap(validCols);

    const totalLines = validRows.length + validCols.length;
    const baseLineScore = totalLines > 0 ? Math.floor(input.scoreGained / totalLines) : 0;
    let scoreRemainder = input.scoreGained - baseLineScore * totalLines;

    const channels: LineChannelRuntime[] = [];
    const pushChannel = (axis: 'row' | 'col', lineIndex: number, delaySec: number) => {
      const g = PERIPHERAL_LINE_TO_GROUP[lineIndex];
      const pair = this.pairsByKey.get(`${axis === 'row' ? 'horizontal' : 'vertical'}:${g}`);
      if (!pair) return;

      const tAwakenStart = delaySec;
      const tAwakenEnd = tAwakenStart + awakenSec;
      const tWave1Arrive = tAwakenEnd + wave1Sec;
      const tWobbleEnd = tWave1Arrive + wobbleSec;
      const tAlignEnd = tWobbleEnd + alignSec;
      const tReverseEnd = tAlignEnd + revSec;
      const tOutwardEnd = tReverseEnd + outSec;

      const lineCoordWorld = -BOARD_HALF_SPAN + (lineIndex + 0.5) * BOARD_CELL_SIZE;
      const epNeg =
        axis === 'row'
          ? logicalToWorldCellCenter(lineIndex, 0, new THREE.Vector3())
          : logicalToWorldCellCenter(0, lineIndex, new THREE.Vector3());
      const epPos =
        axis === 'row'
          ? logicalToWorldCellCenter(lineIndex, BOARD_GRID_SIZE - 1, new THREE.Vector3())
          : logicalToWorldCellCenter(BOARD_GRID_SIZE - 1, lineIndex, new THREE.Vector3());

      const award = baseLineScore + (scoreRemainder > 0 ? 1 : 0);
      if (scoreRemainder > 0) scoreRemainder -= 1;

      channels.push({
        id: `${axis === 'row' ? 'R' : 'C'}${lineIndex}`,
        axis,
        lineIndex,
        groupIndex: g,
        pair,
        groupDelaySec: delaySec,
        tAwakenStart,
        tAwakenEnd,
        tWave1Arrive,
        tWobbleEnd,
        tAlignEnd,
        tReverseEnd,
        tOutwardEnd,
        lineCoordWorld,
        endpointNegPos: epNeg,
        endpointPosPos: epPos,
        scoreAward: award,
        scoreAwarded: false,
      });
    };

    for (const r of validRows) pushChannel('row', r, rowGroupDelays.get(PERIPHERAL_LINE_TO_GROUP[r]) ?? 0);
    for (const c of validCols) pushChannel('col', c, colGroupDelays.get(PERIPHERAL_LINE_TO_GROUP[c]) ?? 0);
    this.channels = channels;

    // Schedule Primary & Layered Auxiliary Coupling (Max Influence; Primary overrides Auxiliary!)
    const primarySet = new Set<string>();
    const l1Set = new Set<string>();
    const l2Set = new Set<string>();

    for (const ch of channels) {
      for (const slotIdx of [ch.pair.slotIndexA, ch.pair.slotIndexB]) {
        const track = this.tracks[slotIdx];
        primarySet.add(track.pieceId);
        if (!track.isPrimary) {
          track.isPrimary = true;
          track.primaryStartWobbleSec = ch.tWave1Arrive;
          track.primaryAlignStartSec = ch.tWobbleEnd;
          track.primaryAlignEndSec = ch.tAlignEnd;
          track.primaryHoldEndSec = ch.tReverseEnd + outSec * 0.35;
          track.primaryRecoveryEndSec = track.primaryHoldEndSec + recSec;
        } else {
          // Shared primary piece across same-group lines: merge earliest start & latest recovery cleanly!
          track.primaryStartWobbleSec = Math.min(track.primaryStartWobbleSec, ch.tWave1Arrive);
          track.primaryAlignStartSec = Math.min(track.primaryAlignStartSec, ch.tWobbleEnd);
          track.primaryAlignEndSec = Math.max(track.primaryAlignEndSec, ch.tAlignEnd);
          track.primaryHoldEndSec = Math.max(track.primaryHoldEndSec, ch.tReverseEnd + outSec * 0.35);
          track.primaryRecoveryEndSec = track.primaryHoldEndSec + recSec;
        }
      }
    }

    // Layered same-edge auxiliary coupling: Layer 1 = 70%, Layer 2 = 35%, further = 0%, Max Influence!
    for (const ch of channels) {
      for (const slotIdx of [ch.pair.slotIndexA, ch.pair.slotIndexB]) {
        const pTrack = this.tracks[slotIdx];
        const layers: readonly [number, number][] = [
          [1, cfg.auxLayer1Strength],
          [2, cfg.auxLayer2Strength],
        ];
        for (const [dist, strength] of layers) {
          if (strength <= 0.001) continue;
          for (const dir of [-dist, dist]) {
            const nb = this.edgeTrackByZoneOrder.get(`${pTrack.zone}:${pTrack.orderInZone + dir}`);
            if (!nb || nb.isPrimary) continue; // Primary role takes absolute precedence!
            if (dist === 1) l1Set.add(nb.pieceId);
            else if (!l1Set.has(nb.pieceId)) l2Set.add(nb.pieceId);

            // Max Influence (never unbounded additive accumulation!)
            nb.auxStrength = Math.max(nb.auxStrength, strength);
            const auxStart = ch.tWave1Arrive + dist * 0.035;
            const auxEnd = ch.tReverseEnd + outSec * 0.65;
            nb.auxStartSec = nb.auxStartSec > 0 ? Math.min(nb.auxStartSec, auxStart) : auxStart;
            nb.auxEndSec = Math.max(nb.auxEndSec, auxEnd);
          }
        }
      }
    }

    this.primaryPieceIds = Array.from(primarySet);
    this.layer1AuxPieceIds = Array.from(l1Set);
    this.layer2AuxPieceIds = Array.from(l2Set);

    // Build UNIQUE deduplicated cell clear task set (B-scheme intersection deduplication!)
    const cellMap = new Map<number, { row: number; col: number; channels: LineChannelRuntime[] }>();
    for (const ch of channels) {
      for (let i = 0; i < BOARD_GRID_SIZE; i++) {
        const r = ch.axis === 'row' ? ch.lineIndex : i;
        const c = ch.axis === 'col' ? ch.lineIndex : i;
        const key = r * BOARD_GRID_SIZE + c;
        let entry = cellMap.get(key);
        if (!entry) {
          entry = { row: r, col: c, channels: [] };
          cellMap.set(key, entry);
        }
        entry.channels.push(ch);
      }
    }

    let maxSafeReleaseSec = 0;
    let maxTotalEndSec = 0;
    const tasks: UniqueCellClearTask[] = [];
    for (const [key, entry] of cellMap.entries()) {
      const mat: DestructionMaterialId = input.preClearMaterials[key] ?? 'unknown';
      const triggerPairs = entry.channels
        .map((ch) => {
          const coord = ch.axis === 'row' ? entry.col : entry.row;
          // Center dual cells (4, 5) have dist 0; (3,6) -> 1; (2,7) -> 2; (1,8) -> 3; (0,9) -> 4
          const distFromCenter = coord <= 4 ? 4 - coord : coord - 5;
          const trigSec = ch.tReverseEnd + (distFromCenter / 4) * outSec;
          const dirX = ch.axis === 'row' ? (coord <= 4 ? -1 : 1) : 0;
          const dirZ = ch.axis === 'col' ? (coord <= 4 ? -1 : 1) : 0;
          return { ch, trigSec, dirX, dirZ };
        })
        .sort((a, b) => a.trigSec - b.trigSec);

      const first = triggerPairs[0];
      const second = triggerPairs.length > 1 ? triggerPairs[1] : null;
      const detachDelaySec = this.destruction.getDetachDelayMs(mat, input.reducedMotion) / 1000;
      const detachSec = first.trigSec + detachDelaySec;
      if (detachSec > maxSafeReleaseSec) maxSafeReleaseSec = detachSec;

      const matDurMs =
        mat === 'aluminum'
          ? this.destruction.getConfig().aluminum.durationMs
          : mat === 'graphite'
            ? this.destruction.getConfig().graphite.durationMs
            : mat === 'obsidian'
              ? this.destruction.getConfig().obsidian.durationMs
              : mat === 'carbon_fiber'
                ? this.destruction.getConfig().carbon_fiber.durationMs
                : 560;
      const endSec = first.trigSec + (input.reducedMotion ? matDurMs * 0.42 : matDurMs) / 1000;
      if (endSec > maxTotalEndSec) maxTotalEndSec = endSec;

      tasks.push({
        key,
        row: entry.row,
        col: entry.col,
        material: mat,
        isIntersection: triggerPairs.length > 1,
        channels: entry.channels,
        firstTriggerSec: first.trigSec,
        secondTriggerSec: second ? second.trigSec : null,
        waveDirX: first.dirX,
        waveDirZ: first.dirZ,
        destructionTriggered: false,
        detached: false,
        superpositionTriggered: false,
        superpositionPulseStartSec: null,
      });
    }

    for (const t of this.tracks) {
      if (t.isPrimary && t.primaryRecoveryEndSec > maxTotalEndSec) {
        maxTotalEndSec = t.primaryRecoveryEndSec;
      }
      if (t.auxStrength > 0 && t.auxEndSec > maxTotalEndSec) {
        maxTotalEndSec = t.auxEndSec;
      }
    }

    this.uniqueCells = tasks;
    this.estimatedSafeReleaseSec = maxSafeReleaseSec;
    this.estimatedTotalSec = maxTotalEndSec;
    this.group.visible = true;
    this.step(0);
    return true;
  }

  private resetPeripheralSchedules(): void {
    for (const t of this.tracks) {
      t.isPrimary = false;
      t.primaryStartWobbleSec = 0;
      t.primaryAlignStartSec = 0;
      t.primaryAlignEndSec = 0;
      t.primaryHoldEndSec = 0;
      t.primaryRecoveryEndSec = 0;
      t.auxStrength = 0;
      t.auxStartSec = 0;
      t.auxEndSec = 0;
      t.liveYawRad = t.restYawRad;
      t.liveInwardOffset = 0;
      t.straightenedViolation = false;
    }
  }

  private hideAllVisualPools(): void {
    for (let i = 0; i < 100; i++) {
      this.cellGlowMesh.setMatrixAt(i, this.zeroMat4);
    }
    this.cellGlowMesh.instanceMatrix.needsUpdate = true;
    this.cellGlowMesh.visible = false;

    for (const s of this.rippleSlots) {
      s.mesh.visible = false;
    }
    for (const s of this.beamSlots) {
      s.mesh.visible = false;
    }
  }

  public step(dt: number): void {
    if (!this.active) return;

    this.elapsedSec += dt;
    const elapsed = this.elapsedSec;
    const cfg = this.config;
    const tScale = this.reducedMotion ? 0.34 : 1.0;

    // 1. Trigger deduplicated cell destruction as outward destruction wavefront reaches each cell
    const concurrentGraphite = this.uniqueCells.filter((c) => c.material === 'graphite').length;
    for (const task of this.uniqueCells) {
      if (!task.destructionTriggered && elapsed >= task.firstTriggerSec) {
        task.destructionTriggered = true;
        this.destructionTriggeredCellCount += 1;

        this.destruction.spawnCell(task.row, task.col, task.material, {
          waveDirX: task.waveDirX,
          waveDirZ: task.waveDirZ,
          totalConcurrentGraphiteCells: Math.max(1, concurrentGraphite),
          reducedMotion: this.reducedMotion,
          onDetach: () => {
            if (task.detached) return;
            task.detached = true;
            this.detachedCellCount += 1;
            this.onCellVisualDetach?.(task.row, task.col);
          },
        });
      }

      // B-scheme intersection superposition: second wave triggers capped 100% highlight ONLY (NEVER duplicate destruction!)
      if (
        task.isIntersection &&
        task.secondTriggerSec !== null &&
        !task.superpositionTriggered &&
        elapsed >= task.secondTriggerSec
      ) {
        task.superpositionTriggered = true;
        task.superpositionPulseStartSec = elapsed;
        this.duplicateAttemptsBlocked += 1;
      }
    }

    // Progressive Credit score pulses synced to each line's outward destruction completion (authoritative sum!)
    for (const ch of this.channels) {
      if (!ch.scoreAwarded && elapsed >= ch.tReverseEnd + 0.04) {
        ch.scoreAwarded = true;
        if (ch.scoreAward > 0) {
          this.runningDisplayScore = Math.min(
            this.authoritativeFinalScore,
            this.runningDisplayScore + ch.scoreAward
          );
          this.onLineScorePulse?.(this.runningDisplayScore, ch.scoreAward, ch.id);
        }
      }
    }

    // 2. Update 100-cell optical awakening & intersection superposition glow instances
    let anyCellGlow = false;
    this.tmpQuat.identity();
    for (let i = 0; i < 100; i++) {
      this.cellGlowMesh.setMatrixAt(i, this.zeroMat4);
    }

    for (const task of this.uniqueCells) {
      let maxEnergy = 0;

      for (const ch of task.channels) {
        const coord = ch.axis === 'row' ? task.col : task.row;
        const distNorm = (coord <= 4 ? 4 - coord : coord - 5) / 4; // 0 at center (4,5) -> 1 at endpoints (0,9)

        // Awakening wave (0 -> 120ms, center-out symmetrically from 4,5)
        const awakenDur = Math.max(0.02, ch.tAwakenEnd - ch.tAwakenStart);
        const cellLitSec = ch.tAwakenStart + distNorm * awakenDur;
        if (elapsed >= cellLitSec && elapsed < ch.tAlignEnd + 0.12) {
          const since = elapsed - cellLitSec;
          const rise = smoothstep(0, 0.055, since);
          const sustainHold =
            elapsed < ch.tAwakenEnd + 0.2
              ? 0.72
              : 0.34 * (1 - smoothstep(ch.tWobbleEnd, ch.tAlignEnd + 0.12, elapsed));
          maxEnergy = Math.max(maxEnergy, rise * sustainHold);
        }

        // Reverse convergence wave passing over cell (edges -> center)
        if (elapsed >= ch.tAlignEnd && elapsed < ch.tReverseEnd + 0.08) {
          const revU = THREE.MathUtils.clamp(
            (elapsed - ch.tAlignEnd) / Math.max(0.02, ch.tReverseEnd - ch.tAlignEnd),
            0,
            1
          );
          const frontDist = 1 - revU; // 1 (edge) -> 0 (center)
          const d = Math.abs(distNorm - frontDist);
          const revGlow = Math.exp(-d * d * 24) * cfg.reverseIntensity * 0.95;
          maxEnergy = Math.max(maxEnergy, revGlow);
        }

        // Outward destruction crest passing over cell (center -> edges)
        if (elapsed >= ch.tReverseEnd && elapsed < ch.tOutwardEnd + 0.12) {
          const outU = THREE.MathUtils.clamp(
            (elapsed - ch.tReverseEnd) / Math.max(0.02, ch.tOutwardEnd - ch.tReverseEnd),
            0,
            1
          );
          const d = Math.abs(distNorm - outU);
          const crest = Math.exp(-d * d * 28) * 0.96;
          maxEnergy = Math.max(maxEnergy, crest);
        }
      }

      // B-scheme Energy Superposition at Row+Col intersections (strictly capped <= 1.00 = 100%!)
      if (task.isIntersection && task.superpositionPulseStartSec !== null) {
        const sAge = elapsed - task.superpositionPulseStartSec;
        if (sAge >= 0 && sAge < 0.24) {
          const sup = Math.sin((sAge / 0.24) * Math.PI) * 1.0;
          maxEnergy = Math.min(1.0, Math.max(maxEnergy, sup));
        }
      }

      // Suppress intact glow once cell has physically detached (except intersection superposition flash)
      if (task.detached && task.superpositionPulseStartSec === null) {
        maxEnergy *= 0.22;
      }

      if (maxEnergy > 0.015) {
        anyCellGlow = true;
        logicalToWorldCellCenter(task.row, task.col, this.tmpPos);
        // Sit cleanly above tall obsidian top face (1.062 u) while intact, drop to board plane once detached
        this.tmpPos.y = task.detached ? 0.055 : 1.09;
        const sc = 0.96 + maxEnergy * 0.06;
        this.tmpScale.set(sc, 1, sc);
        this.tmpMat4.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.cellGlowMesh.setMatrixAt(task.key, this.tmpMat4);
        this.tmpColor.setRGB(0.92, 0.95, 1.0).multiplyScalar(Math.min(1.0, maxEnergy));
        this.cellGlowMesh.setColorAt(task.key, this.tmpColor);
      }
    }
    this.cellGlowMesh.visible = anyCellGlow;
    if (anyCellGlow) {
      this.cellGlowMesh.instanceMatrix.needsUpdate = true;
      if (this.cellGlowMesh.instanceColor) this.cellGlowMesh.instanceColor.needsUpdate = true;
    }

    // 3. Update Directional Endpoint Semicircular Waves (3 waves per end, strictly outward!)
    let rippleIdx = 0;
    const waveTravelSec = (cfg.firstWaveArriveMs / 1000) * tScale;
    const waveIntervalSec = (cfg.rippleIntervalMs / 1000) * tScale;
    const waveCount = Math.min(5, cfg.rippleCount);

    for (const ch of this.channels) {
      // Check if any wave on this channel is active
      const lastWaveEnd = ch.tAwakenEnd + (waveCount - 1) * waveIntervalSec + waveTravelSec * 1.15;
      if (elapsed < ch.tAwakenEnd || elapsed > lastWaveEnd) continue;

      const tArr: number[] = [-1, -1, -1, -1, -1];
      let anyWave = false;
      for (let w = 0; w < waveCount; w++) {
        const wStart = ch.tAwakenEnd + w * waveIntervalSec;
        const u = (elapsed - wStart) / Math.max(0.02, waveTravelSec * 1.08);
        if (u >= 0 && u <= 1) {
          tArr[w] = u;
          anyWave = true;
        }
      }
      if (!anyWave) continue;

      // Two opposing endpoints per cleared line, aimed strictly outward toward mapped peripheral pieces!
      const endpoints: readonly { pos: THREE.Vector3; yaw: number }[] =
        ch.axis === 'row'
          ? [
              { pos: ch.endpointNegPos, yaw: Math.PI }, // Left endpoint (col 0) -> points -X
              { pos: ch.endpointPosPos, yaw: 0 }, // Right endpoint (col 9) -> points +X
            ]
          : [
              { pos: ch.endpointNegPos, yaw: Math.PI * 0.5 }, // Top endpoint (row 0) -> points -Z
              { pos: ch.endpointPosPos, yaw: -Math.PI * 0.5 }, // Bottom endpoint (row 9) -> points +Z
            ];

      for (const ep of endpoints) {
        if (rippleIdx >= MAX_SEMICIRCLE_EMITTERS) break;
        const slot = this.rippleSlots[rippleIdx++];
        slot.mesh.visible = true;
        slot.mesh.position.set(ep.pos.x, 0.06, ep.pos.z);
        slot.mesh.rotation.set(0, ep.yaw, 0);
        slot.mesh.material.uniforms.uTimes.value.set(tArr[0], tArr[1], tArr[2], tArr[3]);
        slot.mesh.material.uniforms.uWave5.value = tArr[4];
        slot.mesh.material.uniforms.uIntensity.value = cfg.rippleIntensity;
      }
    }
    for (let i = rippleIdx; i < MAX_SEMICIRCLE_EMITTERS; i++) {
      this.rippleSlots[i].mesh.visible = false;
    }

    // 4. Update Reverse Convergence & Center-Out Destruction Wavefront Beams (D-scheme)
    let beamIdx = 0;
    for (const ch of this.channels) {
      if (beamIdx >= MAX_LINE_BEAMS) break;
      const inReverse = elapsed >= ch.tAlignEnd && elapsed < ch.tReverseEnd;
      const inOutward = elapsed >= ch.tReverseEnd && elapsed <= ch.tOutwardEnd + 0.08;
      if (!inReverse && !inOutward) continue;

      const slot = this.beamSlots[beamIdx++];
      slot.mesh.visible = true;
      if (ch.axis === 'row') {
        slot.mesh.position.set(0, 1.11, ch.lineCoordWorld);
        slot.mesh.rotation.set(0, 0, 0);
      } else {
        slot.mesh.position.set(ch.lineCoordWorld, 1.12, 0);
        slot.mesh.rotation.set(0, -Math.PI * 0.5, 0);
      }

      const mat = slot.mesh.material;
      mat.uniforms.uIntensity.value = cfg.reverseIntensity;
      mat.uniforms.uWavefrontNorm.value = cfg.reverseWavefrontCells / BOARD_GRID_SIZE;
      if (inReverse) {
        const u = THREE.MathUtils.clamp(
          (elapsed - ch.tAlignEnd) / Math.max(0.02, ch.tReverseEnd - ch.tAlignEnd),
          0,
          1
        );
        mat.uniforms.uMode.value = 1;
        mat.uniforms.uProgress.value = u;
        mat.uniforms.uCenterFlash.value = smoothstep(0.84, 1.0, u) * 0.85;
      } else {
        const u = THREE.MathUtils.clamp(
          (elapsed - ch.tReverseEnd) / Math.max(0.02, ch.tOutwardEnd - ch.tReverseEnd),
          0,
          1
        );
        mat.uniforms.uMode.value = 2;
        mat.uniforms.uProgress.value = u;
        mat.uniforms.uCenterFlash.value = (1 - smoothstep(0, 0.28, u)) * 0.92;
      }
    }
    for (let i = beamIdx; i < MAX_LINE_BEAMS; i++) {
      this.beamSlots[i].mesh.visible = false;
    }

    // 5. Compute subtle synchronized 4-corner Spatial Stabilizer pulse envelope
    let maxStab = 0;
    for (const ch of this.channels) {
      if (elapsed >= ch.tWave1Arrive && elapsed <= ch.tOutwardEnd + 0.2) {
        const u = THREE.MathUtils.clamp(
          (elapsed - ch.tWave1Arrive) / Math.max(0.1, ch.tOutwardEnd + 0.2 - ch.tWave1Arrive),
          0,
          1
        );
        maxStab = Math.max(maxStab, Math.sin(u * Math.PI) * 0.55);
      }
    }
    this.cornerStabilizerPulse = maxStab;

    // 6. Check Early Release safe board unlock (strictly AFTER ALL unique cells physically detached!)
    if (!this.boardReleased && this.detachedCellCount >= this.uniqueCells.length) {
      this.boardReleased = true;
      this.onBoardSafeRelease?.();
    }

    // 7. Check full visual completion (all peripheral pieces restored + all material trails finished)
    const allPeripheralsSettled = this.tracks.every(
      (t) =>
        (!t.isPrimary || elapsed >= t.primaryRecoveryEndSec) &&
        (t.auxStrength <= 0 || elapsed >= t.auxEndSec)
    );
    if (
      this.boardReleased &&
      allPeripheralsSettled &&
      !this.destruction.isActive() &&
      elapsed >= this.estimatedSafeReleaseSec
    ) {
      this.active = false;
      this.cornerStabilizerPulse = 0;
      this.hideAllVisualPools();
      this.group.visible = false;
      for (const t of this.tracks) {
        t.liveYawRad = t.restYawRad;
        t.liveInwardOffset = 0;
      }
      if (!this.completeFired) {
        this.completeFired = true;
        this.onComplete?.();
      }
    }
  }

  /**
   * Evaluates live peripheral edge piece position, quaternion, and neutral highlight boost
   * during active Resonance Clearance (zero GC!).
   * - Primary pieces: 8° damped reception wobble (140ms) -> 260ms A Magnetic Alignment (to regularResonanceOrientation + 0.65 cells inward) -> smooth exact restoration to original restOrientation!
   * - Auxiliary pieces (L1 70% / L2 35%, Max Influence): damped micro-wobble + subtle pulse strictly around restOrientation (NEVER straightens!).
   */
  public evaluatePeripheralPiece(
    slotIndex: number,
    basePos: THREE.Vector3,
    baseRestQuat: THREE.Quaternion,
    outPos: THREE.Vector3,
    outQuat: THREE.Quaternion
  ): { readonly handled: boolean; readonly envBoost: number } {
    outPos.copy(basePos);
    outQuat.copy(baseRestQuat);
    if (!this.active) return { handled: false, envBoost: 0 };

    const t = this.tracks[slotIndex];
    if (!t || t.role !== 'edge') return { handled: false, envBoost: 0 };

    const cfg = this.config;
    const elapsed = this.elapsedSec;
    const motionScale = this.reducedMotion ? 0.25 : 1.0;

    if (t.isPrimary) {
      if (elapsed < t.primaryStartWobbleSec || elapsed > t.primaryRecoveryEndSec) {
        t.liveYawRad = t.restYawRad;
        t.liveInwardOffset = 0;
        return { handled: false, envBoost: 0 };
      }

      let liveYaw = t.restYawRad;
      let inwardCells = 0;
      let envBoost = 0;

      if (elapsed < t.primaryAlignStartSec) {
        // Phase A: 8° damped reception wobble (140ms, damping 0.55)
        const u = THREE.MathUtils.clamp(
          (elapsed - t.primaryStartWobbleSec) /
            Math.max(0.01, t.primaryAlignStartSec - t.primaryStartWobbleSec),
          0,
          1
        );
        const decay = Math.exp(-cfg.wobbleDamping * 4.2 * u);
        const wobbleRad =
          THREE.MathUtils.degToRad(cfg.wobbleAngleDeg) *
          motionScale *
          decay *
          Math.sin(u * Math.PI * 3.0) *
          t.wobbleSign;
        liveYaw = t.restYawRad + wobbleRad;
        inwardCells = -0.08 * motionScale * Math.sin(u * Math.PI) * decay; // brief reception recoil
        envBoost = Math.sin(u * Math.PI) * 0.62;
      } else if (elapsed < t.primaryAlignEndSec) {
        // Phase B: A Magnetic Alignment (260ms, rotate restYaw -> 0 regularResonanceOrientation + inward 0.65 cells)
        const u = THREE.MathUtils.clamp(
          (elapsed - t.primaryAlignStartSec) /
            Math.max(0.01, t.primaryAlignEndSec - t.primaryAlignStartSec),
          0,
          1
        );
        const ease = 1 - Math.pow(1 - u, 2.65);
        liveYaw = THREE.MathUtils.lerp(t.restYawRad, 0, ease);
        inwardCells = cfg.alignmentInwardCells * motionScale * ease;
        envBoost = 0.35 + Math.sin(u * Math.PI) * 0.58;
      } else if (elapsed < t.primaryHoldEndSec) {
        // Phase C: Aligned directional focus & reverse energy release impulse
        const u = THREE.MathUtils.clamp(
          (elapsed - t.primaryAlignEndSec) /
            Math.max(0.01, t.primaryHoldEndSec - t.primaryAlignEndSec),
          0,
          1
        );
        const releasePulse = Math.exp(-u * 6.5) * Math.sin(u * Math.PI * 2.0);
        liveYaw = 0;
        inwardCells = cfg.alignmentInwardCells * motionScale * (1 + releasePulse * 0.1);
        envBoost = 0.55 + Math.max(0, 1 - u * 1.4) * 0.42;
      } else {
        // Phase D: Smooth restoration back to EXACT original restOrientation & original rest position
        const u = THREE.MathUtils.clamp(
          (elapsed - t.primaryHoldEndSec) /
            Math.max(0.01, t.primaryRecoveryEndSec - t.primaryHoldEndSec),
          0,
          1
        );
        const s = u * u * (3 - 2 * u);
        liveYaw = THREE.MathUtils.lerp(0, t.restYawRad, s);
        inwardCells = cfg.alignmentInwardCells * motionScale * (1 - s);
        envBoost = (1 - s) * 0.42;
      }

      t.liveYawRad = liveYaw;
      t.liveInwardOffset = inwardCells * BOARD_CELL_SIZE;
      outPos.copy(basePos).addScaledVector(t.inwardDir, t.liveInwardOffset);
      if (Math.abs(liveYaw) > 1e-7) {
        this.tmpQuat.setFromAxisAngle(this.upAxis, liveYaw);
        outQuat.copy(t.regularQuat).premultiply(this.tmpQuat).normalize();
      } else {
        outQuat.copy(t.regularQuat);
      }
      return { handled: true, envBoost: Math.min(1, envBoost) };
    }

    if (t.auxStrength > 0 && elapsed >= t.auxStartSec && elapsed <= t.auxEndSec) {
      // Auxiliary coupling: subtle damped micro-wobble + highlight strictly around restYawRad (NEVER straightens!)
      const u = THREE.MathUtils.clamp(
        (elapsed - t.auxStartSec) / Math.max(0.01, t.auxEndSec - t.auxStartSec),
        0,
        1
      );
      const env = Math.sin(u * Math.PI);
      const damp = Math.exp(-2.6 * u);
      const vibeRad =
        THREE.MathUtils.degToRad(cfg.auxWobbleDeg) *
        t.auxStrength *
        motionScale *
        damp *
        Math.sin(u * Math.PI * 5.0) *
        t.wobbleSign;
      const liveYaw = t.restYawRad + vibeRad;
      const inward = cfg.auxInwardCells * BOARD_CELL_SIZE * t.auxStrength * motionScale * env;

      t.liveYawRad = liveYaw;
      t.liveInwardOffset = inward;
      outPos.copy(basePos).addScaledVector(t.inwardDir, inward);
      this.tmpQuat.setFromAxisAngle(this.upAxis, liveYaw);
      outQuat.copy(t.regularQuat).premultiply(this.tmpQuat).normalize();

      return { handled: true, envBoost: Math.min(0.65, env * t.auxStrength * 0.56) };
    }

    return { handled: false, envBoost: 0 };
  }

  public getCornerStabilizerPulse(): number {
    return this.active ? this.cornerStabilizerPulse : 0;
  }

  public isActive(): boolean {
    return this.active;
  }

  public isBoardLocked(): boolean {
    return this.active && !this.boardReleased;
  }

  public cancelAndReset(): void {
    this.active = false;
    this.elapsedSec = 0;
    this.boardReleased = true;
    this.completeFired = true;
    this.channels = [];
    this.uniqueCells = [];
    this.clearedRows = [];
    this.clearedCols = [];
    this.primaryPieceIds = [];
    this.layer1AuxPieceIds = [];
    this.layer2AuxPieceIds = [];
    this.cornerStabilizerPulse = 0;
    this.onCellVisualDetach = undefined;
    this.onLineScorePulse = undefined;
    this.onBoardSafeRelease = undefined;
    this.onComplete = undefined;
    this.resetPeripheralSchedules();
    this.hideAllVisualPools();
    this.group.visible = false;
  }

  public getDiagnostics(): ClearanceDiagnostics {
    let phase: ClearanceDiagnostics['phase'] = 'IDLE';
    if (this.active && this.channels.length > 0) {
      const first = this.channels[0];
      const last = this.channels[this.channels.length - 1];
      if (this.elapsedSec < first.tAwakenEnd) phase = 'AWAKENING';
      else if (this.elapsedSec < first.tWave1Arrive) phase = 'RIPPLES';
      else if (this.elapsedSec < first.tAlignEnd) phase = 'WOBBLE_ALIGN';
      else if (this.elapsedSec < first.tReverseEnd) phase = 'REVERSE_CONVERGE';
      else if (this.elapsedSec < last.tOutwardEnd + 0.12) phase = 'DESTRUCTION_WAVE';
      else phase = 'RECOVERING';
    }

    let maxRestErrDeg = 0;
    let auxStraightCount = 0;
    if (!this.active) {
      for (const t of this.tracks) {
        const err = Math.abs(THREE.MathUtils.radToDeg(t.liveYawRad - t.restYawRad));
        if (err > maxRestErrDeg) maxRestErrDeg = err;
      }
    }
    for (const t of this.tracks) {
      if (t.straightenedViolation) auxStraightCount += 1;
    }

    return {
      active: this.active,
      phase,
      elapsedMs: Math.round(this.elapsedSec * 1000 * 10) / 10,
      estimatedSafeReleaseMs: Math.round(this.estimatedSafeReleaseSec * 1000 * 10) / 10,
      estimatedTotalMs: Math.round(this.estimatedTotalSec * 1000 * 10) / 10,
      boardReleased: this.boardReleased,
      clearedRows: [...this.clearedRows],
      clearedCols: [...this.clearedCols],
      uniqueTargetCellCount: this.uniqueCells.length,
      intersectionCellCount: this.uniqueCells.filter((c) => c.isIntersection).length,
      detachedCellCount: this.detachedCellCount,
      destructionTriggeredCellCount: this.destructionTriggeredCellCount,
      duplicateDestructionAttemptsBlocked: this.duplicateAttemptsBlocked,
      activeChannelCount: this.channels.length,
      primaryPieceIds: [...this.primaryPieceIds],
      layer1AuxPieceIds: [...this.layer1AuxPieceIds],
      layer2AuxPieceIds: [...this.layer2AuxPieceIds],
      cornerStabilizerPulse: Math.round(this.cornerStabilizerPulse * 1000) / 1000,
      maxPeripheralRestRecoveryErrorDeg: Math.round(maxRestErrDeg * 10000) / 10000,
      auxiliaryStraightenedCount: auxStraightCount,
      runCount: this.runCount,
      sourceMode: this.currentSourceMode,
      isSimulated: this.currentIsSimulated,
    };
  }

  public dispose(): void {
    this.cancelAndReset();
    this.group.removeFromParent();
    this.cellGlowGeo.dispose();
    this.cellGlowMat.dispose();
    this.cellGlowMesh.dispose();
    this.rippleGeo.dispose();
    for (const s of this.rippleSlots) s.mesh.material.dispose();
    this.beamGeo.dispose();
    for (const s of this.beamSlots) s.mesh.material.dispose();
  }
}
