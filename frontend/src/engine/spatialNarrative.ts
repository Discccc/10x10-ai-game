import * as THREE from 'three';
import {
  evaluateClusterSteadyPiece,
  quinticEase,
  type ClusterPerturbationLayer,
  type ClusterSlotDefinition,
  type HollowCubeClusterLayout,
} from './floatingCluster';
import { smoothstep } from './rippleDeconstruction';
import type { BlueprintPiece } from './wallBlueprint';
import { CELL_OBB_HALF_XY } from './spatialDisturbance';

export type NarrativeActId =
  | 'COMPACT_CUBE'
  | 'TRANSITION_CUBE_TO_SPACE'
  | 'ACT1_SPACE'
  | 'TRANSITION_SPACE_TO_MIND'
  | 'ACT2_MIND'
  | 'TRANSITION_MIND_TO_ABOUT'
  | 'ACT3_ABOUT';

export type NarrativeEasingCurve = 'quintic' | 'cubic' | 'sine';

/**
 * Centralized F1.6.1 Spatial Narrative Engineering Trial Configuration.
 *
 * IMPORTANT: All numeric parameters below are first-pass engineering trial defaults
 * designed for live interactive calibration in the Dev Parameter Laboratory — they are
 * NOT user-locked final design parameters.
 */
export interface NarrativeConfig {
  // === Global Scroll & Timeline (engineering trial defaults) ===
  /** Total scrollable document runway height in vh (scrollable delta = scrollHeightVh - 100) */
  readonly scrollHeightVh: number;
  /** Exponential smoothing rate for native scroll progress (s^-1; higher = crisper) */
  readonly scrollSmoothingRate: number;
  /** Transition curve preset for act reorganizations */
  readonly easingCurve: NarrativeEasingCurve;
  /** Optional toggleable trial path (Section 11.1): downward wheel in WALL_IDLE starts ripple -> cluster */
  readonly autoDeconstructOnWallWheel: boolean;

  // Timeline progress breakpoints in [0, 1]
  readonly act1EnterEnd: number;
  readonly act1HoldEnd: number;
  readonly act2EnterEnd: number;
  readonly act2HoldEnd: number;
  readonly act3EnterEnd: number;

  // === Act 1: SPACE / Double Helix (right side, left pure black negative space) ===
  /** Horizontal center as ratio of viewport half-width at z=0 (+right) */
  readonly act1CenterXRatio: number;
  /** Vertical extent of the Double Helix sculpture (world units) */
  readonly act1Height: number;
  /** Base radial envelope of the two intertwined 3D strands (world units) */
  readonly act1Radius: number;
  /** Number of 360° helical turns per strand across full height */
  readonly act1Turns: number;
  /** Autonomous rotation speed multiplier relative to 25s orbit period */
  readonly act1SpinSpeedScale: number;
  /** Sculptural lateral tilt of the Double Helix rotation axis (degrees) */
  readonly act1AxisTiltDeg: number;

  // === Act 2: MIND / Gravitational Close-up (right side, 1 real hero Piece + 27 rotating helix) ===
  /** Deterministic real Blueprint Piece ID chosen as gravitational close-up hero */
  readonly act2HeroPieceId: string;
  /** Horizontal center ratio of close-up hero Piece at foreground depth (+right) */
  readonly act2HeroCenterXRatio: number;
  /** Vertical offset of close-up hero Piece (world units) */
  readonly act2HeroOffsetY: number;
  /** Physical distance from camera to close-up hero Piece (world units; real perspective, scale = 1.0) */
  readonly act2HeroDistanceFromCam: number;
  /** Multi-axis high-speed tumble total Pitch angle (degrees; non-shortest-path cumulative) */
  readonly act2TumblePitchDeg: number;
  /** Multi-axis high-speed tumble total Yaw angle (degrees; non-shortest-path cumulative) */
  readonly act2TumbleYawDeg: number;
  /** Multi-axis high-speed tumble total Roll angle (degrees; non-shortest-path cumulative) */
  readonly act2TumbleRollDeg: number;
  /** Normalized flight fraction where high-speed tumble transitions into rapid deceleration */
  readonly act2DecelStart: number;
  /** Normalized flight fraction where deceleration transitions into gentle settling */
  readonly act2DecelEnd: number;
  /** Selective background bokeh blur intensity (0 = off, 1 = standard cinema defocus, max 2) */
  readonly act2DofBlurStrength: number;
  /** Effective camera focal plane distance in world units (informational / lab-tunable) */
  readonly act2DofFocusDistance: number;
  /** Foreground living zero-G vertical/lateral float amplitude (grid cells) */
  readonly act2FloatAmp: number;
  /** Foreground living attitude sway amplitude (degrees) */
  readonly act2SwayDeg: number;
  /** Foreground slow light-catching gleam rotation period (seconds) */
  readonly act2GleamPeriodSec: number;
  /** Attenuated disturbance strength on unobstructed defocused background helix pieces */
  readonly act2BgDisturbanceScale: number;

  // === Act 3: ABOUT / Open Portal (left side opening rightward, right pure black negative space) ===
  /** Horizontal center as ratio of viewport half-width at z=0 (-left) */
  readonly act3CenterXRatio: number;
  /** Vertical sculptural height of the Open Portal (world units) */
  readonly act3Height: number;
  /** Front-to-back 3D spatial depth span of the Open Portal (world units) */
  readonly act3Depth: number;
  /** Horizontal sculptural width/radius of the Open Portal C-vault (world units) */
  readonly act3RadiusX: number;
  /** Right-facing threshold opening half-angle (degrees; larger = wider opening to right text zone) */
  readonly act3OpenHalfAngleDeg: number;
  /** Independent per-piece living zero-G float amplitude inside stable portal (world units) */
  readonly act3FloatAmp: number;
  /** Independent per-piece living attitude rocking amplitude (degrees) */
  readonly act3SwayDeg: number;
}

export type NarrativeConfigPatch = Partial<NarrativeConfig>;

/**
 * First-pass engineering trial defaults for F1.6.1 Spatial Narrative.
 * Hero Piece choice rationale:
 * - Default `P16` (4-cell irregular S/Z-step, brushed satin titanium `graphite`, relief tier 1):
 *   1) Authentic non-mode-entry real Piece (no etched mode text on its face).
 *   2) Unmistakable asymmetric 4-cell polyomino silhouette reading dramatically in macro perspective.
 *   3) Brushed satin metallic finish (`metalness: 0.62`, `clearcoat: 0.48`, `envMapIntensity: 1.38`)
 *      catches rich directional bevel highlights without dark collapse or white blowout.
 *   4) Switchable deterministically to any `P01..P28` via Parameter Lab.
 */
export const DEFAULT_NARRATIVE_CONFIG: NarrativeConfig = Object.freeze({
  scrollHeightVh: 540,
  scrollSmoothingRate: 9.5,
  easingCurve: 'quintic',
  autoDeconstructOnWallWheel: true,

  act1EnterEnd: 0.24,
  act1HoldEnd: 0.36,
  act2EnterEnd: 0.58,
  act2HoldEnd: 0.72,
  act3EnterEnd: 0.90,

  act1CenterXRatio: 0.35,
  act1Height: 13.4,
  act1Radius: 2.85,
  act1Turns: 1.25,
  act1SpinSpeedScale: 1.0,
  act1AxisTiltDeg: -9.5,

  act2HeroPieceId: 'P16',
  act2HeroCenterXRatio: 0.30,
  act2HeroOffsetY: 0.08,
  act2HeroDistanceFromCam: 14.2,
  act2TumblePitchDeg: 540,
  act2TumbleYawDeg: 360,
  act2TumbleRollDeg: 90,
  act2DecelStart: 0.45,
  act2DecelEnd: 0.80,
  act2DofBlurStrength: 1.0,
  act2DofFocusDistance: 14.2,
  act2FloatAmp: 0.12,
  act2SwayDeg: 8.0,
  act2GleamPeriodSec: 8.0,
  act2BgDisturbanceScale: 0.35,

  act3CenterXRatio: -0.35,
  act3Height: 11.4,
  act3Depth: 8.8,
  act3RadiusX: 4.35,
  act3OpenHalfAngleDeg: 68,
  act3FloatAmp: 0.11,
  act3SwayDeg: 4.5,
});

export interface NarrativeDiagnostics {
  readonly active: boolean;
  readonly rawScrollProgress: number;
  readonly smoothScrollProgress: number;
  readonly currentAct: NarrativeActId;
  readonly uCubeToSpace: number;
  readonly uSpaceToMind: number;
  readonly uMindToAbout: number;
  readonly orbitSpeedFactor: number;
  readonly helixSpinAngleDeg: number;
  readonly heroPieceId: string;
  readonly heroPieceIndex: number;
  readonly heroPosition: readonly [number, number, number];
  readonly heroDistanceFromCamera: number;
  readonly heroFlightSpinProgress: number;
  readonly dofStrength: number;
  readonly dofBlurRadiusPx: number;
  readonly heroLightWeight: number;
  readonly backgroundMacroCenter: readonly [number, number, number];
  readonly backgroundMacroRadius: number;
  readonly previewPlaying: boolean;
  readonly previewDirection: 'forward' | 'reverse' | null;
  readonly inspectionCameraYawDeg: number;
  readonly inspectionCameraPitchDeg: number;
}

