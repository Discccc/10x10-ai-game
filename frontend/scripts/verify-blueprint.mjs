import {
  MODE_ENTRY_PIECES,
  WALL_BLUEPRINT,
  validateBlueprint,
} from '../src/engine/wallBlueprint.ts';

const report = validateBlueprint(WALL_BLUEPRINT);

console.log('=== 10×10 Deterministic Block Wall Blueprint Verification ===');
console.log(`Valid:          ${report.valid}`);
console.log(`Piece count:    ${report.pieceCount}`);
console.log(`Covered cells:  ${report.coveredCells} / 100`);
console.log(`Size counts:    ${JSON.stringify(report.sizeDistribution)}`);
console.log(`Material cells: ${JSON.stringify(report.materialCellDistribution)}`);

if (!report.valid) {
  console.error('\nValidation errors:');
  for (const err of report.errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log('\nMode-entry piece identity mapping (F1.2 Rev.4):');
for (const entry of MODE_ENTRY_PIECES) {
  const piece = WALL_BLUEPRINT.find((p) => p.id === entry.pieceId);
  const rows = piece.cells.map((c) => c.row);
  const cols = piece.cells.map((c) => c.col);
  const w = Math.max(...cols) - Math.min(...cols) + 1;
  const h = Math.max(...rows) - Math.min(...rows) + 1;
  console.log(
    `  ${entry.pieceId} -> ${entry.modeLabel.padEnd(18)} (${entry.mode.padEnd(10)}) | ${entry.cellCount} cells | span ${w}×${h} | slot: ${entry.selectionSlot} | ${piece.materialTier} (relief ${piece.reliefTier})`
  );
}

console.log('\nPer-piece summary:');
for (const piece of WALL_BLUEPRINT) {
  const rows = piece.cells.map((c) => c.row);
  const cols = piece.cells.map((c) => c.col);
  const w = Math.max(...cols) - Math.min(...cols) + 1;
  const h = Math.max(...rows) - Math.min(...rows) + 1;
  console.log(
    `  ${piece.id} | ${piece.cells.length} cells | span ${w}×${h} | ${piece.materialTier.padEnd(8)} | relief ${piece.reliefTier}`
  );
}
