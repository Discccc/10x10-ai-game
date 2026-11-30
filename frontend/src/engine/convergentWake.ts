import * as THREE from 'three';
import { BOARD_CELL_SIZE, logicalToWorldCellCenter } from './boardConstruction';
import type { CellMaterial } from './humanPlacement';
import type { GameplayMaterialId } from './opticalFabrication';
import { smoothstep } from './rippleDeconstruction';

/**
 * P2.7-A2 — Convergent Wake (Orbital Interception Material Stream).
 *
 * Strictly uses ONE pre-allocated GPU InstancedMesh inside the existing WebGL scene
 * (zero per-frame heap allocations, zero extra renderer/canvas, zero resource leaks across loops).
 *
 * Locked design parameters:
 * - density: 65%
 * - wakeExtension: 60%
 * - spread: 20%
 * - particleSize: 35%
 * - absorptionHighlight: 55%
 *
 * Source authenticity:
 * - Extracts particles ONLY from frozen authoritative remaining board cells and unconsumed
 *   candidate slots (NEVER from already-cleared lines or consumed slots).
 * - Preserves authentic 4-material monochrome palette (aluminum, graphite, obsidian, carbon_fiber).
 * - Particles fly along a curved helical slipstream and are intercepted by the live rising 28 pieces,
 *   triggering localized temporary absorption sheen that decays cleanly back to 0.
 */
export const CONVERGENT_WAKE_CONFIG = Object.freeze({
  density: 0.65,
  wakeExtension: 0.60,
  spread: 0.20,
  particleSize: 0.35,
  absorptionHighlight: 0.55,
  maxPoolParticles: 960,
});

export interface WakeBoardSourceCell {
  readonly row: number;
  readonly col: number;
  readonly material: CellMaterial;
}

export interface WakeCandidateSourceCell {
  readonly slotIndex: 0 | 1 | 2;
  readonly worldPos: readonly [number, number, number];
  readonly material: GameplayMaterialId;
}

export interface ConvergentWakeDiagnostics {
  readonly active: boolean;
  readonly boardSourceCellCount: number;
  readonly candidateSourceSlotCount: number;
  readonly candidateSourceCellCount: number;
  readonly materialCounts: Readonly<Record<CellMaterial, number>>;
  readonly totalSpawnedParticles: number;
  readonly activeParticles: number;
  readonly absorbedParticles: number;
  readonly peakActiveParticles: number;
  readonly peakAbsorptionHighlight: number;
  readonly cleanedUp: boolean;
}

interface WakeParticle {
  active: boolean;
  absorbed: boolean;
  startSec: number;
  durationSec: number;
  startPos: THREE.Vector3;
  targetPieceIdx: number;
  lateralOffset: THREE.Vector3;
  swirlPhase: number;
  swirlTurns: number;
  baseScale: number;
  color: THREE.Color;
  sourceKind: 'board' | 'candidate';
  sourceRow: number;
  sourceCol: number;
  sourceSlot: number;
}

interface PendingBoardDetach {
  readonly row: number;
  readonly col: number;
  readonly detachSec: number;
  detached: boolean;
}

interface PendingCandidateRetract {
  readonly slotIndex: 0 | 1 | 2;
  readonly startSec: number;
  readonly endSec: number;
}

const MATERIAL_WAKE_COLORS: Readonly<Record<CellMaterial, THREE.Color>> = {
  aluminum: new THREE.Color('#dce1ea'),
  graphite: new THREE.Color('#8e939e'),
  obsidian: new THREE.Color('#30333d'),
  carbon_fiber: new THREE.Color('#5a5f6c'),
  unknown: new THREE.Color('#90949d'),
};

