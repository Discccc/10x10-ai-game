import * as THREE from 'three';
import type { BlueprintPiece, MaterialTier, ReliefTier } from './wallBlueprint';

export type WallState =
  | 'WALL_IDLE'
  | 'WALL_DECONSTRUCTING'
  | 'WALL_DECONSTRUCTED'
  | 'CLUSTER_FORMING'
  | 'CLUSTER_IDLE'
  | 'CLUSTER_EXPANDING'
  | 'CLUSTER_EXPANDED'
  | 'MODE_RETURNING'
  | 'MODE_PANEL_OPEN'
  | 'EVOLUTION_SCAN_ENTER'
  | 'EVOLUTION_LAB'
  | 'EVOLUTION_SCAN_EXIT'
  | 'EVOLUTION_HANDOFF'
  | 'LLM_SCAN_ENTER'
  | 'LLM_STUDIO'
  | 'LLM_SCAN_EXIT'
  | 'LLM_HANDOFF'
  | 'PHASE2_TRANSITIONING'
  | 'PHASE2_HANDOFF'
  | 'BOARD_CONSTRUCTING'
  | 'BOARD_STANDBY'
  | 'RESONANCE_BOOT'
  | 'OPTICAL_FABRICATION'
  | 'GAME_READY'
  | 'TERMINAL_ASCENSION'
  | 'RESULT_TRANSITION'
  | 'RESULT_IDLE'
  | 'RESULT_EXIT_TRANSITION'
  | 'WALL_RECONSTRUCTING';

export interface DeconstructOrigin {
  readonly pieceId: string;
  readonly pointLocal: readonly [number, number, number];
}

export interface PieceSpatialSnapshot {
  readonly id: string;
  readonly cellCount: number;
  readonly materialTier: MaterialTier;
  readonly reliefTier: ReliefTier;
  readonly boundingRadius: number;
  readonly wallPosition: readonly [number, number, number];
  readonly currentPosition: readonly [number, number, number];
  readonly currentRotation: readonly [number, number, number];
  readonly currentQuaternion: readonly [number, number, number, number];
}

export interface PiecePlanInput {
  readonly piece: BlueprintPiece;
  readonly baseX: number;
  readonly baseY: number;
  readonly baseZ: number;
  readonly boundingRadius: number;
  readonly currentPos: THREE.Vector3;
  readonly currentRot: THREE.Euler;
  readonly currentEnvBoost: number;
}

export interface PieceDeconstructPlan {
  readonly pieceId: string;
  readonly distance: number;
  readonly delay: number;
  readonly duration: number;
  readonly isOrigin: boolean;
  readonly startPos: THREE.Vector3;
  readonly controlPos: THREE.Vector3;
  readonly endPos: THREE.Vector3;
  readonly startRot: THREE.Euler;
  readonly peakRot: THREE.Euler;
  readonly endRot: THREE.Euler;
  readonly startEnvBoost: number;
}

export interface RippleChoreography {
  readonly origin: DeconstructOrigin;
  readonly plans: readonly PieceDeconstructPlan[];
  readonly totalDuration: number;
  readonly maxDistance: number;
  readonly maxDelay: number;
  readonly reducedMotion: boolean;
}

export const CAMERA_PULLBACK_RATIO = 0.34;
const PROPAGATION_EXPONENT = 0.92;
const PROPAGATION_FACTOR = 0.086; // seconds per curved distance unit
const RELAXATION_ITERATIONS = 42;
const SAFE_BOUND_X = 6.95;
const SAFE_BOUND_Y = 4.6;
const SAFE_BOUND_Z_MIN = -2.55;
const SAFE_BOUND_Z_MAX = 2.45;

/** Deterministic FNV-1a hash in [0, 1) keyed by piece ID + salt (no Math.random). */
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

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Architectural weighted ease:
 * - C1 smooth onset over the opening wave break (zero jerky velocity step)
 * - Brisk structural release followed by long, damped industrial deceleration.
 */
