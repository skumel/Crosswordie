'use strict';

const { SeededRandom, javaStringHashCode } = require('./rng');
const { buildSlotCoords } = require('./gridTemplates');
const { evaluateGuess, computeKeyboardState } = require('./wordleEvaluator');
const { getDifficultyConfig } = require('./crosswordGenerator');

const MAX_HINT_CAP = 6;
const MAX_GUESSES = 5;

function isSlotCompleted(slot) {
  return slot.status === 'SOLVED' || slot.status === 'REVEALED_FAILED';
}

function getDiscoveredGreenIndices(slot) {
  const out = {};
  if (!slot || !slot.guesses || slot.guesses.length === 0) return out;
  const locked = slot.lockedIndices || {};
  for (const row of slot.guesses) {
    (row.tiles || []).forEach((tile, idx) => {
      if (
        (tile.state === 'CORRECT' || tile.state === 'LOCKED_HINT') &&
        locked[idx] === undefined &&
        locked[String(idx)] === undefined
      ) {
        out[idx] = tile.char;
      }
    });
  }
  return out;
}

function getKnownGreenIndices(slot) {
  if (!slot) return {};
  return {
    ...getDiscoveredGreenIndices(slot),
    ...(slot.lockedIndices || {})
  };
}

function slotCoords(slot) {
  return buildSlotCoords(slot.direction, slot.startCoord, slot.length);
}

function slotIndexOfCoord(slot, coord) {
  if (slot.direction === 'ACROSS') {
    if (
      coord.row === slot.startCoord.row &&
      coord.col >= slot.startCoord.col &&
      coord.col < slot.startCoord.col + slot.length
    ) {
      return coord.col - slot.startCoord.col;
    }
    return -1;
  }
  if (
    coord.col === slot.startCoord.col &&
    coord.row >= slot.startCoord.row &&
    coord.row < slot.startCoord.row + slot.length
  ) {
    return coord.row - slot.startCoord.row;
  }
  return -1;
}

function calculateSolvePoints(guessCount, wordLength, difficultyName) {
  const diff = getDifficultyConfig(difficultyName);
  let rawBase;
  switch (guessCount) {
    case 1:
      rawBase = 1000 + wordLength * 50;
      break;
    case 2:
      rawBase = 650 + wordLength * 40;
      break;
    case 3:
      rawBase = 400 + wordLength * 30;
      break;
    case 4:
      rawBase = 225 + wordLength * 20;
      break;
    default:
      rawBase = 100 + wordLength * 10;
      break;
  }
  return Math.trunc((rawBase * diff.scoreMultiplierPercent) / 100);
}

function selectNextActiveSlotId(currentSlot, allSlots) {
  const currentKeySet = new Set(slotCoords(currentSlot).map((c) => `${c.row},${c.col}`));

  const intersectingUnsolved = allSlots.find(
    (candidate) =>
      !isSlotCompleted(candidate) &&
      candidate.id !== currentSlot.id &&
      slotCoords(candidate).some((c) => currentKeySet.has(`${c.row},${c.col}`))
  );
  if (intersectingUnsolved) return intersectingUnsolved.id;

  const currentIndex = Math.max(
    0,
    allSlots.findIndex((s) => s.id === currentSlot.id)
  );
  for (let offset = 1; offset < allSlots.length; offset++) {
    const candidate = allSlots[(currentIndex + offset) % allSlots.length];
    if (!isSlotCompleted(candidate)) return candidate.id;
  }
  return currentSlot.id;
}

