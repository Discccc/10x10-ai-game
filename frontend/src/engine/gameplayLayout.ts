import * as THREE from 'three';
import {
  BOARD_SIZE,
  type BlueprintPiece,
  type MaterialTier,
  type ReliefTier,
} from './wallBlueprint';
import { buildPolyominoGeometry } from './polyominoGeometry';
import { type MaterialBundle } from './monochromeMaterials';
import { type Phase2PerimeterSlot } from './modeSelection';
import { BOARD_CELL_SIZE, BOARD_HALF_SPAN, logicalToWorldCellCenter } from './boardConstruction';
import { CELL_OBB_HALF_XY } from './spatialDisturbance';
import type { ClusterSlotDefinition } from './floatingCluster';

/**
 * Phase 2.1 Rev.1 (Task B) — Gameplay Spatial Layout Configuration.
 *
 * Strictly separates:
 * - BASELINE_P2_1: Preserved snapshot of original P2.1 framing for exact before/after reporting.
 * - CONFIRMED constraints:
 *   - Scene identity: OPEN ZERO-GRAVITY REACTION FIELD (monochrome dark industrial, zero heavy bases/trays/cards).
 *   - Candidate dock: LEFT VERTICAL 3-SLOT arrangement (replaces legacy bottom-horizontal layout).
 *   - Max slot capacity: Every slot supports up to a 4×4 bounding box legal Piece.
 *   - Four corners reserved for future Embedded Telemetry HUD (TL STATE, TR STEP, BL OCCUPANCY, BR AI DECISION/GYRO).
 *   - Single fixed overhead optical fabrication light source projecting elliptical light zones downward onto the 3 slots.
 *   - Zero impact on accepted F1.1–F1.5 homepage camera, proportions, or choreography.
 * - TENTATIVE engineering parameters (first-pass Three.js calibration for visual acceptance):
 *   - `elevationDeg = 70.0°` (unchanged), `distance = 68.5 u` (+1.0 u / +1.5% vs P2.1 67.5 u so board stays ~47.4%H),
 *     `lookAtX = -2.75 u`, `lookAtZ = +0.55 u` (subtle camera target shift opening left 3-slot corridor while keeping
 *     board centered near ~55.5% and retaining ~15.6–19.0% clean negative space on the right).
 *   - `dockCellScaleRatio = 0.75` (`1.20 u/cell` -> 4×4 max bounding box = `4.80 × 4.80 u`), expanding smoothly to
 *     `1.00×` (`1.60 u/cell`) during future 120ms pickup lift.
 */
export const GAMEPLAY_LAYOUT_CONFIG = Object.freeze({
  baselineP21: Object.freeze({
    elevationDeg: 70.0,
    distance: 67.5,
    lookAtX: 0.0,
    lookAtZ: 0.0,
  }),
  baselineP21Rev1: Object.freeze({
    elevationDeg: 70.0,
    distance: 68.5,
    lookAtX: -2.75,
    lookAtZ: 0.55,
    dockCellScaleRatio: 0.75,
    cornerLightFieldRadius: 2.15,
  }),
  prototypeTargetsP22: Object.freeze({
    boardAndPerimeterHeightRatio: 0.82,
    boardCenterXRatio: 0.55,
    boardCenterYRatio: 0.5,
    candidateToBoardCellRatio: 0.63,
    cornerTerminalRelativeScaleRatio: 1.08,
    elevationDeg: 70.0,
  }),
  confirmed: Object.freeze({
    sceneIdentity: 'OPEN_ZERO_GRAVITY_REACTION_FIELD' as const,
    candidateDockSide: 'LEFT_VERTICAL_3_SLOTS' as const,
    candidateSlotCount: 3,
    maxPieceBboxCells: 4,
    fabricationLightMode: 'SINGLE_FIXED_OVERHEAD_ELLIPTICAL_DOWNWARD' as const,
    cornerTelemetryRoles: Object.freeze({
      TL: 'STATE' as const,
      TR: 'STEP' as const,
      BL: 'OCCUPANCY' as const,
      BR: 'AI_DECISION_OR_REMAINING' as const,
    }),
  }),
  tentative: Object.freeze({
    cameraElevationDeg: 70.0,
    /** Calibrated to place board + 28 peripheral overall height right at ~82.0% target across desktop viewports */
    cameraDistance: 66.0,
    /** Calibrated to place 10×10 board horizontal visual center right near ~55.0% */
    cameraLookAtX: -2.55,
    /** Calibrated to center board+perimeter vertically near ~49.5–50.0% with balanced top/bottom HUD clearance */
    cameraLookAtZ: 0.85,
    narrowAspectThreshold: 1.5,
    /** Unified 63% candidate-cell-to-board-cell display ratio (0.63 × 1.60 u = 1.008 u/cell -> 4×4 = 4.032 u) */
    dockCellScaleRatio: 0.63,
    dockCellSize: BOARD_CELL_SIZE * 0.63, // 1.008 u
    slotMaxBboxWorldSize: BOARD_CELL_SIZE * 0.63 * 4, // 4.032 u
    candidateCenterX: -18.25,
    candidateSlotPitchZ: 5.65, // Slots centered at z = -5.65, 0.0, +5.65 (4×4 vertical gap = +1.618 u)
    candidateHoverY: 0.35,
    candidateLightZoneRadius: 2.3, // Elliptical downward fabrication footprint (diameter 4.60 u, +1.05 u gap)
    fixedOverheadEmitterPos: Object.freeze([-19.6, 11.8, 0.0] as const),
    /** 108% relative terminal optical field radius vs P2.1 2.11 u base circle (real corner Piece mesh remains 1.00×!) */
    cornerLightFieldRadius: 2.28,
    /** Outer safety envelope including TR STEP 1.18× confirmation ring (2.69 u) */
    cornerRingOuterRadius: 2.69,
  }),
});

