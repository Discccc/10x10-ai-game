import { BOARD_GRID_SIZE } from './boardConstruction';
import type { BackendPieceShape } from './gameApiClient';
import type { CellMaterial } from './humanPlacement';
import type { GameplayMaterialId } from './opticalFabrication';

export type ClearanceLabScenarioId =
  | 'single_row_mixed'
  | 'single_col_mixed'
  | 'multi_row_3'
  | 'multi_col_3'
  | 'row_col_intersection'
  | 'mat_aluminum_row'
  | 'mat_graphite_row'
  | 'mat_obsidian_row'
  | 'mat_carbon_fiber_row'
  | 'mat_aluminum_single'
  | 'mat_graphite_single'
  | 'mat_obsidian_single'
  | 'mat_carbon_fiber_single'
  | 'partial_piece_clear'
  | 'parallel_refill_clear';

export interface ClearanceLabScenarioMeta {
  readonly id: ClearanceLabScenarioId;
  readonly label: string;
  readonly shortLabel: string;
  readonly category: 'geometry' | 'material' | 'integration';
  readonly description: string;
}

export const CLEARANCE_LAB_SCENARIOS: readonly ClearanceLabScenarioMeta[] = Object.freeze([
  {
    id: 'single_row_mixed',
    label: '单行 · 四材质混合',
    shortLabel: '单行混合',
    category: 'geometry',
    description: 'Row 4 四材质混合满行消除 + 非消除格材质保留',
  },
  {
    id: 'single_col_mixed',
    label: '单列 · 四材质混合',
    shortLabel: '单列混合',
    category: 'geometry',
    description: 'Col 5 四材质混合满列消除 + 上下对向组件校准',
  },
  {
    id: 'multi_row_3',
    label: '多行联合（3 行）',
    shortLabel: '三行联合',
    category: 'geometry',
    description: 'Row 1/2（同组 0ms 同步）+ Row 5（跨组 60ms 错时）',
  },
  {
    id: 'multi_col_3',
    label: '多列联合（3 列）',
    shortLabel: '三列联合',
    category: 'geometry',
    description: 'Col 3/4（同组 0ms 同步）+ Col 7（跨组 60ms 错时）',
  },
  {
    id: 'row_col_intersection',
    label: '行列交叉（去重 B 方案）',
    shortLabel: '行列交叉',
    category: 'geometry',
    description: 'Row 4 + Col 4 交叉格 (4,4) 高光叠加封顶 100%、单次解体',
  },
  {
    id: 'mat_aluminum_row',
    label: '拉丝铝合金 · 整行解体',
    shortLabel: '铝合金·行',
    category: 'material',
    description: 'Precision Segmentation（32 块/格 4×4×2 倒角刚体分块，700ms）',
  },
  {
    id: 'mat_graphite_row',
    label: '高纯石墨 · 整行粉化',
    shortLabel: '石墨·行',
    category: 'material',
    description: 'Radial Dispersion（800 粒/格干燥深灰粉尘 + 80% 雾化，900ms）',
  },
  {
    id: 'mat_obsidian_row',
    label: '黑曜石 · 整行裂纹碎裂',
    shortLabel: '黑曜石·行',
    category: 'material',
    description: 'Fracture Network（120ms 裂纹 + 18 块匹配 Voronoi 玻璃碎片，1100ms）',
  },
  {
    id: 'mat_carbon_fiber_row',
    label: '碳纤维 · 整行应力绽放',
    shortLabel: '碳纤维·行',
    category: 'material',
    description: 'Stress Release（24 束/格弯曲弹性纤维束高速弹射与阻尼回弹，1000ms）',
  },
  {
    id: 'mat_aluminum_single',
    label: '铝合金 · 单格近观',
    shortLabel: '铝·单格',
    category: 'material',
    description: '单格 (4,4) 精密机械分块细节校验',
  },
  {
    id: 'mat_graphite_single',
    label: '石墨 · 单格近观',
    shortLabel: '石墨·单格',
    category: 'material',
    description: '单格 (4,4) 放射粉尘与空气阻尼校验',
  },
  {
    id: 'mat_obsidian_single',
    label: '黑曜石 · 单格近观',
    shortLabel: '黑曜石·单格',
    category: 'material',
    description: '单格 (4,4) 120ms 裂纹与 18 锐利碎片一致性校验',
  },
  {
    id: 'mat_carbon_fiber_single',
    label: '碳纤维 · 单格近观',
    shortLabel: '碳纤·单格',
    category: 'material',
    description: '单格 (4,4) 弹性弯曲纤维束应力绽放校验',
  },
  {
    id: 'partial_piece_clear',
    label: '同 Piece 部分格消除',
    shortLabel: '局部消除',
    category: 'integration',
    description: 'L 型 6 格 Piece 中仅 3 格位于满行被消除，其余 3 格保留原材质',
  },
  {
    id: 'parallel_refill_clear',
    label: '消除 + 1000ms 候选并行补批',
    shortLabel: '并行补批',
    category: 'integration',
    description: '四材质混合满行消除与左侧三槽 1000ms 单光源光学制造并行运行',
  },
]);

