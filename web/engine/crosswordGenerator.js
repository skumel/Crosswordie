'use strict';

const { SeededRandom } = require('./rng');
const { TEMPLATES_5X5, TEMPLATES_6X6, buildSlotCoords } = require('./gridTemplates');
const { WordIndex } = require('./wordIndex');

const MAX_BACKTRACKS = 1500;
const GOLDEN_GAMMA = -0x61c8864680b583ebn; // 0x9E3779B97F4A7C15L signed 64-bit

const DIFFICULTIES = {
  EASY: {
    name: 'EASY',
    ordinal: 0,
    displayName: 'Easy',
    description: '5x5 Grid • Unlocked Green Hints • 1 Starter • 3 Hints',
    prefer5x5: true,
    maxWords: 6,
    starterHints: 1,
    dailyHintAllowance: 3,
    scoreMultiplierPercent: 100,
    locksGreenHints: false
  },
  MEDIUM: {
    name: 'MEDIUM',
    ordinal: 1,
    displayName: 'Medium',
    description: '6x6 Grid • 6–7 Words • Unlocked Green Hints • 2 Hints',
    prefer5x5: false,
    maxWords: 7,
    starterHints: 0,
    dailyHintAllowance: 2,
    scoreMultiplierPercent: 125,
    locksGreenHints: false
  },
  HARD: {
    name: 'HARD',
    ordinal: 2,
    displayName: 'Hard',
    description: '6x6 Dense Grid • Locked Letters • 1.5x Points • 1 Hint',
    prefer5x5: false,
    maxWords: 8,
    starterHints: 0,
    dailyHintAllowance: 1,
    scoreMultiplierPercent: 150,
    locksGreenHints: true
  }
};

function getDifficultyConfig(diffName) {
  return DIFFICULTIES[String(diffName || 'MEDIUM').toUpperCase()] || DIFFICULTIES.MEDIUM;
}