export type GameplayLayoutDebugMode = 'off' | 'max_bbox' | 'irregular_samples';

export interface CandidateSlotAnchor {
  readonly slotIndex: 0 | 1 | 2;
  readonly label: 'SLOT_0_TOP' | 'SLOT_1_MID' | 'SLOT_2_BOTTOM';
  readonly center: THREE.Vector3;
  readonly floorCenter: THREE.Vector3;
  readonly maxBboxWorldSize: number;
  readonly lightZoneRadius: number;
}

export interface CornerTelemetryReservation {
  readonly zone: 'TL' | 'TR' | 'BL' | 'BR';
  readonly pieceId: string;
  readonly roleLabel: string;
  readonly mode: 'optical_projection' | 'gyro_levitation';
  readonly center: THREE.Vector3;
  readonly lightFieldRadius: number;
}

export interface GameplayCameraFraming {
  readonly position: THREE.Vector3;
  readonly lookAt: THREE.Vector3;
  readonly distance: number;
  readonly elevationDeg: number;
}

export interface ScreenBoxMetrics {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly centerXRatio: number;
  readonly centerYRatio: number;
  readonly widthRatio: number;
  readonly heightRatio: number;
  readonly clipped: boolean;
}

export interface GameplaySpatialLayoutAudit {
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly aspect: number;
  readonly dpr: number;
  readonly debugMode: GameplayLayoutDebugMode;
  readonly camera: {
    readonly position: readonly [number, number, number];
    readonly lookAt: readonly [number, number, number];
    readonly elevationDeg: number;
    readonly distance: number;
    readonly fov: number;
  };
  readonly boardScreen: ScreenBoxMetrics;
  readonly perimeterScreen: ScreenBoxMetrics;
  readonly candidateCellToBoardCellRatio: {
    readonly worldRatio: number;
    readonly screenWidthRatio: number;
    readonly screenHeightRatio: number;
  };
  readonly candidateSlotsScreen: readonly (ScreenBoxMetrics & {
    readonly slotIndex: 0 | 1 | 2;
    readonly raycastHit: boolean;
  })[];
  readonly cornerLightFieldsScreen: readonly (ScreenBoxMetrics & {
    readonly zone: 'TL' | 'TR' | 'BL' | 'BR';
    readonly pieceId: string;
    readonly roleLabel: string;
  })[];
  readonly clearancesWorld: {
    readonly interSlotBboxGapZ: number;
    readonly interSlotLightGapZ: number;
    readonly candidateToLeftPeripheralGapX: number;
    readonly candidateToLeftCornerLightGap: number;
    readonly minOverheadRayToPeripheralDist: number;
    readonly overheadIncidenceDegPerSlot: readonly [number, number, number];
  };
  readonly clearancesScreenPx: {
    readonly leftViewportMarginPx: number;
    readonly rightNegativeSpacePx: number;
    readonly rightNegativeSpaceRatio: number;
    readonly topMarginPx: number;
    readonly bottomMarginPx: number;
    readonly candidateToPeripheralGapPx: number;
    readonly candidateToCornerLightGapPx: number;
    readonly slot0ToSlot1GapPx: number;
    readonly slot1ToSlot2GapPx: number;
  };
  readonly dragReachability: {
    readonly slot0ToCell99Px: number;
    readonly slot2ToCell09Px: number;
    readonly allTargetsInsideViewport: boolean;
    readonly allSlotsRaycastPickable: boolean;
  };
  readonly anyClipping: boolean;
  readonly anyCandidateCornerOverlap: boolean;
  readonly anyCandidatePeripheralOverlap: boolean;
}

/**
 * Computes the calibrated Phase 2 / P2.1 Rev.1 gameplay camera vantage (70° elevation, FOV 26°)
 * that keeps the 10×10 board immersive while opening a clean left vertical 3-slot candidate corridor
 * and balanced right negative space across 1920×1080, 1440×900, and 1280×800.
 * Strictly scoped to Phase 2+ states; never touches accepted F1.1–F1.5 homepage camera logic.
 */
export function computeGameplayCameraFraming(
  aspect: number,
  outPos = new THREE.Vector3(),
  outLookAt = new THREE.Vector3()
): GameplayCameraFraming {
  const cfg = GAMEPLAY_LAYOUT_CONFIG.tentative;
  const elevRad = THREE.MathUtils.degToRad(cfg.cameraElevationDeg);
  const aspectFactor =
    aspect < cfg.narrowAspectThreshold
      ? cfg.narrowAspectThreshold / Math.max(0.85, aspect)
      : 1.0;
  const distance = cfg.cameraDistance * aspectFactor;
  outLookAt.set(cfg.cameraLookAtX, 0, cfg.cameraLookAtZ);
  outPos.set(
    cfg.cameraLookAtX,
    Math.sin(elevRad) * distance,
    Math.cos(elevRad) * distance + cfg.cameraLookAtZ
  );
  return {
    position: outPos,
    lookAt: outLookAt,
    distance,
    elevationDeg: cfg.cameraElevationDeg,
  };
}