export interface BuiltClearanceFixture {
  readonly scenarioId: ClearanceLabScenarioId;
  readonly preClearBoard: number[][];
  readonly postClearBoard: number[][];
  readonly preClearMaterials: (CellMaterial | null)[];
  readonly clearedRows: number[];
  readonly clearedCols: number[];
  /** Optional single-cell direct destruction demo (for close-up single-material inspection) */
  readonly singleCellDirect?: {
    readonly row: number;
    readonly col: number;
    readonly material: GameplayMaterialId;
  };
  readonly scoreGained: number;
  readonly triggerParallelRefill: boolean;
  readonly refillPieces?: readonly (BackendPieceShape | null)[];
  readonly refillMaterials?: readonly GameplayMaterialId[];
}

const FOUR_MATS: readonly GameplayMaterialId[] = [
  'aluminum',
  'graphite',
  'obsidian',
  'carbon_fiber',
];

function emptyBoard(): number[][] {
  return Array.from({ length: BOARD_GRID_SIZE }, () => Array<number>(BOARD_GRID_SIZE).fill(0));
}

function setCell(
  board: number[][],
  mats: (CellMaterial | null)[],
  row: number,
  col: number,
  mat: GameplayMaterialId
): void {
  if (row < 0 || row >= BOARD_GRID_SIZE || col < 0 || col >= BOARD_GRID_SIZE) return;
  board[row][col] = 1;
  mats[row * BOARD_GRID_SIZE + col] = mat;
}

function computePostClear(
  preBoard: number[][],
  clearedRows: readonly number[],
  clearedCols: readonly number[]
): number[][] {
  const rowSet = new Set(clearedRows);
  const colSet = new Set(clearedCols);
  return preBoard.map((rowArr, r) =>
    rowArr.map((val, c) => (rowSet.has(r) || colSet.has(c) ? 0 : val))
  );
}

