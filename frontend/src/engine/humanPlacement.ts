import * as THREE from 'three';
import {
  BOARD_CELL_SIZE,
  BOARD_GRID_SIZE,
  BOARD_HALF_SPAN,
  logicalToWorldCellCenter,
  worldToLogicalCell,
} from './boardConstruction';
import type { BackendGameStateSnapshot, BackendMove } from './gameApiClient';
import { GAMEPLAY_LAYOUT_CONFIG } from './gameplayLayout';
import {
  FLAT_UP_QUAT,
  GAMEPLAY_MATERIAL_ORDER,
  type FabricatedCandidate,
  type GameplayMaterialId,
  type OpticalFabricationSystem,
} from './opticalFabrication';
import { buildPolyominoGeometry } from './polyominoGeometry';
import { smoothstep } from './rippleDeconstruction';
import type { ReliefTier } from './wallBlueprint';
import { sampleImpulseTransfer, type AiSpeed } from './impulseTransfer';

export const HUMAN_PLACEMENT_CONFIG = Object.freeze({
  pickupMs: 120,
  hoverCells: 0.8,
  inertia: 0.65,
  maxTiltDeg: 15,
  rebound: 0.2,
  legalOpacity: 0.25,
  snapMs: 90,
  settleMs: 100, // Concurrent contact highlight envelope.
  contactRadiusCells: 4,
  contactStrength: 0.65,
  contactMs: 580,
  returnMs: 260,
  returnLiftCells: 0.45,
  rejectionStrength: 0.4,
});

const config = HUMAN_PLACEMENT_CONFIG;
const dockScale = GAMEPLAY_LAYOUT_CONFIG.tentative.dockCellSize;
const hoverY = BOARD_CELL_SIZE * config.hoverCells;
const tiltLimit = THREE.MathUtils.degToRad(config.maxTiltDeg);
const boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const neutral = 'unknown';
export type CellMaterial = GameplayMaterialId | typeof neutral;

type CellFeedback = 'free' | 'occupied' | 'outside';
interface PreviewCell {
  readonly row: number;
  readonly col: number;
  readonly feedback: CellFeedback;
}
interface PlacementPreview {
  readonly move: BackendMove;
  readonly legal: boolean;
  readonly cells: readonly PreviewCell[];
}

interface Drag {
  readonly piece: FabricatedCandidate;
  readonly pointerId: number;
  readonly from: THREE.Vector3;
  readonly grab: THREE.Vector3;
  readonly target: THREE.Vector3;
  readonly velocity: THREE.Vector3;
  elapsed: number;
  preview: PlacementPreview | null;
}

interface Motion {
  readonly piece: FabricatedCandidate;
  readonly from: THREE.Vector3;
  readonly rotation: THREE.Quaternion;
  readonly fromScale: number;
  readonly to: THREE.Vector3;
  readonly move: BackendMove | null;
  readonly reject: boolean;
  readonly duration: number;
  readonly done?: () => void;
  elapsed: number;
}

interface AiMotion {
  readonly piece: FabricatedCandidate;
  readonly from: THREE.Vector3;
  readonly to: THREE.Vector3;
  readonly scale: number;
  readonly move: BackendMove;
  readonly speed: AiSpeed;
  readonly lift: number;
  readonly reduced: boolean;
  readonly planarSnap: boolean;
  readonly done: () => void;
  elapsedMs: number;
}

function toCellIndex(row: number, col: number): number {
  return row * BOARD_GRID_SIZE + col;
}

function evaluatePreview(
  piece: FabricatedCandidate,
  hit: THREE.Vector3,
  grab: THREE.Vector3,
  board: BackendGameStateSnapshot['board']
): PlacementPreview | null {
  if (!worldToLogicalCell(hit.x, hit.z)) return null;
  const col = Math.floor((hit.x + BOARD_HALF_SPAN) / BOARD_CELL_SIZE - grab.x - (piece.bboxCols - 1) / 2);
  const row = Math.floor((hit.z + BOARD_HALF_SPAN) / BOARD_CELL_SIZE - grab.z - (piece.bboxRows - 1) / 2);
  const cells: PreviewCell[] = piece.shape.map(([r, c]) => {
    const placeRow = row + r;
    const placeCol = col + c;
    const occupancy = board[placeRow]?.[placeCol];
    return {
      row: placeRow, col: placeCol,
      feedback: occupancy === undefined ? 'outside' : occupancy ? 'occupied' : 'free',
    };
  });
  return {
    move: { piece_index: piece.slotIndex, anchor_row: row, anchor_col: col },
    legal: row >= 0 && row < BOARD_GRID_SIZE && col >= 0 && col < BOARD_GRID_SIZE &&
      cells.every((cell) => cell.feedback === 'free'),
    cells,
  };
}