function completeSlotAndCascade(
  board,
  completedActiveSlot,
  basePoints,
  addedStrikes,
  initialHintBonus
) {
  const diff = getDifficultyConfig(board.difficulty);
  const slotsById = new Map(board.slots.map((s) => [s.id, { ...s, lockedIndices: { ...s.lockedIndices } }]));
  slotsById.set(completedActiveSlot.id, {
    ...completedActiveSlot,
    lockedIndices: { ...completedActiveSlot.lockedIndices }
  });

  const coordKey = (c) => `${c.row},${c.col}`;
  const newlyUnlockedMap = new Map();
  const cascadedSlotIds = [];
  const failedRevealedKeys = new Set();

  if (completedActiveSlot.status === 'REVEALED_FAILED') {
    const previouslyLockedKeys = new Set(
      board.cells.filter((cell) => cell.lockedChar !== null).map((cell) => coordKey(cell.coord))
    );
    for (const c of slotCoords(completedActiveSlot)) {
      const k = coordKey(c);
      if (!previouslyLockedKeys.has(k)) {
        failedRevealedKeys.add(k);
      }
    }
  }

  const cascadeQueue = [slotsById.get(completedActiveSlot.id)];

  while (cascadeQueue.length > 0) {
    const completedSlot = cascadeQueue.shift();
    const coords = slotCoords(completedSlot);
    coords.forEach((coord, charIdx) => {
      const solvedChar = completedSlot.targetWord[charIdx];
      newlyUnlockedMap.set(coordKey(coord), coord);

      for (const [otherId, otherSlot] of slotsById.entries()) {
        if (otherId === completedSlot.id || isSlotCompleted(otherSlot)) continue;
        const idxInOther = slotIndexOfCoord(otherSlot, coord);
        if (idxInOther >= 0 && otherSlot.lockedIndices[idxInOther] !== solvedChar) {
          const updatedLocks = { ...otherSlot.lockedIndices, [idxInOther]: solvedChar };
          if (Object.keys(updatedLocks).length === otherSlot.length) {
            const autoSolvedSlot = {
              ...otherSlot,
              lockedIndices: updatedLocks,
              status: 'SOLVED',
              autoSolvedByCascade: true
            };
            slotsById.set(otherId, autoSolvedSlot);
            cascadedSlotIds.push(otherId);
            cascadeQueue.push(autoSolvedSlot);
          } else {
            slotsById.set(otherId, {
              ...otherSlot,
              lockedIndices: updatedLocks
            });
          }
        }
      }
    });
  }

  const cascadeBonusPoints = Math.trunc(
    (cascadedSlotIds.length * 500 * diff.scoreMultiplierPercent) / 100
  );
  const updatedSlots = board.slots.map((s) => slotsById.get(s.id));
  const allCompleted = updatedSlots.every((s) => isSlotCompleted(s));

  const flawlessBoardBonus =
    allCompleted && board.strikes + addedStrikes === 0
      ? Math.trunc((750 * diff.scoreMultiplierPercent) / 100)
      : 0;

  const totalEarnedPoints = basePoints + cascadeBonusPoints + flawlessBoardBonus;

  let earnedHints = initialHintBonus;
  if (board.gameMode === 'ENDLESS') {
    if (cascadedSlotIds.length > 0) earnedHints += 1;
    if (allCompleted) {
      earnedHints += board.strikes + addedStrikes === 0 ? 2 : 1;
    }
  }
  const nextHintsRemaining = Math.min(MAX_HINT_CAP, board.hintsRemaining + earnedHints);

  const lockedCharByKey = new Map();
  for (const slot of slotsById.values()) {
    if (isSlotCompleted(slot)) {
      slotCoords(slot).forEach((coord, idx) => {
        lockedCharByKey.set(coordKey(coord), slot.targetWord[idx]);
      });
    }
  }

  const updatedCells = board.cells.map((cell) => {
    const k = coordKey(cell.coord);
    const newlyLockedChar = lockedCharByKey.get(k) ?? cell.lockedChar;
    const isFailureCell = cell.isRevealedByFailure || failedRevealedKeys.has(k);
    return {
      ...cell,
      lockedChar: newlyLockedChar,
      isRevealedByFailure: isFailureCell
    };
  });

  const nextActiveSlotId = allCompleted
    ? completedActiveSlot.id
    : selectNextActiveSlotId(completedActiveSlot, updatedSlots);

  const finalBoard = {
    ...board,
    cells: updatedCells,
    slots: updatedSlots,
    activeSlotId: nextActiveSlotId,
    hintsRemaining: nextHintsRemaining,
    strikes: board.strikes + addedStrikes,
    score: board.score + totalEarnedPoints,
    isBoardComplete: allCompleted
  };

  let outcome;
  if (allCompleted) {
    outcome = 'BOARD_COMPLETED';
  } else if (completedActiveSlot.status === 'SOLVED') {
    outcome = 'SLOT_SOLVED';
  } else {
    outcome = 'SLOT_REVEALED_FAILED';
  }

  return {
    updatedBoard: finalBoard,
    outcome,
    solvedOrRevealedSlotId: completedActiveSlot.id,
    cascadedAutoSolvedSlotIds: cascadedSlotIds,
    newlyUnlockedCoords: Array.from(newlyUnlockedMap.values()),
    pointsEarned: totalEarnedPoints,
    bonusHintsEarned: nextHintsRemaining - board.hintsRemaining
  };
}

