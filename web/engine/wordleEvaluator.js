'use strict';

/**
 * Standard Wordle duplicate-letter evaluator & active slot keyboard state calculator.
 * Exact port of WordleEvaluator.kt.
 */
const LETTER_PRIORITY = {
  UNKNOWN: 0,
  ABSENT: 1,
  PRESENT: 2,
  LOCKED_HINT: 3,
  CORRECT: 4
};

function evaluateGuess(guess, targetWord, lockedIndices = {}) {
  const upperGuess = String(guess).trim().toUpperCase();
  const upperTarget = String(targetWord).trim().toUpperCase();
  if (upperGuess.length !== upperTarget.length) {
    throw new Error(`Guess length (${upperGuess.length}) must match target length (${upperTarget.length})`);
  }

  const length = upperTarget.length;
  const states = new Array(length).fill('ABSENT');
  const remainingTargetCounts = new Int32Array(26);

  // Pass 1: Exact matches
  for (let i = 0; i < length; i++) {
    const gChar = upperGuess[i];
    const tChar = upperTarget[i];
    if (gChar === tChar) {
      states[i] = lockedIndices[i] === tChar || lockedIndices[String(i)] === tChar
        ? 'LOCKED_HINT'
        : 'CORRECT';
    } else {
      const idx = tChar.charCodeAt(0) - 65;
      if (idx >= 0 && idx <= 25) {
        remainingTargetCounts[idx]++;
      }
    }
  }

  // Pass 2: Misplaced (Yellow) vs Absent (Gray)
  for (let i = 0; i < length; i++) {
    if (states[i] === 'CORRECT' || states[i] === 'LOCKED_HINT') continue;
    const gChar = upperGuess[i];
    const idx = gChar.charCodeAt(0) - 65;
    if (idx >= 0 && idx <= 25 && remainingTargetCounts[idx] > 0) {
      states[i] = 'PRESENT';
      remainingTargetCounts[idx]--;
    } else {
      states[i] = 'ABSENT';
    }
  }

  const tiles = [];
  for (let i = 0; i < length; i++) {
    tiles.push({ char: upperGuess[i], state: states[i] });
  }
  return { tiles };
}

function computeKeyboardState(guesses = [], lockedIndices = {}) {
  const stateMap = {};
  for (let code = 65; code <= 90; code++) {
    stateMap[String.fromCharCode(code)] = 'UNKNOWN';
  }

  function upgradeState(ch, candidate) {
    const key = String(ch).toUpperCase();
    const current = stateMap[key] || 'UNKNOWN';
    if ((LETTER_PRIORITY[candidate] || 0) > (LETTER_PRIORITY[current] || 0)) {
      stateMap[key] = candidate;
    }
  }

  for (const lockedChar of Object.values(lockedIndices || {})) {
    if (lockedChar) upgradeState(lockedChar, 'CORRECT');
  }

  for (const row of guesses || []) {
    for (const tile of row.tiles || []) {
      const normalized = tile.state === 'LOCKED_HINT' ? 'CORRECT' : tile.state;
      upgradeState(tile.char, normalized);
    }
  }

  return stateMap;
}

module.exports = {
  evaluateGuess,
  computeKeyboardState
};