export function architecturalEase(u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const smoothOnset = u * u * (3 - 2 * u);
  const dampedTail = 1 - Math.pow(1 - u, 3.35);
  const blend = smoothstep(0, 0.24, u);
  return smoothOnset * (1 - blend) + dampedTail * blend;
}

/**
 * Computes a complete, deterministic, collision-relaxed 3D ripple deconstruction
 * plan for ALL N pieces from the actual raycasted click point.
 */
export function buildRippleChoreography(
  inputs: readonly PiecePlanInput[],
  originPieceId: string,
  originLocal: THREE.Vector3,
  reducedMotion: boolean
): RippleChoreography {
  const count = inputs.length;
  const distances: number[] = new Array(count);
  const endPositions: THREE.Vector3[] = new Array(count);
  const masses: number[] = new Array(count);

  let maxDistance = 0;

  for (let i = 0; i < count; i++) {
    const item = inputs[i];
    const isOrigin = item.piece.id === originPieceId;
    const dx = item.baseX - originLocal.x;
    const dy = item.baseY - originLocal.y;
    const dist = isOrigin ? 0 : Math.hypot(dx, dy);
    distances[i] = dist;
    if (dist > maxDistance) maxDistance = dist;

    // Physical weight scales cleanly with cell count (1..6 cells)
    const massNorm = THREE.MathUtils.clamp((item.piece.cells.length - 1) / 5, 0, 1);
    const mass = 0.72 + massNorm * 0.78;
    masses[i] = mass;

    // Direction away from click point (wave direction) and from wall center (composition anchor)
    const clickLen = Math.hypot(dx, dy);
    const clickDirX = clickLen > 0.001 ? dx / clickLen : (deterministicUnit(item.piece.id, 11) - 0.5) * 0.6;
    const clickDirY = clickLen > 0.001 ? dy / clickLen : (deterministicUnit(item.piece.id, 17) - 0.5) * 0.6;

    const centerLen = Math.hypot(item.baseX, item.baseY);
    const centerDirX = centerLen > 0.001 ? item.baseX / centerLen : clickDirX;
    const centerDirY = centerLen > 0.001 ? item.baseY / centerLen : clickDirY;

    // Preserve centered sculptural composition while opening spacious horizontal breathing room
    const spreadScaleX = reducedMotion ? 1.12 : 1.24 + (1 - massNorm) * 0.085;
    const spreadScaleY = reducedMotion ? 1.04 : 1.07 + (1 - massNorm) * 0.045;
    const radialNudge = reducedMotion ? 0.12 : (0.36 + (1 - massNorm) * 0.24) * (isOrigin ? 0.22 : 1);

    let tx = item.baseX * spreadScaleX + (clickDirX * 0.42 + centerDirX * 0.58) * radialNudge;
    let ty = item.baseY * spreadScaleY + (clickDirY * 0.32 + centerDirY * 0.68) * radialNudge * 0.52;

    // Intentional 3D depth stratification (foreground hero near wave, midground core, deep anchors)
    const reliefBias = (item.piece.reliefTier - 1) * 0.72;
    const waveProximityLift = Math.exp(-dist / 4.2) * (isOrigin ? 1.25 : 0.92);
    const materialDepthBias =
      item.piece.materialTier === 'ceramic'
        ? 0.48
        : item.piece.materialTier === 'glass'
          ? 0.25
          : item.piece.materialTier === 'obsidian'
            ? -0.42
            : 0.0;
    const hashDepth = (deterministicUnit(item.piece.id, 29) - 0.5) * 1.35;

    let tz = reliefBias + waveProximityLift + materialDepthBias + hashDepth;
    if (reducedMotion) tz *= 0.48;

    tx = THREE.MathUtils.clamp(tx, -SAFE_BOUND_X, SAFE_BOUND_X);
    ty = THREE.MathUtils.clamp(ty, -SAFE_BOUND_Y, SAFE_BOUND_Y);
    tz = THREE.MathUtils.clamp(tz, SAFE_BOUND_Z_MIN, SAFE_BOUND_Z_MAX);

    endPositions[i] = new THREE.Vector3(tx, ty, tz);
  }

  // Deterministic pairwise sphere-relaxation pass to eliminate overlapping / clipping in target state
  for (let iter = 0; iter < RELAXATION_ITERATIONS; iter++) {
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const pi = endPositions[i];
        const pj = endPositions[j];
        const dx = pj.x - pi.x;
        const dy = pj.y - pi.y;
        const dz = pj.z - pi.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        const minSep =
          (inputs[i].boundingRadius + inputs[j].boundingRadius) * 0.88 +
          (reducedMotion ? 0.2 : 0.34);

        if (distSq < minSep * minSep) {
          const dist = Math.sqrt(Math.max(distSq, 1e-6));
          const overlap = (minSep - dist) * 0.52;
          const nx = dist > 1e-4 ? dx / dist : 0.7;
          const ny = dist > 1e-4 ? dy / dist : 0.5;
          const nz = dist > 1e-4 ? dz / dist : 0.5;

          const invMi = 1 / masses[i];
          const invMj = 1 / masses[j];
          const invSum = invMi + invMj;
          const wi = invMi / invSum;
          const wj = invMj / invSum;

          pi.x = THREE.MathUtils.clamp(pi.x - nx * overlap * wi, -SAFE_BOUND_X, SAFE_BOUND_X);
          pi.y = THREE.MathUtils.clamp(pi.y - ny * overlap * wi, -SAFE_BOUND_Y, SAFE_BOUND_Y);
          pi.z = THREE.MathUtils.clamp(
            pi.z - nz * overlap * wi * 0.9,
            SAFE_BOUND_Z_MIN,
            SAFE_BOUND_Z_MAX
          );

          pj.x = THREE.MathUtils.clamp(pj.x + nx * overlap * wj, -SAFE_BOUND_X, SAFE_BOUND_X);
          pj.y = THREE.MathUtils.clamp(pj.y + ny * overlap * wj, -SAFE_BOUND_Y, SAFE_BOUND_Y);
          pj.z = THREE.MathUtils.clamp(
            pj.z + nz * overlap * wj * 0.9,
            SAFE_BOUND_Z_MIN,
            SAFE_BOUND_Z_MAX
          );
        }
      }
    }
  }

  const plans: PieceDeconstructPlan[] = new Array(count);
  let totalDuration = 0;
  let maxDelay = 0;

  for (let i = 0; i < count; i++) {
    const item = inputs[i];
    const isOrigin = item.piece.id === originPieceId;
    const dist = distances[i];
    const massNorm = THREE.MathUtils.clamp((item.piece.cells.length - 1) / 5, 0, 1);

    const hDelay = deterministicUnit(item.piece.id, 37) - 0.5;
    const hSwirl = deterministicUnit(item.piece.id, 53) - 0.5;
    const hRotX = deterministicUnit(item.piece.id, 71) - 0.5;
    const hRotY = deterministicUnit(item.piece.id, 89) - 0.5;
    const hRotZ = deterministicUnit(item.piece.id, 107) - 0.5;

    let delay = 0;
    let duration = 0.28;

    if (reducedMotion) {
      delay = isOrigin ? 0 : dist * 0.012;
      duration = 0.28;
    } else {
      delay = isOrigin
        ? 0
        : Math.max(0.04, Math.pow(dist, PROPAGATION_EXPONENT) * PROPAGATION_FACTOR + hDelay * 0.032);
      // Nimble small pieces release faster; 5–6 cell monoliths carry heavier industrial inertia
      duration = 0.94 + massNorm * 0.26;
    }

    if (delay > maxDelay) maxDelay = delay;
    if (delay + duration > totalDuration) totalDuration = delay + duration;

    const startPos = item.currentPos.clone();
    const endPos = endPositions[i];

    // Curved 3D quadratic Bézier control point: forward wave crest + tangential arc
    const dx = item.baseX - originLocal.x;
    const dy = item.baseY - originLocal.y;
    const dLen = Math.hypot(dx, dy);
    const radialX = dLen > 0.001 ? dx / dLen : 0;
    const radialY = dLen > 0.001 ? dy / dLen : 0;
    const tangX = -radialY;
    const tangY = radialX;

    // Attenuate forward crest slightly on outer top/bottom edge blocks so corner waves never clip viewport edges
    const edgeGuard = 1 - smoothstep(3.0, 4.6, Math.abs(item.baseY)) * 0.36;
    const waveCrestZ = reducedMotion
      ? 0.16
      : (isOrigin ? 1.48 : 0.98 + Math.exp(-dist / 5.5) * 0.68) *
        (1.06 - massNorm * 0.22) *
        edgeGuard;
    const tangentArc = reducedMotion ? 0 : hSwirl * (0.56 - massNorm * 0.2);

    const controlX = THREE.MathUtils.clamp(
      (startPos.x + endPos.x) * 0.5 + radialX * (reducedMotion ? 0.04 : 0.34) + tangX * tangentArc,
      -SAFE_BOUND_X,
      SAFE_BOUND_X
    );
    const controlY = THREE.MathUtils.clamp(
      (startPos.y + endPos.y) * 0.5 + radialY * (reducedMotion ? 0.02 : 0.18) + tangY * tangentArc * 0.5,
      -SAFE_BOUND_Y,
      SAFE_BOUND_Y
    );
    const controlPos = new THREE.Vector3(
      controlX,
      controlY,
      Math.max(startPos.z, endPos.z) + waveCrestZ
    );

    // Restrained multi-axis rotation: peels slightly away from wavefront, then settles to poised 3D angle
    const rotScale = (reducedMotion ? 0.28 : 1.0) * (1.12 - massNorm * 0.42);
    const peelTiltX = radialY * 0.24 * rotScale;
    const peelTiltY = -radialX * 0.24 * rotScale;

    const startRot = item.currentRot.clone();
    const peakRot = new THREE.Euler(
      startRot.x + peelTiltX + (isOrigin ? 0.16 : hRotX * 0.22) * rotScale,
      startRot.y + peelTiltY + (isOrigin ? -0.14 : hRotY * 0.22) * rotScale,
      startRot.z + hRotZ * 0.14 * rotScale
    );
    const endRot = new THREE.Euler(
      (peelTiltX * 0.55 + hRotX * 0.42) * rotScale,
      (peelTiltY * 0.55 + hRotY * 0.44) * rotScale,
      hRotZ * 0.22 * rotScale
    );

    plans[i] = {
      pieceId: item.piece.id,
      distance: dist,
      delay,
      duration,
      isOrigin,
      startPos,
      controlPos,
      endPos,
      startRot,
      peakRot,
      endRot,
      startEnvBoost: item.currentEnvBoost,
    };
  }

  return {
    origin: {
      pieceId: originPieceId,
      pointLocal: [originLocal.x, originLocal.y, originLocal.z],
    },
    plans,
    totalDuration,
    maxDistance,
    maxDelay,
    reducedMotion,
  };
}

