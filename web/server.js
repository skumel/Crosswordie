'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { WordIndex } = require('./engine/wordIndex');
const {
  CrosswordGenerator,
  DIFFICULTIES,
  getDifficultyConfig,
  getTodayDateString
} = require('./engine/crosswordGenerator');
const {
  MAX_HINT_CAP,
  isSlotCompleted,
  getKnownGreenIndices,
  submitGuess,
  giveUpActiveWord,
  useFreeLetterHint,
  generateThreeWordHintOptions,
  buildShareText,
  sanitizeBoardForClient
} = require('./engine/cascadeEngine');
const { PlayerStore } = require('./store/playerStore');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const BASE_PATH = (process.env.BASE_PATH || '').replace(/\/+$/, '');
const STORAGE_DIR = process.env.STORAGE_DIR || path.join(__dirname, 'storage');
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

console.log('[Crosswordie] Loading offline English dictionary...');
const wordIndex = WordIndex.loadFromDataDir(DATA_DIR);
const generator = new CrosswordGenerator(wordIndex);
const playerStore = new PlayerStore(STORAGE_DIR);
console.log(
  `[Crosswordie] Dictionary ready (${wordIndex.targetWordCount} target words, ${wordIndex.validWordCount} valid forms).`
);

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0) {
      const k = part.slice(0, eq).trim();
      const v = part.slice(eq + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

function getOrAssignPlayerId(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  const headerId = req.headers['x-player-id'];
  const existing = cookies.cw_pid || headerId;
  const playerId = playerStore.ensureValidPlayerId(existing);

  if (cookies.cw_pid !== playerId) {
    const cookiePath = BASE_PATH || '/';
    res.setHeader(
      'Set-Cookie',
      `cw_pid=${playerId}; Path=${cookiePath}; Max-Age=31536000; HttpOnly; SameSite=Lax`
    );
  }
  return playerId;
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 65536) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function buildSubmissionBanner(previousSlot, submission) {
  const hintBonusSuffix =
    submission.bonusHintsEarned > 0 ? ` • +${submission.bonusHintsEarned} 💡 Earned!` : '';

  switch (submission.outcome) {
    case 'CONTINUE_SLOT':
      return null;
    case 'SLOT_SOLVED':
      if (submission.cascadedAutoSolvedSlotIds.length > 0) {
        const cascadedStr = submission.cascadedAutoSolvedSlotIds.join(', ');
        return `Solved ${previousSlot.id}! Cascade solved ${cascadedStr}! (+${submission.pointsEarned} pts)${hintBonusSuffix}`;
      }
      return `Solved ${previousSlot.id} (${previousSlot.targetWord})! +${submission.pointsEarned} pts${hintBonusSuffix}`;
    case 'SLOT_REVEALED_FAILED':
      return `${previousSlot.id} revealed: ${previousSlot.targetWord} (0 pts) • Intersections unlocked!`;
    case 'BOARD_COMPLETED':
      return `Crossword Complete! Score: ${submission.updatedBoard.score}${hintBonusSuffix}`;
    default:
      return null;
  }
}

function serveStaticFile(reqPath, res) {
  const relativePath = reqPath === '/' || reqPath === '' ? 'index.html' : reqPath.replace(/^\/+/, '');
  const resolved = path.resolve(PUBLIC_DIR, relativePath);
  if (!resolved.startsWith(path.resolve(PUBLIC_DIR))) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  let targetFile = resolved;
  if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
    targetFile = path.join(PUBLIC_DIR, 'index.html');
  }

  const ext = path.extname(targetFile).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const content = fs.readFileSync(targetFile);
  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': 'no-cache'
  });
  res.end(content);
}