/** Builds the 3 deterministic left-vertical candidate slot world anchors. */
export function buildLeftCandidateSlotAnchors(): readonly CandidateSlotAnchor[] {
  const cfg = GAMEPLAY_LAYOUT_CONFIG.tentative;
  const labels = ['SLOT_0_TOP', 'SLOT_1_MID', 'SLOT_2_BOTTOM'] as const;
  return ([0, 1, 2] as const).map((idx) => {
    const z = (idx - 1) * cfg.candidateSlotPitchZ;
    return {
      slotIndex: idx,
      label: labels[idx],
      center: new THREE.Vector3(cfg.candidateCenterX, cfg.candidateHoverY, z),
      floorCenter: new THREE.Vector3(cfg.candidateCenterX, 0.012, z),
      maxBboxWorldSize: cfg.slotMaxBboxWorldSize,
      lightZoneRadius: cfg.candidateLightZoneRadius,
    };
  });
}

/** Builds the 4 corner telemetry spatial reservation zones directly beneath TL/TR/BL/BR corner pieces. */
export function buildCornerTelemetryReservations(
  perimeterSlots: readonly Phase2PerimeterSlot[]
): readonly CornerTelemetryReservation[] {
  const cfg = GAMEPLAY_LAYOUT_CONFIG.tentative;
  const roleByZone: Record<'TL' | 'TR' | 'BL' | 'BR', { label: string; mode: 'optical_projection' | 'gyro_levitation' }> = {
    TL: { label: 'STATE', mode: 'optical_projection' },
    TR: { label: 'STEP', mode: 'optical_projection' },
    BL: { label: 'OCCUPANCY', mode: 'optical_projection' },
    BR: { label: 'AI DECISION / REMAINING', mode: 'gyro_levitation' },
  };

  const out: CornerTelemetryReservation[] = [];
  for (const s of perimeterSlots) {
    if (s.role !== 'corner') continue;
    const z = s.zone as 'TL' | 'TR' | 'BL' | 'BR';
    const meta = roleByZone[z];
    out.push({
      zone: z,
      pieceId: s.pieceId,
      roleLabel: meta.label,
      mode: meta.mode,
      center: new THREE.Vector3(s.targetPos.x, 0.012, s.targetPos.z),
      lightFieldRadius: cfg.cornerLightFieldRadius,
    });
  }
  return out;
}

/**
 * Three authentic, rule-legal irregular polyomino shapes (1–6 cells, 4-connected, span <= 4×4)
 * explicitly marked DEBUG-only for verifying irregular candidate visual presence inside the 3 left slots.
 */
const DEBUG_IRREGULAR_CANDIDATE_PIECES: readonly BlueprintPiece[] = Object.freeze([
  {
    // Slot 0: 6-cell 4×3 grand L-hook (Ash Ceramic)
    id: 'DEBUG_CAND_0_4x3_L',
    cells: [
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 0, col: 2 },
      { row: 1, col: 0 },
      { row: 2, col: 0 },
      { row: 3, col: 0 },
    ],
    materialTier: 'ceramic' as MaterialTier,
    reliefTier: 2 as ReliefTier,
  },
  {
    // Slot 1: 6-cell 4×2 asymmetric industrial bridge (Brushed Satin Graphite)
    id: 'DEBUG_CAND_1_4x2_T',
    cells: [
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 0, col: 2 },
      { row: 0, col: 3 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
    ],
    materialTier: 'graphite' as MaterialTier,
    reliefTier: 1 as ReliefTier,
  },
  {
    // Slot 2: 6-cell 3×4 stepped Z-span (Smoked Dark Glass)
    id: 'DEBUG_CAND_2_3x4_Z',
    cells: [
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
      { row: 2, col: 2 },
      { row: 2, col: 3 },
    ],
    materialTier: 'glass' as MaterialTier,
    reliefTier: 2 as ReliefTier,
  },
]);

/** Creates a subtle monochrome debug label plane for layout verification screenshots ONLY. */
function createDebugStampMesh(
  text: string,
  subtext: string,
  width: number,
  height: number
): { mesh: THREE.Mesh; texture: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(232, 234, 240, 0.86)';
    ctx.font = '600 40px "IBM Plex Mono", monospace';
    ctx.fillText(text, canvas.width * 0.5, 58);
    ctx.fillStyle = 'rgba(176, 180, 192, 0.72)';
    ctx.font = '400 24px "IBM Plex Mono", monospace';
    ctx.fillText(subtext, canvas.width * 0.5, 112);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  const geo = new THREE.PlaneGeometry(width, height);
  geo.rotateX(-Math.PI * 0.5);
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.raycast = () => {};
  return { mesh, texture };
}

/**
 * STRICTLY DEBUG-ONLY Three.js spatial layout verification overlay for P2.1 Rev.1 Task B.
 *
 * - Defaults to `mode = 'off'` (`group.visible = false`), adding ZERO draw calls and ZERO visual
 *   artifacts to formal `BOARD_STANDBY` gameplay standby!
 * - When enabled via `window.__BLOCK_WALL_CONTROL__.setGameplayLayoutDebugMode(...)`, renders:
 *   1. Left 3-slot 4×4 max bounding-box volume frames (`max_bbox`) OR 3 legal irregular 3D DEBUG polyominoes (`irregular_samples`).
 *   2. Downward projected elliptical optical fabrication footprints & fixed overhead emitter ray guides.
 *   3. Four-corner future telemetry reservation light fields (TL STATE, TR STEP, BL OCCUPANCY, BR GYRO/COMPUTE).
 * - Never spawns real playable candidates, never starts gameplay, never calls backend APIs.
 */