/**
 * Evaluates a piece's 3D curved arc position, rotation, and subtle bevel-catch sheen
 * at global animation time `elapsed` without allocating temporary objects.
 */
export function evaluatePieceDeconstruction(
  plan: PieceDeconstructPlan,
  elapsed: number,
  reducedMotion: boolean,
  outPosition: THREE.Vector3,
  outRotation: THREE.Euler
): { readonly progress: number; readonly envBoost: number } {
  const rawU = (elapsed - plan.delay) / plan.duration;
  const u = THREE.MathUtils.clamp(rawU, 0, 1);
  const t = reducedMotion ? u * u * (3 - 2 * u) : architecturalEase(u);
  const oneMinusT = 1 - t;

  // Quadratic Bézier position: (1-t)^2 * P0 + 2(1-t)t * P1 + t^2 * P2
  const w0 = oneMinusT * oneMinusT;
  const w1 = 2 * oneMinusT * t;
  const w2 = t * t;

  outPosition.set(
    w0 * plan.startPos.x + w1 * plan.controlPos.x + w2 * plan.endPos.x,
    w0 * plan.startPos.y + w1 * plan.controlPos.y + w2 * plan.endPos.y,
    w0 * plan.startPos.z + w1 * plan.controlPos.z + w2 * plan.endPos.z
  );

  // Quadratic Bézier Euler interpolation for natural peel-then-settle angular motion
  outRotation.set(
    w0 * plan.startRot.x + w1 * plan.peakRot.x + w2 * plan.endRot.x,
    w0 * plan.startRot.y + w1 * plan.peakRot.y + w2 * plan.endRot.y,
    w0 * plan.startRot.z + w1 * plan.peakRot.z + w2 * plan.endRot.z
  );

  // Subtle neutral bevel reflection catch as the wavefront releases each block
  const releaseCarry = plan.startEnvBoost * Math.pow(1 - t, 2);
  const waveCrest =
    u > 0 && u < 0.55 && !reducedMotion
      ? Math.sin((u / 0.55) * Math.PI) * (plan.isOrigin ? 0.52 : 0.28)
      : 0;
  const envBoost = Math.min(1, releaseCarry + waveCrest);

  return { progress: u, envBoost };
}

