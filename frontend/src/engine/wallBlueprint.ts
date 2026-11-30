export type MaterialTier = 'obsidian' | 'graphite' | 'glass' | 'ceramic';

export type ReliefTier = 0 | 1 | 2;

export type FormalGameMode = 'human' | 'q_learning' | 'llm';

export type ModeSelectionSlot = 'upper-right' | 'lower-left' | 'lower-right';

export interface GridCell {
  readonly row: number;
  readonly col: number;
}

export interface BlueprintPiece {
  readonly id: string;
  readonly cells: readonly GridCell[];
  readonly materialTier: MaterialTier;
  readonly reliefTier: ReliefTier;
}

export interface ModeEntryPieceMapping {
  readonly pieceId: string;
  readonly mode: FormalGameMode;
  readonly modeLabel: string;
  readonly cellCount: number;
  readonly selectionSlot: ModeSelectionSlot;
}

export interface BlueprintValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
  readonly pieceCount: number;
  readonly coveredCells: number;
  readonly sizeDistribution: Readonly<Record<number, number>>;
  readonly materialCellDistribution: Readonly<Record<MaterialTier, number>>;
}

export const BOARD_SIZE = 10;
export const MIN_PIECE_SIZE = 1;
export const MAX_PIECE_SIZE = 6;
export const MAX_PIECE_SPAN = 4;

/**
 * Curated deterministic 10×10 exact-tiling blueprint (F1.2 Rev.4).
 * Every piece follows PieceGenerator rules (1–6 cells, 4-neighbor connected,
 * bounding box ≤ 4×4), completely covering all 100 cells with zero overlap
 * and zero gaps. Downstream entity pools and physics read WALL_BLUEPRINT.length
 * dynamically without hardcoding piece counts.
 *
 * Rev.4 local geometric pre-adjustment:
 * - Top-left 9-cell region (P01 + P02) re-cut so P01 forms a 6-cell irregular L-step (Human Player).
 * - Top-right 9-cell region (P04 + P10) re-cut so P04 forms a 6-cell irregular Z-step (DeepSeek LLM Agent).
 * - Central-left P14 preserved unchanged (Linear Q-learning); all other 24 pieces unchanged.
 */
const GRID_LAYOUT: readonly (readonly string[])[] = [
  ['P01', 'P01', 'P01', 'P01', 'P03', 'P03', 'P03', 'P03', 'P10', 'P10'],
  ['P01', 'P01', 'P02', 'P02', 'P06', 'P07', 'P07', 'P08', 'P04', 'P10'],
  ['P09', 'P05', 'P05', 'P02', 'P06', 'P07', 'P08', 'P08', 'P04', 'P04'],
  ['P09', 'P05', 'P11', 'P11', 'P06', 'P12', 'P12', 'P08', 'P04', 'P04'],
  ['P09', 'P09', 'P11', 'P14', 'P06', 'P12', 'P15', 'P15', 'P16', 'P04'],
  ['P13', 'P13', 'P11', 'P14', 'P14', 'P18', 'P15', 'P28', 'P16', 'P16'],
  ['P17', 'P13', 'P14', 'P14', 'P14', 'P18', 'P15', 'P15', 'P19', 'P16'],
  ['P17', 'P22', 'P22', 'P23', 'P23', 'P18', 'P20', 'P20', 'P19', 'P19'],
  ['P24', 'P22', 'P22', 'P23', 'P25', 'P25', 'P20', 'P26', 'P21', 'P19'],
  ['P24', 'P24', 'P27', 'P23', 'P25', 'P25', 'P26', 'P26', 'P21', 'P21'],
];

const PIECE_STYLE_MAP: Readonly<
  Record<string, { readonly materialTier: MaterialTier; readonly reliefTier: ReliefTier }>
