import * as THREE from 'three';
import { BOARD_SIZE, type BlueprintPiece, type ReliefTier } from './wallBlueprint';

export const CELL_SIZE = 1.0;

/**
 * Physical seam & bevel dimensions in world units (1 unit = 1 grid cell).
 * Because Three.js ExtrudeGeometry expands outwards by `bevelSize`,
 * the 2D base polygon is inset by `DESIRED_HALF_GAP + BEVEL_SIZE` so that
 * adjacent bevel rims keep an exact uniform architectural seam gap.
 */
export const DESIRED_SEAM_GAP = 0.058;
export const BEVEL_SIZE = 0.034;
export const BEVEL_THICKNESS = 0.042;
export const SHAPE_INSET = DESIRED_SEAM_GAP * 0.5 + BEVEL_SIZE;

const OUTER_CORNER_RADIUS = 0.056;
const INNER_CORNER_RADIUS = 0.036;

export const RELIEF_DEPTHS: Readonly<Record<ReliefTier, number>> = {
  0: 0.34,
  1: 0.46,
  2: 0.58,
};

interface Vec2 {
  x: number;
  y: number;
}

interface DirectedEdge {
  from: Vec2;
  to: Vec2;
  nx: number;
  ny: number;
}

export interface BuiltPolyominoGeometry {
  readonly bodyGeometry: THREE.ExtrudeGeometry;
  readonly grooveGeometry: THREE.BufferGeometry | null;
  readonly centerX: number;
  readonly centerY: number;
  readonly frontZ: number;
  readonly boundingRadius: number;
}

function pointKey(p: Vec2): string {
  return `${p.x},${p.y}`;
}

/**
 * Traces the single CCW outer boundary loop of a 4-connected polyomino
 * in Y-up integer grid space, collapses collinear edges, and applies
 * exact orthogonal inward inset for uniform inter-piece seams.
 */
function buildInsetBoundaryLoop(piece: BlueprintPiece): Vec2[] {
  const cellSet = new Set<string>();
  const coords: { gx: number; gy: number }[] = [];

  for (const { row, col } of piece.cells) {
    const gx = col;
    const gy = BOARD_SIZE - 1 - row;
    coords.push({ gx, gy });
    cellSet.add(`${gx},${gy}`);
  }

  const edges: DirectedEdge[] = [];
  for (const { gx, gy } of coords) {
    // Bottom edge (+X), interior is above (+Y)
    if (!cellSet.has(`${gx},${gy - 1}`)) {
      edges.push({ from: { x: gx, y: gy }, to: { x: gx + 1, y: gy }, nx: 0, ny: 1 });
    }
    // Right edge (+Y), interior is left (-X)
    if (!cellSet.has(`${gx + 1},${gy}`)) {
      edges.push({ from: { x: gx + 1, y: gy }, to: { x: gx + 1, y: gy + 1 }, nx: -1, ny: 0 });
    }
    // Top edge (-X), interior is below (-Y)
    if (!cellSet.has(`${gx},${gy + 1}`)) {
      edges.push({ from: { x: gx + 1, y: gy + 1 }, to: { x: gx, y: gy + 1 }, nx: 0, ny: -1 });
    }
    // Left edge (-Y), interior is right (+X)
    if (!cellSet.has(`${gx - 1},${gy}`)) {
      edges.push({ from: { x: gx, y: gy + 1 }, to: { x: gx, y: gy }, nx: 1, ny: 0 });
    }
  }

  const outgoing = new Map<string, DirectedEdge[]>();
  for (const edge of edges) {
    const k = pointKey(edge.from);
    const list = outgoing.get(k);
    if (list) list.push(edge);
    else outgoing.set(k, [edge]);
  }

  // Walk CCW loop
  const orderedEdges: DirectedEdge[] = [];
  const used = new Set<DirectedEdge>();
  let current = edges[0];
  used.add(current);
  orderedEdges.push(current);

  while (orderedEdges.length < edges.length) {
    const candidates = outgoing.get(pointKey(current.to)) ?? [];
    const available = candidates.filter((e) => !used.has(e));
    if (available.length === 0) break;

    // For size <= 6 4-connected polyominoes, degree is always 1; fallback chooses rightmost turn.
    let nextEdge = available[0];
    if (available.length > 1) {
      const dxIn = current.to.x - current.from.x;
      const dyIn = current.to.y - current.from.y;
      nextEdge = available.reduce((best, cand) => {
        const dxC = cand.to.x - cand.from.x;
        const dyC = cand.to.y - cand.from.y;
        const crossC = dxIn * dyC - dyIn * dxC;
        const dxB = best.to.x - best.from.x;
        const dyB = best.to.y - best.from.y;
        const crossB = dxIn * dyB - dyIn * dxB;
        return crossC < crossB ? cand : best;
      });
    }

    used.add(nextEdge);
    orderedEdges.push(nextEdge);
    current = nextEdge;
  }

  // Collapse collinear consecutive edges into corner vertices with incident inward normals
  interface Corner {
    pt: Vec2;
    nPrev: Vec2;
    nNext: Vec2;
  }

  const corners: Corner[] = [];
  const total = orderedEdges.length;
  for (let i = 0; i < total; i++) {
    const prev = orderedEdges[(i - 1 + total) % total];
    const next = orderedEdges[i];
    if (prev.nx !== next.nx || prev.ny !== next.ny) {
      corners.push({
        pt: next.from,
        nPrev: { x: prev.nx, y: prev.ny },
        nNext: { x: next.nx, y: next.ny },
      });
    }
  }

  // Apply exact orthogonal inward offset: V' = V + inset * (nPrev + nNext)
  return corners.map(({ pt, nPrev, nNext }) => ({
    x: pt.x + SHAPE_INSET * (nPrev.x + nNext.x),
    y: pt.y + SHAPE_INSET * (nPrev.y + nNext.y),
  }));
}