export interface PieceReconstructInput {
  readonly piece: BlueprintPiece;
  readonly baseX: number;
  readonly baseY: number;
  readonly baseZ: number;
  readonly currentPos: THREE.Vector3;
  readonly currentQuat: THREE.Quaternion;
  readonly currentEnvBoost: number;
}

export interface PieceReconstructPlan {
  readonly pieceId: string;
  readonly delay: number;
  readonly duration: number;
  readonly displacement: number;
  readonly startPos: THREE.Vector3;
  readonly ctrl1: THREE.Vector3;
  readonly ctrl2: THREE.Vector3;
  readonly endPos: THREE.Vector3;
  readonly startQuat: THREE.Quaternion;
  readonly startEnvBoost: number;
}

export interface ReverseReconstructionPlan {
  readonly plans: readonly PieceReconstructPlan[];
  readonly totalDuration: number;
  readonly reducedMotion: boolean;
}

const IDENTITY_QUAT = new THREE.Quaternion();

/**
 * Precision mechanical assembly curve (C2-smooth asymmetric quintic):
 * - Beat 1 (0.00 -> 0.22): Soft zero-velocity convergence onset (gathering momentum without jerk)
 * - Beat 2 (0.22 -> 0.72): Graceful, readable weighted 3D curved travel (no rush/snap)
 * - Beat 4 (0.72 -> 1.00): Long, heavily damped zero-bounce mechanical lock into the 10×10 socket
 */