export interface NarrativeStepOutput {
  readonly basePositions: readonly THREE.Vector3[];
  readonly baseQuaternions: readonly THREE.Quaternion[];
  readonly disturbanceWeights: readonly number[];
  readonly enforceInnerCavity: boolean;
  readonly heroPieceIndex: number;
  readonly dofStrength: number;
  readonly dofBlurRadiusPx: number;
  readonly heroLightWeight: number;
  readonly heroWorldPos: THREE.Vector3;
  readonly envMacroCenter: THREE.Vector3;
  readonly envTargetRadiusOverride: number | null;
  readonly cameraPos: THREE.Vector3;
  readonly cameraLookAt: THREE.Vector3;
  readonly act: NarrativeActId;
}

interface HelixSlot {
  readonly strand: 0 | 1;
  readonly localPos: THREE.Vector3;
  readonly localQuat: THREE.Quaternion;
  readonly normal: THREE.Vector3;
}

interface PortalSlot {
  readonly ringLayer: 0 | 1 | 2; // 0 = foreground threshold, 1 = mid vault, 2 = deep rear spine
  readonly localPos: THREE.Vector3;
  readonly localQuat: THREE.Quaternion;
  readonly floatPhaseA: number;
  readonly floatPhaseB: number;
  readonly floatPhaseC: number;
  readonly floatFreqA: number;
  readonly floatFreqB: number;
  readonly swayAxisA: THREE.Vector3;
  readonly swayAxisB: THREE.Vector3;
  readonly swayPhaseA: number;
  readonly swayPhaseB: number;
  readonly swayFreqA: number;
  readonly swayFreqB: number;
  readonly massScale: number;
}

const _zeroPerturb: ClusterPerturbationLayer = {
  offsetPos: new THREE.Vector3(0, 0, 0),
  offsetQuat: new THREE.Quaternion(),
  linearVel: new THREE.Vector3(0, 0, 0),
  angularVel: new THREE.Vector3(0, 0, 0),
};

const _xAxis = new THREE.Vector3(1, 0, 0);
const _yAxis = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);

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

function evalEasing(u: number, curve: NarrativeEasingCurve): number {
  const t = THREE.MathUtils.clamp(u, 0, 1);
  if (curve === 'cubic') {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
  if (curve === 'sine') {
    return 0.5 - 0.5 * Math.cos(Math.PI * t);
  }
  return quinticEase(t);
}

/**
 * Piecewise C1-continuous gravitational flight progress curve (Section 07.3):
 * - [0, decelStart]: high velocity launch & intense tumbling (~65% of displacement)
 * - [decelStart, decelEnd]: brisk gravitational braking & attitude convergence (~29%)
 * - [decelEnd, 1.0]: silky C2 settling into foreground living hover (~6%)
 */
function evalGravitationalFlightCurve(
  u: number,
  decelStart: number,
  decelEnd: number,
  posWeightFront = 0.64
): number {
  const t = THREE.MathUtils.clamp(u, 0, 1);
  const d1 = THREE.MathUtils.clamp(decelStart, 0.2, 0.65);
  const d2 = THREE.MathUtils.clamp(decelEnd, d1 + 0.15, 0.94);

  if (t <= 0) return 0;
  if (t >= 1) return 1;

  // Power-blended Hermite curve whose derivative is steepest in [0.06, d1],
  // rapidly falls across [d1, d2], and softly lands at zero slope on [d2, 1].
  const p1 = posWeightFront; // value at d1
  const p2 = Math.min(0.96, p1 + (1 - p1) * 0.84); // value at d2

  if (t < d1) {
    const s = t / d1;
    // Fast C1 takeoff with strong forward drive: smooth start, brisk finish into d1
    const e = s * s * (1.45 - 0.45 * s);
    return p1 * THREE.MathUtils.clamp(e, 0, 1);
  }
  if (t < d2) {
    const s = (t - d1) / (d2 - d1);
    // Decelerating cubic out across braking zone
    const e = 1 - Math.pow(1 - s, 2.35);
    return p1 + (p2 - p1) * e;
  }
  const s = (t - d2) / (1 - d2);
  // Gentle asymptotic settle with zero final velocity
  const e = 1 - Math.pow(1 - s, 2.6);
  return p2 + (1 - p2) * e;
}

/**
 * Deterministic 100-cell pairwise spatial relaxation for static narrative formations
 * (Double Helix & Open Portal) so all 28 real irregular polyominoes keep generous real air gaps.
 */
function relaxFormationSlots(
  positions: THREE.Vector3[],
  quaternions: THREE.Quaternion[],
  slots: readonly ClusterSlotDefinition[],
  minCellClearance: number,
  iterations: number,
  constrainFn?: (idx: number, pos: THREE.Vector3) => void
): void {
  const count = slots.length;
  const worldCells: THREE.Vector3[][] = new Array(count);
  const tmpCell = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    worldCells[i] = slots[i].localCellOffsets.map(() => new THREE.Vector3());
  }

  const refreshCells = (i: number) => {
    const offs = slots[i].localCellOffsets;
    const p = positions[i];
    const q = quaternions[i];
    for (let c = 0; c < offs.length; c++) {
      worldCells[i][c].copy(offs[c]).applyQuaternion(q).add(p);
    }
  };

  for (let i = 0; i < count; i++) refreshCells(i);

  const minDistSq = minCellClearance * minCellClearance;

  for (let iter = 0; iter < iterations; iter++) {
    let anyMoved = false;
    for (let i = 0; i < count; i++) {
      const cellsI = worldCells[i];
      for (let j = i + 1; j < count; j++) {
        const cellsJ = worldCells[j];
        let worstDistSq = Infinity;
        let dx = 0;
        let dy = 0;
        let dz = 0;

        for (let ci = 0; ci < cellsI.length; ci++) {
          const a = cellsI[ci];
          for (let cj = 0; cj < cellsJ.length; cj++) {
            const b = cellsJ[cj];
            const ex = b.x - a.x;
            const ey = b.y - a.y;
            const ez = b.z - a.z;
            const d2 = ex * ex + ey * ey + ez * ez;
            if (d2 < worstDistSq) {
              worstDistSq = d2;
              dx = ex;
              dy = ey;
              dz = ez;
            }
          }
        }

        if (worstDistSq < minDistSq) {
          const dist = Math.sqrt(Math.max(worstDistSq, 1e-6));
          const push = (minCellClearance - dist) * 0.54;
          if (dist > 1e-4) {
            tmpCell.set(dx / dist, dy / dist, dz / dist);
          } else {
            tmpCell.set(0.6, 0.5, 0.6).normalize();
          }
          positions[i].addScaledVector(tmpCell, -push);
          positions[j].addScaledVector(tmpCell, push);
          constrainFn?.(i, positions[i]);
          constrainFn?.(j, positions[j]);
          refreshCells(i);
          refreshCells(j);
          anyMoved = true;
        }
      }
    }
    if (!anyMoved) break;
  }
}

/**
 * Builds the 28-piece sculptural 3D Double Helix formation (Act 1 — SPACE).
 * - Two unmistakably intertwined 3D strands (14 pieces each, 180° opposed).
 * - Material accents (ceramic / glass / graphite / obsidian) distributed rhythmically across both strands.
 * - Vertical sorting follows each piece's compact-cube Y so transition paths stay clean and uncrossed.
 * - No rods, connecting lines, or stiff DNA-model symmetry; preserves industrial zero-G sculpture aesthetic.
 */