function submitGuess(board, guessWord) {
  const activeSlot = board.slots.find((s) => s.id === board.activeSlotId);
  if (!activeSlot || isSlotCompleted(activeSlot)) {
    return {
      updatedBoard: board,
      outcome: 'CONTINUE_SLOT',
      solvedOrRevealedSlotId: null,
      cascadedAutoSolvedSlotIds: [],
      newlyUnlockedCoords: [],
      pointsEarned: 0,
      bonusHintsEarned: 0
    };
  }

  const normalizedGuess = String(guessWord).trim().toUpperCase();
  if (normalizedGuess.length !== activeSlot.length) {
    throw new Error(`Submitted guess length ${normalizedGuess.length} does not match slot ${activeSlot.id}`);
  }

  const evaluatedRow = evaluateGuess(normalizedGuess, activeSlot.targetWord, activeSlot.lockedIndices);
  const updatedGuesses = [...activeSlot.guesses, evaluatedRow];
  const isExactMatch = normalizedGuess === activeSlot.targetWord;
  const isOutOfGuesses = updatedGuesses.length >= MAX_GUESSES && !isExactMatch;

  let newStatus = 'IN_PROGRESS';
  if (isExactMatch) newStatus = 'SOLVED';
  else if (isOutOfGuesses) newStatus = 'REVEALED_FAILED';

  const selfLockedIndices = { ...activeSlot.lockedIndices };
  if (newStatus === 'SOLVED' || newStatus === 'REVEALED_FAILED') {
    for (let i = 0; i < activeSlot.length; i++) {
      selfLockedIndices[i] = activeSlot.targetWord[i];
    }
  }

  const updatedActiveSlot = {
    ...activeSlot,
    guesses: updatedGuesses,
    lockedIndices: selfLockedIndices,
    status: newStatus
  };

  if (newStatus === 'IN_PROGRESS') {
    const nextBoard = {
      ...board,
      slots: board.slots.map((s) => (s.id === updatedActiveSlot.id ? updatedActiveSlot : s))
    };
    return {
      updatedBoard: nextBoard,
      outcome: 'CONTINUE_SLOT',
      solvedOrRevealedSlotId: null,
      cascadedAutoSolvedSlotIds: [],
      newlyUnlockedCoords: [],
      pointsEarned: 0,
      bonusHintsEarned: 0
    };
  }

  const basePoints =
    newStatus === 'SOLVED'
      ? calculateSolvePoints(updatedGuesses.length, updatedActiveSlot.length, board.difficulty)
      : 0;

  const firstTryHintBonus =
    board.gameMode === 'ENDLESS' && newStatus === 'SOLVED' && updatedGuesses.length === 1 ? 1 : 0;

  return completeSlotAndCascade(
    board,
    updatedActiveSlot,
    basePoints,
    newStatus === 'REVEALED_FAILED' ? 1 : 0,
    firstTryHintBonus
  );
}