export class GameplayLayoutDebugOverlay {
  public readonly group = new THREE.Group();
  public readonly slotAnchors: readonly CandidateSlotAnchor[];
  public readonly cornerReservations: readonly CornerTelemetryReservation[];

  private readonly maxBboxGroup = new THREE.Group();
  private readonly irregularGroup = new THREE.Group();
  private readonly sharedGuidesGroup = new THREE.Group();
  private readonly pickableVolumes: THREE.Mesh[] = [];

  private readonly geometriesToDispose: THREE.BufferGeometry[] = [];
  private readonly materialsToDispose: THREE.Material[] = [];
  private readonly texturesToDispose: THREE.Texture[] = [];

  private mode: GameplayLayoutDebugMode = 'off';

  constructor(
    perimeterSlots: readonly Phase2PerimeterSlot[],
    materialBundle: MaterialBundle
  ) {
    this.group.name = 'DEBUG_GameplaySpatialLayoutOverlay';
    this.group.visible = false;

    this.slotAnchors = buildLeftCandidateSlotAnchors();
    this.cornerReservations = buildCornerTelemetryReservations(perimeterSlots);

    this.group.add(this.sharedGuidesGroup);
    this.group.add(this.maxBboxGroup);
    this.group.add(this.irregularGroup);

    this.buildSharedGuides();
    this.buildMaxBboxVisuals();
    this.buildIrregularSampleVisuals(materialBundle);
    this.setMode('off');
  }

  public getMode(): GameplayLayoutDebugMode {
    return this.mode;
  }

  public setMode(mode: GameplayLayoutDebugMode): void {
    this.mode = mode;
    this.group.visible = mode !== 'off';
    this.sharedGuidesGroup.visible = mode !== 'off';
    this.maxBboxGroup.visible = mode === 'max_bbox';
    this.irregularGroup.visible = mode === 'irregular_samples';
  }

  public getPickableSlotVolumes(): readonly THREE.Mesh[] {
    return this.pickableVolumes;
  }

  private buildSharedGuides(): void {
    const cfg = GAMEPLAY_LAYOUT_CONFIG.tentative;
    const flatUpQuat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      -Math.PI * 0.5
    );