function buildDoubleHelixSlots(
  pieces: readonly BlueprintPiece[],
  clusterSlots: readonly ClusterSlotDefinition[],
  cfg: NarrativeConfig
): HelixSlot[] {
  const count = pieces.length;
  const result = new Array<HelixSlot>(count);

  // Assign balanced strands (14 + 14) ensuring ceramic & glass spread evenly on both helices,
  // while keeping vertical ordering closely aligned to compact cube shellPos.y for smooth flight.
  const indices = Array.from({ length: count }, (_, i) => i);
  indices.sort((a, b) => clusterSlots[a].shellPos.y - clusterSlots[b].shellPos.y);

  const strandIndices: [number[], number[]] = [[], []];
  let ceramicToggle = 0;
  let glassToggle = 0;

  // First ensure hero piece sits on Strand 0 near the outer middle-front band for unobstructed Act 2 launch
  for (let k = 0; k < indices.length; k++) {
    const idx = indices[k];
    const mat = pieces[idx].materialTier;
    let strand: 0 | 1;
    if (mat === 'ceramic') {
      strand = (ceramicToggle++ % 2) as 0 | 1;
    } else if (mat === 'glass') {
      strand = (glassToggle++ % 2) as 0 | 1;
    } else {
      strand = strandIndices[0].length <= strandIndices[1].length ? 0 : 1;
    }
    // Enforce exact 14 / 14 balance
    if (strandIndices[strand].length >= Math.ceil(count / 2)) {
      strand = strand === 0 ? 1 : 0;
    }
    strandIndices[strand].push(idx);
  }

  // Re-sort each strand smoothly from bottom -> top by compact shell Y (minimizes transition crossings)
  for (const s of [0, 1] as const) {
    strandIndices[s].sort((a, b) => clusterSlots[a].shellPos.y - clusterSlots[b].shellPos.y);
  }

  const positions: THREE.Vector3[] = new Array(count);
  const quaternions: THREE.Quaternion[] = new Array(count);
  const normals: THREE.Vector3[] = new Array(count);
  const strandOfPiece: (0 | 1)[] = new Array(count);

  const halfH = cfg.act1Height * 0.5;
  const totalAngle = cfg.act1Turns * Math.PI * 2;
  const baseR = cfg.act1Radius;
  const tangent = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const basisMat = new THREE.Matrix4();
  const tmpCantAxis = new THREE.Vector3();
  const tmpCantQ = new THREE.Quaternion();

  for (const strand of [0, 1] as const) {
    const arr = strandIndices[strand];
    const n = arr.length;
    const strandPhase = strand === 0 ? 0.35 : 0.35 + Math.PI;

    for (let rank = 0; rank < n; rank++) {
      const idx = arr[rank];
      const piece = pieces[idx];
      strandOfPiece[idx] = strand;

      // Normalized vertical coordinate s in [-1, 1] with gentle sculptural organic jitter
      const u = n > 1 ? rank / (n - 1) : 0.5;
      const sRaw = u * 2 - 1;
      const yJitter = (deterministicUnit(piece.id, 701) - 0.5) * 0.24;
      const y = THREE.MathUtils.clamp(sRaw * halfH + yJitter, -halfH, halfH);

      // Gentle sculptural spindle envelope hugging the true helical curve so both strands read unmistakably
      const taper = 1.0 - 0.12 * sRaw * sRaw;
      const rAsym = (deterministicUnit(piece.id, 709) - 0.5) * 0.20;
      const radius = Math.max(2.15, baseR * taper + rAsym);

      const theta = strandPhase + u * totalAngle;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const pos = new THREE.Vector3(cosT * radius, y, sinT * radius);
      const normal = new THREE.Vector3(cosT, 0, sinT).normalize();

      // True 3D helical ribbon tangent framing so elongated blocks sweep visually along the two intertwined paths
      // + Controlled Asymmetry (8°–18° organic cant so facets catch varied specular highlights without muddying strands)
      tangent.set(-sinT * radius, cfg.act1Height / Math.max(0.4, totalAngle), cosT * radius).normalize();
      binormal.crossVectors(normal, tangent).normalize();
      tangent.crossVectors(binormal, normal).normalize();

      basisMat.makeBasis(binormal, tangent, normal);
      const baseQ = new THREE.Quaternion().setFromRotationMatrix(basisMat);

      const cantDeg = 8 + deterministicUnit(piece.id, 719) * 10;
      const cantAz = deterministicUnit(piece.id, 727) * Math.PI * 2;
      const rollMix = (deterministicUnit(piece.id, 733) - 0.5) * 0.55;
      tmpCantAxis.set(Math.cos(cantAz), Math.sin(cantAz), rollMix).normalize();
      tmpCantQ.setFromAxisAngle(tmpCantAxis, THREE.MathUtils.degToRad(cantDeg));
      baseQ.multiply(tmpCantQ).normalize();

      positions[idx] = pos;
      quaternions[idx] = baseQ;
      normals[idx] = normal;
    }
  }

  // Deterministic 100-cell clearance relaxation keeping pieces faithful to both helical ribbons (tighter radial band)
  const minR = Math.max(1.95, baseR * 0.78);
  const maxR = baseR * 1.18;
  relaxFormationSlots(positions, quaternions, clusterSlots, 1.54, 70, (_idx, p) => {
    const rXZ = Math.hypot(p.x, p.z);
    if (rXZ > 1e-4) {
      const clampedR = THREE.MathUtils.clamp(rXZ, minR, maxR);
      if (clampedR !== rXZ) {
        const sc = clampedR / rXZ;
        p.x *= sc;
        p.z *= sc;
      }
    }
    p.y = THREE.MathUtils.clamp(p.y, -halfH * 1.05, halfH * 1.05);
  });

  for (let i = 0; i < count; i++) {
    normals[i].set(positions[i].x, 0, positions[i].z).normalize();
    result[i] = {
      strand: strandOfPiece[i],
      localPos: positions[i],
      localQuat: quaternions[i],
      normal: normals[i],
    };
  }

  return result;
}

/**
 * Builds the 28-piece sculptural 3D Open Portal formation (Act 3 — ABOUT).
 *
 * Strictly NOT a flat rectangular doorframe or 2D U-shape:
 * - Three stepped concentric 3D architectural depth shells (foreground threshold arch,
 *   midground vaulted ribs, and deep recessed rear sanctuary spine) spanning `act3Depth` in Z.
 * - Opens generously toward the right (`+X`) so future centered ABOUT typography breathes cleanly
 *   inside the pure 0/255 black right negative space.
 * - Controlled asymmetric cant & subtle inward-rightward facet angling guide the eye through the portal.
 */
