'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { isSlotCompleted, MAX_HINT_CAP } = require('../engine/cascadeEngine');
const { getTodayDateString } = require('../engine/crosswordGenerator');

const VALID_ID_RE = /^[a-f0-9-]{16,64}$/i;

function createDefaultStats() {
  return {
    dailyPlayed: 0,
    dailyCompleted: 0,
    currentDailyStreak: 0,
    bestDailyStreak: 0,
    lastCompletedDailyDate: null,
    endlessCurrentLevel: 1,
    endlessHintBank: 3,
    endlessBoardsCleared: 0,
    totalWordsSolved: 0,
    totalCascadeAutoSolves: 0,
    perfectBoards: 0,
    highScore: 0,
    preferredDifficulty: 'MEDIUM'
  };
}

function addOneDay(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  const ny = dt.getUTCFullYear();
  const nm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(dt.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

/**
 * Atomic file-backed server persistence for player profiles, Daily & Endless boards, and streaks.
 * Mirrors GameRepository.kt on the server side.
 */
class PlayerStore {
  constructor(storageRoot = path.join(__dirname, '..', 'storage')) {
    this.playersDir = path.join(storageRoot, 'players');
    fs.mkdirSync(this.playersDir, { recursive: true });
  }

  ensureValidPlayerId(candidateId) {
    if (candidateId && VALID_ID_RE.test(String(candidateId))) {
      return String(candidateId).toLowerCase();
    }
    return crypto.randomUUID();
  }

  _filePathFor(playerId) {
    const safeId = this.ensureValidPlayerId(playerId);
    const resolved = path.resolve(this.playersDir, `${safeId}.json`);
    if (!resolved.startsWith(path.resolve(this.playersDir))) {
      throw new Error('Invalid player storage path');
    }
    return resolved;
  }

  loadProfile(playerId) {
    const filePath = this._filePathFor(playerId);
    if (!fs.existsSync(filePath)) {
      return {
        stats: createDefaultStats(),
        dailyBoard: null,
        endlessBoard: null,
        lastActiveMode: null
      };
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return {
        stats: { ...createDefaultStats(), ...(parsed.stats || {}) },
        dailyBoard: parsed.dailyBoard || null,
        endlessBoard: parsed.endlessBoard || null,
        lastActiveMode: parsed.lastActiveMode || null
      };
    } catch {
      return {
        stats: createDefaultStats(),
        dailyBoard: null,
        endlessBoard: null,
        lastActiveMode: null
      };
    }
  }

  saveProfile(playerId, profile) {
    const filePath = this._filePathFor(playerId);
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    const payload = JSON.stringify(
      {
        updatedAt: new Date().toISOString(),
        stats: profile.stats,
        dailyBoard: profile.dailyBoard,
        endlessBoard: profile.endlessBoard,
        lastActiveMode: profile.lastActiveMode
      },
      null,
      0
    );
    fs.writeFileSync(tmpPath, payload, 'utf8');
    fs.renameSync(tmpPath, filePath);
  }

  loadSavedBoard(profile, mode, expectedDailyDate = null, expectedDifficulty = null) {
    const board = mode === 'DAILY' ? profile.dailyBoard : profile.endlessBoard;
    if (!board) return null;
    const dateMatches =
      mode !== 'DAILY' || !expectedDailyDate || board.dailyDateString === expectedDailyDate;
    const diffMatches = !expectedDifficulty || board.difficulty === expectedDifficulty;
    return dateMatches && diffMatches ? board : null;
  }

  saveBoard(playerId, profile, board) {
    if (board.gameMode === 'DAILY') {
      profile.dailyBoard = board;
    } else {
      profile.endlessBoard = board;
    }
    profile.lastActiveMode = board.gameMode;
    this.saveProfile(playerId, profile);
  }

  recordBoardCompleted(playerId, profile, board) {
    const current = profile.stats || createDefaultStats();
    const wordsSolvedCount = board.slots.filter((s) => s.status === 'SOLVED').length;
    const cascadeSolvesCount = board.slots.filter((s) => s.autoSolvedByCascade).length;
    const isPerfect = board.strikes === 0;

    let updated;
    if (board.gameMode === 'DAILY') {
      const todayStr = board.dailyDateString || getTodayDateString();
      if (current.lastCompletedDailyDate === todayStr) {
        updated = {
          ...current,
          totalWordsSolved: current.totalWordsSolved + wordsSolvedCount,
          totalCascadeAutoSolves: current.totalCascadeAutoSolves + cascadeSolvesCount,
          perfectBoards: current.perfectBoards + (isPerfect ? 1 : 0),
          highScore: Math.max(current.highScore, board.score)
        };
      } else {
        let isConsecutiveDay = false;
        if (current.lastCompletedDailyDate) {
          try {
            isConsecutiveDay = addOneDay(current.lastCompletedDailyDate) === todayStr;
          } catch {
            isConsecutiveDay = false;
          }
        }
        const nextStreak = isConsecutiveDay ? current.currentDailyStreak + 1 : 1;
        updated = {
          ...current,
          dailyPlayed: current.dailyPlayed + 1,
          dailyCompleted: current.dailyCompleted + 1,
          currentDailyStreak: nextStreak,
          bestDailyStreak: Math.max(current.bestDailyStreak, nextStreak),
          lastCompletedDailyDate: todayStr,
          totalWordsSolved: current.totalWordsSolved + wordsSolvedCount,
          totalCascadeAutoSolves: current.totalCascadeAutoSolves + cascadeSolvesCount,
          perfectBoards: current.perfectBoards + (isPerfect ? 1 : 0),
          highScore: Math.max(current.highScore, board.score)
        };
      }
    } else {
      const nextLevel = Math.max(current.endlessCurrentLevel, board.endlessLevel + 1);
      const clampedHintBank = Math.max(1, Math.min(MAX_HINT_CAP, board.hintsRemaining));
      updated = {
        ...current,
        endlessCurrentLevel: nextLevel,
        endlessHintBank: clampedHintBank,
        endlessBoardsCleared: current.endlessBoardsCleared + 1,
        totalWordsSolved: current.totalWordsSolved + wordsSolvedCount,
        totalCascadeAutoSolves: current.totalCascadeAutoSolves + cascadeSolvesCount,
        perfectBoards: current.perfectBoards + (isPerfect ? 1 : 0),
        highScore: Math.max(current.highScore, board.score)
      };
    }

    profile.stats = updated;
    if (board.gameMode === 'DAILY') {
      profile.dailyBoard = board;
    } else {
      profile.endlessBoard = board;
    }
    this.saveProfile(playerId, profile);
    return updated;
  }

  getActiveBoardFromProfile(profile) {
    const todayStr = getTodayDateString();
    const daily = this.loadSavedBoard(profile, 'DAILY', todayStr);
    const endless = this.loadSavedBoard(profile, 'ENDLESS');

    if (profile.lastActiveMode === 'ENDLESS' && endless) return endless;
    if (profile.lastActiveMode === 'DAILY' && daily) return daily;
    if (daily && !daily.isBoardComplete) return daily;
    if (endless && !endless.isBoardComplete) return endless;
    return daily || endless || null;
  }
}

module.exports = { PlayerStore, createDefaultStats, isSlotCompleted };