> = {
  // 6-cell monolithic mode-entry anchors (P01 Human, P04 DeepSeek LLM, P14 Linear Q-learning)
  P01: { materialTier: 'glass', reliefTier: 2 },
  P04: { materialTier: 'graphite', reliefTier: 1 },
  P14: { materialTier: 'glass', reliefTier: 2 },

  // Matte ash-ceramic focal rhythm (pure monochrome contrast, ~12% area)
  P03: { materialTier: 'ceramic', reliefTier: 2 },
  P05: { materialTier: 'ceramic', reliefTier: 1 },
  P25: { materialTier: 'ceramic', reliefTier: 2 },
  P28: { materialTier: 'ceramic', reliefTier: 2 }, // 1×1 punctuation cradled by C-clamp P15

  // Brushed satin graphite architectural ribs & interlocks
  P06: { materialTier: 'graphite', reliefTier: 1 },
  P11: { materialTier: 'graphite', reliefTier: 0 },
  P12: { materialTier: 'graphite', reliefTier: 1 },
  P16: { materialTier: 'graphite', reliefTier: 1 },
  P22: { materialTier: 'graphite', reliefTier: 1 },
  P24: { materialTier: 'graphite', reliefTier: 0 },

  // Smoked dark optical glass secondary accents
  P20: { materialTier: 'glass', reliefTier: 1 },

  // Matte obsidian slate structural mass
  P02: { materialTier: 'obsidian', reliefTier: 0 },
  P07: { materialTier: 'obsidian', reliefTier: 0 },
  P08: { materialTier: 'obsidian', reliefTier: 1 },
  P09: { materialTier: 'obsidian', reliefTier: 0 },
  P10: { materialTier: 'obsidian', reliefTier: 0 },
  P13: { materialTier: 'obsidian', reliefTier: 1 },
  P15: { materialTier: 'obsidian', reliefTier: 1 }, // 5-cell C-clamp framing P28
  P17: { materialTier: 'obsidian', reliefTier: 0 },
  P18: { materialTier: 'obsidian', reliefTier: 0 },
  P19: { materialTier: 'obsidian', reliefTier: 0 },
  P21: { materialTier: 'obsidian', reliefTier: 1 },
  P23: { materialTier: 'obsidian', reliefTier: 0 },
  P26: { materialTier: 'obsidian', reliefTier: 0 },
  P27: { materialTier: 'obsidian', reliefTier: 1 },
};

function buildBlueprintFromGrid(
  grid: readonly (readonly string[])[]
): readonly BlueprintPiece[] {
  const cellMap = new Map<string, GridCell[]>();

  for (let row = 0; row < grid.length; row++) {
    const rowData = grid[row];
    for (let col = 0; col < rowData.length; col++) {
      const id = rowData[col];
      let bucket = cellMap.get(id);
      if (!bucket) {
        bucket = [];
        cellMap.set(id, bucket);
      }
      bucket.push({ row, col });
    }
  }

  return Array.from(cellMap.entries())
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([id, cells]) => {
      const style = PIECE_STYLE_MAP[id];
      if (!style) {
        throw new Error(`Missing material/relief style definition for piece "${id}"`);
      }
      return {
        id,
        cells,
        materialTier: style.materialTier,
        reliefTier: style.reliefTier,
      };
    });
}

export const WALL_BLUEPRINT: readonly BlueprintPiece[] = buildBlueprintFromGrid(GRID_LAYOUT);

/**
 * Stable identity mapping binding three real irregular 6-cell blueprint pieces
 * to the three formal game modes for future F1.5 3D mode selection.
 * Identity metadata only in F1.2 Rev.4 (no visual labels or mode interaction yet).
 */
export const MODE_ENTRY_PIECES: readonly ModeEntryPieceMapping[] = [
  {
    pieceId: 'P14',
    mode: 'q_learning',
    modeLabel: 'Linear Q-learning',
    cellCount: 6,
    selectionSlot: 'upper-right',
  },
  {
    pieceId: 'P01',
    mode: 'human',
    modeLabel: 'Human Player',
    cellCount: 6,
    selectionSlot: 'lower-left',
  },
  {
    pieceId: 'P04',
    mode: 'llm',
    modeLabel: 'DeepSeek LLM Agent',
    cellCount: 6,
    selectionSlot: 'lower-right',
  },
];

export const MODE_ENTRY_BY_PIECE_ID: Readonly<Record<string, ModeEntryPieceMapping>> =
  Object.fromEntries(MODE_ENTRY_PIECES.map((entry) => [entry.pieceId, entry]));

function isFourConnected(cells: readonly GridCell[]): boolean {
  if (cells.length <= 1) return cells.length === 1;
  const key = (r: number, c: number) => `${r},${c}`;
  const set = new Set(cells.map((cell) => key(cell.row, cell.col)));
  const visited = new Set<string>();
  const queue: GridCell[] = [cells[0]];
  visited.add(key(cells[0].row, cells[0].col));

  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ] as const;

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const [dr, dc] of dirs) {
      const nr = current.row + dr;
      const nc = current.col + dc;
      const nk = key(nr, nc);
      if (set.has(nk) && !visited.has(nk)) {
        visited.add(nk);
        queue.push({ row: nr, col: nc });
      }
    }
  }

  return visited.size === cells.length;
}