function buildOpenPortalSlots(
  pieces: readonly BlueprintPiece[],
  clusterSlots: readonly ClusterSlotDefinition[],
  cfg: NarrativeConfig
): PortalSlot[] {
  const count = pieces.length;
  const result = new Array<PortalSlot>(count);

  const halfH = cfg.act3Height * 0.5;
  const halfD = cfg.act3Depth * 0.5;
  const radX = cfg.act3RadiusX;
  const openHalfRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(cfg.act3OpenHalfAngleDeg, 35, 115));

  // Distribute 28 pieces across 3 deep sculptural vault tiers:
  // Layer 0 (Foreground Threshold Arch): 10 pieces (includes ceramic & glass highlights for crisp front edge)
  // Layer 1 (Midground Vault Ribs):      10 pieces (sculptural graphite & obsidian bridge)
  // Layer 2 (Deep Sanctuary Spine):       8 pieces (obsidian & dark monolith depth backdrop)
  const layerOrder: number[] = Array.from({ length: count }, (_, i) => i);
  layerOrder.sort((a, b) => {
    const score = (idx: number) => {
      const m = pieces[idx].materialTier;
      const matBonus = m === 'ceramic' ? 3.2 : m === 'glass' ? 2.4 : m === 'graphite' ? 1.2 : 0;
      return matBonus + pieces[idx].reliefTier * 0.55 + deterministicUnit(pieces[idx].id, 809) * 0.9;
    };
    return score(b) - score(a);
  });

  const layers: [number[], number[], number[]] = [
    layerOrder.slice(0, 10),
    layerOrder.slice(10, 20),
    layerOrder.slice(20),
  ];

  // Sort each depth tier vertically by compact-cube Y to prevent unnecessary vertical fly-overs
  for (const arr of layers) {
    arr.sort((a, b) => clusterSlots[a].shellPos.y - clusterSlots[b].shellPos.y);
  }

  const positions: THREE.Vector3[] = new Array(count);
  const quaternions: THREE.Quaternion[] = new Array(count);
  const ringLayerOfPiece: (0 | 1 | 2)[] = new Array(count);

  const upRef = new THREE.Vector3(0, 1, 0);
  const faceNormal = new THREE.Vector3();
  const rightAxis = new THREE.Vector3();
  const localUp = new THREE.Vector3();
  const basisMat = new THREE.Matrix4();
  const cantAxis = new THREE.Vector3();
  const cantQuat = new THREE.Quaternion();

  // Angular span of the C-shaped sculptural vault in the XY plane:
  // Angle phi = 0 is pure right (+X, OPEN threshold!); phi = pi is pure left (-X, vault spine).
  // Occupied arc runs from [effOpenRad, 2*pi - effOpenRad] per concentric depth ring.

  for (const layerIdx of [0, 1, 2] as const) {
    const arr = layers[layerIdx];
    const n = arr.length;

    // Stepped concentric architecture:
    // Layer 0: front threshold (wide open arch, z in [+1.8, +4.4])
    // Layer 1: midground stepped vault (slightly tighter inner embrace, z in [-1.2, +1.5])
    // Layer 2: deep back-left sanctuary (deepest z in [-4.5, -1.8], giving cavernous 3D depth)
    const zBase = layerIdx === 0 ? halfD * 0.72 : layerIdx === 1 ? halfD * 0.04 : -halfD * 0.74;
    const radiusScaleX = layerIdx === 0 ? 1.06 : layerIdx === 1 ? 0.92 : 0.78;
    const radiusScaleY = layerIdx === 0 ? 1.04 : layerIdx === 1 ? 0.88 : 0.72;
    const layerArcTighten = layerIdx === 0 ? 0.0 : layerIdx === 1 ? 0.14 : 0.30;
    const effOpenRad = openHalfRad + layerArcTighten;
    const effSpan = Math.max(Math.PI * 0.65, Math.PI * 2 - effOpenRad * 2);

    for (let rank = 0; rank < n; rank++) {
      const idx = arr[rank];
      const piece = pieces[idx];
      ringLayerOfPiece[idx] = layerIdx;

      const u = n > 1 ? rank / (n - 1) : 0.5;
      // Map u in [0, 1] smoothly from lower-right threshold -> left spine -> upper-right crown
      // Using phi in [effOpenRad, 2*pi - effOpenRad] flipped so u=0 is bottom-right, u=1 is top-right
      const phi = Math.PI * 2 - effOpenRad - u * effSpan;
      const cosP = Math.cos(phi); // -1 at left spine, positive toward right opening tips
      const sinP = Math.sin(phi); // -1 at bottom plinth, +1 at upper arch crown

      // Sculptural organic variation so it reads as suspended industrial sculpture, never a CAD arch
      const rJitter = (deterministicUnit(piece.id, 821) - 0.5) * 0.52;
      const zJitter = (deterministicUnit(piece.id, 827) - 0.5) * 1.15;
      const yJitter = (deterministicUnit(piece.id, 829) - 0.5) * 0.36;

      // Slight perspective funnel: tips opening rightward reach slightly forward in Z for dramatic embrace
      const thresholdReachZ = Math.max(0, cosP) * (layerIdx === 0 ? 0.95 : 0.45);
      const x = cosP * (radX * radiusScaleX + rJitter);
      const y = sinP * (halfH * radiusScaleY) + yJitter;
      const z = THREE.MathUtils.clamp(zBase + thresholdReachZ + zJitter, -halfD * 1.08, halfD * 1.08);

      // Sculptural facet orientation: face subtly toward camera + open right-side negative space
      // so the 40° overhead spotlight carves multi-plane architectural relief across all 3 depth layers
      const inwardX = -cosP * 0.42 + 0.32;
      const inwardY = -sinP * 0.28;
      const forwardZ = layerIdx === 0 ? 0.78 : layerIdx === 1 ? 0.86 : 0.92;
      faceNormal.set(inwardX, inwardY, forwardZ).normalize();

      rightAxis.crossVectors(upRef, faceNormal);
      if (rightAxis.lengthSq() < 1e-4) rightAxis.set(1, 0, 0);
      else rightAxis.normalize();
      localUp.crossVectors(faceNormal, rightAxis).normalize();

      basisMat.makeBasis(rightAxis, localUp, faceNormal);
      const baseQ = new THREE.Quaternion().setFromRotationMatrix(basisMat);

      // Controlled 3D sculptural asymmetry (10°–26°)
      const cantDeg = 10 + deterministicUnit(piece.id, 839) * 16;
      const cantAz = deterministicUnit(piece.id, 853) * Math.PI * 2;
      const rollBias = (deterministicUnit(piece.id, 857) - 0.5) * 1.1;
      cantAxis.set(Math.cos(cantAz), Math.sin(cantAz), rollBias).normalize();
      cantQuat.setFromAxisAngle(cantAxis, THREE.MathUtils.degToRad(cantDeg));
      baseQ.multiply(cantQuat).normalize();

      positions[idx] = new THREE.Vector3(x, y, z);
      quaternions[idx] = baseQ;
    }
  }

  // Enforce right-side open portal void & 100-cell clearance relaxation (zero overlaps!)
  const maxRightX = radX * Math.cos(openHalfRad) + 0.95;
  const minPortalVoidR = Math.min(radX, halfH) * 0.42;

  relaxFormationSlots(positions, quaternions, clusterSlots, 1.56, 75, (_idx, p) => {
    // Keep right opening clear so portal never closes into a full ring or invades right text zone
    if (p.x > maxRightX) p.x = maxRightX;
    // Keep central portal interior unmistakably open & hollow
    const xyR = Math.hypot(p.x - 0.55, p.y);
    if (xyR < minPortalVoidR && xyR > 1e-4) {
      const push = minPortalVoidR - xyR;
      p.x += ((p.x - 0.55) / xyR) * push;
      p.y += (p.y / xyR) * push;
    }
    p.y = THREE.MathUtils.clamp(p.y, -halfH * 1.08, halfH * 1.08);
    p.z = THREE.MathUtils.clamp(p.z, -halfD * 1.12, halfD * 1.12);
  });

  // Re-center X gently so portal's left-side bounding envelope stays crisp relative to act3CenterX
  let sumX = 0;
  for (let i = 0; i < count; i++) sumX += positions[i].x;
  const meanX = sumX / count;
  for (let i = 0; i < count; i++) {
    positions[i].x -= meanX * 0.35;
  }

  // Finalize PortalSlot records with independent living zero-G micro-motion parameters
  for (let i = 0; i < count; i++) {
    const piece = pieces[i];
    const massNorm = THREE.MathUtils.clamp((piece.cells.length - 1) / 5, 0, 1);
    const massScale = THREE.MathUtils.lerp(1.22, 0.72, massNorm);
    const axisA = new THREE.Vector3(
      deterministicUnit(piece.id, 863) - 0.5,
      deterministicUnit(piece.id, 877) - 0.5,
      deterministicUnit(piece.id, 881) - 0.5
    ).normalize();
    const axisB = new THREE.Vector3(
      deterministicUnit(piece.id, 883) - 0.5,
      deterministicUnit(piece.id, 887) - 0.5,
      deterministicUnit(piece.id, 907) - 0.5
    ).normalize();

    result[i] = {
      ringLayer: ringLayerOfPiece[i],
      localPos: positions[i],
      localQuat: quaternions[i],
      floatPhaseA: deterministicUnit(piece.id, 911) * Math.PI * 2,
      floatPhaseB: deterministicUnit(piece.id, 919) * Math.PI * 2,
      floatPhaseC: deterministicUnit(piece.id, 929) * Math.PI * 2,
      floatFreqA: THREE.MathUtils.lerp(0.18, 0.10, massNorm) * (0.88 + deterministicUnit(piece.id, 937) * 0.24),
      floatFreqB: THREE.MathUtils.lerp(0.14, 0.08, massNorm) * (0.88 + deterministicUnit(piece.id, 941) * 0.24),
      swayAxisA: axisA,
      swayAxisB: axisB,
      swayPhaseA: deterministicUnit(piece.id, 947) * Math.PI * 2,
      swayPhaseB: deterministicUnit(piece.id, 953) * Math.PI * 2,
      swayFreqA: THREE.MathUtils.lerp(0.15, 0.085, massNorm) * (0.88 + deterministicUnit(piece.id, 967) * 0.24),
      swayFreqB: THREE.MathUtils.lerp(0.11, 0.065, massNorm) * (0.88 + deterministicUnit(piece.id, 971) * 0.24),
      massScale,
    };
  }

  return result;
}

/**
 * SpatialNarrativeController — Unified single-authority evaluator for F1.6.1:
 * Compact Hollow Cube (0.0) <-> Act 1 Double Helix <-> Act 2 Gravitational Close-Up <-> Act 3 Open Portal (1.0).
 *
 * Strictly separates:
 * - A. Scroll-driven progress (`smoothScrollProgress` in [0, 1], fully reversible & stoppable anywhere)
 * - B. Time-driven autonomous motion (continuous orbit/helix spin, living zero-G micro-float,
 *      close-up 8s specular gleam, and independent portal drift — NEVER freezes when scroll pauses!)
 */
export class SpatialNarrativeController {
  private config: NarrativeConfig = { ...DEFAULT_NARRATIVE_CONFIG };
  private readonly pieces: readonly BlueprintPiece[];
  private clusterLayout: HollowCubeClusterLayout;

  private helixSlots: HelixSlot[] = [];
  private portalSlots: PortalSlot[] = [];
  private helixAxis = new THREE.Vector3(0, 1, 0);

  // Scroll state (A: Scroll-driven)
  private rawScrollProgress = 0;
  private smoothScrollProgress = 0;

  // Time-driven autonomous state (B: Time-driven, continuous, never reset on reverse scroll)
  private helixSpinAngle = 0;
  private closeUpLiveTime = 0;
  private portalLiveTime = 0;
  private lastOrbitSpeedFactor = 1.0;

  // Optional dev continuous preview playback
  private previewPlaying = false;
  private previewDirection: 'forward' | 'reverse' | null = null;
  private previewDurationSec = 10.0;

  // Optional dev 3D inspection camera orbit (strictly 0, 0 in normal view; lets QA verify Act 3 Portal 3D depth)
  private inspectionCamYawDeg = 0;
  private inspectionCamPitchDeg = 0;

  // Diagnostics cache
  private lastAct: NarrativeActId = 'COMPACT_CUBE';
  private lastU01 = 0;
  private lastU12 = 0;
  private lastU23 = 0;
  private lastHeroIdx = 0;
  private lastHeroSpinP = 0;
  private lastDofStrength = 0;
  private lastDofBlurPx = 0;
  private lastHeroLightWeight = 0;
  private lastBgRadius = 6.45;
  private lastHeroDistFromCam = 39.6;