    // 1. Subtle 4×4 bounding frame outlines + elliptical downward optical fabrication light zones for all 3 slots
    const frameMat = new THREE.LineBasicMaterial({
      color: 0xd8dce6,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      toneMapped: false,
    });
    const lightRingMat = new THREE.MeshBasicMaterial({
      color: 0xe6eaf4,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const lightFillMat = new THREE.MeshBasicMaterial({
      color: 0xbac0cc,
      transparent: true,
      opacity: 0.065,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const rayMat = new THREE.LineBasicMaterial({
      color: 0xcfd4e0,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      toneMapped: false,
    });
    const pickVolMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.materialsToDispose.push(frameMat, lightRingMat, lightFillMat, rayMat, pickVolMat);

    const half = cfg.slotMaxBboxWorldSize * 0.5;
    const frameEdgesGeo = new THREE.EdgesGeometry(
      new THREE.BoxGeometry(cfg.slotMaxBboxWorldSize, 0.58, cfg.slotMaxBboxWorldSize)
    );
    const lightRingGeo = new THREE.RingGeometry(
      cfg.candidateLightZoneRadius - 0.045,
      cfg.candidateLightZoneRadius,
      64
    );
    lightRingGeo.rotateX(-Math.PI * 0.5);
    const lightFillGeo = new THREE.CircleGeometry(cfg.candidateLightZoneRadius, 64);
    lightFillGeo.rotateX(-Math.PI * 0.5);
    const pickBoxGeo = new THREE.BoxGeometry(
      cfg.slotMaxBboxWorldSize,
      0.72,
      cfg.slotMaxBboxWorldSize
    );
    this.geometriesToDispose.push(frameEdgesGeo, lightRingGeo, lightFillGeo, pickBoxGeo);

    const emitterVec = new THREE.Vector3(...cfg.fixedOverheadEmitterPos);

    for (const slot of this.slotAnchors) {
      // 4×4 max bounding frame
      const frame = new THREE.LineSegments(frameEdgesGeo, frameMat);
      frame.position.set(slot.center.x, slot.center.y + 0.29, slot.center.z);
      frame.raycast = () => {};
      this.sharedGuidesGroup.add(frame);

      // Invisible exact slot raycast target (always updated for raycast pickability audits)
      const pickVol = new THREE.Mesh(pickBoxGeo, pickVolMat);
      pickVol.name = `DEBUG_SLOT_PICK_${slot.slotIndex}`;
      pickVol.position.set(slot.center.x, slot.center.y + 0.29, slot.center.z);
      pickVol.userData = { slotIndex: slot.slotIndex };
      this.pickableVolumes.push(pickVol);
      this.sharedGuidesGroup.add(pickVol);

      // Downward projected circular optical fabrication light zone (reads elliptical at 70° elevation)
      const ring = new THREE.Mesh(lightRingGeo, lightRingMat);
      ring.position.copy(slot.floorCenter);
      ring.raycast = () => {};
      this.sharedGuidesGroup.add(ring);

      const fill = new THREE.Mesh(lightFillGeo, lightFillMat);
      fill.position.set(slot.floorCenter.x, slot.floorCenter.y - 0.002, slot.floorCenter.z);
      fill.raycast = () => {};
      this.sharedGuidesGroup.add(fill);

      // Overhead fixed emitter incident ray guide (from single fixed source -> slot light rim)
      const rayPts: THREE.Vector3[] = [];
      for (const a of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
        rayPts.push(emitterVec.clone());
        rayPts.push(
          new THREE.Vector3(
            slot.floorCenter.x + Math.cos(a) * cfg.candidateLightZoneRadius * 0.88,
            slot.floorCenter.y,
            slot.floorCenter.z + Math.sin(a) * cfg.candidateLightZoneRadius * 0.88
          )
        );
      }
      const rayGeo = new THREE.BufferGeometry().setFromPoints(rayPts);
      this.geometriesToDispose.push(rayGeo);
      const rayLines = new THREE.LineSegments(rayGeo, rayMat);
      rayLines.raycast = () => {};
      this.sharedGuidesGroup.add(rayLines);

      // Subtle floor stamp clearly identifying DEBUG slot + 4×4 capacity
      const stamp = createDebugStampMesh(
        `DEBUG SLOT 0${slot.slotIndex + 1}`,
        '4×4 MAX · 0.63× DOCK',
        3.5,
        1.0
      );
      this.geometriesToDispose.push(stamp.mesh.geometry);
      this.materialsToDispose.push(stamp.mesh.material as THREE.Material);
      this.texturesToDispose.push(stamp.texture);
      stamp.mesh.position.set(slot.floorCenter.x, 0.02, slot.floorCenter.z + half + 0.56);
      this.sharedGuidesGroup.add(stamp.mesh);
    }

    // 2. Four-corner outer safety boundary hairlines (DEBUG only: verifies TR 1.18× pulse & BR gyro outer clearance
    //    without duplicating or overlapping the live Phase 2.2 embedded corner optical telemetry)
    const cornerOuterRingGeo = new THREE.RingGeometry(
      cfg.cornerRingOuterRadius - 0.032,
      cfg.cornerRingOuterRadius,
      64
    );
    cornerOuterRingGeo.rotateX(-Math.PI * 0.5);
    this.geometriesToDispose.push(cornerOuterRingGeo);

    const cornerOuterRingMat = new THREE.MeshBasicMaterial({
      color: 0xdbe0ec,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.materialsToDispose.push(cornerOuterRingMat);

    for (const c of this.cornerReservations) {
      const outer = new THREE.Mesh(cornerOuterRingGeo, cornerOuterRingMat);
      outer.position.set(c.center.x, c.center.y + 0.004, c.center.z);
      outer.raycast = () => {};
      this.sharedGuidesGroup.add(outer);
    }

    void flatUpQuat;
  }

  private buildMaxBboxVisuals(): void {
    const cfg = GAMEPLAY_LAYOUT_CONFIG.tentative;
    const cellSpan = cfg.dockCellSize;
    const cellPlate = cellSpan - 0.07;

    // Translucent 4×4 cell grid block inside each slot proving full 4×4 worst-case capacity
    const cellGeo = new THREE.BoxGeometry(cellPlate, 0.44, cellPlate);
    const cellMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#6a6d76'),
      roughness: 0.48,
      metalness: 0.25,
      transparent: true,
      opacity: 0.42,
      clearcoat: 0.2,
    });
    this.geometriesToDispose.push(cellGeo);
    this.materialsToDispose.push(cellMat);

    const mesh = new THREE.InstancedMesh(cellGeo, cellMat, 3 * 16);
    mesh.name = 'DEBUG_Max4x4CandidateVolumes';
    mesh.raycast = () => {};
    const dummy = new THREE.Object3D();
    let idx = 0;

    for (const slot of this.slotAnchors) {
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          const lx = (c - 1.5) * cellSpan;
          const lz = (r - 1.5) * cellSpan;
          dummy.position.set(slot.center.x + lx, slot.center.y + 0.22, slot.center.z + lz);
          dummy.updateMatrix();
          mesh.setMatrixAt(idx++, dummy.matrix);
        }
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.maxBboxGroup.add(mesh);
  }

  private buildIrregularSampleVisuals(materialBundle: MaterialBundle): void {
    const cfg = GAMEPLAY_LAYOUT_CONFIG.tentative;
    const flatUpQuat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      -Math.PI * 0.5
    );

    for (let i = 0; i < DEBUG_IRREGULAR_CANDIDATE_PIECES.length; i++) {
      const piece = DEBUG_IRREGULAR_CANDIDATE_PIECES[i];
      const slot = this.slotAnchors[i];
      const built = buildPolyominoGeometry(piece);
      const mat = materialBundle.materials[piece.materialTier].clone();
      this.geometriesToDispose.push(built.bodyGeometry);
      this.materialsToDispose.push(mat);

      // Center visually by bounding-box center (rather than mass centroid) so every irregular piece
      // sits symmetrically inside its 4×4 bounding frame with zero edge overhang.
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
        sumX += col + 0.5;
        sumY += BOARD_SIZE - 1 - row + 0.5;
      }
      const centroidX = sumX / piece.cells.length;
      const centroidY = sumY / piece.cells.length;
      const bboxCenterX = (minC + maxC + 1) * 0.5;
      const bboxCenterY = BOARD_SIZE - (minR + maxR + 1) * 0.5;
      const offsetX = (centroidX - bboxCenterX) * cfg.dockCellSize;
      // Local +Y maps to world -Z under flatUpQuat (-90° around X)
      const offsetZ = -(centroidY - bboxCenterY) * cfg.dockCellSize;

      const pivot = new THREE.Group();
      pivot.name = piece.id;
      pivot.position.set(slot.center.x + offsetX, slot.center.y, slot.center.z + offsetZ);
      pivot.quaternion.copy(flatUpQuat);
      // Scale from unit polyomino cell (1.0 u) to calibrated dock cell size (1.20 u = 0.75× board cell)
      pivot.scale.setScalar(cfg.dockCellSize);

      const body = new THREE.Mesh(built.bodyGeometry, mat);
      body.castShadow = true;
      body.receiveShadow = true;
      body.raycast = () => {};
      pivot.add(body);

      if (built.grooveGeometry) {
        this.geometriesToDispose.push(built.grooveGeometry);
        const grooveMat =
          piece.materialTier === 'ceramic'
            ? materialBundle.grooveLight
            : materialBundle.grooveDark;
        const groove = new THREE.Mesh(built.grooveGeometry, grooveMat);
        groove.raycast = () => {};
        pivot.add(groove);
      }

      this.irregularGroup.add(pivot);
    }
  }

  public dispose(): void {
    for (const g of this.geometriesToDispose) g.dispose();
    for (const m of this.materialsToDispose) m.dispose();
    for (const t of this.texturesToDispose) t.dispose();
  }
}

/**
 * Performs an exact 3D-to-screen spatial layout audit at the active viewport & camera,
 * checking board projection ratio, perimeter bounds, all 3 left vertical 4×4 candidate slots,
 * 4 corner telemetry light-field reservations, overhead emitter ray clearance, raycast pickability,
 * and drag reachability to the farthest legal cells `(9,9)` and `(0,9)`.
 */
export function auditGameplaySpatialLayout(
  camera: THREE.PerspectiveCamera,
  cameraLookAt: THREE.Vector3,
  viewportWidth: number,
  viewportHeight: number,
  dpr: number,
  clusterSlots: readonly ClusterSlotDefinition[],
  peripheralPositions: readonly THREE.Vector3[],
  peripheralQuaternions: readonly THREE.Quaternion[],
  perimeterSlots: readonly Phase2PerimeterSlot[],
  debugOverlay: GameplayLayoutDebugOverlay
): GameplaySpatialLayoutAudit {
  const cfg = GAMEPLAY_LAYOUT_CONFIG.tentative;
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  const projPt = new THREE.Vector3();
  const projectPoint = (x: number, y: number, z: number) => {
    projPt.set(x, y, z).project(camera);
    return {
      x: (projPt.x * 0.5 + 0.5) * viewportWidth,
      y: (0.5 - projPt.y * 0.5) * viewportHeight,
      ndcX: projPt.x,
      ndcY: projPt.y,
    };
  };

  const makeBox = (pts: { x: number; y: number }[]): ScreenBoxMetrics => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const widthPx = maxX - minX;
    const heightPx = maxY - minY;
    const r1 = (v: number) => Math.round(v * 10) / 10;
    const r4 = (v: number) => Math.round(v * 10000) / 10000;
    return {
      minX: r1(minX),
      maxX: r1(maxX),
      minY: r1(minY),
      maxY: r1(maxY),
      widthPx: r1(widthPx),
      heightPx: r1(heightPx),
      centerXRatio: r4(((minX + maxX) * 0.5) / viewportWidth),
      centerYRatio: r4(((minY + maxY) * 0.5) / viewportHeight),
      widthRatio: r4(widthPx / viewportWidth),
      heightRatio: r4(heightPx / viewportHeight),
      clipped: minX < 0 || maxX > viewportWidth || minY < 0 || maxY > viewportHeight,
    };
  };