export function assemblyEase(u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const p = Math.pow(u, 0.82);
  return p * p * p * (p * (p * 6 - 15) + 10);
}

/**
 * Builds an arbitrary-pose Reverse Reconstruction plan for ALL N pieces from their
 * live runtime positions and quaternions (supporting full deconstructed state,
 * mid-deconstruction interrupts, and future F1.3 floating/rotating poses).
 */
export function buildReverseReconstruction(
  inputs: readonly PieceReconstructInput[],
  reducedMotion: boolean,
  fromMidFlight = false
): ReverseReconstructionPlan {
  const count = inputs.length;
  const plans: PieceReconstructPlan[] = new Array(count);

  let maxRadial = 0;
  let maxDisp = 0;
  for (let i = 0; i < count; i++) {
    const item = inputs[i];
    const r = Math.hypot(item.baseX, item.baseY);
    if (r > maxRadial) maxRadial = r;
    const d = Math.hypot(
      item.currentPos.x - item.baseX,
      item.currentPos.y - item.baseY,
      item.currentPos.z - item.baseZ
    );
    if (d > maxDisp) maxDisp = d;
  }

  // Scale global timing gracefully when interrupting mid-deconstruction with small displacement
  const interruptScale = maxDisp > 0.01 ? THREE.MathUtils.clamp(maxDisp / 2.6, 0.5, 1.0) : 0.45;
  let totalDuration = 0;

  for (let i = 0; i < count; i++) {
    const item = inputs[i];
    const endPos = new THREE.Vector3(item.baseX, item.baseY, item.baseZ);
    const startPos = item.currentPos.clone();
    const startQuat = item.currentQuat.clone().normalize();

    const dx = endPos.x - startPos.x;
    const dy = endPos.y - startPos.y;
    const dz = endPos.z - startPos.z;
    const disp = Math.hypot(dx, dy, dz);
    const dispNorm = THREE.MathUtils.clamp(disp / 3.2, 0, 1);

    // Measure angular separation from identity quaternion so rotated-in-place pieces still animate smoothly
    const angleFromIdentity = 2 * Math.acos(THREE.MathUtils.clamp(Math.abs(startQuat.w), 0, 1));
    const motionAmount = Math.max(dispNorm, THREE.MathUtils.clamp(angleFromIdentity / 0.6, 0, 1));

    const massNorm = THREE.MathUtils.clamp((item.piece.cells.length - 1) / 5, 0, 1);
    const radialNorm = maxRadial > 0.001 ? Math.hypot(item.baseX, item.baseY) / maxRadial : 0;
    const depthNorm = THREE.MathUtils.clamp((startPos.z - item.baseZ + 2.5) / 5.0, 0, 1);
    const hDelay = deterministicUnit(item.piece.id, 131) - 0.5;
    const hArc = deterministicUnit(item.piece.id, 149) - 0.5;

    let delay = 0;
    let duration = 0.28;

    if (reducedMotion) {
      delay = radialNorm * 0.06 * interruptScale;
      duration = 0.28;
    } else {
      // Deep & core structural pieces start gathering first; foreground & perimeter blocks sweep cleanly in around them.
      // When interrupting mid-deconstruction, compress onset stagger so airborne pieces reverse immediately without pausing.
      const staggerScale = fromMidFlight ? 0.36 : 1.0;
      const rawDelay =
        (radialNorm * 0.2 + depthNorm * 0.075 + (1 - massNorm) * 0.045 + hDelay * 0.024) *
        interruptScale *
        staggerScale;
      delay = Math.max(0, rawDelay);
      // Heavy 5–6 cell monoliths carry statelier momentum; smaller blocks feel lighter & crisper
      const baseDur = 1.04 + massNorm * 0.24;
      duration = baseDur * (0.7 + 0.3 * motionAmount) * (0.76 + 0.24 * interruptScale);
    }

    if (delay + duration > totalDuration) {
      totalDuration = delay + duration;
    }

    // Pieces already seated in the wall (e.g. untouched far corners during mid-flight interrupt) stay rock-solid
    const moveMask = smoothstep(0.015, 0.32, disp);

    // Perpendicular lateral curve direction in XY for organic 3D arc (not rigid straight translation)
    const xyLen = Math.hypot(dx, dy);
    const perpX = xyLen > 0.01 ? -dy / xyLen : 0;
    const perpY = xyLen > 0.01 ? dx / xyLen : 0;
    const lateralCurve = reducedMotion ? 0 : hArc * (0.64 - massNorm * 0.2) * dispNorm * moveMask;

    // Beat 4 seating approach corridor: hover slightly in front (+Z) of exact target socket
    // so the final 25% slides straight down into the chamfered 10×10 seam cleanly.
    const approachZ = reducedMotion
      ? 0.08 * dispNorm * moveMask
      : (0.4 + (1 - massNorm) * 0.2 + radialNorm * 0.16) * (0.28 + 0.72 * dispNorm) * moveMask;

    // Beat 1 convergence control point: preserves current Z stratum while bending smoothly inward
    const ctrl1 = new THREE.Vector3(
      startPos.x + dx * 0.26 + perpX * lateralCurve,
      startPos.y + dy * 0.26 + perpY * lateralCurve,
      startPos.z + (approachZ - startPos.z) * 0.25 + (reducedMotion ? 0 : 0.24 * dispNorm * moveMask)
    );

    // Beat 2→4 seating alignment control point: nearly aligned over (baseX, baseY) along +Z
    const ctrl2 = new THREE.Vector3(
      endPos.x - dx * 0.06 + perpX * lateralCurve * 0.16,
      endPos.y - dy * 0.06 + perpY * lateralCurve * 0.16,
      endPos.z + approachZ
    );

    plans[i] = {
      pieceId: item.piece.id,
      delay,
      duration,
      displacement: disp,
      startPos,
      ctrl1,
      ctrl2,
      endPos,
      startQuat,
      startEnvBoost: item.currentEnvBoost,
    };
  }

  // Ensure minimum coherent assembly duration even on very early interrupts
  totalDuration = Math.max(totalDuration, reducedMotion ? 0.28 : 0.72);

  return {
    plans,
    totalDuration,
    reducedMotion,
  };
}