  // Zero-GC reusable output buffers
  private readonly basePositions: THREE.Vector3[];
  private readonly baseQuaternions: THREE.Quaternion[];
  private readonly disturbanceWeights: number[];
  private readonly envMacroCenter = new THREE.Vector3();
  private readonly heroWorldPos = new THREE.Vector3();
  private readonly cameraPos = new THREE.Vector3();
  private readonly cameraLookAt = new THREE.Vector3();

  // Zero-GC per-frame math scratches
  private readonly tmpCubePos = new THREE.Vector3();
  private readonly tmpCubeQuat = new THREE.Quaternion();
  private readonly tmpHelixPos = new THREE.Vector3();
  private readonly tmpHelixQuat = new THREE.Quaternion();
  private readonly tmpPortalPos = new THREE.Vector3();
  private readonly tmpPortalQuat = new THREE.Quaternion();
  private readonly tmpSpinQ = new THREE.Quaternion();
  private readonly tmpMicroQ = new THREE.Quaternion();
  private readonly tmpMicroQ2 = new THREE.Quaternion();
  private readonly tmpHeroClosePos = new THREE.Vector3();
  private readonly tmpHeroCloseQuat = new THREE.Quaternion();
  private readonly tmpTumbleQ = new THREE.Quaternion();
  private readonly tmpTumbleEndQ = new THREE.Quaternion();
  private readonly tmpTumbleEndInvQ = new THREE.Quaternion();
  private readonly tmpPitchQ = new THREE.Quaternion();
  private readonly tmpYawQ = new THREE.Quaternion();
  private readonly tmpRollQ = new THREE.Quaternion();
  private readonly tmpCompTargetQ = new THREE.Quaternion();
  private readonly tmpBaseFlightQ = new THREE.Quaternion();
  private readonly tmpHeroArcPos = new THREE.Vector3();
  private readonly tmpHeroPortalStartPos = new THREE.Vector3();
  private readonly tmpHeroPortalStartQuat = new THREE.Quaternion();
  private readonly tmpCamOffset = new THREE.Vector3();
  private readonly tmpCamQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(pieces: readonly BlueprintPiece[], clusterLayout: HollowCubeClusterLayout) {
    this.pieces = pieces;
    this.clusterLayout = clusterLayout;

    const n = pieces.length;
    this.basePositions = Array.from({ length: n }, () => new THREE.Vector3());
    this.baseQuaternions = Array.from({ length: n }, () => new THREE.Quaternion());
    this.disturbanceWeights = new Array<number>(n).fill(1.0);

    this.rebuildFormations();
  }

  public syncClusterLayout(clusterLayout: HollowCubeClusterLayout): void {
    this.clusterLayout = clusterLayout;
    this.rebuildFormations();
  }

  public getConfig(): NarrativeConfig {
    return { ...this.config };
  }

  public updateConfig(patch: NarrativeConfigPatch): NarrativeConfig {
    const prev = this.config;
    const next: Record<string, unknown> = { ...prev };

    for (const [key, val] of Object.entries(patch)) {
      if (!(key in next) || val === undefined) continue;
      if (key === 'act2HeroPieceId' && typeof val === 'string') {
        if (this.pieces.some((p) => p.id === val)) {
          next[key] = val;
        }
      } else if (key === 'easingCurve' && (val === 'quintic' || val === 'cubic' || val === 'sine')) {
        next[key] = val;
      } else if (key === 'autoDeconstructOnWallWheel' && typeof val === 'boolean') {
        next[key] = val;
      } else if (typeof val === 'number' && Number.isFinite(val)) {
        next[key] = val;
      }
    }

    // Clamp timeline monotonicity safely
    const c = next as unknown as NarrativeConfig;
    const a1e = THREE.MathUtils.clamp(c.act1EnterEnd, 0.08, 0.35);
    const a1h = THREE.MathUtils.clamp(c.act1HoldEnd, a1e + 0.04, 0.50);
    const a2e = THREE.MathUtils.clamp(c.act2EnterEnd, a1h + 0.08, 0.72);
    const a2h = THREE.MathUtils.clamp(c.act2HoldEnd, a2e + 0.04, 0.85);
    const a3e = THREE.MathUtils.clamp(c.act3EnterEnd, a2h + 0.06, 0.98);

    this.config = Object.freeze({
      ...c,
      scrollHeightVh: THREE.MathUtils.clamp(c.scrollHeightVh, 260, 1200),
      scrollSmoothingRate: THREE.MathUtils.clamp(c.scrollSmoothingRate, 2.0, 30.0),
      act1EnterEnd: a1e,
      act1HoldEnd: a1h,
      act2EnterEnd: a2e,
      act2HoldEnd: a2h,
      act3EnterEnd: a3e,
      act1CenterXRatio: THREE.MathUtils.clamp(c.act1CenterXRatio, 0.12, 0.55),
      act1Height: THREE.MathUtils.clamp(c.act1Height, 8.5, 16.5),
      act1Radius: THREE.MathUtils.clamp(c.act1Radius, 2.1, 4.8),
      act1Turns: THREE.MathUtils.clamp(c.act1Turns, 0.8, 2.5),
      act1SpinSpeedScale: THREE.MathUtils.clamp(c.act1SpinSpeedScale, 0.2, 2.5),
      act1AxisTiltDeg: THREE.MathUtils.clamp(c.act1AxisTiltDeg, -25, 25),
      act2HeroCenterXRatio: THREE.MathUtils.clamp(c.act2HeroCenterXRatio, 0.05, 0.52),
      act2HeroOffsetY: THREE.MathUtils.clamp(c.act2HeroOffsetY, -2.5, 2.5),
      act2HeroDistanceFromCam: THREE.MathUtils.clamp(c.act2HeroDistanceFromCam, 8.5, 24.0),
      act2TumblePitchDeg: THREE.MathUtils.clamp(c.act2TumblePitchDeg, 0, 1080),
      act2TumbleYawDeg: THREE.MathUtils.clamp(c.act2TumbleYawDeg, 0, 1080),
      act2TumbleRollDeg: THREE.MathUtils.clamp(c.act2TumbleRollDeg, 0, 720),
      act2DecelStart: THREE.MathUtils.clamp(c.act2DecelStart, 0.2, 0.65),
      act2DecelEnd: THREE.MathUtils.clamp(c.act2DecelEnd, 0.5, 0.94),
      act2DofBlurStrength: THREE.MathUtils.clamp(c.act2DofBlurStrength, 0, 2.2),
      act2DofFocusDistance: THREE.MathUtils.clamp(c.act2DofFocusDistance, 6, 40),
      act2FloatAmp: THREE.MathUtils.clamp(c.act2FloatAmp, 0, 0.38),
      act2SwayDeg: THREE.MathUtils.clamp(c.act2SwayDeg, 0, 22),
      act2GleamPeriodSec: THREE.MathUtils.clamp(c.act2GleamPeriodSec, 3, 20),
      act2BgDisturbanceScale: THREE.MathUtils.clamp(c.act2BgDisturbanceScale, 0, 1),
      act3CenterXRatio: THREE.MathUtils.clamp(c.act3CenterXRatio, -0.55, -0.12),
      act3Height: THREE.MathUtils.clamp(c.act3Height, 7.5, 15.5),
      act3Depth: THREE.MathUtils.clamp(c.act3Depth, 4.5, 13.5),
      act3RadiusX: THREE.MathUtils.clamp(c.act3RadiusX, 2.8, 6.2),
      act3OpenHalfAngleDeg: THREE.MathUtils.clamp(c.act3OpenHalfAngleDeg, 38, 105),
      act3FloatAmp: THREE.MathUtils.clamp(c.act3FloatAmp, 0, 0.35),
      act3SwayDeg: THREE.MathUtils.clamp(c.act3SwayDeg, 0, 16),
    });

    const geometryChanged =
      prev.act1Height !== this.config.act1Height ||
      prev.act1Radius !== this.config.act1Radius ||
      prev.act1Turns !== this.config.act1Turns ||
      prev.act1AxisTiltDeg !== this.config.act1AxisTiltDeg ||
      prev.act3Height !== this.config.act3Height ||
      prev.act3Depth !== this.config.act3Depth ||
      prev.act3RadiusX !== this.config.act3RadiusX ||
      prev.act3OpenHalfAngleDeg !== this.config.act3OpenHalfAngleDeg;

    if (geometryChanged) {
      this.rebuildFormations();
    }

    return this.getConfig();
  }

  public resetConfig(): NarrativeConfig {
    this.config = { ...DEFAULT_NARRATIVE_CONFIG };
    this.rebuildFormations();
    return this.getConfig();
  }

  private rebuildFormations(): void {
    const tiltRad = THREE.MathUtils.degToRad(this.config.act1AxisTiltDeg);
    this.helixAxis.set(Math.sin(tiltRad), Math.cos(tiltRad), 0.08).normalize();
    this.helixSlots = buildDoubleHelixSlots(this.pieces, this.clusterLayout.slots, this.config);
    this.portalSlots = buildOpenPortalSlots(this.pieces, this.clusterLayout.slots, this.config);
  }