function giveUpActiveWord(board) {
  const activeSlot = board.slots.find((s) => s.id === board.activeSlotId);
  if (!activeSlot || isSlotCompleted(activeSlot)) {
    return {
      updatedBoard: board,
      outcome: 'CONTINUE_SLOT',
      solvedOrRevealedSlotIds: [],
      cascadedAutoSolvedSlotIds: [],
      newlyUnlockedCoords: [],
      pointsEarned: 0,
      bonusHintsEarned: 0
    };
  }

  const allIndicesLocked = {};
  for (let i = 0; i < activeSlot.length; i++) {
    allIndicesLocked[i] = activeSlot.targetWord[i];
  }

  const revealedSlot = {
    ...activeSlot,
    lockedIndices: allIndicesLocked,
    status: 'REVEALED_FAILED'
  };

  return completeSlotAndCascade(board, revealedSlot, 0, 1, 0);
}

function useFreeLetterHint(board) {
  const activeSlot = board.slots.find((s) => s.id === board.activeSlotId);
  if (!activeSlot || isSlotCompleted(activeSlot) || board.hintsRemaining <= 0) return null;

  const alreadyKnownGreenIndices = new Set(Object.keys(activeSlot.lockedIndices).map(Number));
  for (const row of activeSlot.guesses) {
    row.tiles.forEach((tile, idx) => {
      if (tile.state === 'CORRECT' || tile.state === 'LOCKED_HINT') {
        alreadyKnownGreenIndices.add(idx);
      }
    });
  }

  const trulyUnknownPositions = [];
  const unlockedPositions = [];
  for (let i = 0; i < activeSlot.length; i++) {
    if (!alreadyKnownGreenIndices.has(i)) trulyUnknownPositions.push(i);
    if (activeSlot.lockedIndices[i] === undefined) unlockedPositions.push(i);
  }
  if (unlockedPositions.length === 0) return null;

  const candidatePool = trulyUnknownPositions.length > 0 ? trulyUnknownPositions : unlockedPositions;
  const coordKey = (c) => `${c.row},${c.col}`;
  const boardCellsByKey = new Map(board.cells.map((cell) => [coordKey(cell.coord), cell]));
  const activeCoords = slotCoords(activeSlot);

  const chosenIdx =
    candidatePool.find((idx) => {
      const cell = boardCellsByKey.get(coordKey(activeCoords[idx]));
      return cell && cell.acrossSlotId !== null && cell.downSlotId !== null;
    }) ?? candidatePool[0];

  const revealedChar = activeSlot.targetWord[chosenIdx];
  const revealedCoord = activeCoords[chosenIdx];

  const boardAfterHintSpend = {
    ...board,
    hintsRemaining: Math.max(0, board.hintsRemaining - 1)
  };

  const remainingUnknownAfterReveal = trulyUnknownPositions.filter((idx) => idx !== chosenIdx).length;
  if (unlockedPositions.length === 1 || remainingUnknownAfterReveal === 0) {
    const fullLocks = {};
    for (let i = 0; i < activeSlot.length; i++) {
      fullLocks[i] = activeSlot.targetWord[i];
    }
    const solvedSlot = {
      ...activeSlot,
      lockedIndices: fullLocks,
      status: 'SOLVED'
    };
    return completeSlotAndCascade(boardAfterHintSpend, solvedSlot, 100, 0, 0);
  }

  const slotsById = new Map(
    boardAfterHintSpend.slots.map((s) => [s.id, { ...s, lockedIndices: { ...s.lockedIndices } }])
  );
  slotsById.set(activeSlot.id, {
    ...activeSlot,
    lockedIndices: { ...activeSlot.lockedIndices, [chosenIdx]: revealedChar }
  });

  const newlyCascadedAutoSolves = [];
  const secondaryCascadeQueue = [];
  const newlyUnlockedMap = new Map([[coordKey(revealedCoord), revealedCoord]]);

  for (const [otherId, otherSlot] of Array.from(slotsById.entries())) {
    if (otherId === activeSlot.id || isSlotCompleted(otherSlot)) continue;
    const idxInOther = slotIndexOfCoord(otherSlot, revealedCoord);
    if (idxInOther >= 0) {
      const otherLocks = { ...otherSlot.lockedIndices, [idxInOther]: revealedChar };
      if (Object.keys(otherLocks).length === otherSlot.length) {
        const autoSolvedOther = {
          ...otherSlot,
          lockedIndices: otherLocks,
          status: 'SOLVED',
          autoSolvedByCascade: true
        };
        slotsById.set(otherId, autoSolvedOther);
        newlyCascadedAutoSolves.push(otherId);
        secondaryCascadeQueue.push(autoSolvedOther);
      } else {
        slotsById.set(otherId, { ...otherSlot, lockedIndices: otherLocks });
      }
    }
  }

  while (secondaryCascadeQueue.length > 0) {
    const completedSlot = secondaryCascadeQueue.shift();
    slotCoords(completedSlot).forEach((coord, charIdx) => {
      const solvedChar = completedSlot.targetWord[charIdx];
      newlyUnlockedMap.set(coordKey(coord), coord);

      for (const [otherId, otherSlot] of Array.from(slotsById.entries())) {
        if (otherId === completedSlot.id || isSlotCompleted(otherSlot)) continue;
        const idxInOther = slotIndexOfCoord(otherSlot, coord);
        if (idxInOther >= 0 && otherSlot.lockedIndices[idxInOther] !== solvedChar) {
          const updatedLocks = { ...otherSlot.lockedIndices, [idxInOther]: solvedChar };
          if (Object.keys(updatedLocks).length === otherSlot.length) {
            const autoSolvedNext = {
              ...otherSlot,
              lockedIndices: updatedLocks,
              status: 'SOLVED',
              autoSolvedByCascade: true
            };
            slotsById.set(otherId, autoSolvedNext);
            newlyCascadedAutoSolves.push(otherId);
            secondaryCascadeQueue.push(autoSolvedNext);
          } else {
            slotsById.set(otherId, { ...otherSlot, lockedIndices: updatedLocks });
          }
        }
      }
    });
  }

  const lockedCharByKey = new Map([[coordKey(revealedCoord), revealedChar]]);
  for (const slot of slotsById.values()) {
    if (isSlotCompleted(slot)) {
      slotCoords(slot).forEach((coord, idx) => {
        lockedCharByKey.set(coordKey(coord), slot.targetWord[idx]);
      });
    }
  }

  const updatedCells = boardAfterHintSpend.cells.map((cell) => {
    const k = coordKey(cell.coord);
    return {
      ...cell,
      lockedChar: lockedCharByKey.get(k) ?? cell.lockedChar
    };
  });

  const updatedSlots = boardAfterHintSpend.slots.map((s) => slotsById.get(s.id));
  const allCompleted = updatedSlots.every((s) => isSlotCompleted(s));
  const diff = getDifficultyConfig(boardAfterHintSpend.difficulty);
  const bonusPoints = Math.trunc(
    (newlyCascadedAutoSolves.length * 500 * diff.scoreMultiplierPercent) / 100
  );
  const flawlessBonus =
    allCompleted && boardAfterHintSpend.strikes === 0
      ? Math.trunc((750 * diff.scoreMultiplierPercent) / 100)
      : 0;
  const totalBonusPoints = bonusPoints + flawlessBonus;

  let earnedHints = 0;
  if (boardAfterHintSpend.gameMode === 'ENDLESS') {
    if (newlyCascadedAutoSolves.length > 0) earnedHints += 1;
    if (allCompleted) earnedHints += boardAfterHintSpend.strikes === 0 ? 2 : 1;
  }
  const finalHintsRemaining = Math.min(MAX_HINT_CAP, boardAfterHintSpend.hintsRemaining + earnedHints);

  const currentActiveAfterCascade = slotsById.get(activeSlot.id);
  let nextActiveSlotId = activeSlot.id;
  if (!allCompleted && isSlotCompleted(currentActiveAfterCascade)) {
    nextActiveSlotId = selectNextActiveSlotId(currentActiveAfterCascade, updatedSlots);
  }

  const finalBoard = {
    ...boardAfterHintSpend,
    cells: updatedCells,
    slots: updatedSlots,
    activeSlotId: nextActiveSlotId,
    hintsRemaining: finalHintsRemaining,
    score: boardAfterHintSpend.score + totalBonusPoints,
    isBoardComplete: allCompleted
  };

  let outcome = 'CONTINUE_SLOT';
  if (allCompleted) outcome = 'BOARD_COMPLETED';
  else if (isSlotCompleted(currentActiveAfterCascade)) outcome = 'SLOT_SOLVED';

  return {
    updatedBoard: finalBoard,
    outcome,
    solvedOrRevealedSlotId: isSlotCompleted(currentActiveAfterCascade) ? activeSlot.id : null,
    cascadedAutoSolvedSlotIds: newlyCascadedAutoSolves,
    newlyUnlockedCoords: Array.from(newlyUnlockedMap.values()),
    pointsEarned: totalBonusPoints,
    bonusHintsEarned: finalHintsRemaining - boardAfterHintSpend.hintsRemaining
  };
}