  // 1. 10×10 Board projected box
  const boardPts: { x: number; y: number }[] = [];
  for (const bx of [-BOARD_HALF_SPAN, BOARD_HALF_SPAN]) {
    for (const bz of [-BOARD_HALF_SPAN, BOARD_HALF_SPAN]) {
      boardPts.push(projectPoint(bx, 0, bz));
    }
  }
  const boardScreen = makeBox(boardPts);

  // 2. All 28 rotated peripheral pieces projected box + exact leftmost world X
  const perimPts: { x: number; y: number }[] = [];
  let leftPeripheralMinX = Infinity;
  const cornerVec = new THREE.Vector3();
  for (let i = 0; i < clusterSlots.length; i++) {
    const cSlot = clusterSlots[i];
    const pos = peripheralPositions[i];
    const quat = peripheralQuaternions[i];
    for (let c = 0; c < cSlot.localCellOffsets.length; c++) {
      const o = cSlot.localCellOffsets[c];
      for (let sx = -1; sx <= 1; sx += 2) {
        for (let sy = -1; sy <= 1; sy += 2) {
          for (let sz = -1; sz <= 1; sz += 2) {
            cornerVec
              .set(
                o.x + sx * CELL_OBB_HALF_XY,
                o.y + sy * CELL_OBB_HALF_XY,
                o.z + sz * cSlot.halfThickness
              )
              .applyQuaternion(quat)
              .add(pos);
            if (cornerVec.x < leftPeripheralMinX) leftPeripheralMinX = cornerVec.x;
            perimPts.push(projectPoint(cornerVec.x, cornerVec.y, cornerVec.z));
          }
        }
      }
    }
  }
  const perimeterScreen = makeBox(perimPts);