function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dateStringToEpochDay(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

/**
 * Deterministic CSP backtracking Crossword Generator for 5x5 and 6x6 boards.
 * Exact port of CrosswordGenerator.kt.
 */
class CrosswordGenerator {
  constructor(wordIndex) {
    this.wordIndex = wordIndex;
  }

  generate({
    seed,
    gameMode = 'DAILY',
    difficulty = 'MEDIUM',
    endlessLevel = 1,
    dailyDateString = null,
    prefer5x5 = null
  }) {
    const diffConfig = getDifficultyConfig(difficulty);
    const use5x5 = prefer5x5 !== null ? prefer5x5 : diffConfig.name === 'EASY';
    const seed64 = BigInt.asIntN(64, BigInt(seed));
    const rng = new SeededRandom(seed64);

    let primaryPool;
    if (use5x5 || diffConfig.name === 'EASY') {
      primaryPool = [...TEMPLATES_5X5, ...TEMPLATES_6X6];
    } else if (diffConfig.name === 'HARD') {
      const dense6x6 = TEMPLATES_6X6.slice().sort((a, b) => b.slotSpecs.length - a.slotSpecs.length);
      primaryPool = [...dense6x6, ...TEMPLATES_5X5];
    } else {
      const medium6x6 = TEMPLATES_6X6.slice().sort((a, b) => a.slotSpecs.length - b.slotSpecs.length);
      primaryPool = [...medium6x6, ...TEMPLATES_5X5];
    }

    let poolForDifficulty;
    if (diffConfig.name === 'EASY') {
      poolForDifficulty = TEMPLATES_5X5;
    } else if (diffConfig.name === 'MEDIUM') {
      const filtered = TEMPLATES_6X6.filter((t) => t.slotSpecs.length <= 7);
      poolForDifficulty = filtered.length > 0 ? filtered : TEMPLATES_6X6;
    } else {
      const filtered = TEMPLATES_6X6.filter((t) => t.slotSpecs.length >= 7);
      poolForDifficulty = filtered.length > 0 ? filtered : TEMPLATES_6X6;
    }

    const unsignedShifted = BigInt.asUintN(64, seed64) >> 1n;
    const startOffset = Number(unsignedShifted % BigInt(poolForDifficulty.length));
    const rotatedPreferred = [];
    for (let i = 0; i < poolForDifficulty.length; i++) {
      rotatedPreferred.push(poolForDifficulty[(startOffset + i) % poolForDifficulty.length]);
    }

    const orderedTemplates = [];
    const seenNames = new Set();
    for (const t of [...rotatedPreferred, ...primaryPool]) {
      if (!seenNames.has(t.name)) {
        seenNames.add(t.name);
        orderedTemplates.push(t);
      }
    }

    for (const template of orderedTemplates) {
      if (!this.validateTemplateTopology(template)) continue;
      const assignment = this._solveTemplate(template, rng);
      if (assignment) {
        return this._buildPuzzleBoardState({
          template,
          wordAssignment: assignment,
          seed: seed64.toString(),
          gameMode,
          diffConfig,
          endlessLevel,
          dailyDateString
        });
      }
    }

    throw new Error(`Unable to generate crossword board for seed=${seed64.toString()}`);
  }

  validateTemplateTopology(template) {
    const specs = template.slotSpecs;
    if (specs.length < 6 || specs.length > 8) return false;

    for (const spec of specs) {
      if (spec.length < WordIndex.MIN_WORD_LEN || spec.length > WordIndex.MAX_WORD_LEN) return false;
      for (const c of spec.coords) {
        if (c.row < 0 || c.row >= template.gridSize || c.col < 0 || c.col >= template.gridSize) {
          return false;
        }
      }
    }

    const adjacency = this._buildIntersectionGraph(specs);
    if (specs.some((s) => !adjacency.get(s.id) || adjacency.get(s.id).length === 0)) {
      return false;
    }

    const visited = new Set([specs[0].id]);
    const queue = [specs[0].id];
    while (queue.length > 0) {
      const current = queue.shift();
      for (const ix of adjacency.get(current) || []) {
        const neighbor = ix.slotIdA === current ? ix.slotIdB : ix.slotIdA;
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          queue.push(neighbor);
        }
      }
    }

    return visited.size === specs.length;
  }

  _buildIntersectionGraph(specs) {
    const map = new Map();
    for (let i = 0; i < specs.length; i++) {
      const a = specs[i];
      for (let j = i + 1; j < specs.length; j++) {
        const b = specs[j];
        if (a.direction === b.direction) continue;
        for (let idxA = 0; idxA < a.coords.length; idxA++) {
          const coordA = a.coords[idxA];
          const idxB = b.indexOf(coordA);
          if (idxB >= 0) {
            if (!map.has(a.id)) map.set(a.id, []);
            if (!map.has(b.id)) map.set(b.id, []);
            map.get(a.id).push({
              slotIdA: a.id,
              indexInA: idxA,
              slotIdB: b.id,
              indexInB: idxB,
              coord: coordA
            });
            map.get(b.id).push({
              slotIdA: b.id,
              indexInA: idxB,
              slotIdB: a.id,
              indexInB: idxA,
              coord: coordA
            });
          }
        }
      }
    }
    return map;
  }

  _solveTemplate(template, rng) {
    const specsById = new Map(template.slotSpecs.map((s) => [s.id, s]));
    const intersectionsBySlot = this._buildIntersectionGraph(template.slotSpecs);
    const assignedWords = new Map();
    const usedWords = new Set();
    let backtracks = 0;
    const wordIndex = this.wordIndex;

    function currentConstraintsFor(slotId) {
      const constraints = new Map();
      for (const ix of intersectionsBySlot.get(slotId) || []) {
        const otherWord = assignedWords.get(ix.slotIdB);
        if (otherWord !== undefined) {
          constraints.set(ix.indexInA, otherWord[ix.indexInB]);
        }
      }
      return constraints;
    }

    function selectNextUnassignedSlot() {
      let bestSpec = null;
      let bestCandidateCount = Number.MAX_SAFE_INTEGER;
      let bestIntersectionDegree = -1;

      for (const spec of template.slotSpecs) {
        if (assignedWords.has(spec.id)) continue;
        const constraints = currentConstraintsFor(spec.id);
        const candidates = wordIndex.getCandidates(spec.length, constraints, usedWords);
        const count = candidates.length;
        const degree = (intersectionsBySlot.get(spec.id) || []).length;

        if (
          count < bestCandidateCount ||
          (count === bestCandidateCount && degree > bestIntersectionDegree)
        ) {
          bestCandidateCount = count;
          bestIntersectionDegree = degree;
          bestSpec = spec;
        }
      }
      return bestSpec;
    }

    function passesForwardChecking(placedSlotId, candidateWord) {
      for (const ix of intersectionsBySlot.get(placedSlotId) || []) {
        const neighborId = ix.slotIdB;
        if (assignedWords.has(neighborId)) continue;
        const neighborSpec = specsById.get(neighborId);
        const neighborConstraints = currentConstraintsFor(neighborId);
        neighborConstraints.set(ix.indexInB, candidateWord[ix.indexInA]);
        if (!wordIndex.hasAnyCandidate(neighborSpec.length, neighborConstraints, usedWords)) {
          return false;
        }
      }
      return true;
    }

    function backtrack() {
      if (assignedWords.size === template.slotSpecs.length) return true;
      if (backtracks >= MAX_BACKTRACKS) return false;

      const nextSpec = selectNextUnassignedSlot();
      if (!nextSpec) return true;

      const constraints = currentConstraintsFor(nextSpec.id);
      const candidates = wordIndex.getCandidates(nextSpec.length, constraints, usedWords);
      if (candidates.length === 0) {
        backtracks++;
        return false;
      }

      rng.shuffleInPlace(candidates);

      const maxBranches = Math.min(candidates.length, 80);
      for (let i = 0; i < maxBranches; i++) {
        const word = candidates[i];
        assignedWords.set(nextSpec.id, word);
        usedWords.add(word);

        if (passesForwardChecking(nextSpec.id, word)) {
          if (backtrack()) return true;
        }

        assignedWords.delete(nextSpec.id);
        usedWords.delete(word);

        if (backtracks >= MAX_BACKTRACKS) return false;
      }

      backtracks++;
      return false;
    }

    return backtrack() ? assignedWords : null;
  }

  _buildPuzzleBoardState({
    template,
    wordAssignment,
    seed,
    gameMode,
    diffConfig,
    endlessLevel,
    dailyDateString
  }) {
    let slots = template.slotSpecs.map((spec) => ({
      id: spec.id,
      clueNumber: spec.clueNumber,
      direction: spec.direction,
      startCoord: { row: spec.startCoord.row, col: spec.startCoord.col },
      length: spec.length,
      targetWord: wordAssignment.get(spec.id),
      guesses: [],
      lockedIndices: {},
      hintCandidateWords: [],
      status: 'IN_PROGRESS',
      autoSolvedByCascade: false
    }));

    const coordKey = (r, c) => `${r},${c}`;
    const acrossByCoord = new Map();
    const downByCoord = new Map();
    const charByCoord = new Map();
    const clueNumByStartCoord = new Map();

    for (const slot of slots) {
      clueNumByStartCoord.set(coordKey(slot.startCoord.row, slot.startCoord.col), slot.clueNumber);
      const coords = buildSlotCoords(slot.direction, slot.startCoord, slot.length);
      coords.forEach((coord, idx) => {
        const k = coordKey(coord.row, coord.col);
        charByCoord.set(k, slot.targetWord[idx]);
        if (slot.direction === 'ACROSS') {
          acrossByCoord.set(k, slot);
        } else {
          downByCoord.set(k, slot);
        }
      });
    }

    const starterLockedKeys = new Set();
    if (diffConfig.starterHints > 0) {
      const firstCoords = buildSlotCoords(slots[0].direction, slots[0].startCoord, slots[0].length);
      const firstIntersection =
        firstCoords.find((c) => {
          const k = coordKey(c.row, c.col);
          return acrossByCoord.has(k) && downByCoord.has(k);
        }) || slots[0].startCoord;

      starterLockedKeys.add(coordKey(firstIntersection.row, firstIntersection.col));

      slots = slots.map((slot) => {
        const coords = buildSlotCoords(slot.direction, slot.startCoord, slot.length);
        const idx = coords.findIndex(
          (c) => c.row === firstIntersection.row && c.col === firstIntersection.col
        );
        if (idx >= 0) {
          return {
            ...slot,
            lockedIndices: { [idx]: slot.targetWord[idx] }
          };
        }
        return slot;
      });
    }

    const cells = [];
    for (let r = 0; r < template.gridSize; r++) {
      for (let c = 0; c < template.gridSize; c++) {
        const k = coordKey(r, c);
        const solutionChar = charByCoord.get(k) || null;
        const starterLocked = starterLockedKeys.has(k) ? solutionChar : null;
        cells.push({
          coord: { row: r, col: c },
          isPlayable: solutionChar !== null,
          solutionChar,
          lockedChar: starterLocked,
          isRevealedByFailure: false,
          clueNumber: clueNumByStartCoord.get(k) || null,
          acrossSlotId: acrossByCoord.get(k)?.id || null,
          downSlotId: downByCoord.get(k)?.id || null
        });
      }
    }

    const puzzleId =
      gameMode === 'DAILY'
        ? `DAILY_${diffConfig.name}_${dailyDateString || seed}`
        : `ENDLESS_${diffConfig.name}_L${endlessLevel}_${seed}`;

    return {
      puzzleId,
      seed,
      gameMode,
      difficulty: diffConfig.name,
      endlessLevel,
      dailyDateString,
      gridSize: template.gridSize,
      cells,
      slots,
      activeSlotId: slots[0].id,
      hintsRemaining: diffConfig.dailyHintAllowance,
      strikes: 0,
      score: 0,
      isBoardComplete: false
    };
  }

  createFreshBoard({
    mode,
    difficulty,
    endlessLevel = 1,
    initialHintsOverride = null,
    salt = 0n,
    todayStr = getTodayDateString()
  }) {
    const diffConfig = getDifficultyConfig(difficulty);
    const salt64 = BigInt.asIntN(64, BigInt(salt));

    let board;
    if (mode === 'DAILY') {
      const epochDay = BigInt(dateStringToEpochDay(todayStr));
      const dailySeed = BigInt.asIntN(
        64,
        epochDay * GOLDEN_GAMMA ^
          (BigInt(diffConfig.ordinal) * 0x517cc1b727220a95n) ^
          salt64
      );
      board = this.generate({
        seed: dailySeed,
        gameMode: 'DAILY',
        difficulty: diffConfig.name,
        endlessLevel: 1,
        dailyDateString: todayStr,
        prefer5x5: diffConfig.prefer5x5
      });
    } else {
      const levelSeed = BigInt.asIntN(
        64,
        BigInt(endlessLevel) * GOLDEN_GAMMA ^
          (BigInt(diffConfig.ordinal) * 0x2545f4914f6cdd1dn) ^
          salt64
      );
      board = this.generate({
        seed: levelSeed,
        gameMode: 'ENDLESS',
        difficulty: diffConfig.name,
        endlessLevel,
        dailyDateString: null,
        prefer5x5: diffConfig.prefer5x5
      });
    }

    if (initialHintsOverride !== null && initialHintsOverride !== undefined) {
      board.hintsRemaining = initialHintsOverride;
    }
    return board;
  }
}

module.exports = {
  CrosswordGenerator,
  DIFFICULTIES,
  getDifficultyConfig,
  getTodayDateString
};