/** Deterministic, valid 10×10 test fixtures for P2.5 hidden Dev Lab & isolated QA verification. */
export function buildClearanceLabFixture(scenarioId: ClearanceLabScenarioId): BuiltClearanceFixture {
  const pre = emptyBoard();
  const mats: (CellMaterial | null)[] = Array(BOARD_GRID_SIZE * BOARD_GRID_SIZE).fill(null);

  const addSurvivors = () => {
    // Persistent non-clearing landmark cells spanning all 4 materials to verify 100% material preservation
    setCell(pre, mats, 1, 1, 'aluminum');
    setCell(pre, mats, 1, 2, 'aluminum');
    setCell(pre, mats, 2, 1, 'aluminum');
    setCell(pre, mats, 8, 7, 'graphite');
    setCell(pre, mats, 8, 8, 'graphite');
    setCell(pre, mats, 7, 8, 'obsidian');
    setCell(pre, mats, 2, 7, 'carbon_fiber');
    setCell(pre, mats, 2, 8, 'carbon_fiber');
  };

  if (
    scenarioId === 'mat_aluminum_single' ||
    scenarioId === 'mat_graphite_single' ||
    scenarioId === 'mat_obsidian_single' ||
    scenarioId === 'mat_carbon_fiber_single'
  ) {
    const mat: GameplayMaterialId =
      scenarioId === 'mat_aluminum_single'
        ? 'aluminum'
        : scenarioId === 'mat_graphite_single'
          ? 'graphite'
          : scenarioId === 'mat_obsidian_single'
            ? 'obsidian'
            : 'carbon_fiber';
    setCell(pre, mats, 4, 4, mat);
    const post = emptyBoard();
    return {
      scenarioId,
      preClearBoard: pre,
      postClearBoard: post,
      preClearMaterials: mats,
      clearedRows: [],
      clearedCols: [],
      singleCellDirect: { row: 4, col: 4, material: mat },
      scoreGained: 0,
      triggerParallelRefill: false,
    };
  }

  if (
    scenarioId === 'mat_aluminum_row' ||
    scenarioId === 'mat_graphite_row' ||
    scenarioId === 'mat_obsidian_row' ||
    scenarioId === 'mat_carbon_fiber_row'
  ) {
    const mat: GameplayMaterialId =
      scenarioId === 'mat_aluminum_row'
        ? 'aluminum'
        : scenarioId === 'mat_graphite_row'
          ? 'graphite'
          : scenarioId === 'mat_obsidian_row'
            ? 'obsidian'
            : 'carbon_fiber';
    addSurvivors();
    const row = 4;
    for (let c = 0; c < BOARD_GRID_SIZE; c++) setCell(pre, mats, row, c, mat);
    const clearedRows = [row];
    return {
      scenarioId,
      preClearBoard: pre,
      postClearBoard: computePostClear(pre, clearedRows, []),
      preClearMaterials: mats,
      clearedRows,
      clearedCols: [],
      scoreGained: 100,
      triggerParallelRefill: false,
    };
  }

  if (scenarioId === 'single_col_mixed') {
    addSurvivors();
    const col = 5;
    for (let r = 0; r < BOARD_GRID_SIZE; r++) {
      setCell(pre, mats, r, col, FOUR_MATS[Math.floor(r / 2.5) % 4]);
    }
    const clearedCols = [col];
    return {
      scenarioId,
      preClearBoard: pre,
      postClearBoard: computePostClear(pre, [], clearedCols),
      preClearMaterials: mats,
      clearedRows: [],
      clearedCols,
      scoreGained: 100,
      triggerParallelRefill: false,
    };
  }

  if (scenarioId === 'multi_row_3') {
    setCell(pre, mats, 8, 2, 'obsidian');
    setCell(pre, mats, 8, 3, 'aluminum');
    setCell(pre, mats, 0, 7, 'carbon_fiber');
    // Rows 1 & 2 share Group 1 (0ms sync); Row 5 is Group 3 (60ms stagger)
    const clearedRows = [1, 2, 5];
    for (const r of clearedRows) {
      for (let c = 0; c < BOARD_GRID_SIZE; c++) {
        setCell(pre, mats, r, c, FOUR_MATS[(r + Math.floor(c / 2)) % 4]);
      }
    }
    return {
      scenarioId,
      preClearBoard: pre,
      postClearBoard: computePostClear(pre, clearedRows, []),
      preClearMaterials: mats,
      clearedRows,
      clearedCols: [],
      scoreGained: 300,
      triggerParallelRefill: false,
    };
  }

  if (scenarioId === 'multi_col_3') {
    setCell(pre, mats, 8, 0, 'aluminum');
    setCell(pre, mats, 1, 9, 'obsidian');
    // Cols 3 & 4 share Group 2 (0ms sync); Col 7 is Group 4 (60ms stagger)
    const clearedCols = [3, 4, 7];
    for (const c of clearedCols) {
      for (let r = 0; r < BOARD_GRID_SIZE; r++) {
        setCell(pre, mats, r, c, FOUR_MATS[(c + Math.floor(r / 2)) % 4]);
      }
    }
    return {
      scenarioId,
      preClearBoard: pre,
      postClearBoard: computePostClear(pre, [], clearedCols),
      preClearMaterials: mats,
      clearedRows: [],
      clearedCols,
      scoreGained: 300,
      triggerParallelRefill: false,
    };
  }

  if (scenarioId === 'row_col_intersection') {
    addSurvivors();
    const clearedRows = [4];
    const clearedCols = [4];
    for (let c = 0; c < BOARD_GRID_SIZE; c++) {
      setCell(pre, mats, 4, c, FOUR_MATS[c % 4]);
    }
    for (let r = 0; r < BOARD_GRID_SIZE; r++) {
      setCell(pre, mats, r, 4, FOUR_MATS[(r + 2) % 4]);
    }
    // Intersection cell (4,4) explicitly obsidian so single-fracture deduplication is unmistakably legible!
    setCell(pre, mats, 4, 4, 'obsidian');
    return {
      scenarioId,
      preClearBoard: pre,
      postClearBoard: computePostClear(pre, clearedRows, clearedCols),
      preClearMaterials: mats,
      clearedRows,
      clearedCols,
      scoreGained: 200,
      triggerParallelRefill: false,
    };
  }

  if (scenarioId === 'partial_piece_clear') {
    // Place an explicit 6-cell L-piece made of carbon_fiber spanning rows 3,4,5 at cols 2..4:
    // Row 4 clears ONLY the 3 cells at (4,2), (4,3), (4,4), leaving (3,2), (5,2), (5,3) intact as carbon_fiber!
    for (let c = 0; c < BOARD_GRID_SIZE; c++) {
      setCell(pre, mats, 4, c, c < 2 ? 'aluminum' : c <= 4 ? 'carbon_fiber' : c < 8 ? 'graphite' : 'obsidian');
    }
    setCell(pre, mats, 3, 2, 'carbon_fiber');
    setCell(pre, mats, 5, 2, 'carbon_fiber');
    setCell(pre, mats, 5, 3, 'carbon_fiber');
    setCell(pre, mats, 2, 7, 'obsidian');
    setCell(pre, mats, 7, 7, 'aluminum');
    const clearedRows = [4];
    return {
      scenarioId,
      preClearBoard: pre,
      postClearBoard: computePostClear(pre, clearedRows, []),
      preClearMaterials: mats,
      clearedRows,
      clearedCols: [],
      scoreGained: 100,
      triggerParallelRefill: false,
    };
  }

  // Default: single_row_mixed OR parallel_refill_clear
  addSurvivors();
  const clearedRows = [4];
  // Group all 4 materials cleanly in contiguous 2–3 cell blocks along Row 4 for vivid side-by-side readability
  const rowPattern: readonly GameplayMaterialId[] = [
    'aluminum',
    'aluminum',
    'aluminum',
    'graphite',
    'graphite',
    'obsidian',
    'obsidian',
    'obsidian',
    'carbon_fiber',
    'carbon_fiber',
  ];
  for (let c = 0; c < BOARD_GRID_SIZE; c++) {
    setCell(pre, mats, 4, c, rowPattern[c]);
  }
  const parallel = scenarioId === 'parallel_refill_clear';
  return {
    scenarioId,
    preClearBoard: pre,
    postClearBoard: computePostClear(pre, clearedRows, []),
    preClearMaterials: mats,
    clearedRows,
    clearedCols: [],
    scoreGained: 100,
    triggerParallelRefill: parallel,
    refillPieces: parallel
      ? [
          [
            [0, 0],
            [0, 1],
            [1, 0],
            [2, 0],
          ],
          [
            [0, 0],
            [0, 1],
            [1, 1],
            [1, 2],
          ],
          [
            [0, 0],
            [1, 0],
            [1, 1],
          ],
        ]
      : undefined,
    refillMaterials: parallel ? ['aluminum', 'obsidian', 'carbon_fiber'] : undefined,
  };
}