function deterministicUnit(seed: number): number {
  let x = (seed ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

export class ConvergentWakeSystem {
  public readonly group = new THREE.Group();

  private readonly geo: THREE.BoxGeometry;
  private readonly mat: THREE.MeshPhysicalMaterial;
  private readonly mesh: THREE.InstancedMesh;
  private readonly pool: WakeParticle[];
  private readonly absorptionBoosts = new Float32Array(28);

  private active = false;
  private elapsedSec = 0;
  private reducedMotion = false;
  private boardSourceCellCount = 0;
  private candidateSourceSlotCount = 0;
  private candidateSourceCellCount = 0;
  private materialCounts: Record<CellMaterial, number> = {
    aluminum: 0,
    graphite: 0,
    obsidian: 0,
    carbon_fiber: 0,
    unknown: 0,
  };
  private totalSpawnedParticles = 0;
  private activeParticles = 0;
  private absorbedParticles = 0;
  private peakActiveParticles = 0;
  private peakAbsorptionHighlight = 0;
  private pendingBoardDetaches: PendingBoardDetach[] = [];
  private pendingCandidateRetracts: PendingCandidateRetract[] = [];

  // Zero-GC scratch objects
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpPrevPos = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpMatrix = new THREE.Matrix4();
  private readonly tmpForward = new THREE.Vector3(0, 0, 1);
  private readonly cellCenterScratch = new THREE.Vector3();

  constructor(envTexture: THREE.Texture) {
    this.group.name = 'P27_ConvergentWake';
    this.group.visible = false;

    // Fine chamfered monochrome industrial micro-filament shard (particle size 35%)
    this.geo = new THREE.BoxGeometry(0.095, 0.055, 0.34);
    this.mat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.62,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
      envMap: envTexture,
      envMapIntensity: 1.55,
      transparent: true,
      opacity: 0.92,
    });

    const max = CONVERGENT_WAKE_CONFIG.maxPoolParticles;
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, max);
    this.mesh.name = 'ConvergentWake_Particles';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};

    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    const white = new THREE.Color(0xffffff);
    this.pool = new Array<WakeParticle>(max);
    for (let i = 0; i < max; i++) {
      this.mesh.setMatrixAt(i, zeroMat);
      this.mesh.setColorAt(i, white);
      this.pool[i] = {
        active: false,
        absorbed: false,
        startSec: 0,
        durationSec: 0.6,
        startPos: new THREE.Vector3(),
        targetPieceIdx: i % 28,
        lateralOffset: new THREE.Vector3(),
        swirlPhase: 0,
        swirlTurns: 1,
        baseScale: 1,
        color: new THREE.Color(0xffffff),
        sourceKind: 'board',
        sourceRow: -1,
        sourceCol: -1,
        sourceSlot: -1,
      };
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.group.add(this.mesh);
  }

  /**
   * Starts Convergent Wake strictly from the frozen authoritative remaining board cells
   * and unconsumed candidate slots.
   */
  public start(params: {
    readonly boardSources: readonly WakeBoardSourceCell[];
    readonly candidateSources: readonly WakeCandidateSourceCell[];
    readonly pieceStartPositions: readonly THREE.Vector3[];
    readonly reducedMotion: boolean;
  }): void {
    this.clearAll();
    this.reducedMotion = params.reducedMotion;
    this.elapsedSec = 0;
    this.boardSourceCellCount = params.boardSources.length;
    this.candidateSourceCellCount = params.candidateSources.length;
    const slotSet = new Set<number>();
    for (const cs of params.candidateSources) slotSet.add(cs.slotIndex);
    this.candidateSourceSlotCount = slotSet.size;

    const totalSources = params.boardSources.length + params.candidateSources.length;
    if (totalSources === 0) {
      this.active = false;
      return;
    }

    const cfg = CONVERGENT_WAKE_CONFIG;
    const maxCap = cfg.maxPoolParticles;
    // Density 65%: ~8 particles per source cell when board is sparse, scaling smoothly under 960 pool cap
    const idealPerCell = params.reducedMotion ? 2 : Math.round(4 + cfg.density * 7);
    const particlesPerCell = Math.max(1, Math.min(idealPerCell, Math.floor(maxCap / totalSources)));
    const timeScale = params.reducedMotion ? 0.28 : 1.0;

    // Helper: pick closest rising peripheral piece for authentic orbital interception
    const pickTargetPiece = (wx: number, wz: number, salt: number): number => {
      let bestIdx = salt % Math.max(1, params.pieceStartPositions.length);
      let bestScore = Infinity;
      for (let i = 0; i < params.pieceStartPositions.length; i++) {
        const p = params.pieceStartPositions[i];
        const dist = Math.hypot(p.x - wx, p.z - wz) + deterministicUnit(salt * 31 + i) * 3.8;
        if (dist < bestScore) {
          bestScore = dist;
          bestIdx = i;
        }
      }
      return bestIdx;
    };

    let writeIdx = 0;
    const sizeBase = 0.62 + cfg.particleSize * 1.1; // particle size 35% => ~1.005× crisp micro-shard

    // 1. Spawn from frozen authoritative remaining board cells (ZERO cleared cells!)
    for (let s = 0; s < params.boardSources.length && writeIdx < maxCap; s++) {
      const src = params.boardSources[s];
      this.materialCounts[src.material] = (this.materialCounts[src.material] ?? 0) + 1;
      logicalToWorldCellCenter(src.row, src.col, this.cellCenterScratch);

      // Outer cells detach slightly earlier into the rising perimeter wake
      const radialNorm = Math.min(1, Math.hypot(src.row - 4.5, src.col - 4.5) / 6.4);
      const detachSec = (0.08 + (1 - radialNorm) * 0.24 + deterministicUnit(s * 17 + 3) * 0.06) * timeScale;
      this.pendingBoardDetaches.push({
        row: src.row,
        col: src.col,
        detachSec,
        detached: false,
      });

      const baseColor = MATERIAL_WAKE_COLORS[src.material] ?? MATERIAL_WAKE_COLORS.unknown;

      for (let k = 0; k < particlesPerCell && writeIdx < maxCap; k++) {
        const p = this.pool[writeIdx++];
        const seed = s * 97 + k * 13 + 11;
        const jx = (deterministicUnit(seed + 1) - 0.5) * BOARD_CELL_SIZE * 0.65;
        const jz = (deterministicUnit(seed + 2) - 0.5) * BOARD_CELL_SIZE * 0.65;
        const jy = 0.14 + deterministicUnit(seed + 3) * 0.26;

        p.active = true;
        p.absorbed = false;
        p.startSec = detachSec + k * (0.022 * cfg.wakeExtension) * timeScale;
        p.durationSec = (0.52 + cfg.wakeExtension * 0.36 + deterministicUnit(seed + 4) * 0.24) * timeScale;
        p.startPos.set(this.cellCenterScratch.x + jx, jy, this.cellCenterScratch.z + jz);
        p.targetPieceIdx = pickTargetPiece(p.startPos.x, p.startPos.z, seed);
        // Spread 20%: disciplined curved orbital slipstream arc
        p.lateralOffset.set(
          (deterministicUnit(seed + 5) - 0.5) * 4.2 * cfg.spread,
          (0.6 + deterministicUnit(seed + 6) * 2.4) * (0.4 + cfg.spread),
          (deterministicUnit(seed + 7) - 0.5) * 4.2 * cfg.spread
        );
        p.swirlPhase = deterministicUnit(seed + 8) * Math.PI * 2;
        p.swirlTurns = 0.65 + deterministicUnit(seed + 9) * 0.75;
        p.baseScale = sizeBase * (0.72 + deterministicUnit(seed + 10) * 0.55);
        p.color.copy(baseColor).offsetHSL(0, 0, (deterministicUnit(seed + 11) - 0.5) * 0.08);
        p.sourceKind = 'board';
        p.sourceRow = src.row;
        p.sourceCol = src.col;
        p.sourceSlot = -1;
      }
    }

    // 2. Spawn from unconsumed candidate slots (ZERO consumed slots!)
    const slotStartTimes = new Map<number, number>();
    for (let s = 0; s < params.candidateSources.length && writeIdx < maxCap; s++) {
      const src = params.candidateSources[s];
      this.materialCounts[src.material] = (this.materialCounts[src.material] ?? 0) + 1;
      const baseDetach = (0.12 + src.slotIndex * 0.06) * timeScale;
      if (!slotStartTimes.has(src.slotIndex)) {
        slotStartTimes.set(src.slotIndex, baseDetach);
        this.pendingCandidateRetracts.push({
          slotIndex: src.slotIndex,
          startSec: baseDetach,
          endSec: baseDetach + 0.28 * timeScale,
        });
      }
      const baseColor = MATERIAL_WAKE_COLORS[src.material] ?? MATERIAL_WAKE_COLORS.unknown;

      for (let k = 0; k < particlesPerCell && writeIdx < maxCap; k++) {
        const p = this.pool[writeIdx++];
        const seed = 5000 + s * 83 + k * 19;
        const jx = (deterministicUnit(seed + 1) - 0.5) * 0.55;
        const jz = (deterministicUnit(seed + 2) - 0.5) * 0.55;
        const jy = 0.1 + deterministicUnit(seed + 3) * 0.25;

        p.active = true;
        p.absorbed = false;
        p.startSec = baseDetach + k * (0.025 * cfg.wakeExtension) * timeScale;
        p.durationSec = (0.58 + cfg.wakeExtension * 0.34 + deterministicUnit(seed + 4) * 0.22) * timeScale;
        p.startPos.set(src.worldPos[0] + jx, src.worldPos[1] + jy, src.worldPos[2] + jz);
        p.targetPieceIdx = pickTargetPiece(p.startPos.x, p.startPos.z, seed);
        p.lateralOffset.set(
          (deterministicUnit(seed + 5) - 0.5) * 3.8 * cfg.spread,
          (0.9 + deterministicUnit(seed + 6) * 2.2) * (0.45 + cfg.spread),
          (deterministicUnit(seed + 7) - 0.5) * 3.8 * cfg.spread
        );
        p.swirlPhase = deterministicUnit(seed + 8) * Math.PI * 2;
        p.swirlTurns = 0.75 + deterministicUnit(seed + 9) * 0.65;
        p.baseScale = sizeBase * (0.78 + deterministicUnit(seed + 10) * 0.48);
        p.color.copy(baseColor).offsetHSL(0, 0, (deterministicUnit(seed + 11) - 0.5) * 0.08);
        p.sourceKind = 'candidate';
        p.sourceRow = -1;
        p.sourceCol = -1;
        p.sourceSlot = src.slotIndex;
      }
    }

    this.totalSpawnedParticles = writeIdx;
    this.active = writeIdx > 0;
    this.group.visible = this.active;
  }

  /**
   * Steps Convergent Wake trajectories toward the live moving 28 real pieces,
   * fires source detachment hooks, accumulates localized absorption highlights,
   * and returns per-piece highlight boosts [0..0.55] that decay cleanly back to 0.
   */
  public step(
    dt: number,
    livePiecePositions: readonly THREE.Vector3[],
    callbacks?: {
      readonly onBoardCellDetached?: (row: number, col: number) => void;
      readonly onCandidateSlotRetract?: (slotIndex: 0 | 1 | 2, progress01: number) => void;
    }
  ): Float32Array {
    // Decay localized absorption highlights smoothly toward 0
    const decayRate = this.reducedMotion ? 16.0 : 5.2;
    const decayFactor = Math.exp(-dt * decayRate);
    for (let i = 0; i < 28; i++) {
      this.absorptionBoosts[i] *= decayFactor;
      if (this.absorptionBoosts[i] < 0.001) this.absorptionBoosts[i] = 0;
    }

    if (!this.active) {
      this.mesh.count = 0;
      this.mesh.visible = false;
      this.activeParticles = 0;
      return this.absorptionBoosts;
    }

    this.elapsedSec += dt;

    // 1. Trigger synchronized detachment of remaining board cells & candidate slots
    if (callbacks?.onBoardCellDetached) {
      for (const item of this.pendingBoardDetaches) {
        if (!item.detached && this.elapsedSec >= item.detachSec) {
          item.detached = true;
          callbacks.onBoardCellDetached(item.row, item.col);
        }
      }
    }
    if (callbacks?.onCandidateSlotRetract) {
      for (const item of this.pendingCandidateRetracts) {
        if (this.elapsedSec >= item.startSec) {
          const p = THREE.MathUtils.clamp(
            (this.elapsedSec - item.startSec) / Math.max(0.01, item.endSec - item.startSec),
            0,
            1
          );
          callbacks.onCandidateSlotRetract(item.slotIndex, p);
        }
      }
    }

    // 2. Evaluate active particles in helical slipstream & check interception
    const maxHighlight = CONVERGENT_WAKE_CONFIG.absorptionHighlight;
    const spread = CONVERGENT_WAKE_CONFIG.spread;
    let visibleCount = 0;
    let remainingPendingOrLive = 0;

    for (let i = 0; i < this.totalSpawnedParticles; i++) {
      const p = this.pool[i];
      if (!p.active || p.absorbed) continue;

      if (this.elapsedSec < p.startSec) {
        remainingPendingOrLive += 1;
        continue;
      }

      const rawU = (this.elapsedSec - p.startSec) / Math.max(0.02, p.durationSec);
      if (rawU >= 1) {
        p.absorbed = true;
        p.active = false;
        this.absorbedParticles += 1;
        if (p.targetPieceIdx >= 0 && p.targetPieceIdx < 28) {
          const next = Math.min(maxHighlight, this.absorptionBoosts[p.targetPieceIdx] + 0.14);
          this.absorptionBoosts[p.targetPieceIdx] = next;
          if (next > this.peakAbsorptionHighlight) {
            this.peakAbsorptionHighlight = next;
          }
        }
        continue;
      }

      remainingPendingOrLive += 1;
      const target = livePiecePositions[p.targetPieceIdx] ?? livePiecePositions[0];
      const u = THREE.MathUtils.clamp(rawU, 0, 1);
      // Accelerating centripetal pull into the rising helical wake
      const ease = u * u * (2.2 - 1.2 * u);
      const arch = Math.sin(u * Math.PI);
      const swirlRadius = arch * (1.25 + spread * 2.4) * (1 - u * 0.45);
      const theta = p.swirlPhase + u * Math.PI * 2 * p.swirlTurns;

      this.tmpPos.lerpVectors(p.startPos, target, ease);
      this.tmpPos.x += p.lateralOffset.x * arch + Math.cos(theta) * swirlRadius;
      this.tmpPos.y += p.lateralOffset.y * arch + Math.sin(u * Math.PI) * 1.1;
      this.tmpPos.z += p.lateralOffset.z * arch + Math.sin(theta) * swirlRadius;

      // Tangent direction for clean wake elongation along motion vector
      const uPrev = Math.max(0, u - 0.04);
      const easePrev = uPrev * uPrev * (2.2 - 1.2 * uPrev);
      const archPrev = Math.sin(uPrev * Math.PI);
      const swirlRPrev = archPrev * (1.25 + spread * 2.4) * (1 - uPrev * 0.45);
      const thetaPrev = p.swirlPhase + uPrev * Math.PI * 2 * p.swirlTurns;
      this.tmpPrevPos.lerpVectors(p.startPos, target, easePrev);
      this.tmpPrevPos.x += p.lateralOffset.x * archPrev + Math.cos(thetaPrev) * swirlRPrev;
      this.tmpPrevPos.y += p.lateralOffset.y * archPrev + Math.sin(uPrev * Math.PI) * 1.1;
      this.tmpPrevPos.z += p.lateralOffset.z * archPrev + Math.sin(thetaPrev) * swirlRPrev;

      this.tmpDir.subVectors(this.tmpPos, this.tmpPrevPos);
      if (this.tmpDir.lengthSq() > 1e-6) {
        this.tmpDir.normalize();
        this.tmpQuat.setFromUnitVectors(this.tmpForward, this.tmpDir);
      } else {
        this.tmpQuat.identity();
      }

      const birthFade = smoothstep(0.0, 0.14, u);
      const absorbTaper = 1 - smoothstep(0.84, 1.0, u) * 0.55;
      const sc = p.baseScale * birthFade * absorbTaper;
      const streakStretch = 1.0 + arch * (1.45 * CONVERGENT_WAKE_CONFIG.wakeExtension + 0.55);
      this.tmpScale.set(sc, sc * 0.85, sc * streakStretch);

      this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.mesh.setMatrixAt(visibleCount, this.tmpMatrix);
      this.mesh.setColorAt(visibleCount, p.color);
      visibleCount += 1;
    }

    this.activeParticles = visibleCount;
    if (visibleCount > this.peakActiveParticles) {
      this.peakActiveParticles = visibleCount;
    }

    this.mesh.count = visibleCount;
    this.mesh.visible = visibleCount > 0;
    if (visibleCount > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }

    if (remainingPendingOrLive === 0) {
      this.active = false;
      this.mesh.count = 0;
      this.mesh.visible = false;
      this.group.visible = false;
    }

    return this.absorptionBoosts;
  }

  public isActive(): boolean {
    return this.active || this.activeParticles > 0;
  }

  public clearAll(): void {
    this.active = false;
    this.elapsedSec = 0;
    this.totalSpawnedParticles = 0;
    this.activeParticles = 0;
    this.absorbedParticles = 0;
    this.peakActiveParticles = 0;
    this.peakAbsorptionHighlight = 0;
    this.boardSourceCellCount = 0;
    this.candidateSourceSlotCount = 0;
    this.candidateSourceCellCount = 0;
    this.materialCounts = {
      aluminum: 0,
      graphite: 0,
      obsidian: 0,
      carbon_fiber: 0,
      unknown: 0,
    };
    this.pendingBoardDetaches = [];
    this.pendingCandidateRetracts = [];
    this.absorptionBoosts.fill(0);
    for (const p of this.pool) {
      p.active = false;
      p.absorbed = false;
    }
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.group.visible = false;
  }

  public getDiagnostics(): ConvergentWakeDiagnostics {
    return {
      active: this.active,
      boardSourceCellCount: this.boardSourceCellCount,
      candidateSourceSlotCount: this.candidateSourceSlotCount,
      candidateSourceCellCount: this.candidateSourceCellCount,
      materialCounts: { ...this.materialCounts },
      totalSpawnedParticles: this.totalSpawnedParticles,
      activeParticles: this.activeParticles,
      absorbedParticles: this.absorbedParticles,
      peakActiveParticles: this.peakActiveParticles,
      peakAbsorptionHighlight: Math.round(this.peakAbsorptionHighlight * 1000) / 1000,
      cleanedUp: !this.active && this.activeParticles === 0 && !this.mesh.visible,
    };
  }

  public dispose(): void {
    this.clearAll();
    this.group.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
    this.mesh.dispose();
  }
}