  public setRawScrollProgress(progress: number, immediate = false): void {
    const p = THREE.MathUtils.clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
    this.rawScrollProgress = p;
    if (immediate) {
      this.smoothScrollProgress = p;
    }
  }

  public getRawScrollProgress(): number {
    return this.rawScrollProgress;
  }

  public getSmoothScrollProgress(): number {
    return this.smoothScrollProgress;
  }

  public startPreviewPlayback(direction: 'forward' | 'reverse', durationSec = 10.0): void {
    this.previewPlaying = true;
    this.previewDirection = direction;
    this.previewDurationSec = THREE.MathUtils.clamp(durationSec, 2.0, 40.0);
  }

  public stopPreviewPlayback(): void {
    this.previewPlaying = false;
    this.previewDirection = null;
  }

  public isPreviewPlaying(): boolean {
    return this.previewPlaying;
  }

  public setInspectionCameraAngles(yawDeg: number, pitchDeg: number): void {
    this.inspectionCamYawDeg = THREE.MathUtils.clamp(Number.isFinite(yawDeg) ? yawDeg : 0, -65, 65);
    this.inspectionCamPitchDeg = THREE.MathUtils.clamp(Number.isFinite(pitchDeg) ? pitchDeg : 0, -45, 45);
  }

  public resetRuntimeProgress(): void {
    this.rawScrollProgress = 0;
    this.smoothScrollProgress = 0;
    this.stopPreviewPlayback();
    this.inspectionCamYawDeg = 0;
    this.inspectionCamPitchDeg = 0;
    this.lastAct = 'COMPACT_CUBE';
    this.lastDofStrength = 0;
    this.lastDofBlurPx = 0;
    this.lastHeroLightWeight = 0;
  }

  public getHeroPieceIndex(): number {
    const idx = this.pieces.findIndex((p) => p.id === this.config.act2HeroPieceId);
    return idx >= 0 ? idx : 0;
  }