function createRoundedShape(loop: readonly Vec2[], originX: number, originY: number): THREE.Shape {
  const shape = new THREE.Shape();
  const n = loop.length;

  for (let i = 0; i < n; i++) {
    const prev = loop[(i - 1 + n) % n];
    const curr = loop[i];
    const next = loop[(i + 1) % n];

    const vInX = curr.x - prev.x;
    const vInY = curr.y - prev.y;
    const lenIn = Math.hypot(vInX, vInY);
    const uInX = vInX / lenIn;
    const uInY = vInY / lenIn;

    const vOutX = next.x - curr.x;
    const vOutY = next.y - curr.y;
    const lenOut = Math.hypot(vOutX, vOutY);
    const uOutX = vOutX / lenOut;
    const uOutY = vOutY / lenOut;

    // Positive cross product = CCW left turn (convex outer corner); negative = concave inner corner
    const cross = uInX * uOutY - uInY * uOutX;
    const targetRadius = cross > 0 ? OUTER_CORNER_RADIUS : INNER_CORNER_RADIUS;
    const r = Math.min(targetRadius, lenIn * 0.42, lenOut * 0.42);

    const startX = (curr.x - uInX * r - originX) * CELL_SIZE;
    const startY = (curr.y - uInY * r - originY) * CELL_SIZE;
    const ctrlX = (curr.x - originX) * CELL_SIZE;
    const ctrlY = (curr.y - originY) * CELL_SIZE;
    const endX = (curr.x + uOutX * r - originX) * CELL_SIZE;
    const endY = (curr.y + uOutY * r - originY) * CELL_SIZE;

    if (i === 0) {
      shape.moveTo(startX, startY);
    } else {
      shape.lineTo(startX, startY);
    }
    shape.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
  }

  shape.closePath();
  return shape;
}

/**
 * Adds subtle vertex-color ambient occlusion along extruded side walls so canyon seams
 * read deep and architectural without runtime shadow-map overhead.
 */