function generateThreeWordHintOptions(slot, wordIndex, boardTargetWords, seedStr) {
  const absentChars = new Set();
  const wrongPosAt = new Map();
  const confirmedConstraints = { ...slot.lockedIndices };

  for (const row of slot.guesses) {
    const presentOrCorrectInRow = new Set(
      row.tiles
        .filter((t) => t.state === 'CORRECT' || t.state === 'LOCKED_HINT' || t.state === 'PRESENT')
        .map((t) => t.char)
    );

    row.tiles.forEach((tile, idx) => {
      if (tile.state === 'CORRECT' || tile.state === 'LOCKED_HINT') {
        confirmedConstraints[idx] = tile.char;
      } else if (tile.state === 'PRESENT') {
        if (!wrongPosAt.has(idx)) wrongPosAt.set(idx, new Set());
        wrongPosAt.get(idx).add(tile.char);
      } else if (tile.state === 'ABSENT') {
        if (!presentOrCorrectInRow.has(tile.char)) {
          absentChars.add(tile.char);
        } else {
          if (!wrongPosAt.has(idx)) wrongPosAt.set(idx, new Set());
          wrongPosAt.get(idx).add(tile.char);
        }
      }
    });
  }

  const seed64 = BigInt(seedStr || '0') ^ BigInt(javaStringHashCode(slot.id));
  const rng = new SeededRandom(seed64);

  const matchingPositionCandidates = wordIndex.getCandidates(
    slot.length,
    confirmedConstraints,
    boardTargetWords
  );

  const strictDecoys = rng.shuffle(
    matchingPositionCandidates.filter((candidate) => {
      if (candidate === slot.targetWord) return false;
      for (let i = 0; i < candidate.length; i++) {
        if (absentChars.has(candidate[i])) return false;
      }
      for (const [pos, badChars] of wrongPosAt.entries()) {
        if (badChars.has(candidate[pos])) return false;
      }
      return true;
    })
  );

  const chosenDecoys = [];
  for (const w of strictDecoys) {
    if (chosenDecoys.length >= 2) break;
    chosenDecoys.push(w);
  }

  if (chosenDecoys.length < 2) {
    const excluded = new Set([...boardTargetWords, ...chosenDecoys, slot.targetWord]);
    const fallbackPool = rng.shuffle(
      wordIndex.getCandidates(slot.length, slot.lockedIndices, excluded)
    );
    for (const w of fallbackPool) {
      if (chosenDecoys.length >= 2) break;
      chosenDecoys.push(w);
    }
  }

  if (chosenDecoys.length < 2) {
    const excluded = new Set([...boardTargetWords, ...chosenDecoys, slot.targetWord]);
    const anyOfLength = rng.shuffle(wordIndex.getCandidates(slot.length, {}, excluded));
    for (const w of anyOfLength) {
      if (chosenDecoys.length >= 2) break;
      chosenDecoys.push(w);
    }
  }

  return rng.shuffle([...chosenDecoys, slot.targetWord]);
}