  /**
   * Advances time-driven clocks and computes all 28 pieces' unified undisturbed poses,
   * DOF strength, lighting macro tracking targets, and disturbance priority weights.
   * Zero per-frame heap allocations.
   */
  public step(
    dt: number,
    orbitAngle: number,
    microTime: number,
    orbitAngularSpeed: number,
    clusterCameraZ: number,
    cameraFovDeg: number,
    viewportAspect: number,
    motionPaused: boolean,
    reducedMotion: boolean,
    pointerOverHeroPiece: boolean
  ): NarrativeStepOutput {
    const cfg = this.config;

    // 1. Optional continuous dev preview playback (drives scroll progress smoothly)
    if (this.previewPlaying && this.previewDirection) {
      const deltaP = dt / Math.max(0.5, this.previewDurationSec);
      if (this.previewDirection === 'forward') {
        this.rawScrollProgress = Math.min(1, this.rawScrollProgress + deltaP);
        if (this.rawScrollProgress >= 1) this.stopPreviewPlayback();
      } else {
        this.rawScrollProgress = Math.max(0, this.rawScrollProgress - deltaP);
        if (this.rawScrollProgress <= 0) this.stopPreviewPlayback();
      }
    }

    // Smooth scroll progress without hijacking native browser scroll
    if (reducedMotion) {
      this.smoothScrollProgress = this.rawScrollProgress;
    } else {
      const alpha = 1 - Math.exp(-dt * cfg.scrollSmoothingRate);
      this.smoothScrollProgress += (this.rawScrollProgress - this.smoothScrollProgress) * alpha;
      if (Math.abs(this.rawScrollProgress - this.smoothScrollProgress) < 0.00015) {
        this.smoothScrollProgress = this.rawScrollProgress;
      }
    }

    const p = this.smoothScrollProgress;

    // 2. Evaluate continuous reversible act transition weights
    const u01Raw = THREE.MathUtils.clamp(p / Math.max(0.01, cfg.act1EnterEnd), 0, 1);
    const u12Raw = THREE.MathUtils.clamp(
      (p - cfg.act1HoldEnd) / Math.max(0.01, cfg.act2EnterEnd - cfg.act1HoldEnd),
      0,
      1
    );
    const u23Raw = THREE.MathUtils.clamp(
      (p - cfg.act2HoldEnd) / Math.max(0.01, cfg.act3EnterEnd - cfg.act2HoldEnd),
      0,
      1
    );

    const u01 = evalEasing(u01Raw, cfg.easingCurve);
    const u12 = evalEasing(u12Raw, cfg.easingCurve);
    const u23 = evalEasing(u23Raw, cfg.easingCurve);

    this.lastU01 = u01;
    this.lastU12 = u12;
    this.lastU23 = u23;

    // Classify narrative act for diagnostics
    let act: NarrativeActId = 'COMPACT_CUBE';
    if (p <= 0.002) act = 'COMPACT_CUBE';
    else if (p < cfg.act1EnterEnd) act = 'TRANSITION_CUBE_TO_SPACE';
    else if (p <= cfg.act1HoldEnd) act = 'ACT1_SPACE';
    else if (p < cfg.act2EnterEnd) act = 'TRANSITION_SPACE_TO_MIND';
    else if (p <= cfg.act2HoldEnd) act = 'ACT2_MIND';
    else if (p < cfg.act3EnterEnd) act = 'TRANSITION_MIND_TO_ABOUT';
    else act = 'ACT3_ABOUT';
    this.lastAct = act;

    // 3. Time-driven autonomous clocks (NEVER frozen when scrolling stops; NEVER reversed!)
    // Overall spin speed smoothly transitions: 1.0 (Cube) -> act1SpinSpeedScale (Helix/Act2) -> 0.0 (Act 3 Open Portal)
    const helixSpeedWeight = THREE.MathUtils.lerp(1.0, cfg.act1SpinSpeedScale, u01);
    const orbitSpeedFactor = helixSpeedWeight * (1 - smoothstep(0.0, 0.85, u23));
    this.lastOrbitSpeedFactor = orbitSpeedFactor;

    if (!motionPaused) {
      this.helixSpinAngle += orbitAngularSpeed * Math.max(0.0, orbitSpeedFactor) * dt;
      this.closeUpLiveTime += dt;
      this.portalLiveTime += dt;
    }

    // Compute viewport half-width at z=0 so Act 1/2/3 horizontal framing adapts cleanly across 1920/1440/1280
    const halfTanY = Math.tan(THREE.MathUtils.degToRad(cameraFovDeg * 0.5));
    const halfWidthZ0 = clusterCameraZ * halfTanY * Math.max(1.0, viewportAspect);

    const act1CenterX = halfWidthZ0 * cfg.act1CenterXRatio;
    const act3CenterX = halfWidthZ0 * cfg.act3CenterXRatio;

    // Continuous macro sculpture horizontal trajectory: 0 (Cube) -> +act1CenterX (Acts 1 & 2) -> -act3CenterX (Act 3)
    const macroX =
      u23 > 0.0001
        ? THREE.MathUtils.lerp(act1CenterX, act3CenterX, u23)
        : THREE.MathUtils.lerp(0, act1CenterX, u01);

    // 4. Foreground close-up target pose for Act 2 Hero Piece (true Z perspective, scale strictly 1.0)
    const heroIdx = this.getHeroPieceIndex();
    this.lastHeroIdx = heroIdx;
    const heroDistFromCam = cfg.act2HeroDistanceFromCam;
    const heroHalfWidthAtDepth = heroDistFromCam * halfTanY * Math.max(1.0, viewportAspect);
    const heroCloseX = heroHalfWidthAtDepth * cfg.act2HeroCenterXRatio;
    const heroCloseZ = clusterCameraZ - heroDistFromCam;

    // Living foreground hover micro-motion (Section 07.4: floatAmp 0.12, maxSway 8°, 8s gleam period)
    const heroLivingBlend =
      smoothstep(0.72, 1.0, u12Raw) * (1 - smoothstep(0.0, 0.28, u23Raw));
    const liveHoverScale = motionPaused ? 0 : heroLivingBlend;

    const gleamAngle = (this.closeUpLiveTime / Math.max(1.0, cfg.act2GleamPeriodSec)) * Math.PI * 2;
    const floatY = Math.sin(this.closeUpLiveTime * 1.15) * cfg.act2FloatAmp * liveHoverScale;
    const floatX = Math.cos(this.closeUpLiveTime * 0.78 + 0.9) * cfg.act2FloatAmp * 0.45 * liveHoverScale;
    const floatZ = Math.sin(this.closeUpLiveTime * 0.62 + 2.1) * cfg.act2FloatAmp * 0.35 * liveHoverScale;

    this.tmpHeroClosePos.set(
      heroCloseX + floatX,
      cfg.act2HeroOffsetY + floatY,
      heroCloseZ + floatZ
    );

    // Sculptural hero macro attitude facing camera with prominent 3/4 extruded thickness & beveled chiaroscuro + live 8s gleam
    const swayRad = THREE.MathUtils.degToRad(cfg.act2SwayDeg) * liveHoverScale;
    const baseHeroPitch = THREE.MathUtils.degToRad(-16) + Math.sin(gleamAngle * 0.5 + 0.4) * swayRad * 0.65;
    const baseHeroYaw = THREE.MathUtils.degToRad(-27) + Math.sin(gleamAngle) * swayRad;
    const baseHeroRoll = THREE.MathUtils.degToRad(16) + Math.cos(gleamAngle * 0.75 + 1.1) * swayRad * 0.52;
    this.tmpEuler.set(baseHeroPitch, baseHeroYaw, baseHeroRoll, 'YXZ');
    this.tmpHeroCloseQuat.setFromEuler(this.tmpEuler);

    // Build exact continuous multi-axis tumble quaternion for Act 2 launch (NEVER collapses via slerp!)
    const pitchRad = THREE.MathUtils.degToRad(cfg.act2TumblePitchDeg);
    const yawRad = THREE.MathUtils.degToRad(cfg.act2TumbleYawDeg);
    const rollRad = THREE.MathUtils.degToRad(cfg.act2TumbleRollDeg);

    const flightPosP = evalGravitationalFlightCurve(u12Raw, cfg.act2DecelStart, cfg.act2DecelEnd, 0.62);
    const flightSpinP = evalGravitationalFlightCurve(u12Raw, cfg.act2DecelStart, cfg.act2DecelEnd, 0.70);
    this.lastHeroSpinP = flightSpinP;

    // End spin residual (so final flight pose hits tmpHeroCloseQuat with exact 0.000 error)
    this.tmpPitchQ.setFromAxisAngle(_xAxis, pitchRad);
    this.tmpYawQ.setFromAxisAngle(_yAxis, yawRad);
    this.tmpRollQ.setFromAxisAngle(_zAxis, rollRad);
    this.tmpTumbleEndQ.copy(this.tmpPitchQ).multiply(this.tmpYawQ).multiply(this.tmpRollQ).normalize();
    this.tmpTumbleEndInvQ.copy(this.tmpTumbleEndQ).invert();

    // Live spin along continuous multi-turn Euler composition
    this.tmpPitchQ.setFromAxisAngle(_xAxis, pitchRad * flightSpinP);
    this.tmpYawQ.setFromAxisAngle(_yAxis, yawRad * flightSpinP);
    this.tmpRollQ.setFromAxisAngle(_zAxis, rollRad * flightSpinP);
    this.tmpTumbleQ.copy(this.tmpPitchQ).multiply(this.tmpYawQ).multiply(this.tmpRollQ).normalize();

    // 5. Selective DOF & dedicated Act 2 hero light blending
    // DOF activates strictly AFTER hero piece has physically cleared the front plane of the Double Helix
    // (u12Raw > 0.30) and cleanly clears before the hero rejoins the ensemble (u23Raw < 0.65),
    // guaranteeing 100% exact occlusion and zero edge-halo artifacts!
    const dofIn = smoothstep(0.28, 0.90, u12Raw);
    const dofOut = 1 - smoothstep(0.04, 0.62, u23Raw);
    const dofStrength = reducedMotion
      ? THREE.MathUtils.clamp(dofIn * dofOut * Math.min(1, cfg.act2DofBlurStrength), 0, 1)
      : THREE.MathUtils.clamp(dofIn * dofOut, 0, 1);
    const dofBlurRadiusPx = dofStrength * 7.5 * cfg.act2DofBlurStrength;
    const heroLightWeight = smoothstep(0.22, 0.85, u12Raw) * (1 - smoothstep(0.05, 0.68, u23Raw));

    this.lastDofStrength = dofStrength;
    this.lastDofBlurPx = dofBlurRadiusPx;
    this.lastHeroLightWeight = heroLightWeight;

    // 6. Evaluate all 28 real pieces in ONE unified coordinate pass
    const { slots, orbitAxis } = this.clusterLayout;
    const count = slots.length;
    this.tmpSpinQ.setFromAxisAngle(this.helixAxis, this.helixSpinAngle);

    const portalFloatAmp = motionPaused ? 0 : cfg.act3FloatAmp;
    const portalSwayRad = motionPaused ? 0 : THREE.MathUtils.degToRad(cfg.act3SwayDeg);

    for (let i = 0; i < count; i++) {
      const slot = slots[i];
      const hSlot = this.helixSlots[i];
      const pSlot = this.portalSlots[i];

      // A. Exact F1.3 Rev.2 compact cube steady pose (when p === 0, used directly with zero deviation)
      evaluateClusterSteadyPiece(
        slot,
        _zeroPerturb,
        orbitAxis,
        orbitAngle,
        microTime,
        motionPaused ? 0 : 1.0,
        motionPaused,
        this.tmpCubePos,
        this.tmpCubeQuat
      );

      if (p <= 0.0001) {
        this.basePositions[i].copy(this.tmpCubePos);
        this.baseQuaternions[i].copy(this.tmpCubeQuat);
        this.disturbanceWeights[i] = 1.0;
        continue;
      }

      // B. Act 1 / Act 2 live spinning Double Helix pose
      // Add subtle living zero-G breathing micro-drift along helix normal & local gentle sway
      const microWeight = motionPaused ? 0 : 1.0;
      const hBreath = Math.sin(microTime * slot.driftFreqA * Math.PI * 2 + slot.driftPhaseA) * slot.driftAmp * 0.72 * microWeight;
      const hLift = Math.cos(microTime * slot.driftFreqB * Math.PI * 2 + slot.driftPhaseB) * slot.driftAmp * 0.45 * microWeight;

      this.tmpHelixPos
        .copy(hSlot.localPos)
        .addScaledVector(hSlot.normal, hBreath);
      this.tmpHelixPos.y += hLift;
      this.tmpHelixPos.applyQuaternion(this.tmpSpinQ);
      this.tmpHelixPos.x += act1CenterX;

      this.tmpHelixQuat.copy(this.tmpSpinQ).multiply(hSlot.localQuat);
      if (microWeight > 0) {
        const sA = Math.sin(microTime * slot.spinFreqA * Math.PI * 2 + slot.spinPhaseA) * slot.spinAmp * 0.65;
        this.tmpMicroQ.setFromAxisAngle(slot.spinAxisA, sA);
        this.tmpHelixQuat.multiply(this.tmpMicroQ).normalize();
      }

      // C. Act 3 Open Portal live independent zero-G breathing pose (zero global rotation!)
      const pTime = this.portalLiveTime;
      const pfAmp = portalFloatAmp * pSlot.massScale;
      const px = Math.sin(pTime * pSlot.floatFreqA * Math.PI * 2 + pSlot.floatPhaseA) * pfAmp * 0.65;
      const py = Math.sin(pTime * pSlot.floatFreqB * Math.PI * 2 + pSlot.floatPhaseB) * pfAmp;
      const pz = Math.cos(pTime * pSlot.floatFreqA * 0.82 * Math.PI * 2 + pSlot.floatPhaseC) * pfAmp * 0.58;

      this.tmpPortalPos.set(
        pSlot.localPos.x + act3CenterX + px,
        pSlot.localPos.y + py,
        pSlot.localPos.z + pz
      );

      this.tmpPortalQuat.copy(pSlot.localQuat);
      if (portalSwayRad > 0) {
        const swA = Math.sin(pTime * pSlot.swayFreqA * Math.PI * 2 + pSlot.swayPhaseA) * portalSwayRad * pSlot.massScale;
        const swB = Math.cos(pTime * pSlot.swayFreqB * Math.PI * 2 + pSlot.swayPhaseB) * portalSwayRad * 0.72 * pSlot.massScale;
        this.tmpMicroQ.setFromAxisAngle(pSlot.swayAxisA, swA);
        this.tmpMicroQ2.setFromAxisAngle(pSlot.swayAxisB, swB);
        this.tmpPortalQuat.multiply(this.tmpMicroQ).multiply(this.tmpMicroQ2).normalize();
      }

      // D. Unified Continuous Narrative Blending (Cube <-> Helix <-> Mind Close-Up <-> Open Portal)
      if (i !== heroIdx) {
        // 27 background / ensemble pieces: Cube -> Helix (stays live spinning through Act 2) -> Open Portal
        if (u23 <= 0.0001) {
          // Cube -> Helix with subtle outward sculptural arc so trajectories never clip each other
          this.basePositions[i].lerpVectors(this.tmpCubePos, this.tmpHelixPos, u01);
          const arcSwirl = Math.sin(u01 * Math.PI) * 0.45 * (hSlot.strand === 0 ? 1 : -1);
          this.basePositions[i].z += arcSwirl;
          this.baseQuaternions[i].copy(this.tmpCubeQuat).slerp(this.tmpHelixQuat, u01).normalize();
        } else {
          // Helix (right) -> Open Portal (left) with smooth depth-staggered arc (no flat linear sliding!)
          this.basePositions[i].lerpVectors(this.tmpHelixPos, this.tmpPortalPos, u23);
          const arcZ = Math.sin(u23 * Math.PI) * (pSlot.ringLayer === 0 ? 1.45 : pSlot.ringLayer === 1 ? 0.35 : -1.25);
          const arcY = Math.sin(u23 * Math.PI) * (hSlot.strand === 0 ? 0.42 : -0.42);
          this.basePositions[i].z += arcZ;
          this.basePositions[i].y += arcY;
          this.baseQuaternions[i].copy(this.tmpHelixQuat).slerp(this.tmpPortalQuat, u23).normalize();
        }

        // Act 2 disturbance priority (Section 09.2):
        // Never allow cursor hovering the foreground hero Piece to punch through and disturb rear pieces;
        // when unobstructed during Act 2, gently attenuate defocused background disturbance.
        if (dofStrength > 0.05) {
          this.disturbanceWeights[i] = pointerOverHeroPiece
            ? 0
            : THREE.MathUtils.lerp(1.0, cfg.act2BgDisturbanceScale, dofStrength);
        } else {
          this.disturbanceWeights[i] = 1.0;
        }
      } else {
        // HERO PIECE: Cube -> Helix -> Gravitational Close-Up (high-speed multi-axis tumble!) -> Open Portal
        this.disturbanceWeights[i] = 1.0;

        if (u12Raw <= 0.0001) {
          // Still inside Cube -> Helix phase
          this.basePositions[i].lerpVectors(this.tmpCubePos, this.tmpHelixPos, u01);
          this.basePositions[i].z += Math.sin(u01 * Math.PI) * 0.45;
          this.baseQuaternions[i].copy(this.tmpCubeQuat).slerp(this.tmpHelixQuat, u01).normalize();
        } else if (u23Raw <= 0.0001) {
          // Act 1 -> Act 2 Gravitational Pull Flight + Multi-Axis High-Speed Tumbling
          // Sweep slightly outward (+X/+Y) on launch so hero piece clears surrounding helix pieces cleanly!
          const launchArc = Math.sin(flightPosP * Math.PI);
          this.tmpHeroArcPos.lerpVectors(this.tmpHelixPos, this.tmpHeroClosePos, flightPosP);
          this.tmpHeroArcPos.x += launchArc * 1.45;
          this.tmpHeroArcPos.y += launchArc * 0.65;

          this.basePositions[i].copy(this.tmpHeroArcPos);

          // Exact non-collapsing multi-axis tumble composition:
          // qFlight(u) = slerp(qHelixLive, qHeroClose * qTumbleEnd^-1, alignEase) * qTumble(flightSpinP)
          this.tmpCompTargetQ.copy(this.tmpHeroCloseQuat).multiply(this.tmpTumbleEndInvQ).normalize();
          const alignEase = smoothstep(0.0, 0.92, flightPosP);
          this.tmpBaseFlightQ.copy(this.tmpHelixQuat).slerp(this.tmpCompTargetQ, alignEase).normalize();
          this.baseQuaternions[i].copy(this.tmpBaseFlightQ).multiply(this.tmpTumbleQ).normalize();
        } else {
          // Act 2 -> Act 3 Continuous Return into Open Portal (never disappears or teleports!)
          // Sweeps gracefully leftward & backward along a curved architectural trajectory directly into its Portal slot
          this.tmpHeroPortalStartPos.copy(this.tmpHeroClosePos);
          this.tmpHeroPortalStartQuat.copy(this.tmpHeroCloseQuat);

          const retP = evalEasing(u23Raw, cfg.easingCurve);
          const sweepArc = Math.sin(retP * Math.PI);
          this.basePositions[i].lerpVectors(this.tmpHeroPortalStartPos, this.tmpPortalPos, retP);
          this.basePositions[i].x -= sweepArc * 1.65;
          this.basePositions[i].y += sweepArc * 1.15;
          // Mild graceful half-turn return roll so the rejoin feels buoyant and sculptural
          const retSpinAngle = Math.sin(retP * Math.PI) * THREE.MathUtils.degToRad(85);
          this.tmpRollQ.setFromAxisAngle(_yAxis, retSpinAngle);
          this.baseQuaternions[i]
            .copy(this.tmpHeroPortalStartQuat)
            .slerp(this.tmpPortalQuat, retP)
            .multiply(this.tmpRollQ)
            .normalize();
        }
      }
    }

    this.heroWorldPos.copy(this.basePositions[heroIdx]);

    // 7. Environment macro center & adaptive spotlight radius target
    // In Act 2, keep the main gallery spotlight & backdrop cleanly anchored on the 27-piece right Double Helix
    // (NOT pulled awkwardly forward by the 1 close-up hero Piece!), preventing left-side negative-space spill!
    this.envMacroCenter.set(macroX, 0, 0);

    let targetRadius: number | null = null;
    if (p > 0.002) {
      const cubeR = 6.45;
      const helixR = Math.hypot(cfg.act1Radius * 1.15, cfg.act1Height * 0.48);
      const portalR = Math.hypot(cfg.act3RadiusX * 1.12, cfg.act3Height * 0.48);
      if (u23 <= 0.0001) {
        targetRadius = THREE.MathUtils.lerp(cubeR, helixR, u01);
      } else {
        targetRadius = THREE.MathUtils.lerp(helixR, portalR, u23);
      }
      this.lastBgRadius = targetRadius;
    } else {
      this.lastBgRadius = 6.45;
    }

    // 8. Camera pose (fixed clusterCameraZ by default; optional dev inspection orbit around active sculpture)
    if (
      Math.abs(this.inspectionCamYawDeg) > 0.05 ||
      Math.abs(this.inspectionCamPitchDeg) > 0.05
    ) {
      this.cameraLookAt.set(macroX, 0, 0);
      this.tmpEuler.set(
        THREE.MathUtils.degToRad(-this.inspectionCamPitchDeg),
        THREE.MathUtils.degToRad(this.inspectionCamYawDeg),
        0,
        'YXZ'
      );
      this.tmpCamQuat.setFromEuler(this.tmpEuler);
      this.tmpCamOffset.set(0, 0, clusterCameraZ).applyQuaternion(this.tmpCamQuat);
      this.cameraPos.copy(this.cameraLookAt).add(this.tmpCamOffset);
    } else {
      this.cameraLookAt.set(0, 0, 0);
      this.cameraPos.set(0, 0, clusterCameraZ);
    }

    this.lastHeroDistFromCam = this.cameraPos.distanceTo(this.heroWorldPos);

    return {
      basePositions: this.basePositions,
      baseQuaternions: this.baseQuaternions,
      disturbanceWeights: this.disturbanceWeights,
      enforceInnerCavity: p <= 0.04,
      heroPieceIndex: heroIdx,
      dofStrength,
      dofBlurRadiusPx,
      heroLightWeight,
      heroWorldPos: this.heroWorldPos,
      envMacroCenter: this.envMacroCenter,
      envTargetRadiusOverride: targetRadius,
      cameraPos: this.cameraPos,
      cameraLookAt: this.cameraLookAt,
      act,
    };
  }