export function validateBlueprint(
  pieces: readonly BlueprintPiece[]
): BlueprintValidationResult {
  const errors: string[] = [];
  const occupancy = new Map<string, string>();
  const sizeDistribution: Record<number, number> = {};
  const materialCellDistribution: Record<MaterialTier, number> = {
    obsidian: 0,
    graphite: 0,
    glass: 0,
    ceramic: 0,
  };

  for (const piece of pieces) {
    const count = piece.cells.length;
    sizeDistribution[count] = (sizeDistribution[count] ?? 0) + 1;
    materialCellDistribution[piece.materialTier] += count;

    if (count < MIN_PIECE_SIZE || count > MAX_PIECE_SIZE) {
      errors.push(
        `Piece ${piece.id} has ${count} cells (expected ${MIN_PIECE_SIZE}..${MAX_PIECE_SIZE}).`
      );
    }

    if (!isFourConnected(piece.cells)) {
      errors.push(`Piece ${piece.id} is not 4-neighbor connected.`);
    }

    let minRow = Infinity;
    let maxRow = -Infinity;
    let minCol = Infinity;
    let maxCol = -Infinity;

    for (const { row, col } of piece.cells) {
      if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) {
        errors.push(`Piece ${piece.id} cell (${row},${col}) is out of 10×10 bounds.`);
        continue;
      }

      const cellKey = `${row},${col}`;
      const existing = occupancy.get(cellKey);
      if (existing) {
        errors.push(
          `Overlap at (${row},${col}) between piece ${existing} and piece ${piece.id}.`
        );
      } else {
        occupancy.set(cellKey, piece.id);
      }

      if (row < minRow) minRow = row;
      if (row > maxRow) maxRow = row;
      if (col < minCol) minCol = col;
      if (col > maxCol) maxCol = col;
    }

    const height = maxRow - minRow + 1;
    const width = maxCol - minCol + 1;
    if (height > MAX_PIECE_SPAN || width > MAX_PIECE_SPAN) {
      errors.push(
        `Piece ${piece.id} span is ${width}×${height} (max allowed ${MAX_PIECE_SPAN}×${MAX_PIECE_SPAN}).`
      );
    }
  }

  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      if (!occupancy.has(`${row},${col}`)) {
        errors.push(`Uncovered gap at (${row},${col}).`);
      }
    }
  }

  // Validate stable identity mapping for the three irregular 6-cell mode-entry pieces
  const pieceById = new Map(pieces.map((p) => [p.id, p]));
  const seenModes = new Set<FormalGameMode>();
  const seenSlots = new Set<ModeSelectionSlot>();

  for (const mapping of MODE_ENTRY_PIECES) {
    if (seenModes.has(mapping.mode)) {
      errors.push(`Duplicate mode entry mapping for mode "${mapping.mode}".`);
    }
    seenModes.add(mapping.mode);

    if (seenSlots.has(mapping.selectionSlot)) {
      errors.push(`Duplicate mode entry selection slot "${mapping.selectionSlot}".`);
    }
    seenSlots.add(mapping.selectionSlot);

    const target = pieceById.get(mapping.pieceId);
    if (!target) {
      errors.push(`Mode entry piece "${mapping.pieceId}" (${mapping.modeLabel}) not found in blueprint.`);
      continue;
    }

    if (target.cells.length !== mapping.cellCount || target.cells.length !== MAX_PIECE_SIZE) {
      errors.push(
        `Mode entry piece "${mapping.pieceId}" has ${target.cells.length} cells (expected ${mapping.cellCount}).`
      );
    }

    const rows = target.cells.map((c) => c.row);
    const cols = target.cells.map((c) => c.col);
    const bboxArea = (Math.max(...rows) - Math.min(...rows) + 1) * (Math.max(...cols) - Math.min(...cols) + 1);
    if (bboxArea === target.cells.length) {
      errors.push(
        `Mode entry piece "${mapping.pieceId}" (${mapping.modeLabel}) is a plain rectangle; expected irregular 6-cell shape.`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    pieceCount: pieces.length,
    coveredCells: occupancy.size,
    sizeDistribution,
    materialCellDistribution,
  };
}