async function handleApi(method, apiPath, req, res) {
  if (method === 'GET' && apiPath === '/api/health') {
    return sendJson(res, 200, {
      status: 'ok',
      targetWords: wordIndex.targetWordCount,
      validWords: wordIndex.validWordCount
    });
  }

  const playerId = getOrAssignPlayerId(req, res);
  const profile = playerStore.loadProfile(playerId);
  const todayStr = getTodayDateString();

  if (method === 'GET' && apiPath === '/api/state') {
    const savedDaily = playerStore.loadSavedBoard(profile, 'DAILY', todayStr);
    const savedEndless = playerStore.loadSavedBoard(profile, 'ENDLESS');
    const activeBoard = playerStore.getActiveBoardFromProfile(profile);

    return sendJson(res, 200, {
      playerId,
      stats: profile.stats,
      difficulties: Object.values(DIFFICULTIES),
      board: sanitizeBoardForClient(activeBoard),
      hasSavedDailyInProgress: Boolean(savedDaily && !savedDaily.isBoardComplete),
      hasSavedEndlessInProgress: Boolean(savedEndless && !savedEndless.isBoardComplete),
      shareSummaryText: activeBoard && activeBoard.isBoardComplete ? buildShareText(activeBoard) : ''
    });
  }

  if (method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const body = await readJsonBody(req);

  if (apiPath === '/api/difficulty') {
    const diff = getDifficultyConfig(body.difficulty);
    profile.stats.preferredDifficulty = diff.name;
    playerStore.saveProfile(playerId, profile);
    return sendJson(res, 200, { stats: profile.stats, selectedDifficulty: diff.name });
  }

  if (apiPath === '/api/game/start') {
    const mode = body.mode === 'ENDLESS' ? 'ENDLESS' : 'DAILY';
    const diff = getDifficultyConfig(body.difficulty || profile.stats.preferredDifficulty);
    const forceNewGame = Boolean(body.forceNewGame);

    profile.stats.preferredDifficulty = diff.name;

    const savedMatching = !forceNewGame
      ? playerStore.loadSavedBoard(
          profile,
          mode,
          mode === 'DAILY' ? todayStr : null,
          diff.name
        )
      : null;

    const resumable = savedMatching && !savedMatching.isBoardComplete ? savedMatching : null;

    const dailyAlreadyDone =
      mode === 'DAILY' &&
      playerStore.loadSavedBoard(profile, 'DAILY', todayStr, diff.name)?.isBoardComplete === true;

    const useFreshSalt = forceNewGame || dailyAlreadyDone;

    const board =
      resumable ||
      generator.createFreshBoard({
        mode,
        difficulty: diff.name,
        endlessLevel: profile.stats.endlessCurrentLevel,
        initialHintsOverride:
          mode === 'ENDLESS'
            ? Math.max(1, Math.min(MAX_HINT_CAP, profile.stats.endlessHintBank))
            : null,
        salt: useFreshSalt ? BigInt(Date.now()) : 0n,
        todayStr
      });

    playerStore.saveBoard(playerId, profile, board);

    return sendJson(res, 200, {
      board: sanitizeBoardForClient(board),
      stats: profile.stats,
      bannerMessage: `${diff.displayName} • ${board.gridSize}x${board.gridSize} Grid`,
      showEndDialog: board.isBoardComplete,
      shareSummaryText: board.isBoardComplete ? buildShareText(board) : ''
    });
  }

  if (apiPath === '/api/game/next-endless') {
    const diff = getDifficultyConfig(body.difficulty || profile.stats.preferredDifficulty);
    const currentEndless = playerStore.loadSavedBoard(profile, 'ENDLESS');
    const nextLevel = Math.max(1, profile.stats.endlessCurrentLevel);
    const carriedHints = currentEndless ? currentEndless.hintsRemaining : profile.stats.endlessHintBank;
    const startingHints = Math.max(1, Math.min(MAX_HINT_CAP, carriedHints));

    const freshBoard = generator.createFreshBoard({
      mode: 'ENDLESS',
      difficulty: diff.name,
      endlessLevel: nextLevel,
      initialHintsOverride: startingHints,
      salt: BigInt(Date.now()),
      todayStr
    });

    playerStore.saveBoard(playerId, profile, freshBoard);

    return sendJson(res, 200, {
      board: sanitizeBoardForClient(freshBoard),
      stats: profile.stats,
      bannerMessage: `Level ${nextLevel} (${diff.displayName}) • 💡 ${startingHints} Hints Ready`,
      shareSummaryText: ''
    });
  }

  // Remaining actions operate on the player's currently active board
  const activeBoard = playerStore.getActiveBoardFromProfile(profile);
  if (!activeBoard) {
    return sendJson(res, 400, { error: 'No active puzzle board. Start a game first.' });
  }

  if (apiPath === '/api/game/select-slot') {
    const slotId = String(body.slotId || '');
    if (!activeBoard.slots.some((s) => s.id === slotId)) {
      return sendJson(res, 400, { error: 'Invalid slot ID' });
    }
    activeBoard.activeSlotId = slotId;
    playerStore.saveBoard(playerId, profile, activeBoard);
    return sendJson(res, 200, { board: sanitizeBoardForClient(activeBoard) });
  }

  if (apiPath === '/api/game/guess') {
    if (body.slotId && activeBoard.slots.some((s) => s.id === body.slotId)) {
      activeBoard.activeSlotId = body.slotId;
    }
    const slot = activeBoard.slots.find((s) => s.id === activeBoard.activeSlotId);
    if (!slot || isSlotCompleted(slot) || activeBoard.isBoardComplete) {
      return sendJson(res, 400, { error: 'This word is already completed.' });
    }

    const guessWord = String(body.guess || '').trim().toUpperCase();
    if (guessWord.length !== slot.length) {
      return sendJson(res, 200, {
        valid: false,
        bannerMessage: `Complete all ${slot.length} letters first`
      });
    }

    const diffConfig = getDifficultyConfig(activeBoard.difficulty);
    if (diffConfig.locksGreenHints) {
      const knownGreens = getKnownGreenIndices(slot);
      for (const [idxStr, lockedCh] of Object.entries(knownGreens)) {
        const idx = Number(idxStr);
        if (idx >= 0 && idx < slot.length && guessWord[idx] !== lockedCh) {
          return sendJson(res, 200, {
            valid: false,
            bannerMessage: `Position ${idx + 1} is locked to "${lockedCh}"`
          });
        }
      }
    }

    if (!wordIndex.isValidGuess(guessWord) && guessWord !== slot.targetWord) {
      return sendJson(res, 200, {
        valid: false,
        bannerMessage: `"${guessWord}" is not in word list`
      });
    }

    const submission = submitGuess(activeBoard, guessWord);
    const updatedBoard = submission.updatedBoard;
    const bannerMessage = buildSubmissionBanner(slot, submission);

    let updatedStats = profile.stats;
    let shareSummaryText = '';
    if (submission.outcome === 'BOARD_COMPLETED') {
      updatedStats = playerStore.recordBoardCompleted(playerId, profile, updatedBoard);
      shareSummaryText = buildShareText(updatedBoard);
    } else {
      playerStore.saveBoard(playerId, profile, updatedBoard);
    }

    const nextSlot = updatedBoard.slots.find((s) => s.id === updatedBoard.activeSlotId) || slot;
    const lastRevealedRowIndex =
      submission.outcome === 'CONTINUE_SLOT' ? nextSlot.guesses.length - 1 : -1;

    return sendJson(res, 200, {
      valid: true,
      outcome: submission.outcome,
      board: sanitizeBoardForClient(updatedBoard),
      stats: updatedStats,
      bannerMessage,
      newlyUnlockedCoords: submission.newlyUnlockedCoords,
      cascadedAutoSolvedSlotIds: submission.cascadedAutoSolvedSlotIds,
      pointsEarned: submission.pointsEarned,
      bonusHintsEarned: submission.bonusHintsEarned,
      lastRevealedRowIndex,
      showEndGameDialog: submission.outcome === 'BOARD_COMPLETED',
      shareSummaryText
    });
  }

  if (apiPath === '/api/game/hint/three-words') {
    if (body.slotId && activeBoard.slots.some((s) => s.id === body.slotId)) {
      activeBoard.activeSlotId = body.slotId;
    }
    const slot = activeBoard.slots.find((s) => s.id === activeBoard.activeSlotId);
    if (!slot || isSlotCompleted(slot) || activeBoard.isBoardComplete) {
      return sendJson(res, 400, { error: 'Word already completed.' });
    }

    if (slot.hintCandidateWords && slot.hintCandidateWords.length > 0) {
      return sendJson(res, 200, {
        ok: true,
        alreadyUnlocked: true,
        board: sanitizeBoardForClient(activeBoard),
        candidateWords: slot.hintCandidateWords
      });
    }

    if (activeBoard.hintsRemaining <= 0) {
      const tip =
        activeBoard.gameMode === 'ENDLESS'
          ? 'No Hints left! Solve a word in 1 try or trigger a Cascade to earn +1 💡'
          : 'No Hints remaining for this puzzle';
      return sendJson(res, 200, {
        ok: false,
        noHints: true,
        bannerMessage: tip
      });
    }

    const allBoardWords = new Set(activeBoard.slots.map((s) => s.targetWord));
    const options = generateThreeWordHintOptions(
      slot,
      wordIndex,
      allBoardWords,
      activeBoard.seed
    );

    const updatedBoard = {
      ...activeBoard,
      hintsRemaining: Math.max(0, activeBoard.hintsRemaining - 1),
      slots: activeBoard.slots.map((s) =>
        s.id === slot.id ? { ...s, hintCandidateWords: options } : s
      )
    };
    playerStore.saveBoard(playerId, profile, updatedBoard);

    return sendJson(res, 200, {
      ok: true,
      board: sanitizeBoardForClient(updatedBoard),
      candidateWords: options,
      bannerMessage: `💡 3 Possible Words unlocked for ${slot.id}!`
    });
  }

  if (apiPath === '/api/game/hint/free-letter') {
    if (body.slotId && activeBoard.slots.some((s) => s.id === body.slotId)) {
      activeBoard.activeSlotId = body.slotId;
    }
    const slot = activeBoard.slots.find((s) => s.id === activeBoard.activeSlotId);
    if (!slot || isSlotCompleted(slot) || activeBoard.isBoardComplete) {
      return sendJson(res, 400, { error: 'Word already completed.' });
    }

    if (activeBoard.hintsRemaining <= 0) {
      const tip =
        activeBoard.gameMode === 'ENDLESS'
          ? 'No Hints left! Solve in 1 try or trigger a Cascade to earn +1 💡'
          : 'No Hints remaining for this puzzle';
      return sendJson(res, 200, {
        ok: false,
        noHints: true,
        bannerMessage: tip
      });
    }

    const result = useFreeLetterHint(activeBoard);
    if (!result) {
      return sendJson(res, 400, { error: 'No unrevealed letters remaining.' });
    }

    const updatedBoard = result.updatedBoard;
    let bannerMessage;
    let updatedStats = profile.stats;
    let shareSummaryText = '';

    if (result.outcome === 'CONTINUE_SLOT') {
      const cascadeNote =
        result.cascadedAutoSolvedSlotIds.length > 0
          ? ` • Cascade solved ${result.cascadedAutoSolvedSlotIds.join(', ')}!`
          : '';
      bannerMessage = `🔓 Free Letter unlocked!${cascadeNote}`;
      playerStore.saveBoard(playerId, profile, updatedBoard);
    } else {
      bannerMessage = buildSubmissionBanner(slot, result);
      if (result.outcome === 'BOARD_COMPLETED') {
        updatedStats = playerStore.recordBoardCompleted(playerId, profile, updatedBoard);
        shareSummaryText = buildShareText(updatedBoard);
      } else {
        playerStore.saveBoard(playerId, profile, updatedBoard);
      }
    }

    return sendJson(res, 200, {
      ok: true,
      outcome: result.outcome,
      board: sanitizeBoardForClient(updatedBoard),
      stats: updatedStats,
      bannerMessage,
      newlyUnlockedCoords: result.newlyUnlockedCoords,
      cascadedAutoSolvedSlotIds: result.cascadedAutoSolvedSlotIds,
      showEndGameDialog: result.outcome === 'BOARD_COMPLETED',
      shareSummaryText
    });
  }

  if (apiPath === '/api/game/give-up') {
    if (body.slotId && activeBoard.slots.some((s) => s.id === body.slotId)) {
      activeBoard.activeSlotId = body.slotId;
    }
    const slot = activeBoard.slots.find((s) => s.id === activeBoard.activeSlotId);
    if (!slot || isSlotCompleted(slot) || activeBoard.isBoardComplete) {
      return sendJson(res, 400, { error: 'Word already completed.' });
    }

    const submission = giveUpActiveWord(activeBoard);
    const updatedBoard = submission.updatedBoard;
    const bannerMessage = buildSubmissionBanner(slot, submission);

    let updatedStats = profile.stats;
    let shareSummaryText = '';
    if (submission.outcome === 'BOARD_COMPLETED') {
      updatedStats = playerStore.recordBoardCompleted(playerId, profile, updatedBoard);
      shareSummaryText = buildShareText(updatedBoard);
    } else {
      playerStore.saveBoard(playerId, profile, updatedBoard);
    }

    return sendJson(res, 200, {
      ok: true,
      outcome: submission.outcome,
      board: sanitizeBoardForClient(updatedBoard),
      stats: updatedStats,
      bannerMessage,
      newlyUnlockedCoords: submission.newlyUnlockedCoords,
      showEndGameDialog: submission.outcome === 'BOARD_COMPLETED',
      shareSummaryText
    });
  }

  return sendJson(res, 404, { error: 'Unknown API endpoint' });
}

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    let pathname = parsedUrl.pathname;

    if (BASE_PATH && pathname.startsWith(BASE_PATH)) {
      pathname = pathname.slice(BASE_PATH.length) || '/';
    }

    if (pathname.startsWith('/api/')) {
      await handleApi(req.method || 'GET', pathname, req, res);
    } else if (req.method === 'GET' || req.method === 'HEAD') {
      serveStaticFile(pathname, res);
    } else {
      sendJson(res, 405, { error: 'Method not allowed' });
    }
  } catch (err) {
    console.error('[Crosswordie] Request error:', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: err.message || 'Internal server error' });
    }
  }
});

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log(`[Crosswordie] Web server listening on http://${HOST}:${PORT}${BASE_PATH || '/'}`);
  });
}

module.exports = { server };