function applyVertexCreviceAO(
  geometry: THREE.ExtrudeGeometry,
  frontZ: number,
  backZ: number
): void {
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const span = Math.max(0.001, frontZ - backZ);

  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const nz = norm.getZ(i);
    const depthRatio = THREE.MathUtils.clamp((z - backZ) / span, 0, 1);

    // Front face & top bevel stay clean (1.0); side walls darken smoothly toward the rear canyon.
    const sideFactor = 1.0 - Math.max(0, nz);
    const ao = 1.0 - sideFactor * (1.0 - depthRatio) * 0.66;

    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao;
    colors[i * 3 + 2] = ao;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/**
 * Builds razor-fine recessed scribe lines ONLY along internal shared cell boundaries
 * inside a single multi-cell polyomino, stopping short of outer bevels.
 */
function buildIntraPieceGrooves(
  piece: BlueprintPiece,
  originX: number,
  originY: number,
  frontZ: number
): THREE.BufferGeometry | null {
  if (piece.cells.length <= 1) return null;

  const cellSet = new Set(piece.cells.map((c) => `${c.row},${c.col}`));
  const positions: number[] = [];
  const halfWidth = 0.0045;
  const endMargin = 0.11;
  const z = frontZ + 0.0016;

  const pushQuad = (x0: number, y0: number, x1: number, y1: number) => {
    positions.push(
      x0, y0, z,
      x1, y0, z,
      x1, y1, z,
      x0, y0, z,
      x1, y1, z,
      x0, y1, z
    );
  };

  for (const { row, col } of piece.cells) {
    const gx = col;
    const gy = BOARD_SIZE - 1 - row;

    // Shared vertical seam with right neighbor (row, col + 1)
    if (cellSet.has(`${row},${col + 1}`)) {
      const seamX = (gx + 1 - originX) * CELL_SIZE;
      const yBottom = (gy + endMargin - originY) * CELL_SIZE;
      const yTop = (gy + 1 - endMargin - originY) * CELL_SIZE;
      pushQuad(seamX - halfWidth, yBottom, seamX + halfWidth, yTop);
    }

    // Shared horizontal seam with bottom neighbor (row + 1, col)
    if (cellSet.has(`${row + 1},${col}`)) {
      const seamY = (gy - originY) * CELL_SIZE;
      const xLeft = (gx + endMargin - originX) * CELL_SIZE;
      const xRight = (gx + 1 - endMargin - originX) * CELL_SIZE;
      pushQuad(xLeft, seamY - halfWidth, xRight, seamY + halfWidth);
    }
  }

  if (positions.length === 0) return null;

  const grooveGeo = new THREE.BufferGeometry();
  grooveGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  grooveGeo.computeVertexNormals();
  return grooveGeo;
}

export function buildPolyominoGeometry(piece: BlueprintPiece): BuiltPolyominoGeometry {
  // Compute piece geometric centroid in integer Y-up grid space
  let sumX = 0;
  let sumY = 0;
  for (const { row, col } of piece.cells) {
    sumX += col + 0.5;
    sumY += BOARD_SIZE - 1 - row + 0.5;
  }
  const gridOriginX = sumX / piece.cells.length;
  const gridOriginY = sumY / piece.cells.length;

  const insetLoop = buildInsetBoundaryLoop(piece);
  const shape = createRoundedShape(insetLoop, gridOriginX, gridOriginY);
  const bodyDepth = RELIEF_DEPTHS[piece.reliefTier];

  const bodyGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: bodyDepth,
    bevelEnabled: true,
    bevelThickness: BEVEL_THICKNESS,
    bevelSize: BEVEL_SIZE,
    bevelSegments: 3,
    curveSegments: 8,
  });

  // Align rear datum plane at z = 0 so relief tiers rise organically forward toward +Z
  bodyGeometry.translate(0, 0, BEVEL_THICKNESS);
  bodyGeometry.computeVertexNormals();
  bodyGeometry.computeBoundingSphere();

  const backZ = 0;
  const frontZ = bodyDepth + BEVEL_THICKNESS * 2;
  applyVertexCreviceAO(bodyGeometry, frontZ, backZ);

  const grooveGeometry = buildIntraPieceGrooves(piece, gridOriginX, gridOriginY, frontZ);

  const halfBoard = BOARD_SIZE * 0.5 * CELL_SIZE;
  const centerX = gridOriginX * CELL_SIZE - halfBoard;
  const centerY = gridOriginY * CELL_SIZE - halfBoard;
  const boundingRadius = bodyGeometry.boundingSphere?.radius ?? 0.75;

  return {
    bodyGeometry,
    grooveGeometry,
    centerX,
    centerY,
    frontZ,
    boundingRadius,
  };
}