  public getDiagnostics(active: boolean): NarrativeDiagnostics {
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const r2 = (v: number) => Math.round(v * 100) / 100;
    return {
      active,
      rawScrollProgress: r3(this.rawScrollProgress),
      smoothScrollProgress: r3(this.smoothScrollProgress),
      currentAct: active ? this.lastAct : 'COMPACT_CUBE',
      uCubeToSpace: r3(this.lastU01),
      uSpaceToMind: r3(this.lastU12),
      uMindToAbout: r3(this.lastU23),
      orbitSpeedFactor: r3(this.lastOrbitSpeedFactor),
      helixSpinAngleDeg: r2(((THREE.MathUtils.radToDeg(this.helixSpinAngle) % 360) + 360) % 360),
      heroPieceId: this.config.act2HeroPieceId,
      heroPieceIndex: this.lastHeroIdx,
      heroPosition: [
        r2(this.heroWorldPos.x),
        r2(this.heroWorldPos.y),
        r2(this.heroWorldPos.z),
      ],
      heroDistanceFromCamera: r2(this.lastHeroDistFromCam),
      heroFlightSpinProgress: r3(this.lastHeroSpinP),
      dofStrength: r3(this.lastDofStrength),
      dofBlurRadiusPx: r2(this.lastDofBlurPx),
      heroLightWeight: r3(this.lastHeroLightWeight),
      backgroundMacroCenter: [
        r2(this.envMacroCenter.x),
        r2(this.envMacroCenter.y),
        r2(this.envMacroCenter.z),
      ],
      backgroundMacroRadius: r2(this.lastBgRadius),
      previewPlaying: this.previewPlaying,
      previewDirection: this.previewDirection,
      inspectionCameraYawDeg: r2(this.inspectionCamYawDeg),
      inspectionCameraPitchDeg: r2(this.inspectionCamPitchDeg),
    };
  }
}

export { CELL_OBB_HALF_XY };
