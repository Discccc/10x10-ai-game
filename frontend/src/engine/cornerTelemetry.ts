import * as THREE from 'three';
import type { BackendDecision, BackendRunState } from './gameApiClient';
import type { FormalGameMode } from './wallBlueprint';
import type { Phase2PerimeterSlot } from './modeSelection';
import type { PeripheralOrientationRecord } from './boardConstruction';
import { smoothstep } from './rippleDeconstruction';

/**
 * Phase 2.2 (Task B) — Embedded Corner Telemetry (Optical Telemetry V1.1 + Magnetic Gyroscope V1.0)
 * & Global HUD Data Architecture Configuration.
 *
 * Strictly separates:
 * - PROTOTYPE_VISUAL_TARGETS: Project lead's prototype slider/scale references (NOT raw Three.js world units).
 * - TENTATIVE_WORLD_MAPPING: Calibrated Three.js world-unit mapping documented in P2.2 acceptance report.
 * - CONFIRMED_CONSTRAINTS:
 *   - Original 4 real blueprint corner pieces reused (`TL P02`, `TR P10`, `BL P24`, `BR P21`) at exact `1.00×`
 *     geometry scale (NEVER unconditionally scaling the 3D corner Piece mesh by 1.08×!).
 *   - 6° schematic visual cant applied STRICTLY as a reversible hover-poise layer on top of P2.1 Rev.1
 *     `restOrientation` — NEVER overwrites or mutates `PeripheralOrientationRecord.restOrientation`!
 *   - Corner terminals do NOT participate in main line-elimination resonance.
 *   - Formal `BOARD_STANDBY` displays authentic standby telemetry ONLY (zero fake steps, scores, occupancy,
 *     AI latency, or API requests). Simulated test events are strictly DEBUG-only and labeled `SIM`.
 */
export const CORNER_TELEMETRY_CONFIG = Object.freeze({
  prototypeVisualReference: Object.freeze({
    hoverHeightSlider: 60,
    fieldRadiusSlider: 63,
    fieldBrightnessPct: 53,
    beamVisibilityPct: 50,
    schematicPoseDeg: 6,
    terminalRelativeScalePct: 108,
  }),
  worldMapping: Object.freeze({
    /** Optical light field base radius (108% of P2.1 2.11 u base circle; keeps real Piece scale strictly 1.00×) */
    fieldRadius: 2.28,
    /** Hover elevation above reaction plane y = 0 for top optical corners (TL P02 / TR P10) */
    opticalHoverY: 2.38,
    /** Slightly higher levitation for foreground BL P24 so its floor optical typography stays 100% unobstructed in 70° view */
    opticalFrontHoverY: 2.95,
    /** Hover elevation for BR P21 magnetic gyroscope core in idle standby */
    gyroBaseHoverY: 3.05,
    /** Additional vertical lift during active AI computation / Human piece pickup */
    gyroActiveLiftY: 0.42,
    /** Gentle zero-G micro-float amplitude (0 under reduced motion) */
    hoverFloatAmp: 0.052,
    /** Calibrated monochrome optical field base alpha (53% visual target) */
    fieldBaseAlpha: 0.53 * 0.52,
    /** Calibrated downward optical cone beam alpha (50% visual target) */
    beamBaseAlpha: 0.5 * 0.36,
    /** Reversible visual cant offset (6° schematic target layered reversibly on top of restOrientation) */
    reversibleVisualCantDeg: 6.0,
    /** TR STEP outer confirmation pulse expansion multiplier (1.18× base radius = 2.69 u) */
    stepPulseOuterMultiplier: 1.18,
    /** BR Magnetic Gyroscope two counter-rotating ring orbit radii (tightly clear of nearest edge P26 at 1.953 u!) */
    gyroInnerOrbitRadius: 1.48,
    gyroOuterOrbitRadius: 1.78,
    gyroInnerTiltDeg: 24.0,
    gyroOuterTiltDeg: -32.0,
    /** Floor typography foreshortening compensation along world Z for 70° oblique viewing angle */
    labelPerspectiveStretchZ: 1.14,
  }),
  timing: Object.freeze({
    standbyRevealDurationMs: 420,
    stateBreathingPeriodMs: Object.freeze({
      STANDBY: 2200,
      READY: 2200,
      INITIALIZING: 1200,
      PLAYING: 1800,
      PAUSED: 0, // Near-static hold
      CLEARING: 900,
      GAME_OVER: 3000,
      FAILED: 0,
    }),
    stateSwitchDurationMs: 320,
    stepPulseDurationMs: 450,
    stepDigitTransitionMs: 140,
    stepDoubleRingGapMs: 70,
    occupancyGrowthMs: 260,
    occupancyClearDelayMs: 120,
    occupancyClearRetreatMs: 320,
    occupancyLagBehindStepMs: 60,
    occupancyPressureThreshold: 75,
    occupancyCriticalThreshold: 90,
    gyroHumanConfirmMs: 380,
    gyroQConfirmMs: 220,
    gyroLlmValidatingMs: 260,
    gyroLlmRetryingMs: 420,
  }),
});

export type GameplaySystemState =
  | 'STANDBY'
  | 'READY'
  | 'INITIALIZING'
  | 'PLAYING'
  | 'PAUSED'
  | 'CLEARING'
  | 'FAILED'
  | 'GAME_OVER';

export type QDecisionPhase = 'IDLE' | 'DECIDING' | 'DONE';

export type LlmExecutionPhase =
  | 'READY'
  | 'THINKING'
  | 'VALIDATING'
  | 'RETRYING'
  | 'DONE'
  | 'ERROR'
  | 'UNAVAILABLE';

/**
 * Authoritative / display-layer telemetry state (strictly decoupled from 60fps Three.js visual animation state).
 * Only emitted to React Global HUD when discrete fields change — ZERO per-frame React re-renders.
 */
export interface GameplayTelemetrySnapshot {
  readonly active: boolean;
  readonly mode: FormalGameMode | null;
  readonly gameState: GameplaySystemState;
  readonly score: number;
  readonly scoreBonusDelta: number | null;
  readonly scoreBonusSeq: number;
  readonly stepCount: number;
  readonly occupiedCells: number;
  readonly humanRemainingCandidates: number | null;
  readonly humanFabricationVisualZero: boolean;
  readonly humanPickingUp: boolean;
  readonly qDecisionPhase: QDecisionPhase;
  readonly qLastDecisionMs: number | null;
  readonly llmPhase: LlmExecutionPhase;
  readonly llmLastDecisionMs: number | null;
  readonly llmAttemptIndex: number | null;
  readonly resonanceBootActive: boolean;
  readonly isSimulatedDebug: boolean;
  readonly aiDecisionStatus?: BackendDecision['status'];
}

export type GameplayTelemetryEvent =
  | { readonly type: 'SET_STATE'; readonly state: GameplaySystemState }
  | { readonly type: 'AI_SESSION'; readonly runState: BackendRunState; readonly steps: number;
      readonly occupiedCells: number; readonly decision: BackendDecision | null }
  | {
      readonly type: 'ACTION_ACCEPTED';
      readonly stepCount: number;
      readonly occupiedCells: number;
      readonly score: number;
      readonly scoreDelta?: number;
      readonly linesCleared?: number;
      readonly humanRemainingCandidates?: number | null;
      readonly humanFabricationVisualZero?: boolean;
    }
  | {
      readonly type: 'OCCUPANCY_SYNC';
      readonly occupiedCells: number;
      readonly score?: number;
      readonly isClearRetreat?: boolean;
    }
  | { readonly type: 'HUMAN_PICKUP'; readonly active: boolean }
  | {
      readonly type: 'HUMAN_CANDIDATES';
      readonly remaining: number | null;
      readonly fabricationVisualZero?: boolean;
    }
  | { readonly type: 'Q_DECISION_START' }
  | { readonly type: 'Q_DECISION_DONE'; readonly elapsedMs: number }
  | {
      readonly type: 'LLM_PHASE';
      readonly phase: LlmExecutionPhase;
      readonly elapsedMs?: number | null;
      readonly attemptIndex?: number | null;
    }
  | { readonly type: 'RESONANCE_BOOT_WAKEUP'; readonly durationMs?: number }
  | {
      readonly type: 'CLEAR_SCORE_PULSE';
      readonly score: number;
      readonly scoreDelta: number;
    }
  | {
      readonly type: 'RESTORE_REAL_TELEMETRY';
      readonly score: number;
      readonly occupiedCells: number;
      readonly gameState: GameplaySystemState;
    }
  | { readonly type: 'RESET_REAL_STANDBY'; readonly mode: FormalGameMode | null };

export interface CornerTelemetryDiagnostics {
  readonly active: boolean;
  readonly revealProgress: number;
  readonly snapshot: GameplayTelemetrySnapshot;
  readonly corners: readonly {
    readonly zone: 'TL' | 'TR' | 'BL' | 'BR';
    readonly pieceId: string;
    readonly role: string;
    readonly liveHoverY: number;
    readonly reversibleCantDeg: number;
    readonly fieldRadiusWorld: number;
    readonly outerEffectRadiusWorld: number;
    readonly displayPrimary: string;
    readonly displaySecondary: string;
    readonly breathingAmplitude: number;
  }[];
  readonly gyro: {
    readonly innerRingRadius: number;
    readonly outerRingRadius: number;
    readonly innerAngleRad: number;
    readonly outerAngleRad: number;
    readonly coreLiftOffsetY: number;
    readonly speedMultiplier: number;
  };
}

