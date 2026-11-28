'use strict';

/**
 * Curated 5x5 and 6x6 Clueless Crossword slot topologies.
 * Exact port of GridTemplate.kt.
 */
function buildSlotCoords(direction, startCoord, length) {
  const coords = [];
  for (let i = 0; i < length; i++) {
    coords.push(
      direction === 'ACROSS'
        ? { row: startCoord.row, col: startCoord.col + i }
        : { row: startCoord.row + i, col: startCoord.col }
    );
  }
  return coords;
}

function createTemplate(name, gridSize, rawSlots) {
  const coordKey = (r, c) => `${r},${c}`;
  const seen = new Set();
  const distinctStarts = [];

  for (const s of rawSlots) {
    const key = coordKey(s.row, s.col);
    if (!seen.has(key)) {
      seen.add(key);
      distinctStarts.push({ row: s.row, col: s.col });
    }
  }

  distinctStarts.sort((a, b) => (a.row !== b.row ? a.row - b.row : a.col - b.col));

  const clueNumberByCoord = new Map();
  distinctStarts.forEach((coord, idx) => {
    clueNumberByCoord.set(coordKey(coord.row, coord.col), idx + 1);
  });

  const dirOrder = (dir) => (dir === 'ACROSS' ? 0 : 1);

  const sortedRaw = rawSlots.slice().sort((a, b) => {
    const numA = clueNumberByCoord.get(coordKey(a.row, a.col)) ?? 99;
    const numB = clueNumberByCoord.get(coordKey(b.row, b.col)) ?? 99;
    if (numA !== numB) return numA - numB;
    return dirOrder(a.direction) - dirOrder(b.direction);
  });

  const slotSpecs = sortedRaw.map((raw) => {
    const startCoord = { row: raw.row, col: raw.col };
    const clueNumber = clueNumberByCoord.get(coordKey(raw.row, raw.col));
    const suffix = raw.direction === 'ACROSS' ? 'A' : 'D';
    const coords = buildSlotCoords(raw.direction, startCoord, raw.length);
    return {
      id: `${clueNumber}${suffix}`,
      clueNumber,
      direction: raw.direction,
      startCoord,
      length: raw.length,
      coords,
      indexOf(coord) {
        return coords.findIndex((c) => c.row === coord.row && c.col === coord.col);
      }
    };
  });

  return { name, gridSize, slotSpecs };
}

const raw = (direction, row, col, length) => ({ direction, row, col, length });

const TEMPLATES_5X5 = [
  createTemplate('5x5_Lattice_6W', 5, [
    raw('ACROSS', 0, 0, 5),
    raw('ACROSS', 2, 0, 5),
    raw('ACROSS', 4, 0, 4),
    raw('DOWN', 0, 0, 5),
    raw('DOWN', 0, 2, 5),
    raw('DOWN', 0, 4, 3)
  ]),
  createTemplate('5x5_Pinwheel_6W', 5, [
    raw('ACROSS', 0, 0, 4),
    raw('ACROSS', 2, 0, 5),
    raw('ACROSS', 4, 1, 4),
    raw('DOWN', 0, 0, 3),
    raw('DOWN', 0, 2, 5),
    raw('DOWN', 2, 4, 3)
  ]),
  createTemplate('5x5_StepLadder_6W', 5, [
    raw('ACROSS', 0, 1, 4),
    raw('ACROSS', 2, 0, 5),
    raw('ACROSS', 4, 0, 3),
    raw('DOWN', 2, 0, 3),
    raw('DOWN', 0, 2, 5),
    raw('DOWN', 0, 4, 4)
  ])
];

const TEMPLATES_6X6 = [
  createTemplate('6x6_GrandLattice_7W', 6, [
    raw('ACROSS', 0, 0, 5),
    raw('ACROSS', 2, 0, 6),
    raw('ACROSS', 4, 1, 5),
    raw('ACROSS', 5, 1, 3),
    raw('DOWN', 0, 0, 4),
    raw('DOWN', 0, 2, 6),
    raw('DOWN', 0, 4, 5)
  ]),
  createTemplate('6x6_SymmetricWeave_7W', 6, [
    raw('ACROSS', 0, 0, 4),
    raw('ACROSS', 2, 0, 6),
    raw('ACROSS', 4, 0, 5),
    raw('DOWN', 0, 0, 5),
    raw('DOWN', 0, 2, 6),
    raw('DOWN', 2, 4, 4),
    raw('DOWN', 0, 5, 3)
  ]),
  createTemplate('6x6_DoubleCross_8W', 6, [
    raw('ACROSS', 0, 0, 5),
    raw('ACROSS', 2, 0, 6),
    raw('ACROSS', 4, 0, 4),
    raw('ACROSS', 5, 3, 3),
    raw('DOWN', 0, 0, 5),
    raw('DOWN', 0, 2, 5),
    raw('DOWN', 0, 4, 4),
    raw('DOWN', 2, 5, 4)
  ]),
  createTemplate('6x6_OpenGrid_6W', 6, [
    raw('ACROSS', 1, 0, 6),
    raw('ACROSS', 3, 0, 5),
    raw('ACROSS', 5, 1, 4),
    raw('DOWN', 0, 1, 6),
    raw('DOWN', 1, 3, 5),
    raw('DOWN', 0, 5, 4)
  ]),
  createTemplate('6x6_Fortress_8W', 6, [
    raw('ACROSS', 0, 1, 5),
    raw('ACROSS', 2, 0, 5),
    raw('ACROSS', 4, 0, 6),
    raw('ACROSS', 5, 0, 3),
    raw('DOWN', 2, 0, 4),
    raw('DOWN', 0, 1, 3),
    raw('DOWN', 0, 3, 5),
    raw('DOWN', 0, 5, 5)
  ])
];

module.exports = {
  TEMPLATES_5X5,
  TEMPLATES_6X6,
  buildSlotCoords
};