function buildShareText(board) {
  const lines = [];
  const headerTitle =
    board.gameMode === 'DAILY'
      ? `Crosswordie Daily ${board.dailyDateString || ''}`.trim()
      : `Crosswordie Endless • Level ${board.endlessLevel}`;

  const solvedCount = board.slots.filter((s) => s.status === 'SOLVED').length;
  const totalSlots = board.slots.length;
  const totalGuesses = board.slots.reduce((acc, s) => acc + s.guesses.length, 0);

  lines.push(`${headerTitle} 🟩 ${solvedCount}/${totalSlots} Words (${totalGuesses} Guesses)`);
  lines.push('');

  const cellMap = new Map(board.cells.map((c) => [`${c.coord.row},${c.coord.col}`, c]));
  for (let r = 0; r < board.gridSize; r++) {
    let rowStr = '';
    for (let c = 0; c < board.gridSize; c++) {
      const cell = cellMap.get(`${r},${c}`);
      if (!cell || !cell.isPlayable) rowStr += '⬛';
      else if (cell.isRevealedByFailure) rowStr += '🟨';
      else if (cell.lockedChar !== null) rowStr += '🟩';
      else rowStr += '⬜';
    }
    lines.push(rowStr);
  }

  lines.push('');
  const slotBadges = board.slots
    .map((slot) => {
      if (slot.autoSolvedByCascade) return `${slot.id}:⚡`;
      if (slot.status === 'SOLVED') return `${slot.id}:🟩${slot.guesses.length}/5`;
      if (slot.status === 'REVEALED_FAILED') return `${slot.id}:🟥X/5`;
      return `${slot.id}:⬜`;
    })
    .join('  ');
  lines.push(slotBadges);

  return lines.join('\n');
}