interface OpticalCanvasLabel {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D | null;
  readonly texture: THREE.CanvasTexture;
  lastRenderKey: string;
}

function createOpticalCanvasLabel(
  widthWorld: number,
  heightWorld: number
): OpticalCanvasLabel {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;

  const geo = new THREE.PlaneGeometry(widthWorld, heightWorld);
  geo.rotateX(-Math.PI * 0.5);
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.raycast = () => {};
  return { mesh, canvas, ctx, texture, lastRenderKey: '' };
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  desiredPx: number,
  maxWidth: number,
  family: string
): number {
  let px = desiredPx;
  ctx.font = `${weight} ${px}px ${family}`;
  const measured = ctx.measureText(text).width;
  if (measured > maxWidth && measured > 0) {
    px = Math.max(32, Math.floor((px * maxWidth) / measured));
  }
  return px;
}

function renderOpticalLabel(
  label: OpticalCanvasLabel,
  eyebrow: string,
  primary: string,
  secondary: string,
  simulatedBadge: boolean,
  emphasis = 0
): void {
  const key = `${eyebrow}|${primary}|${secondary}|${simulatedBadge ? 1 : 0}|${Math.round(emphasis * 10)}`;
  if (key === label.lastRenderKey) return;
  label.lastRenderKey = key;

  const ctx = label.ctx;
  if (!ctx) return;
  const w = label.canvas.width;
  const h = label.canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const monoFamily = '"IBM Plex Mono", "Geist", ui-monospace, "Cascadia Mono", "Consolas", system-ui, sans-serif';

  // Strong tight dark contrast halo behind typography only (strictly zero card, border, or color)
  ctx.shadowColor = 'rgba(4, 5, 8, 0.98)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 3;

  // Tier 1: Label (short crisp uppercase tag)
  const headerText = simulatedBadge ? `${eyebrow} · SIM` : eyebrow;
  const labelPx = fitFontSize(ctx, headerText, 600, 82, w * 0.88, monoFamily);
  ctx.font = `600 ${labelPx}px ${monoFamily}`;
  ctx.fillStyle = 'rgba(218, 223, 235, 0.92)';
  ctx.fillText(headerText, w * 0.5, h * 0.21);

  // Tier 2: Main Value / Main State (dominant visual hero of each terminal)
  const primaryLen = primary.length;
  const desiredMainPx =
    primaryLen <= 3 ? 248 : primaryLen <= 5 ? 210 : primaryLen <= 8 ? 178 : 146;
  const mainPx = fitFontSize(ctx, primary, 700, desiredMainPx, w * 0.92, monoFamily);
  const bright = Math.min(255, Math.round(248 + emphasis * 7));
  ctx.font = `700 ${mainPx}px ${monoFamily}`;
  ctx.fillStyle = `rgba(${bright}, ${bright}, 255, 1.0)`;
  // Double-pass draw tightens optical contrast halo without changing pure monochrome aesthetic
  ctx.fillText(primary, w * 0.5, h * 0.54);
  ctx.shadowBlur = 10;
  ctx.fillText(primary, w * 0.5, h * 0.54);

  // Tier 3: Subtext (weak concise helper line, clearly secondary yet cleanly legible)
  if (secondary) {
    ctx.shadowBlur = 16;
    const subPx = fitFontSize(ctx, secondary, 500, 64, w * 0.9, monoFamily);
    ctx.font = `500 ${subPx}px ${monoFamily}`;
    ctx.fillStyle = 'rgba(190, 196, 212, 0.82)';
    ctx.fillText(secondary, w * 0.5, h * 0.84);
  }

  label.texture.needsUpdate = true;
}

/** Custom smooth radial monochrome optical light field shader (circular in world -> elliptical in 70° view). */
function createOpticalFieldMaterial(
  baseAlpha: number,
  isMagnetic: boolean
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uOpacity: { value: 0 },
      uBaseAlpha: { value: baseAlpha },
      uPulse: { value: 0 },
      uFocus: { value: 0 },
      uIsMagnetic: { value: isMagnetic ? 1.0 : 0.0 },
      uColor: { value: new THREE.Color('#dfe4f0') },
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
      uniform float uOpacity;
      uniform float uBaseAlpha;
      uniform float uPulse;
      uniform float uFocus;
      uniform float uIsMagnetic;
      uniform vec3 uColor;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        // Soft optical pool with subtle architectural hairline rim
        float pool = pow(max(0.0, 1.0 - r * r), 1.55) * (0.48 + uFocus * 0.24);
        float core = exp(-r * r * (4.4 + uFocus * 3.0)) * (0.34 + uIsMagnetic * 0.22);
        float outerRim = smoothstep(0.955, 0.985, r) * (1.0 - smoothstep(0.985, 1.0, r)) * 0.95;
        float innerTick = smoothstep(0.76, 0.775, r) * (1.0 - smoothstep(0.775, 0.79, r)) * (0.16 + uIsMagnetic * 0.22);
        float magRing = uIsMagnetic * smoothstep(0.50, 0.515, r) * (1.0 - smoothstep(0.515, 0.53, r)) * (0.24 + uFocus * 0.28);

        float alpha = (pool + core + outerRim + innerTick + magRing) * uBaseAlpha * (1.0 + uPulse * 0.55) * uOpacity;
        gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.88));
      }
    `,
  });
}

/** Custom downward conical optical projection beam shader (smooth top-to-bottom & Fresnel edge falloff). */
function createOpticalBeamMaterial(baseAlpha: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uOpacity: { value: 0 },
      uBaseAlpha: { value: baseAlpha },
      uPulse: { value: 0 },
      uColor: { value: new THREE.Color('#e2e6f2') },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      uniform float uOpacity;
      uniform float uBaseAlpha;
      uniform float uPulse;
      uniform vec3 uColor;
      void main() {
        // vUv.y = 1 at piece bottom emitter, 0 at floor light field
        float verticalGrad = smoothstep(0.0, 0.16, vUv.y) * (0.26 + 0.74 * pow(vUv.y, 1.35));
        float facing = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float softEdge = pow(facing, 1.45);
        float alpha = verticalGrad * softEdge * uBaseAlpha * (1.0 + uPulse * 0.45) * uOpacity;
        gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.55));
      }
    `,
  });
}