/**
 * Evaluates a piece's Reverse Reconstruction cubic Bézier position, shortest-arc
 * quaternion alignment, and subtle final-lock bevel catch without heap allocations.
 */
export function evaluatePieceReconstruction(
  plan: PieceReconstructPlan,
  elapsed: number,
  reducedMotion: boolean,
  outPosition: THREE.Vector3,
  outQuaternion: THREE.Quaternion
): { readonly progress: number; readonly envBoost: number } {
  const rawU = plan.duration > 0 ? (elapsed - plan.delay) / plan.duration : 1;
  const u = THREE.MathUtils.clamp(rawU, 0, 1);
  const t = reducedMotion ? u * u * (3 - 2 * u) : assemblyEase(u);

  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const b0 = mt2 * mt;
  const b1 = 3 * mt2 * t;
  const b2 = 3 * mt * t2;
  const b3 = t2 * t;

  // Cubic Bézier: (1-t)^3 P0 + 3(1-t)^2 t C1 + 3(1-t) t^2 C2 + t^3 P3
  outPosition.set(
    b0 * plan.startPos.x + b1 * plan.ctrl1.x + b2 * plan.ctrl2.x + b3 * plan.endPos.x,
    b0 * plan.startPos.y + b1 * plan.ctrl1.y + b2 * plan.ctrl2.y + b3 * plan.endPos.y,
    b0 * plan.startPos.z + b1 * plan.ctrl1.z + b2 * plan.ctrl2.z + b3 * plan.endPos.z
  );

  // Align orientation completely slightly before final Z seating (u -> 0.88) via shortest-arc slerp
  const rotRaw = THREE.MathUtils.clamp(u / 0.88, 0, 1);
  const rotT = reducedMotion
    ? rotRaw * rotRaw * (3 - 2 * rotRaw)
    : assemblyEase(rotRaw);
  outQuaternion.copy(plan.startQuat).slerp(IDENTITY_QUAT, rotT);

  // Carry over any initial sheen smoothly, plus a whisper-subtle neutral rim catch at mechanical lock
  const carry = plan.startEnvBoost * mt2;
  const seatCatch =
    !reducedMotion && plan.displacement > 0.2 && u > 0.72 && u < 1.0
      ? Math.sin(((u - 0.72) / 0.28) * Math.PI) * 0.2
      : 0;
  const envBoost = Math.min(1, carry + seatCatch);

  return { progress: u, envBoost };
}