function makePositions(maxVertices: number): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxVertices * 3), 3)
    .setUsage(THREE.DynamicDrawUsage));
  return geometry;
}

function updatePositions(geometry: THREE.BufferGeometry, positions: number[]): void {
  const attribute = geometry.getAttribute('position') as THREE.BufferAttribute;
  attribute.array.set(positions);
  attribute.needsUpdate = true;
  geometry.setDrawRange(0, positions.length / 3);
}

/**
 * Same scene and frame clock as the wall. This class owns pointer-driven poses,
 * previews and the material grid. The engine owns session and network state.
 */
export class HumanPlacementSystem {
  public readonly group = new THREE.Group();
  private readonly cells = new Map<CellMaterial, THREE.InstancedMesh>();
  private readonly cellSurface = new Map<CellMaterial, number>();
  private readonly identities: (CellMaterial | null)[] = Array(BOARD_GRID_SIZE ** 2).fill(null);
  private readonly hiddenClearCells = new Set<number>();
  private renderedBoard: number[][] | null = null;
  private clearLocked = false;
  private labSavedState: {
    readonly identities: (CellMaterial | null)[];
    readonly board: number[][] | null;
  } | null = null;
  private readonly neutralMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x868686, roughness: 0.72, metalness: 0.2,
  });
  private readonly fill = new THREE.Mesh(makePositions(6 * 6), new THREE.MeshBasicMaterial({
    color: 0xf1f1f1, transparent: true, opacity: config.legalOpacity, depthWrite: false,
    toneMapped: false, side: THREE.DoubleSide,
  }));
  private readonly outline = new THREE.LineSegments(makePositions(6 * 44), new THREE.LineBasicMaterial({
    color: 0xf1f1f1, transparent: true, opacity: 0.92,
    depthTest: false, depthWrite: false, toneMapped: false,
  }));
  private readonly pulses = Array.from({ length: 8 }, () => new THREE.Vector3(0, 0, -1));
  private readonly ripple: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly raycaster = new THREE.Raycaster();
  private readonly ray = new THREE.Ray();
  private readonly inverseWorld = new THREE.Matrix4();
  private readonly pointerPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hit = new THREE.Vector3();
  private readonly cellCenter = new THREE.Vector3();
  private readonly cellMatrix = new THREE.Matrix4();
  private readonly tilt = new THREE.Euler();
  private readonly flat = new THREE.Quaternion();
  private drag: Drag | null = null;
  private pending: FabricatedCandidate | null = null;
  private motion: Motion | null = null;
  private aiMotion: AiMotion | null = null;
  public impulsePulse = 0;
  private pulseIndex = 0;

  constructor(private readonly fabrication: OpticalFabricationSystem) {
    this.group.name = 'Phase24_HumanPlacement';
    for (const id of [...GAMEPLAY_MATERIAL_ORDER, neutral] as const) {
      const reliefTier: ReliefTier = id === 'obsidian' ? 2 : id === 'graphite' ? 0 : 1;
      const { bodyGeometry, frontZ } = buildPolyominoGeometry({
        id: 'PlacedCell', cells: [{ row: 0, col: 0 }], materialTier: 'graphite', reliefTier,
      });
      bodyGeometry.applyQuaternion(FLAT_UP_QUAT);
      bodyGeometry.scale(BOARD_CELL_SIZE, BOARD_CELL_SIZE, BOARD_CELL_SIZE);
      const mesh = new THREE.InstancedMesh(
        bodyGeometry,
        id === neutral ? this.neutralMaterial : fabrication.getBoardMaterial(id),
        BOARD_GRID_SIZE ** 2,
      );
      mesh.name = `PlacedCells_${id}`;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.cells.set(id, mesh);
      this.cellSurface.set(id, frontZ * BOARD_CELL_SIZE);
      this.group.add(mesh);
    }

    const rippleGeometry = new THREE.PlaneGeometry(BOARD_HALF_SPAN * 2, BOARD_HALF_SPAN * 2);
    rippleGeometry.rotateX(-Math.PI / 2);
    this.ripple = new THREE.Mesh(rippleGeometry, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uPulses: { value: this.pulses },
        uRadius: { value: config.contactRadiusCells * BOARD_CELL_SIZE },
        uStrength: { value: config.contactStrength },
        uDuration: { value: config.contactMs / 1000 },
        uContact: { value: config.settleMs / 1000 },
      },
      vertexShader: `
        varying vec2 vPlane;
        void main() {
          vPlane = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vPlane;
        uniform vec3 uPulses[8];
        uniform float uRadius, uStrength, uDuration, uContact;
        void main() {
          float alpha = 0.0;
          for (int i = 0; i < 8; i++) {
            vec3 pulse = uPulses[i];
            if (pulse.z < 0.0) continue;
            float t = pulse.z / uDuration;
            float d = length(vPlane - pulse.xy) / uRadius;
            float crest = 1.0 - smoothstep(0.0, 0.080, abs(d - t));
            float falloff = (1.0 - smoothstep(0.0, 1.0, d)) * (1.0 - t);
            float flash = (1.0 - smoothstep(0.0, uContact, pulse.z)) * (1.0 - smoothstep(0.02, 0.32, d));
            alpha = max(alpha, (crest * falloff * 0.44 + flash * 0.43) * uStrength);
          }
          gl_FragColor = vec4(vec3(0.90), alpha);
        }
      `,
    }));
    this.ripple.position.y = 0.052;
    this.outline.renderOrder = 2;
    for (const mesh of [this.fill, this.outline, this.ripple]) {
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
    }
  }

  public get busy(): boolean {
    return Boolean(this.drag || this.pending || this.motion || this.clearLocked);
  }

  /** Returns true if any manual drag, snap/return motion, or AI impulse transfer is still in flight. */
  public isMotionOrDragBusy(): boolean {
    return Boolean(this.drag || this.pending || this.motion || this.aiMotion);
  }

  /** Returns true while any placement contact ripple is still visible on the board plane. */
  public hasActiveContactRipples(): boolean {
    for (const pulse of this.pulses) {
      if (pulse.z >= 0) return true;
    }
    return false;
  }

  /** P2.7-A2 Convergent Wake hook: detaches a single surviving board cell when its wake stream launches. */
  public hideCellForTerminalWake(row: number, col: number): void {
    this.hideCellDuringClear(row, col);
  }

  public setClearLock(locked: boolean): void {
    this.clearLocked = locked;
    if (locked && this.drag) {
      this.drawPreview(null);
    }
  }

  public isClearLocked(): boolean {
    return this.clearLocked;
  }

  public getMaterialLedger(): readonly (CellMaterial | null)[] {
    return [...this.identities];
  }

  public get pointerId(): number | null {
    return this.drag?.pointerId ?? null;
  }

  public pick(
    ndc: THREE.Vector2,
    camera: THREE.Camera,
    blockers: readonly THREE.Object3D[],
    state: BackendGameStateSnapshot,
    pointerId?: number,
  ): boolean {
    if (this.busy) return false;
    this.group.parent?.updateMatrixWorld(true);
    camera.updateMatrixWorld();
    this.raycaster.setFromCamera(ndc, camera);
    const candidates: FabricatedCandidate[] = [];
    for (let i = 0; i < state.available_pieces.length; i++) {
      const piece = this.fabrication.readyCandidate(i);
      if (piece && state.available_pieces[i]) candidates.push(piece);
    }
    const hit = this.raycaster.intersectObjects([
      ...blockers.filter((mesh) => mesh.visible),
      ...Array.from(this.cells.values()).filter((mesh) => mesh.visible),
      ...candidates.map((piece) => piece.bodyMesh),
    ], false)[0];
    const piece = candidates.find((candidate) => candidate.bodyMesh === hit?.object);
    if (!piece || !hit) return false;
    if (pointerId === undefined) return true;

    const from = piece.root.position.clone();
    const grab = piece.root.worldToLocal(hit.point.clone()).divideScalar(dockScale);
    this.fabrication.setLiftedSlot(piece.slotIndex);
    this.drag = {
      piece, pointerId, from, grab, target: from.clone(),
      velocity: new THREE.Vector3(), elapsed: 0, preview: null,
    };
    return true;
  }

  public point(
    ndc: THREE.Vector2,
    camera: THREE.Camera,
    board: BackendGameStateSnapshot['board'],
    insideCanvas: boolean,
    reduced: boolean,
    updatePreview: boolean,
  ): void {
    const drag = this.drag;
    if (!drag || !this.group.parent) return;
    camera.updateMatrixWorld();
    this.raycaster.setFromCamera(ndc, camera);
    this.inverseWorld.copy(this.group.parent.matrixWorld).invert();
    this.ray.copy(this.raycaster.ray).applyMatrix4(this.inverseWorld);
    if (updatePreview) {
      const gridHit = this.ray.intersectPlane(boardPlane, this.hit);
      const preview = insideCanvas && gridHit ? evaluatePreview(drag.piece, gridHit, drag.grab, board) : null;
      if (preview?.move.anchor_row !== drag.preview?.move.anchor_row ||
          preview?.move.anchor_col !== drag.preview?.move.anchor_col) {
        this.drawPreview(preview);
      }
      drag.preview = preview;
    }

    const travel = reduced ? 1 : smoothstep(0, config.pickupMs / 1000, drag.elapsed);
    const scale = THREE.MathUtils.lerp(dockScale, BOARD_CELL_SIZE, travel);
    const y = THREE.MathUtils.lerp(drag.from.y, reduced ? 0.05 : hoverY, travel);
    this.pointerPlane.constant = -(y + drag.grab.y * scale);
    if (insideCanvas && this.ray.intersectPlane(this.pointerPlane, this.hit)) {
      const x = this.hit.x - drag.grab.x * scale;
      const z = this.hit.z - drag.grab.z * scale;
      drag.target.set(x, y, z);
      drag.piece.root.scale.setScalar(scale / dockScale);
    }
  }

  public release(): BackendMove | null {
    const drag = this.drag;
    if (!drag) return null;
    this.pending = drag.piece;
    this.drag = null;
    this.drawPreview(null);
    return drag.preview?.legal ? drag.preview.move : null;
  }

  public hasInvalidPreview(): boolean {
    return this.drag?.preview?.legal === false;
  }

  public getPendingMaterial(): GameplayMaterialId | null {
    return this.pending?.materialId ?? null;
  }

  public returnToSlot(reduced: boolean, reject: boolean, done?: () => void): void {
    if (!this.pending) return;
    this.startMotion(this.pending.anchor.center, null, reduced, reject, done);
  }

  public snap(move: BackendMove, reduced: boolean, done: () => void): void {
    const piece = this.pending;
    if (!piece) return;
    const target = logicalToWorldCellCenter(
      move.anchor_row + (piece.bboxRows - 1) / 2,
      move.anchor_col + (piece.bboxCols - 1) / 2,
    );
    this.startMotion(target, move, reduced, false, done);
  }

  /** P3.1 X-RAY continuous 3D -> 2D slab thickness flattening + blueprint luminance lift (100% restored at factor=0). */
  public setXRayFlatten(factor: number): void {
    const f = THREE.MathUtils.clamp(factor, 0, 1);
    const scaleY = THREE.MathUtils.lerp(1.0, 0.06, f);
    for (const mesh of this.cells.values()) {
      mesh.scale.set(1, scaleY, 1);
      const mat = mesh.material;
      if (mat instanceof THREE.MeshStandardMaterial) {
        if (f > 0.001) {
          mat.emissive.setScalar(0.36 * f);
          mat.emissiveIntensity = 1.0;
        } else {
          mat.emissive.setScalar(0);
          mat.emissiveIntensity = 0;
        }
      }
    }
  }

  public transferAiPiece(
    piece: FabricatedCandidate, move: BackendMove, speed: AiSpeed, lift: number,
    reduced: boolean, done: () => void, planarSnap = false,
  ): void {
    this.fabrication.setLiftedSlot(piece.slotIndex);
    const to = logicalToWorldCellCenter(
      move.anchor_row + (piece.bboxRows - 1) / 2, move.anchor_col + (piece.bboxCols - 1) / 2,
    );
    const from = piece.root.position.clone();
    if (planarSnap) {
      from.y = 0.04;
      to.y = 0.04;
      piece.root.visible = true;
    }
    this.aiMotion = {
      piece, move, from, to, scale: piece.root.scale.x,
      speed, lift, reduced, planarSnap, done, elapsedMs: 0,
    };
    if (!reduced && !planarSnap) {
      this.drawPreview({ move, legal: true, cells: piece.shape.map(([r, c]) => ({
        row: move.anchor_row + r, col: move.anchor_col + c, feedback: 'free',
      })) });
    }
    this.stepAiMotion(0);
  }

  private startMotion(
    to: THREE.Vector3,
    move: BackendMove | null,
    reduced: boolean,
    reject: boolean,
    done?: () => void,
  ): void {
    const piece = this.pending!;
    this.pending = null;
    this.motion = {
      piece, from: piece.root.position.clone(), rotation: piece.root.quaternion.clone(),
      fromScale: piece.root.scale.x, to, move, reject, done, elapsed: 0,
      duration: reduced ? 0 : (move ? config.snapMs : config.returnMs) / 1000,
    };
    if (reduced) this.stepMotion(0);
  }

  private drawPreview(preview: PlacementPreview | null): void {
    this.fill.visible = Boolean(preview?.legal);
    this.outline.visible = Boolean(preview);
    if (!preview) return;
    this.outline.material.color.setHex(preview.legal ? 0xf1f1f1 : 0xa9a9a9);
    const lines: number[] = [];
    const tris: number[] = [];
    for (const cell of preview.cells) {
      logicalToWorldCellCenter(cell.row, cell.col, this.cellCenter);
      const { x, z } = this.cellCenter;
      const inset = BOARD_CELL_SIZE * 0.465;
      const id = this.identities[toCellIndex(cell.row, cell.col)] ?? neutral;
      const y = cell.feedback === 'occupied' ? (this.cellSurface.get(id) ?? 0) + 0.025 : 0.068;
      const corners = [
        [x - inset, z - inset], [x + inset, z - inset],
        [x + inset, z + inset], [x - inset, z + inset],
      ];
      const point = (i: number) => [corners[i][0], y, corners[i][1]];
      if (preview.legal) {
        tris.push(...point(0), ...point(1), ...point(2), ...point(0), ...point(2), ...point(3));
      }
      for (let i = 0; i < corners.length; i++) {
        const [ax, az] = corners[i];
        const [bx, bz] = corners[(i + 1) % corners.length];
        if (preview.legal) {
          lines.push(ax, y, az, bx, y, bz);
        } else {
          for (let dash = 0; dash < 4; dash++) {
            const start = dash / 4;
            const end = start + 0.135;
            lines.push(
              THREE.MathUtils.lerp(ax, bx, start), y, THREE.MathUtils.lerp(az, bz, start),
              THREE.MathUtils.lerp(ax, bx, end), y, THREE.MathUtils.lerp(az, bz, end),
            );
          }
        }
      }
      if (cell.feedback === 'occupied') {
        const arm = inset * 0.65;
        lines.push(x - arm, y, z - arm, x + arm, y, z + arm, x - arm, y, z + arm, x + arm, y, z - arm);
      } else if (cell.feedback === 'outside') {
        // A short exterior edge on the overflowing axis distinguishes outside
        // cells from occupied cells, which alone carry crosses.
        const edge = inset + 0.12;
        if (cell.row < 0 || cell.row >= BOARD_GRID_SIZE) {
          const dz = cell.row < 0 ? -edge : edge;
          lines.push(x - inset * 0.55, y, z + dz, x + inset * 0.55, y, z + dz);
        }
        if (cell.col < 0 || cell.col >= BOARD_GRID_SIZE) {
          const dx = cell.col < 0 ? -edge : edge;
          lines.push(x + dx, y, z - inset * 0.55, x + dx, y, z + inset * 0.55);
        }
      }
    }
    updatePositions(this.fill.geometry, tris);
    updatePositions(this.outline.geometry, lines);
  }

  public step(dt: number, reduced: boolean): void {
    const drag = this.drag;
    if (drag) {
      const root = drag.piece.root;
      if (reduced) {
        root.position.copy(drag.target);
        root.quaternion.identity();
      } else {
        // Damped follow in short substeps. The confirmed inertia/rebound values
        // scale the visual lag and overshoot envelope, not physical coefficients.
        const lag = BOARD_CELL_SIZE * (0.45 + config.inertia * 1.25);
        const stiffness = 850;
        const damping = 25;
        const substeps = Math.max(1, Math.ceil(dt / 0.006));
        const h = dt / substeps;
        for (let i = 0; i < substeps; i++) {
          for (const axis of ['x', 'z'] as const) {
            const offset = drag.target[axis] - root.position[axis];
            const displacement = THREE.MathUtils.clamp(offset, -lag, lag);
            drag.velocity[axis] += (displacement * stiffness - drag.velocity[axis] * damping) * h;
            root.position[axis] += drag.velocity[axis] * h;
            if (offset * (drag.target[axis] - root.position[axis]) < 0) {
              const rebound = root.position[axis] - drag.target[axis];
              root.position[axis] = drag.target[axis] + rebound * config.rebound;
              drag.velocity[axis] *= config.rebound;
            }
            root.position[axis] = THREE.MathUtils.clamp(root.position[axis], drag.target[axis] - lag, drag.target[axis] + lag);
          }
        }
        root.position.y = drag.target.y;
        this.tilt.set(
          THREE.MathUtils.clamp(-drag.velocity.z * 0.018 * config.inertia, -tiltLimit, tiltLimit),
          0,
          THREE.MathUtils.clamp(drag.velocity.x * 0.018 * config.inertia, -tiltLimit, tiltLimit),
        );
        root.quaternion.slerp(this.flat.setFromEuler(this.tilt), 1 - Math.exp(-dt * 22));
      }
      drag.elapsed += dt;
    }
    if (this.motion) this.stepMotion(dt);
    let active = false;
    for (const pulse of this.pulses) {
      if (pulse.z < 0) continue;
      pulse.z += dt;
      if (pulse.z >= config.contactMs / 1000 || reduced) pulse.z = -1;
      else active = true;
    }
    this.ripple.visible = active;
    if (this.aiMotion) this.stepAiMotion(dt);
  }

  private stepAiMotion(dt: number): void {
    const motion = this.aiMotion!;
    motion.elapsedMs += dt * 1000 * motion.speed;
    const { piece } = motion;
    if (motion.planarSnap) {
      // XR.3 Confirmed Planar Snap: 290ms planar glide + clean magnetic snap + brief confirmation brighten
      // (zero vertical lift, zero physical tumble, zero bounce, zero particles, zero camera shake)
      const totalMs = motion.reduced ? 80 : 290;
      const p = totalMs <= 0 ? 1 : THREE.MathUtils.clamp(motion.elapsedMs / totalMs, 0, 1);
      const slideT = smoothstep(0, 0.78, p);
      const easeOut = 1 - Math.pow(1 - slideT, 3);
      piece.root.position.lerpVectors(motion.from, motion.to, easeOut);
      piece.root.position.y = 0.04;
      piece.root.quaternion.identity();
      const targetScale = BOARD_CELL_SIZE / dockScale;
      const curScale = THREE.MathUtils.lerp(motion.scale, targetScale, easeOut);
      piece.root.scale.set(curScale, curScale * 0.12, curScale);
      const confirmGlow = p >= 0.72 ? Math.sin(((p - 0.72) / 0.28) * Math.PI) : 0;
      this.impulsePulse = 0;
      piece.bodyMesh.material.emissiveIntensity = confirmGlow * 0.32;
      if (p < 1) return;
      piece.bodyMesh.material.emissiveIntensity = 0;
      this.aiMotion = null;
      this.drawPreview(null);
      this.fabrication.setLiftedSlot(null);
      motion.done();
      return;
    }
    const pose = sampleImpulseTransfer(
      piece.root.position, motion.from, motion.to, motion.lift,
      motion.reduced ? Number.POSITIVE_INFINITY : motion.elapsedMs,
    );
    piece.root.scale.setScalar(THREE.MathUtils.lerp(motion.scale, BOARD_CELL_SIZE / dockScale, pose.blend));
    // Map the prototype envelope to a low emissive gain on the existing industrial material.
    this.impulsePulse = pose.pulse;
    piece.bodyMesh.material.emissiveIntensity = pose.pulse * 0.16;
    if (!pose.complete) return;
    this.aiMotion = null;
    this.drawPreview(null);
    this.fabrication.setLiftedSlot(null);
    if (!motion.reduced) {
      this.triggerContact(piece, motion.move);
      this.ripple.visible = true;
    }
    motion.done();
  }

  private stepMotion(dt: number): void {
    const motion = this.motion!;
    motion.elapsed += dt;
    const p = motion.duration === 0 ? 1 : Math.min(1, motion.elapsed / motion.duration);
    const ease = motion.move ? 1 - (1 - p) ** 2 : smoothstep(0, 1, p);
    const root = motion.piece.root;
    const rootScale = motion.move ? BOARD_CELL_SIZE / dockScale : 1;
    root.position.lerpVectors(motion.from, motion.to, ease);
    root.quaternion.copy(motion.rotation).slerp(this.flat.identity(), ease);
    root.scale.setScalar(THREE.MathUtils.lerp(motion.fromScale, rootScale, ease));
    if (!motion.move && p < 1) {
      const arc = Math.sin(Math.PI * p);
      root.position.y += arc * config.returnLiftCells * BOARD_CELL_SIZE;
      if (motion.reject) motion.piece.bodyMesh.material.emissiveIntensity = arc * config.rejectionStrength * 0.2;
    }
    if (p < 1) return;
    motion.piece.bodyMesh.material.emissiveIntensity = 0;
    this.motion = null;
    this.fabrication.setLiftedSlot(null);
    if (motion.move && motion.duration > 0) this.triggerContact(motion.piece, motion.move);
    motion.done?.();
  }

  private triggerContact(piece: FabricatedCandidate, move: BackendMove): void {
    const origin = this.pulses[this.pulseIndex++ % this.pulses.length];
    let x = 0;
    let z = 0;
    for (const [r, c] of piece.shape) {
      logicalToWorldCellCenter(move.anchor_row + r, move.anchor_col + c, this.cellCenter);
      x += this.cellCenter.x;
      z += this.cellCenter.z;
    }
    origin.set(x / piece.shape.length, z / piece.shape.length, 0);
  }

  public syncBoard(
    board: BackendGameStateSnapshot['board'],
    placed?: { readonly move: BackendMove; readonly piece: FabricatedCandidate['shape']; readonly material: GameplayMaterialId },
  ): void {
    this.hiddenClearCells.clear();
    if (placed) {
      for (const [row, col] of placed.piece) {
        const r = placed.move.anchor_row + row;
        const c = placed.move.anchor_col + col;
        this.identities[toCellIndex(r, c)] = placed.material;
      }
    }
    this.renderedBoard = board.map((row) => [...row]);
    this.rebuildCellInstances(board, true);
  }

  /**
   * P2.5.1 — Preserves the pre-clear visual board snapshot (including the newly placed piece
   * and full rows/cols about to disintegrate) so cleared cells remain rendered with their exact
   * material identities until each cell's destruction wave detaches it.
   */
  public syncPreClearSnapshot(
    preClearBoard: BackendGameStateSnapshot['board'],
    placed?: { readonly move: BackendMove; readonly piece: FabricatedCandidate['shape']; readonly material: GameplayMaterialId },
    explicitMaterials?: readonly (CellMaterial | null)[],
  ): readonly (CellMaterial | null)[] {
    this.hiddenClearCells.clear();
    if (explicitMaterials) {
      for (let i = 0; i < this.identities.length; i++) {
        this.identities[i] = explicitMaterials[i] ?? null;
      }
    }
    if (placed) {
      for (const [row, col] of placed.piece) {
        const r = placed.move.anchor_row + row;
        const c = placed.move.anchor_col + col;
        this.identities[toCellIndex(r, c)] = placed.material;
      }
    }
    this.renderedBoard = preClearBoard.map((row) => [...row]);
    this.rebuildCellInstances(preClearBoard, true);
    return [...this.identities];
  }

  /** Hides a single cleared cell the exact frame its destruction shards/particles/fibers spawn. */
  public hideCellDuringClear(row: number, col: number): void {
    const idx = toCellIndex(row, col);
    if (this.hiddenClearCells.has(idx)) return;
    this.hiddenClearCells.add(idx);
    if (this.renderedBoard) {
      this.rebuildCellInstances(this.renderedBoard, false);
    }
  }

  /** Commits authoritative post-clear backend board while preserving every surviving cell's material identity. */
  public commitPostClearBoard(authoritativeBoard: BackendGameStateSnapshot['board']): void {
    this.hiddenClearCells.clear();
    this.renderedBoard = authoritativeBoard.map((row) => [...row]);
    this.rebuildCellInstances(authoritativeBoard, true);
  }

  /** Isolated P2.5 Lab preview: snapshots real board & material ledger cleanly before rendering fixture cells. */
  public enterLabPreview(
    previewBoard: number[][],
    previewMaterials: readonly (CellMaterial | null)[]
  ): void {
    if (!this.labSavedState) {
      this.labSavedState = {
        identities: [...this.identities],
        board: this.renderedBoard ? this.renderedBoard.map((r) => [...r]) : null,
      };
    }
    this.hiddenClearCells.clear();
    for (let i = 0; i < this.identities.length; i++) {
      this.identities[i] = previewBoard[Math.floor(i / BOARD_GRID_SIZE)][i % BOARD_GRID_SIZE]
        ? (previewMaterials[i] ?? neutral)
        : null;
    }
    this.renderedBoard = previewBoard.map((r) => [...r]);
    this.rebuildCellInstances(previewBoard, false);
  }

  /** Restores real game board & material ledger identically upon leaving isolated P2.5 Lab preview. */
  public exitLabPreview(): void {
    this.hiddenClearCells.clear();
    if (!this.labSavedState) {
      this.renderedBoard = null;
      this.identities.fill(null);
      for (const mesh of this.cells.values()) {
        mesh.count = 0;
        mesh.visible = false;
      }
      return;
    }
    const saved = this.labSavedState;
    this.labSavedState = null;
    for (let i = 0; i < this.identities.length; i++) {
      this.identities[i] = saved.identities[i];
    }
    this.renderedBoard = saved.board ? saved.board.map((r) => [...r]) : null;
    if (this.renderedBoard) {
      this.rebuildCellInstances(this.renderedBoard, false);
    } else {
      for (const mesh of this.cells.values()) {
        mesh.count = 0;
        mesh.visible = false;
      }
    }
  }

  private rebuildCellInstances(board: readonly (readonly number[])[], reconcileLedger: boolean): void {
    for (const mesh of this.cells.values()) mesh.count = 0;
    for (let row = 0; row < BOARD_GRID_SIZE; row++) {
      for (let col = 0; col < BOARD_GRID_SIZE; col++) {
        const i = toCellIndex(row, col);
        if (board[row][col] === 0) {
          if (reconcileLedger) this.identities[i] = null;
          continue;
        }
        const id = this.identities[i] ?? neutral;
        if (reconcileLedger) this.identities[i] = id;
        if (this.hiddenClearCells.has(i)) continue;
        const mesh = this.cells.get(id)!;
        logicalToWorldCellCenter(row, col, this.cellCenter);
        mesh.setMatrixAt(mesh.count++, this.cellMatrix.makeTranslation(this.cellCenter.x, this.cellCenter.y, this.cellCenter.z));
      }
    }
    for (const mesh of this.cells.values()) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = null;
    }
  }

  public getDiagnostics() {
    const piece = this.drag?.piece ?? this.pending ?? this.motion?.piece;
    const impulse = this.aiMotion;
    return {
      phase: this.drag ? 'dragging' : this.pending ? 'pending' : this.motion?.move ? 'landing' : this.motion ? 'returning' : 'idle',
      slot: piece?.slotIndex ?? null,
      position: piece?.root.position.toArray() ?? null,
      rotation: piece?.root.quaternion.toArray() ?? null,
      preview: this.drag?.preview ?? null,
      materials: [...this.identities],
      contactRipples: this.pulses.filter((pulse) => pulse.z >= 0).length,
      impulse: impulse ? {
        elapsedMs: impulse.elapsedMs, speed: impulse.speed, lift: impulse.lift,
        position: impulse.piece.root.position.toArray(), scale: impulse.piece.root.scale.x,
        rotation: impulse.piece.root.quaternion.toArray(),
        pulse: this.impulsePulse, targetLit: this.fill.visible,
      } : null,
    };
  }

  public reset(): void {
    this.drag = null;
    this.pending = null;
    this.motion = null;
    this.aiMotion = null;
    this.impulsePulse = 0;
    this.clearLocked = false;
    this.hiddenClearCells.clear();
    this.renderedBoard = null;
    this.labSavedState = null;
    this.drawPreview(null);
    this.fabrication.setLiftedSlot(null);
    this.identities.fill(null);
    for (const mesh of this.cells.values()) {
      mesh.count = 0;
      mesh.visible = false;
    }
    for (const pulse of this.pulses) pulse.z = -1;
    this.ripple.visible = false;
    this.pulseIndex = 0;
  }

  public dispose(): void {
    this.reset();
    this.group.removeFromParent();
    for (const mesh of this.cells.values()) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.neutralMaterial.dispose();
    for (const mesh of [this.fill, this.outline, this.ripple]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