/** Custom BL OCCUPANCY Progress Halo shader (crisp clockwise arc from 12 o'clock, zero red warning). */
function createProgressHaloMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uOpacity: { value: 0 },
      uProgress: { value: 0 },
      uPressure: { value: 0 },
      uColor: { value: new THREE.Color('#eef1f8') },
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
      uniform float uOpacity;
      uniform float uProgress;
      uniform float uPressure;
      uniform vec3 uColor;
      const float PI = 3.14159265359;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float band = smoothstep(0.90, 0.925, r) * (1.0 - smoothstep(0.975, 1.0, r));
        if (band <= 0.001) discard;

        // Clockwise angle starting from 12 o'clock (world -Z => uv.y = 1)
        float ang = atan(p.x, p.y);
        if (ang < 0.0) ang += 2.0 * PI;
        float normAng = ang / (2.0 * PI);

        float trackAlpha = 0.11;
        float fillMask = 1.0 - smoothstep(max(0.0, uProgress - 0.006), uProgress + 0.006, normAng);
        float activeArc = uProgress > 0.001 ? fillMask * (0.68 + uPressure * 0.28) : 0.0;
        float alpha = band * max(trackAlpha, activeArc) * uOpacity;
        gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.95));
      }
    `,
  });
}

interface StepPulseRing {
  readonly mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  active: boolean;
  delaySec: number;
  elapsedSec: number;
  durationSec: number;
  strength: number;
}

/**
 * Phase 2.2 Embedded Corner Telemetry System:
 * - Drives TL (STATE Breathing Signature), TR (STEP Pulse Confirmation), BL (OCCUPANCY Progress Halo),
 *   and BR (Magnetic Gyroscope V1.0) on the 4 original real blueprint corner Pieces.
 * - Strict 3-layer separation: Telemetry Snapshot/Event API -> Visual Animation State -> Three.js Meshes.
 * - Zero per-frame React updates; zero mutation of P2.1 Rev.1 `restOrientation` records.
 */
export class CornerTelemetrySystem {
  public readonly group = new THREE.Group();

  private readonly cornerSlots: Readonly<Record<'TL' | 'TR' | 'BL' | 'BR', Phase2PerimeterSlot>>;
  private readonly cornerSlotIndexByZone: Readonly<Record<'TL' | 'TR' | 'BL' | 'BR', number>>;
  private readonly zoneBySlotIndex = new Map<number, 'TL' | 'TR' | 'BL' | 'BR'>();
  private readonly restQuatByZone: Readonly<Record<'TL' | 'TR' | 'BL' | 'BR', THREE.Quaternion>>;

  private readonly geometriesToDispose: THREE.BufferGeometry[] = [];
  private readonly materialsToDispose: THREE.Material[] = [];
  private readonly texturesToDispose: THREE.Texture[] = [];

  // Visual handles per corner
  private readonly fieldMats: Record<'TL' | 'TR' | 'BL' | 'BR', THREE.ShaderMaterial>;
  private readonly fieldMeshes: Record<'TL' | 'TR' | 'BL' | 'BR', THREE.Mesh>;
  private readonly beamMats: Record<'TL' | 'TR' | 'BL', THREE.ShaderMaterial>;
  private readonly beamMeshes: Record<'TL' | 'TR' | 'BL', THREE.Mesh>;
  private readonly emitterMeshes: Record<'TL' | 'TR' | 'BL' | 'BR', THREE.Mesh>;
  private readonly labels: Record<'TL' | 'TR' | 'BL' | 'BR', OpticalCanvasLabel>;
  private readonly stepPulseRings: StepPulseRing[] = [];
  private readonly blHaloMat: THREE.ShaderMaterial;

  // BR Magnetic Gyroscope V1.0 visual handles
  private readonly gyroAnchorGroup = new THREE.Group();
  private readonly gyroInnerRing: THREE.Mesh;
  private readonly gyroOuterRing: THREE.Mesh;
  private readonly gyroRingMats: THREE.MeshPhysicalMaterial[] = [];

  // Authoritative / display snapshot (emitted to React ONLY when changed)
  private disposed = false;
  private active = false;
  private revealElapsedSec = 0;
  private mode: FormalGameMode | null = null;
  private gameState: GameplaySystemState = 'STANDBY';
  private score = 0;
  private scoreBonusDelta: number | null = null;
  private scoreBonusSeq = 0;
  private stepCount = 0;
  private occupiedCells = 0;
  private humanRemainingCandidates: number | null = null;
  private humanFabricationVisualZero = false;
  private humanPickingUp = false;
  private qDecisionPhase: QDecisionPhase = 'IDLE';
  private aiDecision: BackendDecision | null = null;
  private aiRunState: BackendRunState | null = null;
  private qLastDecisionMs: number | null = null;
  private llmPhase: LlmExecutionPhase = 'READY';
  private llmLastDecisionMs: number | null = null;
  private llmAttemptIndex: number | null = null;
  private isSimulatedDebug = false;

  // Continuous animation state (60fps GPU only, zero React updates)
  private clockSec = 0;
  private stateSwitchRemainingSec = 0;
  private stepDigitFlashSec = 0;
  private displayedOccupancy = 0;
  private occAnimStartVal = 0;
  private occAnimTargetVal = 0;
  private occAnimDelaySec = 0;
  private occAnimElapsedSec = 0;
  private occAnimDurationSec = 0.26;
  private occAnimating = false;

  private gyroInnerAngle = 0;
  private gyroOuterAngle = 0;
  private gyroCoreSpinX = 0;
  private gyroCoreSpinY = 0;
  private gyroCoreSpinZ = 0;
  private gyroSpeedSmooth = 1.0;
  private gyroLiftSmooth = 0;
  private gyroFocusSmooth = 0;
  private gyroConfirmFlashSec = 0;
  private gyroRetryDipSec = 0;

  private resonanceBootRemainingSec = 0;
  private resonanceBootTotalSec = 1.4;
  private clearStabilizerPulse = 0;

  private readonly liveHoverY: Record<'TL' | 'TR' | 'BL' | 'BR', number> = {
    TL: 0.6,
    TR: 0.6,
    BL: 0.6,
    BR: 0.6,
  };
  private readonly liveBreathing: Record<'TL' | 'TR' | 'BL' | 'BR', number> = {
    TL: 0,
    TR: 0,
    BL: 0,
    BR: 0,
  };
  private readonly liveDisplayPrimary: Record<'TL' | 'TR' | 'BL' | 'BR', string> = {
    TL: 'STANDBY',
    TR: '00',
    BL: '0%',
    BR: '—',
  };
  private readonly liveDisplaySecondary: Record<'TL' | 'TR' | 'BL' | 'BR', string> = {
    TL: 'AWAITING INIT',
    TR: 'ACCEPTED',
    BL: '0 / 100',
    BR: 'STANDBY',
  };

  private readonly onSnapshotChange?: (snapshot: GameplayTelemetrySnapshot) => void;
  private lastPublishedKey = '';

  // Scratch objects (zero GC)
  private readonly cantAxisScratch = new THREE.Vector3();
  private readonly cantQuatScratch = new THREE.Quaternion();
  private readonly gyroEulerScratch = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly gyroQuatScratch = new THREE.Quaternion();

  constructor(
    perimeterSlots: readonly Phase2PerimeterSlot[],
    orientations: readonly PeripheralOrientationRecord[],
    onSnapshotChange?: (snapshot: GameplayTelemetrySnapshot) => void
  ) {
    this.onSnapshotChange = onSnapshotChange;
    this.group.name = 'Phase22_CornerTelemetrySystem';
    this.group.visible = false;

    const slotByZone: Partial<Record<'TL' | 'TR' | 'BL' | 'BR', Phase2PerimeterSlot>> = {};
    const idxByZone: Partial<Record<'TL' | 'TR' | 'BL' | 'BR', number>> = {};
    const restByZone: Partial<Record<'TL' | 'TR' | 'BL' | 'BR', THREE.Quaternion>> = {};

    for (let i = 0; i < perimeterSlots.length; i++) {
      const s = perimeterSlots[i];
      if (s.role !== 'corner') continue;
      const z = s.zone as 'TL' | 'TR' | 'BL' | 'BR';
      slotByZone[z] = s;
      idxByZone[z] = i;
      this.zoneBySlotIndex.set(i, z);
      restByZone[z] = orientations[i].restOrientation.clone();
    }

    this.cornerSlots = slotByZone as Record<'TL' | 'TR' | 'BL' | 'BR', Phase2PerimeterSlot>;
    this.cornerSlotIndexByZone = idxByZone as Record<'TL' | 'TR' | 'BL' | 'BR', number>;
    this.restQuatByZone = restByZone as Record<'TL' | 'TR' | 'BL' | 'BR', THREE.Quaternion>;

    const cfg = CORNER_TELEMETRY_CONFIG.worldMapping;
    const fieldGeo = new THREE.PlaneGeometry(cfg.fieldRadius * 2, cfg.fieldRadius * 2);
    fieldGeo.rotateX(-Math.PI * 0.5);
    this.geometriesToDispose.push(fieldGeo);

    // Conical beam geometry (unit height 1.0, scaled dynamically to live hoverY)
    const beamGeo = new THREE.CylinderGeometry(0.38, cfg.fieldRadius * 0.9, 1.0, 48, 1, true);
    beamGeo.translate(0, 0.5, 0);
    this.geometriesToDispose.push(beamGeo);

    // Bottom embedded emitter lens under each hovering corner Piece
    const emitterGeo = new THREE.CircleGeometry(0.32, 32);
    emitterGeo.rotateX(-Math.PI * 0.5);
    this.geometriesToDispose.push(emitterGeo);

    const fieldMats: Partial<Record<'TL' | 'TR' | 'BL' | 'BR', THREE.ShaderMaterial>> = {};
    const fieldMeshes: Partial<Record<'TL' | 'TR' | 'BL' | 'BR', THREE.Mesh>> = {};
    const beamMats: Partial<Record<'TL' | 'TR' | 'BL', THREE.ShaderMaterial>> = {};
    const beamMeshes: Partial<Record<'TL' | 'TR' | 'BL', THREE.Mesh>> = {};
    const emitterMeshes: Partial<Record<'TL' | 'TR' | 'BL' | 'BR', THREE.Mesh>> = {};
    const labels: Partial<Record<'TL' | 'TR' | 'BL' | 'BR', OpticalCanvasLabel>> = {};

    const zones: readonly ('TL' | 'TR' | 'BL' | 'BR')[] = ['TL', 'TR', 'BL', 'BR'];
    for (const z of zones) {
      const slot = this.cornerSlots[z];
      const isBR = z === 'BR';

      const fMat = createOpticalFieldMaterial(
        cfg.fieldBaseAlpha * (isBR ? 1.08 : 1.0),
        isBR
      );
      this.materialsToDispose.push(fMat);
      const fMesh = new THREE.Mesh(fieldGeo, fMat);
      fMesh.name = `TelemetryField_${z}`;
      fMesh.position.set(slot.targetPos.x, 0.016, slot.targetPos.z);
      fMesh.raycast = () => {};
      this.group.add(fMesh);
      fieldMats[z] = fMat;
      fieldMeshes[z] = fMesh;

      if (!isBR) {
        const bMat = createOpticalBeamMaterial(cfg.beamBaseAlpha);
        this.materialsToDispose.push(bMat);
        const bMesh = new THREE.Mesh(beamGeo, bMat);
        bMesh.name = `TelemetryBeam_${z}`;
        bMesh.position.set(slot.targetPos.x, 0.018, slot.targetPos.z);
        bMesh.scale.set(1, cfg.opticalHoverY, 1);
        bMesh.raycast = () => {};
        this.group.add(bMesh);
        beamMats[z] = bMat;
        beamMeshes[z] = bMesh;
      }

      const eMat = new THREE.MeshBasicMaterial({
        color: 0xf4f6fc,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      this.materialsToDispose.push(eMat);
      const eMesh = new THREE.Mesh(emitterGeo, eMat);
      eMesh.name = `TelemetryEmitter_${z}`;
      eMesh.position.set(slot.targetPos.x, cfg.opticalHoverY - 0.12, slot.targetPos.z);
      eMesh.raycast = () => {};
      this.group.add(eMesh);
      emitterMeshes[z] = eMesh;

      // Optical typography plane sized for readability-first hierarchy inside the unobstructed lower
      // zone of each circular floor light field (strictly clear of the hovering 3D Piece silhouette!)
      const isFrontRow = z === 'BL' || z === 'BR';
      const labelSpanW = isFrontRow ? 4.3 : 4.65;
      const labelSpanH = isFrontRow ? 1.92 : 2.44;
      const lbl = createOpticalCanvasLabel(labelSpanW, labelSpanH);
      lbl.mesh.name = `TelemetryLabel_${z}`;
      lbl.mesh.position.set(
        slot.targetPos.x,
        0.036,
        slot.targetPos.z + (isFrontRow ? 1.54 : 1.02)
      );
      this.geometriesToDispose.push(lbl.mesh.geometry);
      this.materialsToDispose.push(lbl.mesh.material);
      this.texturesToDispose.push(lbl.texture);
      this.group.add(lbl.mesh);
      labels[z] = lbl;
    }

    this.fieldMats = fieldMats as Record<'TL' | 'TR' | 'BL' | 'BR', THREE.ShaderMaterial>;
    this.fieldMeshes = fieldMeshes as Record<'TL' | 'TR' | 'BL' | 'BR', THREE.Mesh>;
    this.beamMats = beamMats as Record<'TL' | 'TR' | 'BL', THREE.ShaderMaterial>;
    this.beamMeshes = beamMeshes as Record<'TL' | 'TR' | 'BL', THREE.Mesh>;
    this.emitterMeshes = emitterMeshes as Record<'TL' | 'TR' | 'BL' | 'BR', THREE.Mesh>;
    this.labels = labels as Record<'TL' | 'TR' | 'BL' | 'BR', OpticalCanvasLabel>;

    // TR STEP Pulse Confirmation rings (2 pooled rings for single & 70ms double-ring clear confirmation)
    const pulseRingGeo = new THREE.RingGeometry(0.962, 1.0, 64);
    pulseRingGeo.rotateX(-Math.PI * 0.5);
    this.geometriesToDispose.push(pulseRingGeo);
    const trSlot = this.cornerSlots.TR;
    for (let k = 0; k < 2; k++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf0f3fa,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      this.materialsToDispose.push(mat);
      const mesh = new THREE.Mesh(pulseRingGeo, mat);
      mesh.name = `TelemetryStepPulse_${k}`;
      mesh.position.set(trSlot.targetPos.x, 0.022 + k * 0.001, trSlot.targetPos.z);
      mesh.visible = false;
      mesh.raycast = () => {};
      this.group.add(mesh);
      this.stepPulseRings.push({
        mesh,
        active: false,
        delaySec: 0,
        elapsedSec: 0,
        durationSec: CORNER_TELEMETRY_CONFIG.timing.stepPulseDurationMs / 1000,
        strength: 1,
      });
    }

    // BL OCCUPANCY Progress Halo (clockwise arc ring around BL circular field)
    const blSlot = this.cornerSlots.BL;
    const haloSpan = cfg.fieldRadius * 2.12;
    const haloGeo = new THREE.PlaneGeometry(haloSpan, haloSpan);
    haloGeo.rotateX(-Math.PI * 0.5);
    this.geometriesToDispose.push(haloGeo);
    this.blHaloMat = createProgressHaloMaterial();
    this.materialsToDispose.push(this.blHaloMat);
    const blHaloMesh = new THREE.Mesh(haloGeo, this.blHaloMat);
    blHaloMesh.name = 'TelemetryOccupancyHalo';
    blHaloMesh.position.set(blSlot.targetPos.x, 0.022, blSlot.targetPos.z);
    blHaloMesh.raycast = () => {};
    this.group.add(blHaloMesh);

    // BR Magnetic Gyroscope V1.0 — two counter-rotating lightweight architectural ring orbits
    const brSlot = this.cornerSlots.BR;
    this.gyroAnchorGroup.name = 'TelemetryGyroscope_BR';
    this.gyroAnchorGroup.position.set(brSlot.targetPos.x, cfg.gyroBaseHoverY, brSlot.targetPos.z);
    this.group.add(this.gyroAnchorGroup);

    const innerRingGeo = new THREE.TorusGeometry(cfg.gyroInnerOrbitRadius, 0.022, 12, 72);
    const outerRingGeo = new THREE.TorusGeometry(cfg.gyroOuterOrbitRadius, 0.017, 12, 84);
    this.geometriesToDispose.push(innerRingGeo, outerRingGeo);

    const innerMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#cfd4df'),
      roughness: 0.24,
      metalness: 0.88,
      clearcoat: 0.7,
      transparent: true,
      opacity: 0,
      envMapIntensity: 1.85,
    });
    const outerMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#9ea4b2'),
      roughness: 0.34,
      metalness: 0.82,
      clearcoat: 0.5,
      transparent: true,
      opacity: 0,
      envMapIntensity: 1.5,
    });
    this.materialsToDispose.push(innerMat, outerMat);
    this.gyroRingMats.push(innerMat, outerMat);

    this.gyroInnerRing = new THREE.Mesh(innerRingGeo, innerMat);
    this.gyroInnerRing.name = 'TelemetryGyroInnerOrbit';
    this.gyroInnerRing.raycast = () => {};
    this.gyroOuterRing = new THREE.Mesh(outerRingGeo, outerMat);
    this.gyroOuterRing.name = 'TelemetryGyroOuterOrbit';
    this.gyroOuterRing.raycast = () => {};
    this.gyroAnchorGroup.add(this.gyroInnerRing, this.gyroOuterRing);

    this.refreshAllLabels();
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (this.disposed) return;
        for (const z of ['TL', 'TR', 'BL', 'BR'] as const) {
          this.labels[z].lastRenderKey = '';
        }
        this.refreshAllLabels();
      });
    }
  }

  public setClearStabilizerPulse(intensity: number): void {
    this.clearStabilizerPulse = THREE.MathUtils.clamp(intensity, 0, 1);
  }

  private inverseRetractProgress = 0;

  /**
   * P2.7-A3 Inverse Fabrication hook: smoothly contracts optical projection fields,
   * floor labels, downward beams, and BR gyroscope rings to zero as the 4 corner pieces ascend.
   */
  public setInverseRetract(progress01: number): void {
    this.inverseRetractProgress = THREE.MathUtils.clamp(progress01, 0, 1);
    if (this.inverseRetractProgress >= 0.999) {
      this.group.visible = false;
    }
  }

  /**
   * P3.1 X-RAY visual recession hook: smoothly recesses the 4 corner 3D optical projections
   * during X-RAY 2D observation without altering any authoritative telemetry state,
   * restoring 100% identically upon exit back to NORMAL 3D view.
   */
  public setXRayRecession(factor01: number): void {
    if (!this.active) return;
    const f = THREE.MathUtils.clamp(factor01, 0, 1);
    if (this.inverseRetractProgress >= 0.999) {
      this.group.visible = false;
      return;
    }
    this.group.visible = f < 0.72;
    const scale = THREE.MathUtils.lerp(1.0, 0.72, f);
    this.fieldMeshes.TL.scale.setScalar(scale);
    this.fieldMeshes.TR.scale.setScalar(scale);
    this.fieldMeshes.BL.scale.setScalar(scale);
    this.fieldMeshes.BR.scale.setScalar(scale);
    this.gyroAnchorGroup.scale.setScalar(scale);
  }

  public isCornerSlotIndex(slotIndex: number): boolean {
    return this.zoneBySlotIndex.has(slotIndex);
  }

  public getCornerSlotIndex(zone: 'TL' | 'TR' | 'BL' | 'BR'): number {
    return this.cornerSlotIndexByZone[zone];
  }

  /** Activates embedded telemetry cleanly upon entering `BOARD_STANDBY` with real mode & zero fake data. */
  public enterBoardStandby(mode: FormalGameMode | null): void {
    this.active = true;
    this.inverseRetractProgress = 0;
    this.group.visible = true;
    this.fieldMeshes.TL.scale.setScalar(1);
    this.fieldMeshes.TR.scale.setScalar(1);
    this.fieldMeshes.BL.scale.setScalar(1);
    this.fieldMeshes.BR.scale.setScalar(1);
    this.gyroAnchorGroup.scale.setScalar(1);
    this.revealElapsedSec = 0;
    this.clockSec = 0;
    this.resetAuthoritativeState(mode, false);
    this.publishSnapshot(true);
  }

  /** Hides and resets telemetry completely when leaving gameplay standby (e.g. R/Esc to WALL_IDLE). */
  public resetAndHide(): void {
    this.active = false;
    this.inverseRetractProgress = 0;
    this.group.visible = false;
    this.fieldMeshes.TL.scale.setScalar(1);
    this.fieldMeshes.TR.scale.setScalar(1);
    this.fieldMeshes.BL.scale.setScalar(1);
    this.fieldMeshes.BR.scale.setScalar(1);
    this.gyroAnchorGroup.scale.setScalar(1);
    this.revealElapsedSec = 0;
    this.resonanceBootRemainingSec = 0;
    this.resetAuthoritativeState(null, false);
    for (const r of this.stepPulseRings) {
      r.active = false;
      r.mesh.visible = false;
    }
    this.publishSnapshot(true);
  }

  private resetAuthoritativeState(mode: FormalGameMode | null, simulated: boolean): void {
    this.mode = mode;
    this.gameState = 'STANDBY';
    this.score = 0;
    this.scoreBonusDelta = null;
    this.scoreBonusSeq = 0;
    this.stepCount = 0;
    this.occupiedCells = 0;
    this.displayedOccupancy = 0;
    this.occAnimating = false;
    this.humanRemainingCandidates = null;
    this.humanFabricationVisualZero = false;
    this.humanPickingUp = false;
    this.qDecisionPhase = 'IDLE';
    this.aiDecision = null;
    this.aiRunState = null;
    this.qLastDecisionMs = null;
    this.llmPhase = 'READY';
    this.llmLastDecisionMs = null;
    this.llmAttemptIndex = null;
    this.isSimulatedDebug = simulated;
    this.stateSwitchRemainingSec = 0;
    this.stepDigitFlashSec = 0;
    this.gyroConfirmFlashSec = 0;
    this.gyroRetryDipSec = 0;
    this.gyroLiftSmooth = 0;
    this.gyroFocusSmooth = 0;
    this.gyroSpeedSmooth = 1.0;
    this.refreshAllLabels();
  }

  /**
   * Unified telemetry event ingestion interface (shared by future real gameplay/backend events
   * AND by explicitly-flagged DEBUG verification scenarios).
   */
  public dispatchEvent(event: GameplayTelemetryEvent, isSimulatedDebug = false): void {
    if (!this.active && event.type !== 'RESET_REAL_STANDBY') return;

    if (event.type === 'RESET_REAL_STANDBY') {
      this.resetAuthoritativeState(event.mode ?? this.mode, false);
      this.publishSnapshot(true);
      return;
    }

    if (isSimulatedDebug) {
      this.isSimulatedDebug = true;
    }

    const tCfg = CORNER_TELEMETRY_CONFIG.timing;

    switch (event.type) {
      case 'AI_SESSION': {
        const state = event.runState === 'finished' ? 'GAME_OVER' : event.runState === 'failed' ? 'FAILED' :
          event.runState === 'paused' ? 'PAUSED' : event.steps > 0 ? 'PLAYING' : 'READY';
        if (this.gameState === state && this.occupiedCells === event.occupiedCells &&
            this.stepCount === event.steps && this.aiDecision?.decision_id === event.decision?.decision_id &&
            this.aiDecision?.status === event.decision?.status && this.aiRunState === event.runState) return;
        if (this.gameState !== state) this.stateSwitchRemainingSec = tCfg.stateSwitchDurationMs / 1000;
        this.gameState = state;
        this.aiRunState = event.runState;
        this.aiDecision = event.decision;
        this.stepCount = event.steps;
        this.occupiedCells = event.occupiedCells;
        this.displayedOccupancy = event.occupiedCells;
        this.occAnimating = false;
        const phase = event.decision?.status;
        const computing = phase === 'queued' || phase === 'computing';
        const elapsed = event.decision?.decision_duration_ms ?? null;
        this.qDecisionPhase = computing ? 'DECIDING' : phase === 'ready' || phase === 'consumed' ? 'DONE' : 'IDLE';
        this.llmPhase = computing ? 'THINKING' : event.decision?.failure ? 'ERROR' :
          phase === 'ready' || phase === 'consumed' ? 'DONE' : 'READY';
        this.qLastDecisionMs = this.mode === 'q_learning' ? elapsed : null;
        this.llmLastDecisionMs = this.mode === 'llm' ? elapsed : null;
        break;
      }
      case 'SET_STATE': {
        if (this.gameState !== event.state) {
          this.gameState = event.state;
          this.stateSwitchRemainingSec = tCfg.stateSwitchDurationMs / 1000;
        }
        break;
      }
      case 'ACTION_ACCEPTED': {
        this.stepCount = Math.max(0, Math.floor(event.stepCount));
        this.score = Math.max(0, Math.floor(event.score));
        if (event.scoreDelta && event.scoreDelta > 0) {
          this.scoreBonusDelta = Math.floor(event.scoreDelta);
          this.scoreBonusSeq += 1;
        }
        this.stepDigitFlashSec = tCfg.stepDigitTransitionMs / 1000;

        const lines = Math.max(0, Math.floor(event.linesCleared ?? 0));
        this.triggerStepPulse(lines);

        // Enforce STEP leading OCCUPANCY by ~60ms on normal placement, or 120ms clear delay + 320ms retreat
        const targetOcc = THREE.MathUtils.clamp(Math.floor(event.occupiedCells), 0, 100);
        const isRetreat = lines > 0 || targetOcc < this.occupiedCells;
        this.occupiedCells = targetOcc;
        this.occAnimStartVal = this.displayedOccupancy;
        this.occAnimTargetVal = targetOcc;
        this.occAnimElapsedSec = 0;
        this.occAnimDelaySec = isRetreat
          ? tCfg.occupancyClearDelayMs / 1000
          : tCfg.occupancyLagBehindStepMs / 1000;
        this.occAnimDurationSec = isRetreat
          ? tCfg.occupancyClearRetreatMs / 1000
          : tCfg.occupancyGrowthMs / 1000;
        this.occAnimating = true;

        if (event.humanRemainingCandidates !== undefined) {
          this.humanRemainingCandidates = event.humanRemainingCandidates;
        }
        if (event.humanFabricationVisualZero !== undefined) {
          this.humanFabricationVisualZero = event.humanFabricationVisualZero;
        }
        if (this.mode === 'human') {
          this.humanPickingUp = false;
          this.gyroConfirmFlashSec = tCfg.gyroHumanConfirmMs / 1000;
        }
        break;
      }
      case 'OCCUPANCY_SYNC': {
        if (event.score !== undefined) this.score = event.score;
        const targetOcc = THREE.MathUtils.clamp(Math.floor(event.occupiedCells), 0, 100);
        const isRetreat = Boolean(event.isClearRetreat) || targetOcc < this.occupiedCells;
        this.occupiedCells = targetOcc;
        this.occAnimStartVal = this.displayedOccupancy;
        this.occAnimTargetVal = targetOcc;
        this.occAnimElapsedSec = 0;
        this.occAnimDelaySec = isRetreat ? tCfg.occupancyClearDelayMs / 1000 : 0;
        this.occAnimDurationSec = isRetreat
          ? tCfg.occupancyClearRetreatMs / 1000
          : tCfg.occupancyGrowthMs / 1000;
        this.occAnimating = true;
        break;
      }
      case 'HUMAN_PICKUP': {
        this.humanPickingUp = event.active;
        break;
      }
      case 'HUMAN_CANDIDATES': {
        this.humanRemainingCandidates = event.remaining;
        this.humanFabricationVisualZero = Boolean(event.fabricationVisualZero);
        break;
      }
      case 'Q_DECISION_START': {
        this.qDecisionPhase = 'DECIDING';
        break;
      }
      case 'Q_DECISION_DONE': {
        this.qDecisionPhase = 'DONE';
        this.qLastDecisionMs = Math.max(0, Math.round(event.elapsedMs));
        this.gyroConfirmFlashSec = tCfg.gyroQConfirmMs / 1000;
        break;
      }
      case 'LLM_PHASE': {
        this.llmPhase = event.phase;
        if (event.elapsedMs !== undefined) {
          this.llmLastDecisionMs = event.elapsedMs === null ? null : Math.max(0, Math.round(event.elapsedMs));
        }
        if (event.attemptIndex !== undefined) {
          this.llmAttemptIndex = event.attemptIndex;
        }
        if (event.phase === 'VALIDATING') {
          this.gyroConfirmFlashSec = tCfg.gyroLlmValidatingMs / 1000;
        } else if (event.phase === 'RETRYING') {
          this.gyroRetryDipSec = tCfg.gyroLlmRetryingMs / 1000;
        } else if (event.phase === 'DONE') {
          this.gyroConfirmFlashSec = tCfg.gyroQConfirmMs / 1000;
        }
        break;
      }
      case 'RESONANCE_BOOT_WAKEUP': {
        const durSec = (event.durationMs ?? 1400) / 1000;
        this.resonanceBootTotalSec = Math.max(0.25, durSec);
        this.resonanceBootRemainingSec = this.resonanceBootTotalSec;
        this.gameState = 'INITIALIZING';
        this.stateSwitchRemainingSec = tCfg.stateSwitchDurationMs / 1000;
        break;
      }
      case 'CLEAR_SCORE_PULSE': {
        this.score = Math.max(0, Math.floor(event.score));
        if (event.scoreDelta > 0) {
          this.scoreBonusDelta = Math.floor(event.scoreDelta);
          this.scoreBonusSeq += 1;
        }
        break;
      }
      case 'RESTORE_REAL_TELEMETRY': {
        this.isSimulatedDebug = false;
        this.score = Math.max(0, Math.floor(event.score));
        this.scoreBonusDelta = null;
        this.occupiedCells = THREE.MathUtils.clamp(Math.floor(event.occupiedCells), 0, 100);
        this.displayedOccupancy = this.occupiedCells;
        this.occAnimating = false;
        this.gameState = event.gameState;
        break;
      }
    }

    this.refreshAllLabels();
    this.publishSnapshot();
  }

  private triggerStepPulse(linesCleared: number): void {
    const durSec = CORNER_TELEMETRY_CONFIG.timing.stepPulseDurationMs / 1000;
    const gapSec = CORNER_TELEMETRY_CONFIG.timing.stepDoubleRingGapMs / 1000;
    const strength = linesCleared >= 2 ? 1.32 : linesCleared === 1 ? 1.12 : 0.92;

    const r0 = this.stepPulseRings[0];
    r0.active = true;
    r0.delaySec = 0;
    r0.elapsedSec = 0;
    r0.durationSec = durSec;
    r0.strength = strength;

    const r1 = this.stepPulseRings[1];
    if (linesCleared >= 1) {
      r1.active = true;
      r1.delaySec = gapSec;
      r1.elapsedSec = 0;
      r1.durationSec = durSec;
      r1.strength = linesCleared >= 2 ? 1.25 : 0.96;
    } else {
      r1.active = false;
      r1.mesh.visible = false;
    }
  }

  private refreshAllLabels(): void {
    const sim = this.isSimulatedDebug;

    // TL — STATE (3-tier readability-first hierarchy: Label / Main State / Subtext)
    const tlSub =
      this.gameState === 'INITIALIZING'
        ? 'RESONANCE BOOT'
        : this.gameState === 'CLEARING'
          ? 'LINE RESONANCE'
          : 'SYSTEM STATUS';
    this.liveDisplayPrimary.TL = this.gameState.replace('_', ' ');
    this.liveDisplaySecondary.TL = tlSub;
    renderOpticalLabel(this.labels.TL, 'STATE', this.liveDisplayPrimary.TL, tlSub, sim, 0);

    // TR — STEP
    const stepStr = String(this.stepCount).padStart(2, '0');
    const trSub = 'SUCCESSFUL MOVES';
    this.liveDisplayPrimary.TR = stepStr;
    this.liveDisplaySecondary.TR = trSub;
    renderOpticalLabel(
      this.labels.TR,
      'STEP',
      stepStr,
      trSub,
      sim,
      this.stepDigitFlashSec > 0 ? 1 : 0
    );

    // BL — OCC
    const occInt = Math.round(this.displayedOccupancy);
    const blPrimary = `${occInt}%`;
    const blSub = 'BOARD OCCUPANCY';
    this.liveDisplayPrimary.BL = blPrimary;
    this.liveDisplaySecondary.BL = blSub;
    renderOpticalLabel(
      this.labels.BL,
      'OCC',
      blPrimary,
      blSub,
      sim,
      occInt >= CORNER_TELEMETRY_CONFIG.timing.occupancyPressureThreshold ? 0.65 : 0
    );

    // BR — Mode-specific terminal readout (strictly honest, zero fabricated metrics)
    if (this.mode === 'human') {
      const remPrimary =
        this.humanRemainingCandidates === null
          ? '—'
          : String(this.humanRemainingCandidates);
      const remSub =
        this.humanFabricationVisualZero
          ? 'FABRICATING'
          : this.humanPickingUp
            ? 'DRAGGING'
            : 'CANDIDATES';
      this.liveDisplayPrimary.BR = remPrimary;
      this.liveDisplaySecondary.BR = remSub;
      renderOpticalLabel(this.labels.BR, 'LEFT', remPrimary, remSub, sim, 0);
    } else if (this.aiRunState) {
      const phase = this.aiDecision?.status;
      const calculating = phase === 'queued' || phase === 'computing';
      const terminal = this.aiRunState === 'finished' || this.aiRunState === 'failed';
      const primary = terminal ? this.aiRunState.toUpperCase() :
        phase === 'ready' ? 'PENDING' : phase === 'timed_out' ? 'TIMEOUT' :
        phase === 'computing' ? 'CALC' : phase === 'consumed' ? 'DONE' :
        phase?.toUpperCase() ?? 'READY';
      const duration = this.aiDecision?.decision_duration_ms;
      const secondary = duration == null ? 'AGENT STATUS' : `${Math.round(duration)} ms`;
      this.liveDisplayPrimary.BR = primary;
      this.liveDisplaySecondary.BR = secondary;
      renderOpticalLabel(this.labels.BR, this.mode === 'llm' ? 'LLM' : 'AI',
        primary, secondary, sim, !terminal && calculating ? 0.85 : 0);
    } else if (this.mode === 'q_learning') {
      const qPrimary =
        this.qDecisionPhase === 'DECIDING'
          ? 'CALC'
          : this.qLastDecisionMs !== null
            ? `${this.qLastDecisionMs}ms`
            : 'READY';
      const qSub =
        this.qLastDecisionMs !== null ? 'DECISION TIME' : 'AGENT STATUS';
      this.liveDisplayPrimary.BR = qPrimary;
      this.liveDisplaySecondary.BR = qSub;
      renderOpticalLabel(
        this.labels.BR,
        'AI',
        qPrimary,
        qSub,
        sim,
        this.qDecisionPhase === 'DECIDING' ? 0.85 : 0
      );
    } else {
      const llmPrimary =
        this.llmPhase === 'DONE' && this.llmLastDecisionMs !== null
          ? `${this.llmLastDecisionMs}ms`
          : this.llmPhase;
      const llmSub =
        this.llmPhase === 'RETRYING' && this.llmAttemptIndex !== null
          ? `ATTEMPT ${this.llmAttemptIndex}/3`
          : this.llmPhase === 'UNAVAILABLE'
            ? 'NO TELEMETRY'
            : 'AGENT STATUS';
      this.liveDisplayPrimary.BR = llmPrimary;
      this.liveDisplaySecondary.BR = llmSub;
      renderOpticalLabel(
        this.labels.BR,
        'LLM',
        llmPrimary,
        llmSub,
        sim,
        this.llmPhase === 'THINKING' || this.llmPhase === 'VALIDATING' ? 0.85 : 0
      );
    }
  }

  public getSnapshot(): GameplayTelemetrySnapshot {
    return {
      active: this.active,
      mode: this.mode,
      gameState: this.gameState,
      score: this.score,
      scoreBonusDelta: this.scoreBonusDelta,
      scoreBonusSeq: this.scoreBonusSeq,
      stepCount: this.stepCount,
      occupiedCells: this.occupiedCells,
      humanRemainingCandidates: this.humanRemainingCandidates,
      humanFabricationVisualZero: this.humanFabricationVisualZero,
      humanPickingUp: this.humanPickingUp,
      qDecisionPhase: this.qDecisionPhase,
      qLastDecisionMs: this.qLastDecisionMs,
      llmPhase: this.llmPhase,
      llmLastDecisionMs: this.llmLastDecisionMs,
      llmAttemptIndex: this.llmAttemptIndex,
      resonanceBootActive: this.resonanceBootRemainingSec > 0,
      isSimulatedDebug: this.isSimulatedDebug,
      aiDecisionStatus: this.aiDecision?.status,
    };
  }

  private publishSnapshot(force = false): void {
    if (!this.onSnapshotChange) return;
    const snap = this.getSnapshot();
    const key = [
      snap.active ? 1 : 0,
      snap.mode ?? '',
      snap.gameState,
      snap.score,
      snap.scoreBonusSeq,
      snap.stepCount,
      snap.occupiedCells,
      snap.humanRemainingCandidates ?? 'null',
      snap.qDecisionPhase,
      snap.qLastDecisionMs ?? 'null',
      snap.llmPhase,
      snap.llmLastDecisionMs ?? 'null',
      snap.aiDecisionStatus,
      snap.resonanceBootActive ? 1 : 0,
      snap.isSimulatedDebug ? 1 : 0,
    ].join('|');
    if (!force && key === this.lastPublishedKey) return;
    this.lastPublishedKey = key;
    this.onSnapshotChange(snap);
  }

  /** Steps all 4 corner optical & gyroscope visual animations (60fps, zero React re-renders). */
  public step(dt: number, reducedMotion: boolean): void {
    if (!this.active) return;

    const cfg = CORNER_TELEMETRY_CONFIG.worldMapping;
    const tCfg = CORNER_TELEMETRY_CONFIG.timing;

    const revealDurSec = reducedMotion ? 0.14 : tCfg.standbyRevealDurationMs / 1000;
    this.revealElapsedSec = Math.min(revealDurSec, this.revealElapsedSec + dt);
    const baseReveal = revealDurSec > 0 ? smoothstep(0, 1, this.revealElapsedSec / revealDurSec) : 1;
    const retractRemain = 1 - smoothstep(0, 1, this.inverseRetractProgress);
    const reveal = baseReveal * retractRemain;
    if (this.inverseRetractProgress > 0.001) {
      const optScale = Math.max(0.05, retractRemain);
      this.fieldMeshes.TR.scale.setScalar(optScale);
      this.fieldMeshes.BL.scale.setScalar(optScale);
      this.fieldMeshes.BR.scale.setScalar(optScale);
      this.gyroAnchorGroup.scale.setScalar(optScale);
    }

    if (!reducedMotion) {
      this.clockSec += dt;
    }

    // Resonance Boot wakeup pulse envelope (reserved Phase 2.3 hook)
    let bootBoost = 0;
    if (this.resonanceBootRemainingSec > 0) {
      this.resonanceBootRemainingSec = Math.max(0, this.resonanceBootRemainingSec - dt);
      const bp = 1 - this.resonanceBootRemainingSec / this.resonanceBootTotalSec;
      bootBoost = Math.sin(bp * Math.PI) * 0.55;
      if (this.resonanceBootRemainingSec === 0 && this.gameState === 'INITIALIZING') {
        this.gameState = 'READY';
        this.refreshAllLabels();
        this.publishSnapshot();
      }
    }

    // State switch contract -> re-expand transient (320ms)
    let stateSwitchContract = 0;
    if (this.stateSwitchRemainingSec > 0) {
      this.stateSwitchRemainingSec = Math.max(0, this.stateSwitchRemainingSec - dt);
      const sp = 1 - this.stateSwitchRemainingSec / (tCfg.stateSwitchDurationMs / 1000);
      stateSwitchContract = Math.sin(sp * Math.PI);
    }

    // Step digit transition flash
    if (this.stepDigitFlashSec > 0) {
      this.stepDigitFlashSec = Math.max(0, this.stepDigitFlashSec - dt);
      if (this.stepDigitFlashSec === 0) {
        this.refreshAllLabels();
      }
    }

    // Occupancy smooth growth / delayed clear retreat
    if (this.occAnimating) {
      if (this.occAnimDelaySec > 0) {
        this.occAnimDelaySec = Math.max(0, this.occAnimDelaySec - dt);
      } else {
        this.occAnimElapsedSec += dt;
        const u = this.occAnimDurationSec > 0
          ? THREE.MathUtils.clamp(this.occAnimElapsedSec / this.occAnimDurationSec, 0, 1)
          : 1;
        const ease = 1 - Math.pow(1 - u, 3);
        const prevInt = Math.round(this.displayedOccupancy);
        this.displayedOccupancy = THREE.MathUtils.lerp(this.occAnimStartVal, this.occAnimTargetVal, ease);
        if (Math.round(this.displayedOccupancy) !== prevInt || u >= 1) {
          this.refreshAllLabels();
        }
        if (u >= 1) {
          this.displayedOccupancy = this.occAnimTargetVal;
          this.occAnimating = false;
        }
      }
    }

    const stabBoost = this.clearStabilizerPulse * 0.48;
    // 1. TL STATE — Breathing Signature
    const periodMs = tCfg.stateBreathingPeriodMs[this.gameState];
    const tlBreath =
      reducedMotion || periodMs <= 0
        ? 0.25
        : 0.5 + 0.5 * Math.sin((this.clockSec * 1000 * Math.PI * 2) / periodMs);
    this.liveBreathing.TL = tlBreath;
    const tlScale = 1 - stateSwitchContract * 0.14 + (tlBreath - 0.5) * 0.04;
    this.fieldMeshes.TL.scale.setScalar(tlScale);
    this.fieldMats.TL.uniforms.uOpacity.value = reveal;
    this.fieldMats.TL.uniforms.uPulse.value =
      (tlBreath - 0.35) * 0.48 + stateSwitchContract * 0.5 + bootBoost + stabBoost;
    this.beamMats.TL.uniforms.uOpacity.value = reveal;
    this.beamMats.TL.uniforms.uPulse.value = (tlBreath - 0.4) * 0.35 + bootBoost + stabBoost * 0.7;
    this.labels.TL.mesh.material.opacity = reveal * (1 - stateSwitchContract * 0.32);

    // 2. TR STEP — Pulse Confirmation
    let trPulseMax = 0;
    for (const r of this.stepPulseRings) {
      if (!r.active) continue;
      if (r.delaySec > 0) {
        r.delaySec = Math.max(0, r.delaySec - dt);
        continue;
      }
      r.elapsedSec += dt;
      const u = r.durationSec > 0 ? THREE.MathUtils.clamp(r.elapsedSec / r.durationSec, 0, 1) : 1;
      const easeOut = 1 - Math.pow(1 - u, 2.6);
      const radius = cfg.fieldRadius * THREE.MathUtils.lerp(0.92, cfg.stepPulseOuterMultiplier, easeOut);
      r.mesh.visible = true;
      r.mesh.scale.set(radius, 1, radius);
      const alpha = Math.sin(Math.min(1, u * 1.15) * Math.PI) * (1 - u * 0.65) * 0.72 * r.strength * reveal;
      r.mesh.material.opacity = Math.max(0, alpha);
      if (alpha > trPulseMax) trPulseMax = alpha;
      if (u >= 1) {
        r.active = false;
        r.mesh.visible = false;
      }
    }
    this.liveBreathing.TR = trPulseMax;
    this.fieldMats.TR.uniforms.uOpacity.value = reveal;
    this.fieldMats.TR.uniforms.uPulse.value = trPulseMax * 0.95 + bootBoost + stabBoost;
    this.beamMats.TR.uniforms.uOpacity.value = reveal;
    this.beamMats.TR.uniforms.uPulse.value = trPulseMax * 0.7 + bootBoost + stabBoost * 0.7;
    this.labels.TR.mesh.material.opacity = reveal;

    // 3. BL OCCUPANCY — Progress Halo (zero red warning; >=75% pressure accent; >=90% subtle micro-breathe)
    const occNorm = THREE.MathUtils.clamp(this.displayedOccupancy / 100, 0, 1);
    const pressureWeight = smoothstep(
      tCfg.occupancyPressureThreshold - 5,
      tCfg.occupancyCriticalThreshold,
      this.displayedOccupancy
    );
    const critBreath =
      !reducedMotion && this.displayedOccupancy >= tCfg.occupancyCriticalThreshold
        ? (0.5 + 0.5 * Math.sin(this.clockSec * Math.PI * 3.2)) * 0.34
        : 0;
    this.liveBreathing.BL = critBreath + pressureWeight * 0.25;
    this.blHaloMat.uniforms.uOpacity.value = reveal;
    this.blHaloMat.uniforms.uProgress.value = occNorm;
    this.blHaloMat.uniforms.uPressure.value = Math.min(1, pressureWeight + critBreath);
    this.fieldMats.BL.uniforms.uOpacity.value = reveal;
    this.fieldMats.BL.uniforms.uPulse.value = pressureWeight * 0.25 + critBreath + bootBoost + stabBoost;
    this.beamMats.BL.uniforms.uOpacity.value = reveal;
    this.beamMats.BL.uniforms.uPulse.value = pressureWeight * 0.2 + bootBoost + stabBoost * 0.7;
    this.labels.BL.mesh.material.opacity = reveal;

    // 4. BR Magnetic Gyroscope V1.0 — mode-driven physics (Human / Q-learning / DeepSeek LLM)
    let targetSpeed = 1.0;
    let targetLift = 0.0;
    let targetFocus = 0.0;

    if (this.mode === 'human') {
      if (this.humanPickingUp) {
        targetSpeed = 2.4;
        targetLift = 0.45;
        targetFocus = 0.45;
      } else {
        targetSpeed = 0.85;
        targetLift = 0.0;
        targetFocus = 0.08;
      }
    } else if (this.aiRunState) {
      const status = this.aiDecision?.status;
      if (this.aiRunState === 'finished' || this.aiRunState === 'failed' || this.aiDecision?.failure) {
        targetSpeed = 0;
      } else if (status === 'queued' || status === 'computing') {
        targetSpeed = status === 'queued' ? 2.1 : this.mode === 'q_learning' ? 4.6 : 4.2;
        targetLift = status === 'queued' ? 0.3 : 0.92;
        targetFocus = status === 'queued' ? 0.4 : 0.88;
      } else {
        targetSpeed = status === 'ready' ? 0.55 : 0.85;
        targetFocus = status === 'ready' ? 0.22 : 0.1;
      }
    } else if (this.mode === 'q_learning') {
      if (this.qDecisionPhase === 'DECIDING') {
        targetSpeed = 4.6;
        targetLift = 1.0;
        targetFocus = 0.92;
      } else {
        targetSpeed = 1.05;
        targetLift = 0.0;
        targetFocus = 0.14;
      }
    } else {
      // DeepSeek LLM Agent event-driven phases
      if (this.llmPhase === 'THINKING') {
        targetSpeed = 4.2;
        targetLift = 0.92;
        targetFocus = 0.88;
      } else if (this.llmPhase === 'VALIDATING') {
        targetSpeed = 2.6;
        targetLift = 0.55;
        targetFocus = 0.98;
      } else if (this.llmPhase === 'RETRYING') {
        targetSpeed = 0.55;
        targetLift = -0.22; // Brief core dip & refocus before resuming
        targetFocus = 0.62;
      } else {
        targetSpeed = 0.95;
        targetLift = 0.0;
        targetFocus = 0.12;
      }
    }

    if (this.gyroConfirmFlashSec > 0) {
      this.gyroConfirmFlashSec = Math.max(0, this.gyroConfirmFlashSec - dt);
    }
    if (this.gyroRetryDipSec > 0) {
      this.gyroRetryDipSec = Math.max(0, this.gyroRetryDipSec - dt);
      targetLift = Math.min(targetLift, -0.22);
      targetSpeed = Math.min(targetSpeed, 0.55);
    }

    const damp = reducedMotion ? 1 : 1 - Math.exp(-dt * 7.5);
    this.gyroSpeedSmooth += (targetSpeed - this.gyroSpeedSmooth) * damp;
    this.gyroLiftSmooth += (targetLift - this.gyroLiftSmooth) * damp;
    this.gyroFocusSmooth += (targetFocus - this.gyroFocusSmooth) * damp;

    const confirmBoost =
      this.gyroConfirmFlashSec > 0
        ? Math.min(1, this.gyroConfirmFlashSec / 0.22) * 0.72
        : 0;

    if (!reducedMotion) {
      // Two counter-rotating ring orbits (opposite directions, non-commensurate speeds)
      this.gyroInnerAngle += dt * 0.62 * this.gyroSpeedSmooth;
      this.gyroOuterAngle -= dt * 0.44 * this.gyroSpeedSmooth;

      // Multi-axis rigid precession of real BR P21 core
      const activeFactor = this.aiRunState && targetSpeed === 0 ? 0 :
        Math.max(0.18, (this.gyroSpeedSmooth - 0.6) * 0.55);
      this.gyroCoreSpinY += dt * 0.36 * this.gyroSpeedSmooth;
      this.gyroCoreSpinX = Math.sin(this.clockSec * 1.15) * 0.14 * activeFactor;
      this.gyroCoreSpinZ = Math.cos(this.clockSec * 0.92) * 0.12 * activeFactor;
    }

    const brHoverY =
      THREE.MathUtils.lerp(0.6, cfg.gyroBaseHoverY, reveal) +
      this.gyroLiftSmooth * cfg.gyroActiveLiftY +
      (reducedMotion ? 0 : Math.sin(this.clockSec * 1.25 + 2.1) * cfg.hoverFloatAmp * 0.85);
    this.liveHoverY.BR = brHoverY;
    this.liveBreathing.BR = this.gyroFocusSmooth + confirmBoost;

    this.gyroAnchorGroup.position.set(
      this.cornerSlots.BR.targetPos.x,
      brHoverY,
      this.cornerSlots.BR.targetPos.z
    );
    this.gyroInnerRing.rotation.set(
      Math.PI * 0.5 + THREE.MathUtils.degToRad(cfg.gyroInnerTiltDeg),
      this.gyroInnerAngle * 0.35,
      this.gyroInnerAngle
    );
    this.gyroOuterRing.rotation.set(
      Math.PI * 0.5 + THREE.MathUtils.degToRad(cfg.gyroOuterTiltDeg),
      -this.gyroOuterAngle * 0.28,
      this.gyroOuterAngle
    );

    for (let i = 0; i < this.gyroRingMats.length; i++) {
      this.gyroRingMats[i].opacity = reveal * (i === 0 ? 0.74 : 0.52);
      this.gyroRingMats[i].envMapIntensity = (i === 0 ? 1.85 : 1.5) * (1 + confirmBoost * 0.7 + this.gyroFocusSmooth * 0.35);
    }

    this.fieldMats.BR.uniforms.uOpacity.value = reveal;
    this.fieldMats.BR.uniforms.uFocus.value = this.gyroFocusSmooth;
    this.fieldMats.BR.uniforms.uPulse.value = confirmBoost + bootBoost + stabBoost;
    this.labels.BR.mesh.material.opacity = reveal;

    // Update front-3 hover heights, conical beam heights, and bottom embedded emitters
    const frontZones: readonly ('TL' | 'TR' | 'BL')[] = ['TL', 'TR', 'BL'];
    for (let idx = 0; idx < frontZones.length; idx++) {
      const z = frontZones[idx];
      const baseTargetY = z === 'BL' ? cfg.opticalFrontHoverY : cfg.opticalHoverY;
      const floatDy = reducedMotion
        ? 0
        : Math.sin(this.clockSec * 1.05 + idx * 2.09) * cfg.hoverFloatAmp;
      const hoverY = THREE.MathUtils.lerp(0.6, baseTargetY, reveal) + floatDy;
      this.liveHoverY[z] = hoverY;
      this.beamMeshes[z].scale.set(1, Math.max(0.1, hoverY - 0.16), 1);

      const eMesh = this.emitterMeshes[z];
      eMesh.position.y = Math.max(0.08, hoverY - 0.18);
      (eMesh.material as THREE.MeshBasicMaterial).opacity =
        reveal * (0.48 + this.liveBreathing[z] * 0.28);
    }

    const brEmit = this.emitterMeshes.BR;
    brEmit.position.y = Math.max(0.08, brHoverY - 0.16);
    (brEmit.material as THREE.MeshBasicMaterial).opacity =
      reveal * (0.48 + this.gyroFocusSmooth * 0.32 + confirmBoost * 0.25);
  }

  /**
   * Computes the reversible live rendered pose for any of the 4 original corner Pieces in `BOARD_STANDBY`.
   * Preserves P2.1 Rev.1 `restOrientation` untouched while layering reversible levitation, 6° schematic cant,
   * and BR multi-axis gyroscope rotation cleanly!
   */
  public evaluateCornerPiecePose(
    slotIndex: number,
    basePos: THREE.Vector3,
    baseRestQuat: THREE.Quaternion,
    reducedMotion: boolean,
    outPos: THREE.Vector3,
    outQuat: THREE.Quaternion
  ): { readonly handled: boolean; readonly envBoost: number } {
    const zone = this.zoneBySlotIndex.get(slotIndex);
    if (!this.active || !zone) {
      return { handled: false, envBoost: 0 };
    }

    const cfg = CORNER_TELEMETRY_CONFIG.worldMapping;
    const revealDurSec = reducedMotion ? 0.14 : CORNER_TELEMETRY_CONFIG.timing.standbyRevealDurationMs / 1000;
    const reveal = revealDurSec > 0 ? smoothstep(0, 1, this.revealElapsedSec / revealDurSec) : 1;

    outPos.set(basePos.x, this.liveHoverY[zone], basePos.z);

    if (zone === 'BR') {
      // Multi-axis rigid gyroscope precession layered reversibly onto P21's neutral restOrientation
      this.gyroEulerScratch.set(
        this.gyroCoreSpinX * reveal,
        this.gyroCoreSpinY * reveal,
        this.gyroCoreSpinZ * reveal,
        'YXZ'
      );
      this.gyroQuatScratch.setFromEuler(this.gyroEulerScratch);
      outQuat.copy(this.gyroQuatScratch).multiply(baseRestQuat).normalize();
      const boost = Math.min(0.95, this.gyroFocusSmooth * 0.42 + (this.gyroConfirmFlashSec > 0 ? 0.48 : 0));
      return { handled: true, envBoost: boost };
    }

    // Front 3 corners: reversible 6° schematic visual cant (inward toward board center for optical poise)
    // NEVER overwrites `PeripheralOrientationRecord.restOrientation`!
    const cantRad = THREE.MathUtils.degToRad(cfg.reversibleVisualCantDeg) * reveal;
    const axisX = zone === 'TL' || zone === 'TR' ? 0.72 : -0.72;
    const axisZ = zone === 'TL' || zone === 'BL' ? -0.69 : 0.69;
    this.cantAxisScratch.set(axisX, 0, axisZ).normalize();
    this.cantQuatScratch.setFromAxisAngle(this.cantAxisScratch, cantRad);
    outQuat.copy(this.cantQuatScratch).multiply(baseRestQuat).normalize();

    const envBoost = Math.min(0.65, this.liveBreathing[zone] * 0.22);
    return { handled: true, envBoost };
  }

  public getDiagnostics(): CornerTelemetryDiagnostics {
    const cfg = CORNER_TELEMETRY_CONFIG.worldMapping;
    const revealDurSec = CORNER_TELEMETRY_CONFIG.timing.standbyRevealDurationMs / 1000;
    const reveal = this.active
      ? revealDurSec > 0
        ? smoothstep(0, 1, this.revealElapsedSec / revealDurSec)
        : 1
      : 0;
    const zones: readonly ('TL' | 'TR' | 'BL' | 'BR')[] = ['TL', 'TR', 'BL', 'BR'];
    const roleMap: Record<'TL' | 'TR' | 'BL' | 'BR', string> = {
      TL: 'STATE',
      TR: 'STEP',
      BL: 'OCCUPANCY',
      BR: this.mode === 'human' ? 'HUMAN_REMAINING' : 'AI_DECISION_GYRO',
    };

    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    return {
      active: this.active,
      revealProgress: r3(reveal),
      snapshot: this.getSnapshot(),
      corners: zones.map((z) => ({
        zone: z,
        pieceId: this.cornerSlots[z].pieceId,
        role: roleMap[z],
        liveHoverY: r3(this.liveHoverY[z]),
        reversibleCantDeg: z === 'BR' ? 0 : r3(cfg.reversibleVisualCantDeg * reveal),
        fieldRadiusWorld: cfg.fieldRadius,
        outerEffectRadiusWorld:
          z === 'TR'
            ? r3(cfg.fieldRadius * cfg.stepPulseOuterMultiplier)
            : z === 'BR'
              ? cfg.gyroOuterOrbitRadius
              : r3(cfg.fieldRadius * 1.06),
        displayPrimary: this.liveDisplayPrimary[z],
        displaySecondary: this.liveDisplaySecondary[z],
        breathingAmplitude: r3(this.liveBreathing[z]),
      })),
      gyro: {
        innerRingRadius: cfg.gyroInnerOrbitRadius,
        outerRingRadius: cfg.gyroOuterOrbitRadius,
        innerAngleRad: r3(this.gyroInnerAngle),
        outerAngleRad: r3(this.gyroOuterAngle),
        coreLiftOffsetY: r3(this.gyroLiftSmooth * cfg.gyroActiveLiftY),
        speedMultiplier: r3(this.gyroSpeedSmooth),
      },
    };
  }

  public dispose(): void {
    this.disposed = true;
    for (const g of this.geometriesToDispose) g.dispose();
    for (const m of this.materialsToDispose) m.dispose();
    for (const t of this.texturesToDispose) t.dispose();
    void this.restQuatByZone;
  }
}