  // 3. Four-corner telemetry light-field reservations
  const cornerLightFieldsScreen = debugOverlay.cornerReservations.map((res) => {
    const pts: { x: number; y: number }[] = [];
    for (let k = 0; k < 24; k++) {
      const th = (k / 24) * Math.PI * 2;
      pts.push(
        projectPoint(
          res.center.x + Math.cos(th) * res.lightFieldRadius,
          res.center.y,
          res.center.z + Math.sin(th) * res.lightFieldRadius
        )
      );
    }
    return {
      zone: res.zone,
      pieceId: res.pieceId,
      roleLabel: res.roleLabel,
      ...makeBox(pts),
    };
  });

  // 4. Three left vertical 4×4 candidate slots + authentic THREE.Raycaster pickability test
  const halfSlot = cfg.slotMaxBboxWorldSize * 0.5;
  const raycaster = new THREE.Raycaster();
  const ndcVec = new THREE.Vector2();
  const pickVolumes = debugOverlay.getPickableSlotVolumes();
  // Ensure world matrices of pick volumes are up-to-date even when debug group is hidden
  debugOverlay.group.updateMatrixWorld(true);

  const candidateSlotsScreen = debugOverlay.slotAnchors.map((slot, idx) => {
    const pts: { x: number; y: number }[] = [];
    for (const dx of [-halfSlot, halfSlot]) {
      for (const dz of [-halfSlot, halfSlot]) {
        for (const dy of [0, 0.58]) {
          pts.push(projectPoint(slot.center.x + dx, slot.center.y + dy, slot.center.z + dz));
        }
      }
    }
    const centerProj = projectPoint(slot.center.x, slot.center.y + 0.25, slot.center.z);
    ndcVec.set(centerProj.ndcX, centerProj.ndcY);
    raycaster.setFromCamera(ndcVec, camera);
    const hits = raycaster.intersectObject(pickVolumes[idx], false);
    return {
      slotIndex: slot.slotIndex,
      raycastHit: hits.length > 0,
      ...makeBox(pts),
    };
  });

  // 5. World clearances (slots, peripheral pieces, TL/BL corner light fields, overhead emitter rays)
  const candRightX = cfg.candidateCenterX + halfSlot;
  const candidateToLeftPeripheralGapX = leftPeripheralMinX - candRightX;

  let candidateToLeftCornerLightGap = Infinity;
  for (const res of debugOverlay.cornerReservations) {
    if (res.zone !== 'TL' && res.zone !== 'BL') continue;
    for (const slot of debugOverlay.slotAnchors) {
      const cx = THREE.MathUtils.clamp(res.center.x, slot.center.x - halfSlot, slot.center.x + halfSlot);
      const cz = THREE.MathUtils.clamp(res.center.z, slot.center.z - halfSlot, slot.center.z + halfSlot);
      const gap = Math.hypot(res.center.x - cx, res.center.z - cz) - res.lightFieldRadius;
      if (gap < candidateToLeftCornerLightGap) candidateToLeftCornerLightGap = gap;
    }
  }

  const emitterVec = new THREE.Vector3(...cfg.fixedOverheadEmitterPos);
  const incidenceDegs: number[] = [];
  let minOverheadRayToPeripheralDist = Infinity;
  for (const slot of debugOverlay.slotAnchors) {
    const dir = slot.floorCenter.clone().sub(emitterVec);
    const len = dir.length();
    incidenceDegs.push(Math.round(THREE.MathUtils.radToDeg(Math.acos(Math.abs(dir.y) / len)) * 10) / 10);
    for (const pSlot of perimeterSlots) {
      const ap = pSlot.targetPos.clone().sub(emitterVec);
      const t = THREE.MathUtils.clamp(ap.dot(dir) / (len * len), 0, 1);
      const closest = emitterVec.clone().addScaledVector(dir, t);
      const d = closest.distanceTo(pSlot.targetPos);
      if (d < minOverheadRayToPeripheralDist) minOverheadRayToPeripheralDist = d;
    }
  }

  // 6. Screen-space clearances & overlap checks
  const candMinX = Math.min(...candidateSlotsScreen.map((s) => s.minX));
  const candMaxX = Math.max(...candidateSlotsScreen.map((s) => s.maxX));
  const candMinY = Math.min(...candidateSlotsScreen.map((s) => s.minY));
  const candMaxY = Math.max(...candidateSlotsScreen.map((s) => s.maxY));

  const cornerMaxX = Math.max(...cornerLightFieldsScreen.map((c) => c.maxX));
  const cornerMinY = Math.min(...cornerLightFieldsScreen.map((c) => c.minY));
  const cornerMaxY = Math.max(...cornerLightFieldsScreen.map((c) => c.maxY));
  const leftCorners = cornerLightFieldsScreen.filter((c) => c.zone === 'TL' || c.zone === 'BL');
  const leftCornerMinX = Math.min(...leftCorners.map((c) => c.minX));

  const rightBoundPx = Math.max(perimeterScreen.maxX, cornerMaxX);
  const rightNegativeSpacePx = viewportWidth - rightBoundPx;
  const topMarginPx = Math.min(perimeterScreen.minY, cornerMinY, candMinY);
  const bottomMarginPx = viewportHeight - Math.max(perimeterScreen.maxY, cornerMaxY, candMaxY);

