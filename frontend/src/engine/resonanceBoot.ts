import * as THREE from 'three';
import {
  BOARD_HALF_SPAN,
  type OpposingResonancePair,
} from './boardConstruction';
import { GAMEPLAY_LAYOUT_CONFIG } from './gameplayLayout';
import { smoothstep } from './rippleDeconstruction';

/**
 * Phase 2.3 (Task B) — Resonance Boot (Confirmed Scheme D).
 *
 * Strictly separates:
 * - CONFIRMED direction:
 *   - User explicitly initiates match start from `BOARD_STANDBY` (never auto-starts).
 *   - Uses the original 24 edge pieces & their 12 opposing pair relationships at low intensity
 *     to transmit inward wakeup signals into the 10×10 matrix while synchronizing the 4 corner terminals.
 *   - Strictly preserves P2.1 Rev.1 random `restOrientation` on all peripheral pieces (ZERO straightening!).
 *   - NEVER triggers material fracture, cell clears, score increments, STEP increments, or fake AI telemetry.
 * - TENTATIVE engineering parameters (initial calibration, explicitly tunable):
 *   - `durationMs = 1400` (`reducedMotionDurationMs = 360`)
 *   - `resonanceIntensity = 0.70` (70% restrained wakeup intensity)
 *   - `pairStaggerWindowMs = 320` (symmetric outer-to-inner pair wakeup)
 *   - `edgeInwardPulseDist = 0.11` (subtle micro-breath along inward normal without changing yaw)
 */
export const RESONANCE_BOOT_CONFIG = Object.freeze({
  confirmed: Object.freeze({
    scheme: 'D_RESONANCE_BOOT' as const,
    preservesRandomRestOrientation: true,
    modifiesGameMetrics: false,
  }),
  tentative: Object.freeze({
    durationMs: 1400,
    reducedMotionDurationMs: 360,
    resonanceIntensity: 0.7,
    pairStaggerWindowMs: 320,
    pairWaveDurationMs: 560,
    centerRippleStartMs: 520,
    centerRippleDurationMs: 780,
    emitterWarmupStartRatio: 0.66,
    edgeInwardPulseDist: 0.11,
    edgeBevelSheenMax: 0.56,
  }),
});

export interface ResonanceBootDiagnostics {
  readonly active: boolean;
  readonly completed: boolean;
  readonly elapsedMs: number;
  readonly totalDurationMs: number;
  readonly progress: number;
  readonly intensity: number;
  readonly activePairWaveCount: number;
  readonly centerRippleRadiusWorld: number;
  readonly emitterWarmupProgress: number;
}

interface PairWaveSchedule {
  readonly pair: OpposingResonancePair;
  readonly startSec: number;
  readonly durationSec: number;
  readonly posA: THREE.Vector3;
  readonly posB: THREE.Vector3;
  readonly boardEntryA: THREE.Vector3;
  readonly boardEntryB: THREE.Vector3;
}

function createCenterConvergenceRippleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uProgress: { value: 0 },
      uIntensity: { value: RESONANCE_BOOT_CONFIG.tentative.resonanceIntensity },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color('#e4e8f4') },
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
      uniform float uProgress;
      uniform float uIntensity;
      uniform float uOpacity;
      uniform vec3 uColor;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        // Primary smooth monochrome convergence wave expanding outward from board center
        float ringR = mix(0.04, 0.96, uProgress);
        float d1 = abs(r - ringR);
        float primaryRing = exp(-d1 * d1 * 210.0) * 0.72;

        // Subtle secondary trailing harmonic wave (restrained industrial optical pulse)
        float ringR2 = max(0.0, ringR - 0.13);
        float d2 = abs(r - ringR2);
        float trailRing = exp(-d2 * d2 * 160.0) * 0.28 * smoothstep(0.14, 0.35, uProgress);

        // Soft central core convergence glow peaking early then fading cleanly
        float coreGlow = exp(-r * r * 12.0) * (1.0 - smoothstep(0.12, 0.68, uProgress)) * 0.38;

        float env = sin(clamp(uProgress, 0.0, 1.0) * 3.14159265);
        float edgeFade = 1.0 - smoothstep(0.86, 1.0, r);
        float alpha = (primaryRing + trailRing + coreGlow) * env * edgeFade * uIntensity * uOpacity * 0.62;
        gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.72));
      }
    `,
  });
}

/**
 * Self-contained single-WebGL visual & motion-envelope driver for Phase 2.3 Task B (Resonance Boot).
 * Strictly zero draw calls when inactive (`group.visible = false`).
 */
export class ResonanceBootSystem {
  public readonly group = new THREE.Group();

  private readonly pairs: readonly OpposingResonancePair[];
  private readonly pairPositionsA: readonly THREE.Vector3[];
  private readonly pairPositionsB: readonly THREE.Vector3[];
  private readonly slotToPairLink = new Map<
    number,
    { readonly pairIndex: number; readonly isEndA: boolean }
  >();

  // Pooled 24 opposing inward wakeup filaments (1 InstancedMesh -> 1 draw call only during boot!)
  private readonly waveGeo: THREE.PlaneGeometry;
  private readonly waveMat: THREE.MeshBasicMaterial;
  private readonly waveMesh: THREE.InstancedMesh;

  // Center-out convergence ripple plane across the 10×10 board
  private readonly rippleGeo: THREE.PlaneGeometry;
  private readonly rippleMat: THREE.ShaderMaterial;
  private readonly rippleMesh: THREE.Mesh;

  // Fixed overhead optical emitter warmup aperture flare (bridges Resonance Boot -> Optical Fabrication)
  private readonly emitterGeo: THREE.CircleGeometry;
  private readonly emitterMat: THREE.MeshBasicMaterial;
  private readonly emitterMesh: THREE.Mesh;

  private active = false;
  private completed = false;
  private reducedMotion = false;
  private elapsedSec = 0;
  private totalDurationSec = RESONANCE_BOOT_CONFIG.tentative.durationMs / 1000;
  private schedules: PairWaveSchedule[] = [];
  private activePairWaveCount = 0;
  private centerRippleRadiusWorld = 0;
  private emitterWarmupProgress = 0;

  // Zero-GC scratch objects
  private readonly dummyMatrix = new THREE.Matrix4();
  private readonly dummyPos = new THREE.Vector3();
  private readonly dummyQuat = new THREE.Quaternion();
  private readonly dummyScale = new THREE.Vector3();
  private readonly zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly tmpColor = new THREE.Color();
  private readonly baseWaveColor = new THREE.Color('#dfe4f2');

  constructor(
    pairs: readonly OpposingResonancePair[],
    perimeterPositions: readonly THREE.Vector3[]
  ) {
    this.pairs = pairs;
    this.group.name = 'Phase23_ResonanceBootGroup';
    this.group.visible = false;

    const posA: THREE.Vector3[] = [];
    const posB: THREE.Vector3[] = [];
    for (let i = 0; i < pairs.length; i++) {
      const p = pairs[i];
      posA.push(perimeterPositions[p.slotIndexA].clone());
      posB.push(perimeterPositions[p.slotIndexB].clone());
      this.slotToPairLink.set(p.slotIndexA, { pairIndex: i, isEndA: true });
      this.slotToPairLink.set(p.slotIndexB, { pairIndex: i, isEndA: false });
    }
    this.pairPositionsA = posA;
    this.pairPositionsB = posB;

    // 1. 24 inward low-intensity wakeup filaments (2 per opposing pair)
    this.waveGeo = new THREE.PlaneGeometry(1, 1);
    this.waveGeo.rotateX(-Math.PI * 0.5);
    this.waveMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.waveMesh = new THREE.InstancedMesh(this.waveGeo, this.waveMat, pairs.length * 2);
    this.waveMesh.name = 'ResonanceBootOpposingWaves_24';
    this.waveMesh.frustumCulled = false;
    this.waveMesh.raycast = () => {};
    for (let i = 0; i < pairs.length * 2; i++) {
      this.waveMesh.setMatrixAt(i, this.zeroMatrix);
      this.waveMesh.setColorAt(i, new THREE.Color(0x000000));
    }
    this.waveMesh.instanceMatrix.needsUpdate = true;
    if (this.waveMesh.instanceColor) this.waveMesh.instanceColor.needsUpdate = true;
    this.group.add(this.waveMesh);

    // 2. Center convergence ripple disk across the empty 10×10 board
    const rippleDiameter = 23.0; // Sweeps softly from center across [-8, 8] grid & kisses the 4 corners
    this.rippleGeo = new THREE.PlaneGeometry(rippleDiameter, rippleDiameter);
    this.rippleGeo.rotateX(-Math.PI * 0.5);
    this.rippleMat = createCenterConvergenceRippleMaterial();
    this.rippleMesh = new THREE.Mesh(this.rippleGeo, this.rippleMat);
    this.rippleMesh.name = 'ResonanceBootCenterRipple';
    this.rippleMesh.position.set(0, 0.024, 0);
    this.rippleMesh.raycast = () => {};
    this.group.add(this.rippleMesh);

    // 3. Fixed overhead emitter aperture warmup lens (at exact GAMEPLAY_LAYOUT_CONFIG fixedOverheadEmitterPos)
    const [ex, ey, ez] = GAMEPLAY_LAYOUT_CONFIG.tentative.fixedOverheadEmitterPos;
    this.emitterGeo = new THREE.CircleGeometry(0.24, 32);
    this.emitterGeo.rotateX(-Math.PI * 0.5);
    this.emitterMat = new THREE.MeshBasicMaterial({
      color: 0xeef2fc,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.emitterMesh = new THREE.Mesh(this.emitterGeo, this.emitterMat);
    this.emitterMesh.name = 'ResonanceBootEmitterWarmup';
    this.emitterMesh.position.set(ex, ey, ez);
    this.emitterMesh.raycast = () => {};
    this.group.add(this.emitterMesh);
  }

  public start(reducedMotion: boolean, durationMsOverride?: number): void {
    const cfg = RESONANCE_BOOT_CONFIG.tentative;
    this.reducedMotion = reducedMotion;
    const baseMs =
      durationMsOverride ?? (reducedMotion ? cfg.reducedMotionDurationMs : cfg.durationMs);
    this.totalDurationSec = Math.max(0.2, baseMs / 1000);
    this.elapsedSec = 0;
    this.active = true;
    this.completed = false;
    this.activePairWaveCount = 0;
    this.centerRippleRadiusWorld = 0;
    this.emitterWarmupProgress = 0;
    this.group.visible = true;

    const scale = this.totalDurationSec / (cfg.durationMs / 1000);
    const staggerSec = (cfg.pairStaggerWindowMs / 1000) * scale;
    const waveDurSec = (cfg.pairWaveDurationMs / 1000) * scale;

    // Symmetrical outer-to-inner pair wakeup rhythm: outer pairs (0,5) -> mid (1,4) -> inner (2,3)
    this.schedules = this.pairs.map((pair, idx) => {
      const distFromCenter = Math.abs(pair.index - 2.5); // 2.5 (outer), 1.5 (mid), 0.5 (inner)
      const tierNorm = 1 - (distFromCenter - 0.5) / 2.0; // 0.0 (outer) -> 0.5 (mid) -> 1.0 (inner)
      const axisOffset = pair.axis === 'horizontal' ? 0.14 : 0.0;
      const startSec = THREE.MathUtils.clamp(tierNorm + axisOffset, 0, 1) * staggerSec;

      const pA = this.pairPositionsA[idx];
      const pB = this.pairPositionsB[idx];
      const entryA =
        pair.axis === 'vertical'
          ? new THREE.Vector3(pA.x, 0.022, -BOARD_HALF_SPAN)
          : new THREE.Vector3(-BOARD_HALF_SPAN, 0.022, pA.z);
      const entryB =
        pair.axis === 'vertical'
          ? new THREE.Vector3(pB.x, 0.022, BOARD_HALF_SPAN)
          : new THREE.Vector3(BOARD_HALF_SPAN, 0.022, pB.z);

      return {
        pair,
        startSec,
        durationSec: waveDurSec,
        posA: pA,
        posB: pB,
        boardEntryA: entryA,
        boardEntryB: entryB,
      };
    });

    this.step(0);
  }

  public resetAndHide(): void {
    this.active = false;
    this.completed = false;
    this.elapsedSec = 0;
    this.activePairWaveCount = 0;
    this.centerRippleRadiusWorld = 0;
    this.emitterWarmupProgress = 0;
    this.group.visible = false;
    this.rippleMat.uniforms.uOpacity.value = 0;
    this.emitterMat.opacity = 0;
    for (let i = 0; i < this.pairs.length * 2; i++) {
      this.waveMesh.setMatrixAt(i, this.zeroMatrix);
    }
    this.waveMesh.instanceMatrix.needsUpdate = true;
  }

  public step(dt: number): { readonly completed: boolean; readonly progress: number } {
    if (!this.active) {
      return { completed: this.completed, progress: this.completed ? 1 : 0 };
    }

    const cfg = RESONANCE_BOOT_CONFIG.tentative;
    this.elapsedSec = Math.min(this.totalDurationSec, this.elapsedSec + dt);
    const globalP =
      this.totalDurationSec > 0 ? THREE.MathUtils.clamp(this.elapsedSec / this.totalDurationSec, 0, 1) : 1;
    const scale = this.totalDurationSec / (cfg.durationMs / 1000);

    // 1. Update 24 opposing inward wakeup filaments
    let activeWaves = 0;
    this.dummyQuat.identity();

    for (let i = 0; i < this.schedules.length; i++) {
      const s = this.schedules[i];
      const u = (this.elapsedSec - s.startSec) / Math.max(0.01, s.durationSec);
      const instA = i * 2;
      const instB = i * 2 + 1;

      if (u <= 0 || u >= 1) {
        this.waveMesh.setMatrixAt(instA, this.zeroMatrix);
        this.waveMesh.setMatrixAt(instB, this.zeroMatrix);
        continue;
      }

      activeWaves += 1;
      // Smooth inward travel pulse from opposing edge piece into board center (0, 0)
      const headEase = 1 - Math.pow(1 - Math.min(1, u * 1.15), 2.3);
      const tailEase = smoothstep(0.28, 1.0, u);
      const env = Math.sin(u * Math.PI) * cfg.resonanceIntensity;
      const beamThick = 0.085 + env * 0.075;

      const writeSegment = (instIdx: number, startPt: THREE.Vector3, isVert: boolean) => {
        const startCoord = isVert ? startPt.z : startPt.x;
        const headCoord = THREE.MathUtils.lerp(startCoord, 0, headEase);
        const tailCoord = THREE.MathUtils.lerp(startCoord, 0, tailEase);
        const segLen = Math.max(0.05, Math.abs(headCoord - tailCoord));
        const midCoord = (headCoord + tailCoord) * 0.5;

        if (isVert) {
          this.dummyPos.set(startPt.x, 0.022, midCoord);
          this.dummyScale.set(beamThick, 1, segLen);
        } else {
          this.dummyPos.set(midCoord, 0.022, startPt.z);
          this.dummyScale.set(segLen, 1, beamThick);
        }
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.waveMesh.setMatrixAt(instIdx, this.dummyMatrix);
        this.tmpColor.copy(this.baseWaveColor).multiplyScalar(env * 0.82);
        this.waveMesh.setColorAt(instIdx, this.tmpColor);
      };

      writeSegment(instA, s.posA, s.pair.axis === 'vertical');
      writeSegment(instB, s.posB, s.pair.axis === 'vertical');
    }

    this.activePairWaveCount = activeWaves;
    this.waveMesh.instanceMatrix.needsUpdate = true;
    if (this.waveMesh.instanceColor) this.waveMesh.instanceColor.needsUpdate = true;

    // 2. Center convergence radial wakeup ripple across empty board
    const ripStart = (cfg.centerRippleStartMs / 1000) * scale;
    const ripDur = Math.max(0.05, (cfg.centerRippleDurationMs / 1000) * scale);
    const ripU = THREE.MathUtils.clamp((this.elapsedSec - ripStart) / ripDur, 0, 1);
    const ripVisible = this.elapsedSec >= ripStart && ripU < 1;
    this.rippleMesh.visible = ripVisible;
    this.rippleMat.uniforms.uProgress.value = ripU;
    this.rippleMat.uniforms.uOpacity.value = ripVisible ? 1 : 0;
    this.centerRippleRadiusWorld = ripVisible ? Math.round(ripU * 11.5 * 100) / 100 : 0;

    // 3. Fixed overhead emitter warmup handoff flare (ready for 0ms seam into Optical Fabrication)
    const warmU = smoothstep(cfg.emitterWarmupStartRatio, 1.0, globalP);
    this.emitterWarmupProgress = Math.round(warmU * 1000) / 1000;
    this.emitterMesh.visible = warmU > 0.01;
    this.emitterMat.opacity = warmU * 0.65 * cfg.resonanceIntensity;
    this.emitterMesh.scale.setScalar(0.55 + warmU * 0.65);

    if (this.elapsedSec >= this.totalDurationSec) {
      this.active = false;
      this.completed = true;
      this.group.visible = false;
      return { completed: true, progress: 1 };
    }

    return { completed: false, progress: globalP };
  }

  /**
   * Evaluates subtle inward breathing pulse + neutral specular sheen for an edge piece during Resonance Boot.
   * STRICTLY preserves `restQuat` untouched — NEVER straightens random rest orientation!
   */
  public evaluateEdgePieceBootPulse(
    slotIndex: number,
    basePos: THREE.Vector3,
    baseRestQuat: THREE.Quaternion,
    outPos: THREE.Vector3,
    outQuat: THREE.Quaternion
  ): { readonly envBoost: number } {
    outPos.copy(basePos);
    outQuat.copy(baseRestQuat);
    if (!this.active) return { envBoost: 0 };

    const link = this.slotToPairLink.get(slotIndex);
    if (!link) return { envBoost: 0 };

    const sched = this.schedules[link.pairIndex];
    if (!sched) return { envBoost: 0 };

    const cfg = RESONANCE_BOOT_CONFIG.tentative;
    const u = (this.elapsedSec - sched.startSec) / Math.max(0.01, sched.durationSec);
    if (u <= 0 || u >= 1) return { envBoost: 0 };

    const env = Math.sin(u * Math.PI) * cfg.resonanceIntensity;
    if (!this.reducedMotion) {
      const inwardDir = link.isEndA ? sched.pair.inwardDirA : sched.pair.inwardDirB;
      outPos.addScaledVector(inwardDir, cfg.edgeInwardPulseDist * env);
    }

    return { envBoost: env * cfg.edgeBevelSheenMax };
  }

  public getDiagnostics(): ResonanceBootDiagnostics {
    const progress =
      this.totalDurationSec > 0 ? THREE.MathUtils.clamp(this.elapsedSec / this.totalDurationSec, 0, 1) : 0;
    return {
      active: this.active,
      completed: this.completed,
      elapsedMs: Math.round(this.elapsedSec * 1000),
      totalDurationMs: Math.round(this.totalDurationSec * 1000),
      progress: Math.round(progress * 1000) / 1000,
      intensity: RESONANCE_BOOT_CONFIG.tentative.resonanceIntensity,
      activePairWaveCount: this.activePairWaveCount,
      centerRippleRadiusWorld: this.centerRippleRadiusWorld,
      emitterWarmupProgress: this.emitterWarmupProgress,
    };
  }

  public dispose(): void {
    this.waveGeo.dispose();
    this.waveMat.dispose();
    this.rippleGeo.dispose();
    this.rippleMat.dispose();
    this.emitterGeo.dispose();
    this.emitterMat.dispose();
  }
}