/**
 * Redacts unrevealed solution characters & unsolved target words before sending to browser,
 * keeping server-side gameplay cheat-proof while preserving all UI metadata.
 */
function sanitizeBoardForClient(board) {
  if (!board) return null;
  const activeSlot = board.slots.find((s) => s.id === board.activeSlotId) || board.slots[0];
  const keyboardState = activeSlot
    ? computeKeyboardState(activeSlot.guesses, activeSlot.lockedIndices)
    : {};

  return {
    puzzleId: board.puzzleId,
    gameMode: board.gameMode,
    difficulty: board.difficulty,
    locksGreenHints: getDifficultyConfig(board.difficulty).locksGreenHints,
    endlessLevel: board.endlessLevel,
    dailyDateString: board.dailyDateString,
    gridSize: board.gridSize,
    activeSlotId: board.activeSlotId,
    hintsRemaining: board.hintsRemaining,
    strikes: board.strikes,
    score: board.score,
    isBoardComplete: board.isBoardComplete,
    keyboardState,
    cells: board.cells.map((cell) => ({
      coord: cell.coord,
      isPlayable: cell.isPlayable,
      lockedChar: cell.lockedChar,
      isRevealedByFailure: cell.isRevealedByFailure,
      clueNumber: cell.clueNumber,
      acrossSlotId: cell.acrossSlotId,
      downSlotId: cell.downSlotId
    })),
    slots: board.slots.map((slot) => ({
      id: slot.id,
      clueNumber: slot.clueNumber,
      direction: slot.direction,
      startCoord: slot.startCoord,
      coords: slotCoords(slot),
      length: slot.length,
      targetWord: isSlotCompleted(slot) ? slot.targetWord : null,
      guesses: slot.guesses,
      lockedIndices: slot.lockedIndices,
      hintCandidateWords: slot.hintCandidateWords,
      status: slot.status,
      autoSolvedByCascade: slot.autoSolvedByCascade,
      isCompleted: isSlotCompleted(slot)
    }))
  };
}

module.exports = {
  MAX_HINT_CAP,
  MAX_GUESSES,
  isSlotCompleted,
  getDiscoveredGreenIndices,
  getKnownGreenIndices,
  slotCoords,
  slotIndexOfCoord,
  calculateSolvePoints,
  submitGuess,
  giveUpActiveWord,
  useFreeLetterHint,
  generateThreeWordHintOptions,
  buildShareText,
  sanitizeBoardForClient
};