  const candidateToPeripheralGapPx = perimeterScreen.minX - candMaxX;
  const candidateToCornerLightGapPx = leftCornerMinX - candMaxX;
  const slot0ToSlot1GapPx = candidateSlotsScreen[1].minY - candidateSlotsScreen[0].maxY;
  const slot1ToSlot2GapPx = candidateSlotsScreen[2].minY - candidateSlotsScreen[1].maxY;

  // 7. Drag reachability to farthest board cells (Slot 0 -> cell(9,9) bottom-right, Slot 2 -> cell(0,9) top-right)
  const cell99 = logicalToWorldCellCenter(9, 9);
  const cell09 = logicalToWorldCellCenter(0, 9);
  const p99 = projectPoint(cell99.x, 0, cell99.z);
  const p09 = projectPoint(cell09.x, 0, cell09.z);
  const slot0Center = projectPoint(
    debugOverlay.slotAnchors[0].center.x,
    debugOverlay.slotAnchors[0].center.y,
    debugOverlay.slotAnchors[0].center.z
  );
  const slot2Center = projectPoint(
    debugOverlay.slotAnchors[2].center.x,
    debugOverlay.slotAnchors[2].center.y,
    debugOverlay.slotAnchors[2].center.z
  );
  const slot0ToCell99Px = Math.hypot(p99.x - slot0Center.x, p99.y - slot0Center.y);
  const slot2ToCell09Px = Math.hypot(p09.x - slot2Center.x, p09.y - slot2Center.y);
  const allTargetsInsideViewport =
    p99.x >= 0 &&
    p99.x <= viewportWidth &&
    p99.y >= 0 &&
    p99.y <= viewportHeight &&
    p09.x >= 0 &&
    p09.x <= viewportWidth &&
    p09.y >= 0 &&
    p09.y <= viewportHeight;

  const anyClipping =
    boardScreen.clipped ||
    perimeterScreen.clipped ||
    candidateSlotsScreen.some((s) => s.clipped) ||
    cornerLightFieldsScreen.some((c) => c.clipped);

  const anyCandidateCornerOverlap =
    candidateToLeftCornerLightGap <= 0 || candidateToCornerLightGapPx <= 0;
  const anyCandidatePeripheralOverlap =
    candidateToLeftPeripheralGapX <= 0 || candidateToPeripheralGapPx <= 0;

  const r1 = (v: number) => Math.round(v * 10) / 10;
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const r4 = (v: number) => Math.round(v * 10000) / 10000;

  const boardCellPxW = boardScreen.widthPx / 10;
  const boardCellPxH = boardScreen.heightPx / 10;
  const candCellPxW = candidateSlotsScreen[1].widthPx / 4;
  const candCellPxH = candidateSlotsScreen[1].heightPx / 4;

  return {
    viewportWidth,
    viewportHeight,
    aspect: r4(viewportWidth / Math.max(1, viewportHeight)),
    dpr,
    debugMode: debugOverlay.getMode(),
    camera: {
      position: [r3(camera.position.x), r3(camera.position.y), r3(camera.position.z)],
      lookAt: [r3(cameraLookAt.x), r3(cameraLookAt.y), r3(cameraLookAt.z)],
      elevationDeg: cfg.cameraElevationDeg,
      distance: r3(camera.position.distanceTo(cameraLookAt)),
      fov: camera.fov,
    },
    boardScreen,
    perimeterScreen,
    candidateCellToBoardCellRatio: {
      worldRatio: cfg.dockCellScaleRatio,
      screenWidthRatio: r4(boardCellPxW > 0 ? candCellPxW / boardCellPxW : 0),
      screenHeightRatio: r4(boardCellPxH > 0 ? candCellPxH / boardCellPxH : 0),
    },
    candidateSlotsScreen,
    cornerLightFieldsScreen,
    clearancesWorld: {
      interSlotBboxGapZ: r3(cfg.candidateSlotPitchZ - cfg.slotMaxBboxWorldSize),
      interSlotLightGapZ: r3(cfg.candidateSlotPitchZ - cfg.candidateLightZoneRadius * 2),
      candidateToLeftPeripheralGapX: r3(candidateToLeftPeripheralGapX),
      candidateToLeftCornerLightGap: r3(candidateToLeftCornerLightGap),
      minOverheadRayToPeripheralDist: r3(minOverheadRayToPeripheralDist),
      overheadIncidenceDegPerSlot: [incidenceDegs[0], incidenceDegs[1], incidenceDegs[2]],
    },
    clearancesScreenPx: {
      leftViewportMarginPx: r1(candMinX),
      rightNegativeSpacePx: r1(rightNegativeSpacePx),
      rightNegativeSpaceRatio: r4(rightNegativeSpacePx / viewportWidth),
      topMarginPx: r1(topMarginPx),
      bottomMarginPx: r1(bottomMarginPx),
      candidateToPeripheralGapPx: r1(candidateToPeripheralGapPx),
      candidateToCornerLightGapPx: r1(candidateToCornerLightGapPx),
      slot0ToSlot1GapPx: r1(slot0ToSlot1GapPx),
      slot1ToSlot2GapPx: r1(slot1ToSlot2GapPx),
    },
    dragReachability: {
      slot0ToCell99Px: r1(slot0ToCell99Px),
      slot2ToCell09Px: r1(slot2ToCell09Px),
      allTargetsInsideViewport,
      allSlotsRaycastPickable: candidateSlotsScreen.every((s) => s.raycastHit),
    },
    anyClipping,
    anyCandidateCornerOverlap,
    anyCandidatePeripheralOverlap,
  };
}

void BOARD_SIZE;
