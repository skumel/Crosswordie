'use strict';

(() => {
  const KB_ROW_1 = ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'];
  const KB_ROW_2 = ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'];
  const KB_ROW_3 = ['Z', 'X', 'C', 'V', 'B', 'N', 'M'];
  const MAX_GUESSES = 5;
  const PLAYER_ID_STORAGE_KEY = 'crosswordie_player_id';

  const DIFFICULTY_DEFAULTS = [
    {
      name: 'EASY',
      displayName: 'Easy',
      description: '5x5 Grid • Unlocked Green Hints • 1 Starter • 3 Hints',
      prefer5x5: true,
      locksGreenHints: false
    },
    {
      name: 'MEDIUM',
      displayName: 'Medium',
      description: '6x6 Grid • 6–7 Words • Unlocked Green Hints • 2 Hints',
      prefer5x5: false,
      locksGreenHints: false
    },
    {
      name: 'HARD',
      displayName: 'Hard',
      description: '6x6 Dense Grid • Locked Letters • 1.5x Points • 1 Hint',
      prefer5x5: false,
      locksGreenHints: true
    }
  ];

  const state = {
    isLoading: true,
    isSubmitting: false,
    showOpeningMenu: true,
    isDesktop: false,
    difficulties: DIFFICULTY_DEFAULTS,
    selectedDifficulty: 'MEDIUM',
    stats: {
      dailyPlayed: 0,
      dailyCompleted: 0,
      currentDailyStreak: 0,
      bestDailyStreak: 0,
      endlessCurrentLevel: 1,
      endlessHintBank: 3,
      endlessBoardsCleared: 0,
      totalWordsSolved: 0,
      totalCascadeAutoSolves: 0,
      perfectBoards: 0,
      highScore: 0,
      preferredDifficulty: 'MEDIUM'
    },
    board: null,
    currentInputMap: {},
    cursorIndex: 0,
    bannerMessage: null,
    newlyUnlockedKeys: new Set(),
    lastRevealedRowIndex: -1,
    activeModal: null, // 'PAUSE' | 'STATS' | 'RULES' | 'THREE_WORDS' | 'GIVE_UP' | 'SUMMARY' | null
    shareSummaryText: ''
  };

  /**
   * Detects desktop/laptop browsers (fine pointer, non-mobile UA, widescreen >=860px)
   * while keeping phones and touch-only tablets in the touch-keyboard layout.
   */
  function detectDesktopMode() {
    const isMobileOrTabletUA =
      /Android|iPhone|iPad|iPod|Mobile|Touch/i.test(navigator.userAgent) &&
      !window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const hasFinePointer = window.matchMedia('(any-pointer: fine)').matches;
    const wideEnough = window.innerWidth >= 860;
    return wideEnough && hasFinePointer && !isMobileOrTabletUA;
  }

  function syncAppHeight() {
    const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    if (vh > 0) {
      document.documentElement.style.setProperty('--app-height', `${Math.round(vh)}px`);
    }
  }

  function applyViewportMode() {
    syncAppHeight();
    const nextDesktop = detectDesktopMode();
    const changed = nextDesktop !== state.isDesktop;
    state.isDesktop = nextDesktop;
    document.body.classList.toggle('desktop-mode', nextDesktop);
    return changed;
  }

  // Cached DOM Elements
  const el = {
    loadingScreen: document.getElementById('loading-screen'),
    menuScreen: document.getElementById('menu-screen'),
    gameScreen: document.getElementById('game-screen'),

    menuStatsStrip: document.getElementById('menu-stats-strip'),
    menuStreak: document.getElementById('menu-streak'),
    menuEndlessLvl: document.getElementById('menu-endless-lvl'),
    menuWords: document.getElementById('menu-words'),

    menuResumeCard: document.getElementById('menu-resume-card'),
    menuResumeTitle: document.getElementById('menu-resume-title'),
    menuResumeSub: document.getElementById('menu-resume-sub'),
    btnMenuResume: document.getElementById('btn-menu-resume'),

    difficultyList: document.getElementById('difficulty-list'),
    btnPlayDaily: document.getElementById('btn-play-daily'),
    btnPlayEndless: document.getElementById('btn-play-endless'),
    btnMenuStats: document.getElementById('btn-menu-stats'),
    btnMenuRules: document.getElementById('btn-menu-rules'),
    btnMenuStatsDesktop: document.getElementById('btn-menu-stats-desktop'),
    btnMenuRulesDesktop: document.getElementById('btn-menu-rules-desktop'),

    btnPause: document.getElementById('btn-pause'),
    hdrStreakBadge: document.getElementById('hdr-streak-badge'),
    hdrSubtitle: document.getElementById('hdr-subtitle'),
    tabDaily: document.getElementById('tab-daily'),
    tabEndless: document.getElementById('tab-endless'),
    hdrScore: document.getElementById('hdr-score'),
    hdrHintsStrikes: document.getElementById('hdr-hints-strikes'),
    btnHdrSummary: document.getElementById('btn-hdr-summary'),
    btnHdrStats: document.getElementById('btn-hdr-stats'),
    btnHdrHelp: document.getElementById('btn-hdr-help'),

    desktopBoardProgress: document.getElementById('desktop-board-progress'),
    crosswordBoard: document.getElementById('crossword-board'),
    slotPillsBar: document.getElementById('slot-pills-bar'),

    btnPrevSlot: document.getElementById('btn-prev-slot'),
    btnNextSlot: document.getElementById('btn-next-slot'),
    activeWordTitle: document.getElementById('active-word-title'),
    activeWordBanner: document.getElementById('active-word-banner'),

    assistBar: document.getElementById('assist-bar'),
    btnHintWords: document.getElementById('btn-hint-words'),
    lblHintWords: document.getElementById('lbl-hint-words'),
    btnHintLetter: document.getElementById('btn-hint-letter'),
    lblHintLetter: document.getElementById('lbl-hint-letter'),
    btnGiveUp: document.getElementById('btn-give-up'),

    guessMatrix: document.getElementById('guess-matrix'),
    desktopLetterTracker: document.getElementById('desktop-letter-tracker'),
    desktopActionRow: document.getElementById('desktop-action-row'),
    btnDesktopBackspace: document.getElementById('btn-desktop-backspace'),
    btnDesktopSubmit: document.getElementById('btn-desktop-submit'),

    kbRow1: document.getElementById('keyboard-row-1'),
    kbRow2: document.getElementById('keyboard-row-2'),
    kbRow3: document.getElementById('keyboard-row-3'),

    modalBackdrop: document.getElementById('modal-backdrop'),
    modalContent: document.getElementById('modal-content'),
    toast: document.getElementById('toast')
  };

  let toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.add('hidden');
    }, 2400);
  }

  async function apiRequest(endpoint, method = 'GET', payload = null) {
    const headers = { Accept: 'application/json' };
    const storedPid = localStorage.getItem(PLAYER_ID_STORAGE_KEY);
    if (storedPid) {
      headers['X-Player-Id'] = storedPid;
    }
    if (payload !== null) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(endpoint, {
      method,
      headers,
      credentials: 'same-origin',
      body: payload !== null ? JSON.stringify(payload) : undefined
    });

    const data = await res.json();
    if (data && data.playerId) {
      localStorage.setItem(PLAYER_ID_STORAGE_KEY, data.playerId);
    }
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function getActiveSlot(board = state.board) {
    if (!board || !board.slots) return null;
    return board.slots.find((s) => s.id === board.activeSlotId) || board.slots[0] || null;
  }

  function doesBoardLockGreenHints(board = state.board) {
    if (!board) return false;
    if (typeof board.locksGreenHints === 'boolean') return board.locksGreenHints;
    return board.difficulty === 'HARD';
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

  function isHardLockedAt(slot, idx, board = state.board) {
    if (!doesBoardLockGreenHints(board) || !slot) return false;
    const known = getKnownGreenIndices(slot);
    return known[idx] !== undefined;
  }

  function findFirstEditableIndex(slot, startFrom = 0, board = state.board) {
    if (!slot) return 0;
    for (let i = startFrom; i < slot.length; i++) {
      if (!isHardLockedAt(slot, i, board)) return i;
    }
    for (let i = 0; i < Math.min(startFrom, slot.length); i++) {
      if (!isHardLockedAt(slot, i, board)) return i;
    }
    return 0;
  }

  function findFirstEmptyEditableIndex(slot, inputMap, board = state.board) {
    for (let i = 0; i < slot.length; i++) {
      if (!isHardLockedAt(slot, i, board) && inputMap[i] === undefined) return i;
    }
    return null;
  }

  function findNextEditableIndexAfter(slot, inputMap, justTypedIndex, board = state.board) {
    for (let i = justTypedIndex + 1; i < slot.length; i++) {
      if (!isHardLockedAt(slot, i, board) && inputMap[i] === undefined) return i;
    }
    for (let i = 0; i <= justTypedIndex; i++) {
      if (!isHardLockedAt(slot, i, board) && inputMap[i] === undefined) return i;
    }
    for (let i = slot.length - 1; i >= 0; i--) {
      if (!isHardLockedAt(slot, i, board)) return i;
    }
    return justTypedIndex;
  }

  function syncInputForActiveSlot(board, preserveExistingTyped = false, clearedIndices = null) {
    const slot = getActiveSlot(board);
    if (!slot) {
      state.currentInputMap = {};
      state.cursorIndex = 0;
      return;
    }
    const hardLocks = doesBoardLockGreenHints(board);
    const merged = {};
    if (preserveExistingTyped) {
      for (const [k, v] of Object.entries(state.currentInputMap)) {
        const idx = Number(k);
        if (idx >= 0 && idx < slot.length && (!clearedIndices || !clearedIndices.has(idx))) {
          merged[idx] = v;
        }
      }
    }
    if (hardLocks) {
      for (const [k, v] of Object.entries(getKnownGreenIndices(slot))) {
        merged[Number(k)] = v;
      }
    }
    state.currentInputMap = merged;
    if (
      preserveExistingTyped &&
      state.cursorIndex >= 0 &&
      state.cursorIndex < slot.length &&
      !isHardLockedAt(slot, state.cursorIndex, board)
    ) {
      // keep cursor
    } else {
      state.cursorIndex = findFirstEditableIndex(slot, 0, board);
    }
  }

  function getDifficultyDisplay(diffName) {
    const found = state.difficulties.find((d) => d.name === diffName);
    return found ? found.displayName : diffName;
  }

  /**
   * Scales crossword cells & Wordle guess tiles cleanly for both phone portrait and widescreen desktop.
   */
  function computeResponsiveSizes() {
    applyViewportMode();
    if (state.showOpeningMenu || !state.board) return;

    const isDesk = state.isDesktop;
    const cwWrap = el.crosswordBoard.parentElement;
    if (cwWrap) {
      const rect = cwWrap.getBoundingClientRect();
      const gridSize = state.board.gridSize || 6;
      const gap = isDesk ? 6 : 4;
      const pad = isDesk ? 16 : 8;
      const availSide = Math.min(rect.width - pad, rect.height - 6);
      const minCell = isDesk ? 38 : 22;
      const maxCell = isDesk ? 66 : 52;
      const cellPx = Math.max(
        minCell,
        Math.min(maxCell, Math.floor((availSide - gap * (gridSize - 1) - pad) / gridSize))
      );
      el.crosswordBoard.style.setProperty('--cw-cell-size', `${cellPx}px`);
    }

    const gmWrap = el.guessMatrix.parentElement;
    const slot = getActiveSlot();
    if (gmWrap && slot) {
      const rect = gmWrap.getBoundingClientRect();
      const rowGap = isDesk ? 6 : 4;
      const colGap = isDesk ? 8 : 6;
      const maxH = Math.floor((rect.height - rowGap * (MAX_GUESSES - 1)) / MAX_GUESSES);
      const maxW = Math.floor((rect.width - colGap * (slot.length - 1)) / slot.length);
      const minTile = isDesk ? 34 : 20;
      const maxTile = isDesk ? 54 : 44;
      const tilePx = Math.max(minTile, Math.min(maxTile, Math.min(maxH, maxW)));
      el.guessMatrix.style.setProperty('--guess-tile-size', `${tilePx}px`);
    }
  }

  // --- Rendering ---
  function render() {
    applyViewportMode();
    el.loadingScreen.classList.toggle('hidden', !state.isLoading);
    el.menuScreen.classList.toggle('hidden', state.isLoading || !state.showOpeningMenu);
    el.gameScreen.classList.toggle('hidden', state.isLoading || state.showOpeningMenu || !state.board);

    if (!state.isLoading) {
      if (state.showOpeningMenu) {
        renderMenu();
      } else if (state.board) {
        renderGame();
        computeResponsiveSizes();
        requestAnimationFrame(computeResponsiveSizes);
      }
    }
    renderModal();
  }

  function renderMenu() {
    const { stats, board, selectedDifficulty } = state;

    const showStrip = stats.totalWordsSolved > 0 || stats.currentDailyStreak > 0;
    el.menuStatsStrip.classList.toggle('hidden', !showStrip);
    if (showStrip) {
      el.menuStreak.textContent = `🔥 Streak: ${stats.currentDailyStreak}`;
      el.menuEndlessLvl.textContent = `Endless Lvl: ${stats.endlessCurrentLevel}`;
      el.menuWords.textContent = `Words: ${stats.totalWordsSolved}`;
    }

    const hasResumable = board && !board.isBoardComplete;
    el.menuResumeCard.classList.toggle('hidden', !hasResumable);
    if (hasResumable) {
      const solvedCount = board.slots.filter((s) => s.isCompleted).length;
      const modeLabel =
        board.gameMode === 'DAILY' ? 'Daily Puzzle' : `Endless Level ${board.endlessLevel}`;
      el.menuResumeTitle.textContent = `${modeLabel} • ${getDifficultyDisplay(board.difficulty)}`;
      el.menuResumeSub.textContent = `${solvedCount} / ${board.slots.length} Words Completed • ${board.score} PTS`;
    }

    el.difficultyList.innerHTML = '';
    for (const diff of state.difficulties) {
      const isSelected = diff.name === selectedDifficulty;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `diff-card ${isSelected ? `selected-${diff.name}` : ''}`;
      const gridLabel = diff.prefer5x5 ? '5×5 GRID' : '6×6 GRID';
      btn.innerHTML = `
        <div>
          <div class="diff-title-row">
            <span class="diff-name">${diff.displayName.toUpperCase()}</span>
            <span class="grid-badge">${gridLabel}</span>
          </div>
          <div class="diff-desc">${diff.description}</div>
        </div>
        <div class="diff-radio">${isSelected ? '✓' : ''}</div>
      `;
      btn.addEventListener('click', () => selectDifficulty(diff.name));
      el.difficultyList.appendChild(btn);
    }

    const upperDiff = getDifficultyDisplay(selectedDifficulty).toUpperCase();
    el.btnPlayDaily.textContent = `📅 PLAY DAILY PUZZLE (${upperDiff})`;
    el.btnPlayEndless.textContent = `▶ PLAY ENDLESS MODE (${upperDiff})`;
  }

  function renderDesktopDeductionFooter(activeSlot, kbState, isSubmitReady) {
    if (!el.desktopLetterTracker) return;

    const clueLetters = [];
    const absentLetters = [];
    for (let c = 65; c <= 90; c++) {
      const ch = String.fromCharCode(c);
      const st = kbState[ch] || 'UNKNOWN';
      if (st === 'CORRECT' || st === 'LOCKED_HINT') {
        clueLetters.push({ ch, cls: 'st-CORRECT' });
      } else if (st === 'PRESENT') {
        clueLetters.push({ ch, cls: 'st-PRESENT' });
      } else if (st === 'ABSENT') {
        absentLetters.push(ch);
      }
    }

    el.desktopLetterTracker.innerHTML = '';
    if (clueLetters.length === 0 && absentLetters.length === 0) {
      const emptySpan = document.createElement('span');
      emptySpan.className = 'tracker-empty';
      emptySpan.textContent = activeSlot.isCompleted
        ? 'Word completed — pick another word on the grid or press Tab.'
        : 'Type with your keyboard to test letters for this word.';
      el.desktopLetterTracker.appendChild(emptySpan);
    } else {
      if (clueLetters.length > 0) {
        const grp = document.createElement('div');
        grp.className = 'tracker-group';
        const lbl = document.createElement('span');
        lbl.className = 'tracker-label';
        lbl.textContent = 'IN WORD:';
        grp.appendChild(lbl);
        for (const item of clueLetters) {
          const b = document.createElement('span');
          b.className = `tracker-badge ${item.cls}`;
          b.textContent = item.ch;
          grp.appendChild(b);
        }
        el.desktopLetterTracker.appendChild(grp);
      }

      if (absentLetters.length > 0) {
        const grp = document.createElement('div');
        grp.className = 'tracker-group';
        const lbl = document.createElement('span');
        lbl.className = 'tracker-label';
        lbl.textContent = 'NOT IN WORD:';
        grp.appendChild(lbl);
        for (const ch of absentLetters) {
          const b = document.createElement('span');
          b.className = 'tracker-badge st-ABSENT';
          b.textContent = ch;
          grp.appendChild(b);
        }
        el.desktopLetterTracker.appendChild(grp);
      }
    }

    if (el.desktopActionRow && el.btnDesktopSubmit) {
      el.desktopActionRow.classList.toggle('hidden', activeSlot.isCompleted);
      el.btnDesktopSubmit.classList.toggle('ready', isSubmitReady);
    }
  }

  function renderGame() {
    const board = state.board;
    const activeSlot = getActiveSlot(board);
    if (!board || !activeSlot) return;

    // 1. Header
    const showStreak = state.stats.currentDailyStreak > 0 && board.gameMode === 'DAILY';
    el.hdrStreakBadge.classList.toggle('hidden', !showStreak);
    if (showStreak) {
      el.hdrStreakBadge.textContent = `🔥${state.stats.currentDailyStreak}`;
    }

    const diffLabel = getDifficultyDisplay(board.difficulty);
    el.hdrSubtitle.textContent =
      board.gameMode === 'DAILY'
        ? `${diffLabel} • Daily ${board.dailyDateString || ''}`
        : `${diffLabel} • Endless Lvl ${board.endlessLevel}`;

    el.tabDaily.classList.toggle('active', board.gameMode === 'DAILY');
    el.tabEndless.classList.toggle('active', board.gameMode === 'ENDLESS');

    el.hdrScore.textContent = `${board.score} PTS`;
    if (board.strikes > 0) {
      el.hdrHintsStrikes.textContent = `💡${board.hintsRemaining} • ${board.strikes} Strike${board.strikes > 1 ? 's' : ''}`;
      el.hdrHintsStrikes.classList.add('has-strikes');
    } else {
      el.hdrHintsStrikes.textContent = `💡 ${board.hintsRemaining} Hint${board.hintsRemaining === 1 ? '' : 's'}`;
      el.hdrHintsStrikes.classList.remove('has-strikes');
    }
    el.btnHdrSummary.classList.toggle('hidden', !board.isBoardComplete);

    if (el.desktopBoardProgress) {
      const completedCount = board.slots.filter((s) => s.isCompleted).length;
      el.desktopBoardProgress.textContent = `${completedCount} / ${board.slots.length} Words Completed`;
    }

    // 2. Crossword Grid
    el.crosswordBoard.style.gridTemplateColumns = `repeat(${board.gridSize}, var(--cw-cell-size, 40px))`;
    el.crosswordBoard.innerHTML = '';

    const activeCoordIndexMap = new Map();
    activeSlot.coords.forEach((c, idx) => {
      activeCoordIndexMap.set(`${c.row},${c.col}`, idx);
    });
    const cursorCoord = activeSlot.coords[state.cursorIndex] || null;
    const discoveredGreens = getDiscoveredGreenIndices(activeSlot);
    const knownGreens = getKnownGreenIndices(activeSlot);

    for (const cell of board.cells) {
      const cellDiv = document.createElement('div');
      const key = `${cell.coord.row},${cell.coord.col}`;

      if (!cell.isPlayable) {
        cellDiv.className = 'cw-cell void';
        el.crosswordBoard.appendChild(cellDiv);
        continue;
      }

      const idxInActive = activeCoordIndexMap.has(key) ? activeCoordIndexMap.get(key) : -1;
      const isInActive = idxInActive >= 0;
      const isCursor =
        !activeSlot.isCompleted &&
        cursorCoord &&
        cursorCoord.row === cell.coord.row &&
        cursorCoord.col === cell.coord.col;

      const discoveredChar =
        isInActive && !activeSlot.isCompleted ? discoveredGreens[idxInActive] || null : null;
      const typedChar = isInActive ? state.currentInputMap[idxInActive] : undefined;
      const isDiscoveredGreenShown =
        !cell.lockedChar &&
        discoveredChar !== null &&
        (typedChar === undefined || typedChar === discoveredChar);

      const classes = ['cw-cell', 'playable'];
      if (isInActive) classes.push('in-active');
      if (cell.isRevealedByFailure) classes.push('revealed-fail');
      else if (cell.lockedChar) classes.push('locked');
      else if (isDiscoveredGreenShown) classes.push('discovered-green');
      if (isCursor) classes.push('cursor');
      if (cell.lockedChar && state.newlyUnlockedKeys.has(key)) classes.push('pulse-unlock');
      cellDiv.className = classes.join(' ');

      if (cell.clueNumber !== null && cell.clueNumber !== undefined) {
        const numSpan = document.createElement('span');
        numSpan.className = 'clue-num';
        numSpan.textContent = String(cell.clueNumber);
        cellDiv.appendChild(numSpan);
      }

      const typedPreview =
        isInActive && idxInActive >= 0
          ? activeSlot.lockedIndices[idxInActive] ||
            (isDiscoveredGreenShown ? discoveredChar : typedChar || null)
          : null;
      const displayChar = cell.lockedChar || typedPreview;
      if (displayChar) {
        const chSpan = document.createElement('span');
        if (!cell.lockedChar && typedPreview && !isDiscoveredGreenShown) {
          chSpan.className = 'preview-char';
        }
        chSpan.textContent = displayChar;
        cellDiv.appendChild(chSpan);
      }

      cellDiv.addEventListener('click', () => onGridCellTapped(cell.coord));
      el.crosswordBoard.appendChild(cellDiv);
    }

    // Slot Pills
    el.slotPillsBar.innerHTML = '';
    for (const slot of board.slots) {
      const pill = document.createElement('button');
      pill.type = 'button';
      const hintCount = Object.keys(slot.lockedIndices || {}).length;
      const classes = ['slot-pill'];
      if (slot.id === activeSlot.id) classes.push('selected');
      else if (slot.status === 'SOLVED') classes.push('solved');
      else if (slot.status === 'REVEALED_FAILED') classes.push('failed');
      else if (hintCount > 0) classes.push('has-hints');
      pill.className = classes.join(' ');

      let suffix = '';
      if (slot.status === 'SOLVED') suffix = ' ✓';
      else if (slot.status === 'REVEALED_FAILED') suffix = ' !';
      else if (hintCount > 0) suffix = ` •${hintCount}`;
      pill.textContent = `${slot.id}${suffix}`;
      pill.addEventListener('click', () => selectWordSlot(slot.id));
      el.slotPillsBar.appendChild(pill);
    }

    // 3. Word Guess Panel Header & Assist Bar
    const dirLabel = activeSlot.direction === 'ACROSS' ? 'ACROSS' : 'DOWN';
    el.activeWordTitle.classList.remove('solved', 'failed');
    if (activeSlot.autoSolvedByCascade) {
      el.activeWordTitle.textContent = `⚡ CASCADE AUTO-SOLVED (${activeSlot.targetWord || ''})`;
      el.activeWordTitle.classList.add('solved');
    } else if (activeSlot.status === 'SOLVED') {
      el.activeWordTitle.textContent = `✓ SOLVED: ${activeSlot.targetWord || ''}`;
      el.activeWordTitle.classList.add('solved');
    } else if (activeSlot.status === 'REVEALED_FAILED') {
      el.activeWordTitle.textContent = `REVEALED: ${activeSlot.targetWord || ''} (0 PTS)`;
      el.activeWordTitle.classList.add('failed');
    } else {
      const hintsCount = Object.keys(activeSlot.lockedIndices || {}).length;
      const hintLabel = doesBoardLockGreenHints(board) ? 'LOCKED HINT' : 'GREEN HINT';
      const hintSuffix =
        hintsCount > 0 ? ` • ${hintsCount} ${hintLabel}${hintsCount > 1 ? 'S' : ''}` : '';
      el.activeWordTitle.textContent = `${activeSlot.clueNumber} ${dirLabel} • ${activeSlot.length} LETTERS${hintSuffix}`;
    }

    if (state.bannerMessage) {
      el.activeWordBanner.textContent = state.bannerMessage;
      el.activeWordBanner.classList.remove('hidden');
    } else {
      el.activeWordBanner.classList.add('hidden');
    }

    el.assistBar.classList.toggle('hidden', activeSlot.isCompleted);
    if (!activeSlot.isCompleted) {
      const alreadyHasWordHint =
        activeSlot.hintCandidateWords && activeSlot.hintCandidateWords.length > 0;
      const canUseWordHint = board.hintsRemaining > 0 || alreadyHasWordHint;
      el.lblHintWords.textContent = alreadyHasWordHint
        ? 'View 3 Words'
        : `3-Word Hint (${board.hintsRemaining})`;
      el.btnHintWords.classList.toggle('chip-muted', !canUseWordHint);

      el.lblHintLetter.textContent = `Free Letter (${board.hintsRemaining})`;
      el.btnHintLetter.classList.toggle('chip-muted', board.hintsRemaining <= 0);
    }

    // Wordle 5xL Matrix
    el.guessMatrix.innerHTML = '';
    const activeRowIdx = activeSlot.guesses.length;
    const hardLockMode = doesBoardLockGreenHints(board);

    for (let r = 0; r < MAX_GUESSES; r++) {
      const rowDiv = document.createElement('div');
      rowDiv.className = 'guess-row';
      const isCurrentRow = r === activeRowIdx && !activeSlot.isCompleted;
      const submittedRow = activeSlot.guesses[r] || null;
      const shouldAnimateFlip = r === state.lastRevealedRowIndex && submittedRow !== null;

      for (let c = 0; c < activeSlot.length; c++) {
        const tileDiv = document.createElement('div');
        if (submittedRow) {
          const tile = submittedRow.tiles[c];
          const unlockedModeCls =
            tile.state === 'LOCKED_HINT' && !hardLockMode ? ' unlocked-mode' : '';
          tileDiv.className = `guess-tile state-${tile.state}${unlockedModeCls}${shouldAnimateFlip ? ' flip-reveal' : ''}`;
          if (shouldAnimateFlip) {
            tileDiv.style.setProperty('--flip-delay', `${c * 75}ms`);
          }
          tileDiv.textContent = tile.char;
          if (tile.state === 'LOCKED_HINT' && hardLockMode) {
            const lockSpan = document.createElement('span');
            lockSpan.className = 'tile-lock-badge';
            lockSpan.textContent = '🔒';
            tileDiv.appendChild(lockSpan);
          }
        } else if (isCurrentRow) {
          const lockedHintChar = activeSlot.lockedIndices[c];
          const discoveredGreenChar = discoveredGreens[c];
          const knownGreenChar = lockedHintChar ?? discoveredGreenChar;
          const typedChar = state.currentInputMap[c];
          const isHardLocked = hardLockMode && knownGreenChar !== undefined;
          const displayChar = isHardLocked ? knownGreenChar : (typedChar ?? knownGreenChar);
          const isUntypedIntersectionHint =
            !isHardLocked && typedChar === undefined && lockedHintChar !== undefined;
          const isUntypedDiscoveredGhost =
            !isHardLocked &&
            typedChar === undefined &&
            lockedHintChar === undefined &&
            discoveredGreenChar !== undefined;
          const isConfirmedGreenTyped =
            !isHardLocked &&
            typedChar !== undefined &&
            knownGreenChar !== undefined &&
            typedChar === knownGreenChar;
          const isOverriddenGreenHint =
            !isHardLocked &&
            typedChar !== undefined &&
            knownGreenChar !== undefined &&
            typedChar !== knownGreenChar;
          const isCursor = c === state.cursorIndex && !isHardLocked;

          const classes = ['guess-tile'];
          if (isHardLocked) {
            classes.push('input-locked');
          } else {
            if (isConfirmedGreenTyped) classes.push('input-green-confirmed');
            else if (isUntypedIntersectionHint) classes.push('input-green-hint');
            else if (isUntypedDiscoveredGhost) classes.push('input-green-ghost');
            else if (displayChar) classes.push('input-filled');
            else classes.push('input-empty');

            if (isCursor) classes.push('input-cursor');
          }
          tileDiv.className = classes.join(' ');

          if (displayChar) tileDiv.textContent = displayChar;
          if (isHardLocked) {
            const lockSpan = document.createElement('span');
            lockSpan.className = 'tile-lock-badge';
            lockSpan.textContent = '🔒';
            tileDiv.appendChild(lockSpan);
          } else {
            if (isOverriddenGreenHint && knownGreenChar) {
              const hintSpan = document.createElement('span');
              hintSpan.className = 'tile-hint-badge';
              hintSpan.textContent = knownGreenChar;
              tileDiv.appendChild(hintSpan);
            }
            tileDiv.addEventListener('click', () => onGuessTileTapped(c));
          }
        } else {
          const ghostChar = !activeSlot.isCompleted ? knownGreens[c] : null;
          tileDiv.className = `guess-tile ${ghostChar ? 'future-ghost' : 'future-empty'}`;
          if (ghostChar) tileDiv.textContent = ghostChar;
        }
        rowDiv.appendChild(tileDiv);
      }
      el.guessMatrix.appendChild(rowDiv);
    }

    // 4. Keyboard (Mobile) & Deduction Tracker (Desktop)
    const kbState = board.keyboardState || {};
    const combinedKeys = new Set([
      ...Object.keys(state.currentInputMap),
      ...Object.keys(knownGreens)
    ]);
    const isSubmitReady = !activeSlot.isCompleted && combinedKeys.size === activeSlot.length;

    renderDesktopDeductionFooter(activeSlot, kbState, isSubmitReady);

    if (!state.isDesktop) {
      renderKeyRow(el.kbRow1, KB_ROW_1, kbState);
      renderKeyRow(el.kbRow2, KB_ROW_2, kbState);

      el.kbRow3.innerHTML = '';
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'kb-key key-backspace';
      backBtn.textContent = '⌫';
      backBtn.setAttribute('aria-label', 'Backspace');
      backBtn.addEventListener('click', onBackspacePressed);
      el.kbRow3.appendChild(backBtn);

      for (const ch of KB_ROW_3) {
        el.kbRow3.appendChild(createLetterKey(ch, kbState[ch] || 'UNKNOWN'));
      }

      const enterBtn = document.createElement('button');
      enterBtn.type = 'button';
      enterBtn.className = `kb-key key-guess${isSubmitReady ? ' ready' : ''}`;
      enterBtn.textContent = 'GUESS';
      enterBtn.addEventListener('click', onSubmitGuess);
      el.kbRow3.appendChild(enterBtn);
    }
  }

  function renderKeyRow(container, letters, kbState) {
    container.innerHTML = '';
    for (const ch of letters) {
      container.appendChild(createLetterKey(ch, kbState[ch] || 'UNKNOWN'));
    }
  }

  function createLetterKey(ch, letterState) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `kb-key key-${letterState}`;
    btn.textContent = ch;
    btn.addEventListener('click', () => onLetterTyped(ch));
    return btn;
  }

  function triggerInvalidShake() {
    const activeSlot = getActiveSlot();
    if (!activeSlot) return;
    const rows = el.guessMatrix.querySelectorAll('.guess-row');
    const targetRow = rows[activeSlot.guesses.length];
    if (targetRow) {
      targetRow.classList.remove('shake');
      void targetRow.offsetWidth;
      targetRow.classList.add('shake');
    }
  }

  // --- Modals ---
  function renderModal() {
    if (!state.activeModal) {
      el.modalBackdrop.classList.add('hidden');
      el.modalContent.innerHTML = '';
      return;
    }

    el.modalBackdrop.classList.remove('hidden');
    const board = state.board;
    const slot = getActiveSlot(board);
    const stats = state.stats;

    if (state.activeModal === 'STATS') {
      el.modalContent.innerHTML = `
        <h2 class="modal-title">PLAYER STATISTICS</h2>
        <div class="metrics-grid">
          <div class="metric-box"><div class="metric-val strip-green">🔥 ${stats.currentDailyStreak}</div><div class="metric-lbl">DAILY STREAK</div></div>
          <div class="metric-box"><div class="metric-val strip-green">${stats.bestDailyStreak}</div><div class="metric-lbl">BEST STREAK</div></div>
          <div class="metric-box"><div class="metric-val">${stats.dailyCompleted}</div><div class="metric-lbl">DAILY WINS</div></div>
          <div class="metric-box"><div class="metric-val strip-blue">${stats.endlessCurrentLevel}</div><div class="metric-lbl">ENDLESS LVL</div></div>
          <div class="metric-box"><div class="metric-val">${stats.totalWordsSolved}</div><div class="metric-lbl">WORDS SOLVED</div></div>
          <div class="metric-box"><div class="metric-val" style="color:var(--wordle-yellow)">⚡ ${stats.totalCascadeAutoSolves}</div><div class="metric-lbl">CASCADES</div></div>
          <div class="metric-box"><div class="metric-val strip-green">${stats.perfectBoards}</div><div class="metric-lbl">PERFECT BOARDS</div></div>
          <div class="metric-box"><div class="metric-val" style="color:var(--wordle-yellow)">${stats.highScore} PTS</div><div class="metric-lbl">HIGH SCORE</div></div>
        </div>
        <button id="mdl-close" type="button" class="btn btn-blue modal-btn">CLOSE</button>
      `;
      document.getElementById('mdl-close').onclick = () => closeModal();
      return;
    }

    if (state.activeModal === 'RULES') {
      el.modalContent.innerHTML = `
        <h2 class="modal-title" style="text-align:left">HOW TO PLAY CROSSWORDIE</h2>
        <div class="rule-list">
          <div class="rule-item">
            <span class="rule-num">1</span>
            <div>
              <div class="rule-title">Clueless Crossword + Wordle</div>
              <div class="rule-desc">Click or tap any Across or Down word in the crossword grid to focus it. Clicking an intersection toggles Across / Down.</div>
            </div>
          </div>
          <div class="rule-item">
            <span class="rule-num">2</span>
            <div>
              <div class="rule-title">5 Guesses Per Word</div>
              <div class="rule-desc">Deduce the active word in up to 5 guesses. Green = exact spot, Yellow = in word but wrong spot, Gray = not in this word.</div>
            </div>
          </div>
          <div class="rule-item">
            <span class="rule-num">3</span>
            <div>
              <div class="rule-title">The Cascade Hook 🔒</div>
              <div class="rule-desc">When you solve a word, it locks into the crossword and passes Green intersection hints to crossing words! Easy &amp; Medium keep Green letters unlocked so you can play multi-word openers; Hard Mode locks confirmed Green positions.</div>
            </div>
          </div>
          <div class="rule-item">
            <span class="rule-num">4</span>
            <div>
              <div class="rule-title">Hints, Free Letters &amp; Give Up 💡</div>
              <div class="rule-desc">Use '3-Word Hint' to see 3 candidate words that fit, 'Free Letter' to unlock a tile, or 'Give Up' to reveal a tough word (0 pts) and unlock its intersections. Solve in fewer tries for massive points—and earn bonus Hints in Endless Mode!</div>
            </div>
          </div>
        </div>
        <button id="mdl-close" type="button" class="btn btn-green modal-btn">GOT IT, LET'S PLAY!</button>
      `;
      document.getElementById('mdl-close').onclick = () => closeModal();
      return;
    }

    if (state.activeModal === 'PAUSE' && board) {
      const solvedWords = board.slots.filter((s) => s.isCompleted).length;
      const diffName = getDifficultyDisplay(board.difficulty);
      const modeTitle =
        board.gameMode === 'DAILY'
          ? `Daily Puzzle (${diffName})`
          : `Endless Level ${board.endlessLevel} (${diffName})`;

      el.modalContent.innerHTML = `
        <h2 class="modal-title">GAME PAUSED</h2>
        <p class="modal-sub">${modeTitle}</p>
        <div class="metrics-grid">
          <div class="metric-box"><div class="metric-val strip-green">${solvedWords}/${board.slots.length}</div><div class="metric-lbl">PROGRESS</div></div>
          <div class="metric-box"><div class="metric-val strip-blue">${board.score} PTS</div><div class="metric-lbl">SCORE</div></div>
          <div class="metric-box"><div class="metric-val" style="color:var(--wordle-amber)">${board.strikes}</div><div class="metric-lbl">STRIKES</div></div>
        </div>
        <div class="modal-actions">
          <button id="mdl-resume" type="button" class="btn btn-green modal-btn">▶ RESUME GAME</button>
          <button id="mdl-restart" type="button" class="btn btn-outline modal-btn">↻ NEW PUZZLE (${diffName.toUpperCase()})</button>
          <button id="mdl-menu" type="button" class="btn btn-outline modal-btn" style="color:var(--slot-active-border)">⌂ MAIN MENU &amp; DIFFICULTY</button>
        </div>
      `;
      document.getElementById('mdl-resume').onclick = () => closeModal();
      document.getElementById('mdl-restart').onclick = () => {
        closeModal();
        startGame(board.gameMode, true);
      };
      document.getElementById('mdl-menu').onclick = () => returnToMenu();
      return;
    }

    if (state.activeModal === 'THREE_WORDS' && board && slot) {
      const dirName = slot.direction === 'ACROSS' ? 'ACROSS' : 'DOWN';
      const footerNote =
        board.gameMode === 'ENDLESS'
          ? `💡 ${board.hintsRemaining} Hints left • Earn +1 Hint on 1st-try solves & Cascades!`
          : `💡 ${board.hintsRemaining} Hints remaining for this puzzle`;

      const submitInstruction = state.isDesktop
        ? 'Click a word to load it into your guess row:'
        : 'Tap a word to fill your guess row:';

      el.modalContent.innerHTML = `
        <h2 class="modal-title" style="color:var(--wordle-yellow)">💡 3 POSSIBLE WORDS</h2>
        <p class="modal-sub">One of these 3 words is the exact answer for ${slot.clueNumber} ${dirName}! ${submitInstruction}</p>
        <div id="mdl-candidates" class="candidate-list"></div>
        <p class="modal-sub" style="font-size:11px;color:var(--text-muted)">${footerNote}</p>
        <button id="mdl-close" type="button" class="text-link-btn">Close</button>
      `;
      const list = document.getElementById('mdl-candidates');
      for (const word of slot.hintCandidateWords || []) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'candidate-item';
        btn.innerHTML = `
          <span class="candidate-word">${word.split('').join(' ')}</span>
          <span class="candidate-try">TRY →</span>
        `;
        btn.onclick = () => onSelectHintCandidateWord(word);
        list.appendChild(btn);
      }
      document.getElementById('mdl-close').onclick = () => closeModal();
      return;
    }

    if (state.activeModal === 'GIVE_UP' && slot) {
      const dirName = slot.direction === 'ACROSS' ? 'ACROSS' : 'DOWN';
      el.modalContent.innerHTML = `
        <h2 class="modal-title" style="color:var(--wordle-amber)">🏳 GIVE UP ON ${slot.clueNumber} ${dirName}?</h2>
        <p class="modal-sub" style="margin:10px 0 18px">This will reveal ${slot.clueNumber} ${dirName} for 0 points (+1 Strike) and automatically unlock all of its intersecting letters so you can keep solving the crossword.</p>
        <div class="modal-row">
          <button id="mdl-cancel" type="button" class="btn btn-outline modal-btn">KEEP TRYING</button>
          <button id="mdl-confirm-giveup" type="button" class="btn btn-amber modal-btn">REVEAL WORD</button>
        </div>
      `;
      document.getElementById('mdl-cancel').onclick = () => closeModal();
      document.getElementById('mdl-confirm-giveup').onclick = () => confirmGiveUpWord();
      return;
    }

    if (state.activeModal === 'SUMMARY' && board) {
      const solvedWords = board.slots.filter((s) => s.status === 'SOLVED').length;
      const cascadeSolves = board.slots.filter((s) => s.autoSolvedByCascade).length;
      const totalGuesses = board.slots.reduce((acc, s) => acc + s.guesses.length, 0);
      const modeSub =
        board.gameMode === 'DAILY'
          ? `Daily Puzzle • ${board.dailyDateString || ''}`
          : `Endless Mode • Level ${board.endlessLevel} Cleared`;
      const heading = board.strikes === 0 ? 'FLAWLESS CROSSWORD!' : 'CROSSWORD COMPLETE!';
      const headingColor = board.strikes === 0 ? 'var(--wordle-green-glow)' : 'var(--text-primary)';
      const nextBtnLabel = board.gameMode === 'ENDLESS' ? '▶ NEXT LEVEL' : '↻ NEW PUZZLE';

      el.modalContent.innerHTML = `
        <h2 class="modal-title" style="color:${headingColor}">${heading}</h2>
        <p class="modal-sub">${modeSub}</p>
        <div class="metrics-grid">
          <div class="metric-box"><div class="metric-val strip-blue">${board.score}</div><div class="metric-lbl">SCORE</div></div>
          <div class="metric-box"><div class="metric-val strip-green">${solvedWords}/${board.slots.length}</div><div class="metric-lbl">WORDS</div></div>
          <div class="metric-box"><div class="metric-val">${totalGuesses}</div><div class="metric-lbl">GUESSES</div></div>
          <div class="metric-box"><div class="metric-val" style="color:var(--wordle-yellow)">${cascadeSolves}</div><div class="metric-lbl">CASCADES</div></div>
        </div>
        <div id="mdl-share-box" class="share-preview"></div>
        <div class="modal-actions">
          <div class="modal-row">
            <button id="mdl-share" type="button" class="btn btn-outline modal-btn">📤 SHARE</button>
            <button id="mdl-next" type="button" class="btn btn-green modal-btn">${nextBtnLabel}</button>
          </div>
          <button id="mdl-menu" type="button" class="btn btn-outline modal-btn" style="color:var(--slot-active-border)">⌂ RETURN TO MAIN MENU</button>
          <button id="mdl-inspect" type="button" class="text-link-btn">Inspect Board</button>
        </div>
      `;
      document.getElementById('mdl-share-box').textContent = state.shareSummaryText || '';
      document.getElementById('mdl-share').onclick = () => shareResults();
      document.getElementById('mdl-next').onclick = () => {
        closeModal();
        if (board.gameMode === 'ENDLESS') startNextEndless();
        else startGame('DAILY', true);
      };
      document.getElementById('mdl-menu').onclick = () => returnToMenu();
      document.getElementById('mdl-inspect').onclick = () => closeModal();
    }
  }

  function openModal(modalType) {
    state.activeModal = modalType;
    renderModal();
  }

  function closeModal() {
    state.activeModal = null;
    renderModal();
  }

  // --- Gameplay Actions ---
  async function loadInitialState() {
    state.isLoading = true;
    render();
    try {
      const data = await apiRequest('api/state');
      state.stats = data.stats || state.stats;
      if (data.difficulties && data.difficulties.length) {
        state.difficulties = data.difficulties;
      }
      state.selectedDifficulty = state.stats.preferredDifficulty || 'MEDIUM';
      state.board = data.board || null;
      state.shareSummaryText = data.shareSummaryText || '';
      syncInputForActiveSlot(state.board, false);
    } catch (err) {
      showToast(err.message || 'Unable to connect to server');
    } finally {
      state.isLoading = false;
      render();
    }
  }

  async function selectDifficulty(diffName) {
    state.selectedDifficulty = diffName;
    renderMenu();
    try {
      const data = await apiRequest('api/difficulty', 'POST', { difficulty: diffName });
      if (data.stats) state.stats = data.stats;
    } catch {
      // non-fatal
    }
  }

  async function startGame(mode, forceNewGame = false) {
    state.isLoading = true;
    state.showOpeningMenu = false;
    state.activeModal = null;
    render();
    try {
      const data = await apiRequest('api/game/start', 'POST', {
        mode,
        difficulty: state.selectedDifficulty,
        forceNewGame
      });
      state.board = data.board;
      state.stats = data.stats || state.stats;
      state.selectedDifficulty = state.board.difficulty;
      state.bannerMessage = data.bannerMessage || null;
      state.newlyUnlockedKeys = new Set();
      state.lastRevealedRowIndex = -1;
      state.shareSummaryText = data.shareSummaryText || '';
      syncInputForActiveSlot(state.board, false);
      if (data.showEndDialog) {
        state.activeModal = 'SUMMARY';
      }
    } catch (err) {
      showToast(err.message || 'Failed to start game');
      state.showOpeningMenu = true;
    } finally {
      state.isLoading = false;
      render();
    }
  }

  function resumeCurrentGame() {
    if (state.board) {
      state.showOpeningMenu = false;
      state.activeModal = null;
      syncInputForActiveSlot(state.board, true);
      render();
    } else {
      startGame('DAILY', false);
    }
  }

  async function returnToMenu() {
    state.activeModal = null;
    state.showOpeningMenu = true;
    render();
    try {
      const data = await apiRequest('api/state');
      if (data.stats) state.stats = data.stats;
      if (data.board) state.board = data.board;
      render();
    } catch {
      // ignore
    }
  }

  async function startNextEndless() {
    state.isLoading = true;
    render();
    try {
      const data = await apiRequest('api/game/next-endless', 'POST', {
        difficulty: state.selectedDifficulty
      });
      state.board = data.board;
      state.stats = data.stats || state.stats;
      state.bannerMessage = data.bannerMessage || null;
      state.newlyUnlockedKeys = new Set();
      state.lastRevealedRowIndex = -1;
      state.shareSummaryText = '';
      syncInputForActiveSlot(state.board, false);
    } catch (err) {
      showToast(err.message || 'Failed to load next level');
    } finally {
      state.isLoading = false;
      render();
    }
  }

  function onGridCellTapped(coord) {
    const board = state.board;
    if (!board) return;
    const cell = board.cells.find(
      (c) => c.coord.row === coord.row && c.coord.col === coord.col
    );
    if (!cell || !cell.isPlayable) return;

    const currentSlot = getActiveSlot(board);
    const acrossId = cell.acrossSlotId;
    const downId = cell.downSlotId;

    let targetSlotId = null;
    if (acrossId && downId) {
      if (currentSlot && currentSlot.id === acrossId) targetSlotId = downId;
      else if (currentSlot && currentSlot.id === downId) targetSlotId = acrossId;
      else {
        const acrossSlot = board.slots.find((s) => s.id === acrossId);
        const downSlot = board.slots.find((s) => s.id === downId);
        if (acrossSlot && !acrossSlot.isCompleted && (!downSlot || downSlot.isCompleted)) {
          targetSlotId = acrossId;
        } else if (downSlot && !downSlot.isCompleted && (!acrossSlot || acrossSlot.isCompleted)) {
          targetSlotId = downId;
        } else if (currentSlot && currentSlot.direction === 'DOWN') {
          targetSlotId = downId;
        } else {
          targetSlotId = acrossId;
        }
      }
    } else {
      targetSlotId = acrossId || downId;
    }

    if (targetSlotId) {
      selectWordSlot(targetSlotId);
    }
  }

  async function selectWordSlot(slotId) {
    const board = state.board;
    if (!board || !board.slots.some((s) => s.id === slotId)) return;

    board.activeSlotId = slotId;
    const slot = getActiveSlot(board);
    board.keyboardState = computeClientKeyboardState(slot);
    state.bannerMessage = null;
    state.newlyUnlockedKeys = new Set();
    state.lastRevealedRowIndex = -1;
    syncInputForActiveSlot(board, false);
    render();

    try {
      const data = await apiRequest('api/game/select-slot', 'POST', { slotId });
      if (data.board && data.board.activeSlotId === state.board?.activeSlotId) {
        state.board = data.board;
      }
    } catch {
      // non-fatal
    }
  }

  function computeClientKeyboardState(slot) {
    const priority = { UNKNOWN: 0, ABSENT: 1, PRESENT: 2, LOCKED_HINT: 3, CORRECT: 4 };
    const map = {};
    for (let c = 65; c <= 90; c++) map[String.fromCharCode(c)] = 'UNKNOWN';
    if (!slot) return map;

    const upgrade = (ch, cand) => {
      const k = String(ch).toUpperCase();
      if ((priority[cand] || 0) > (priority[map[k]] || 0)) map[k] = cand;
    };

    for (const ch of Object.values(slot.lockedIndices || {})) {
      if (ch) upgrade(ch, 'CORRECT');
    }
    for (const row of slot.guesses || []) {
      for (const tile of row.tiles || []) {
        upgrade(tile.char, tile.state === 'LOCKED_HINT' ? 'CORRECT' : tile.state);
      }
    }
    return map;
  }

  function cycleWordSlot(forward = true) {
    const board = state.board;
    if (!board || !board.slots.length) return;
    const slots = board.slots;
    const currentIdx = Math.max(
      0,
      slots.findIndex((s) => s.id === board.activeSlotId)
    );
    const hasUnsolved = slots.some((s) => !s.isCompleted);

    for (let step = 1; step <= slots.length; step++) {
      const offset = forward ? step : slots.length - step;
      const candidate = slots[(currentIdx + offset) % slots.length];
      if (!hasUnsolved || !candidate.isCompleted) {
        selectWordSlot(candidate.id);
        return;
      }
    }
  }

  function onGuessTileTapped(colIdx) {
    const board = state.board;
    const slot = getActiveSlot(board);
    if (!slot || slot.isCompleted) return;
    if (colIdx >= 0 && colIdx < slot.length && !isHardLockedAt(slot, colIdx, board)) {
      state.cursorIndex = colIdx;
      state.bannerMessage = null;
      renderGame();
    }
  }

  function onLetterTyped(char) {
    const board = state.board;
    const slot = getActiveSlot(board);
    if (!board || !slot || slot.isCompleted || board.isBoardComplete) return;

    const upper = String(char).toUpperCase();
    const hardLocks = doesBoardLockGreenHints(board);
    const targetIndex =
      !isHardLockedAt(slot, state.cursorIndex, board) &&
      state.cursorIndex >= 0 &&
      state.cursorIndex < slot.length
        ? state.cursorIndex
        : findFirstEmptyEditableIndex(slot, state.currentInputMap, board) ??
          findFirstEditableIndex(slot, 0, board);

    if (isHardLockedAt(slot, targetIndex, board) || targetIndex < 0 || targetIndex >= slot.length) return;

    const nextInput = {};
    for (const [k, v] of Object.entries(state.currentInputMap)) {
      const idx = Number(k);
      if (idx >= 0 && idx < slot.length) nextInput[idx] = v;
    }
    if (hardLocks) {
      for (const [k, v] of Object.entries(getKnownGreenIndices(slot))) {
        nextInput[Number(k)] = v;
      }
    }
    nextInput[targetIndex] = upper;

    state.currentInputMap = nextInput;
    state.cursorIndex = findNextEditableIndexAfter(slot, nextInput, targetIndex, board);
    state.bannerMessage = null;
    state.lastRevealedRowIndex = -1;
    renderGame();
  }

  function onBackspacePressed() {
    const board = state.board;
    const slot = getActiveSlot(board);
    if (!board || !slot || slot.isCompleted || board.isBoardComplete) return;

    const hardLocks = doesBoardLockGreenHints(board);
    const nextInput = { ...state.currentInputMap };
    if (hardLocks) {
      for (const [k, v] of Object.entries(getKnownGreenIndices(slot))) {
        nextInput[Number(k)] = v;
      }
    }

    if (!isHardLockedAt(slot, state.cursorIndex, board) && nextInput[state.cursorIndex] !== undefined) {
      delete nextInput[state.cursorIndex];
      state.currentInputMap = nextInput;
      state.bannerMessage = null;
      state.lastRevealedRowIndex = -1;
      renderGame();
      return;
    }

    let prevIdx = Math.min(state.cursorIndex - 1, slot.length - 1);
    while (prevIdx >= 0 && isHardLockedAt(slot, prevIdx, board)) {
      prevIdx--;
    }
    if (prevIdx >= 0) {
      delete nextInput[prevIdx];
      state.currentInputMap = nextInput;
      state.cursorIndex = prevIdx;
      state.bannerMessage = null;
      state.lastRevealedRowIndex = -1;
      renderGame();
    }
  }

  async function onSubmitGuess() {
    if (state.isSubmitting) return;
    const board = state.board;
    const slot = getActiveSlot(board);
    if (!board || !slot || slot.isCompleted || board.isBoardComplete) return;

    const hardLocks = doesBoardLockGreenHints(board);
    const knownGreens = getKnownGreenIndices(slot);
    const sanitizedTyped = {};
    for (const [k, v] of Object.entries(state.currentInputMap)) {
      const idx = Number(k);
      if (idx >= 0 && idx < slot.length) sanitizedTyped[idx] = v;
    }

    const effectiveInput = {};
    if (hardLocks) {
      Object.assign(effectiveInput, sanitizedTyped);
      for (const [k, v] of Object.entries(knownGreens)) {
        effectiveInput[Number(k)] = v;
      }
    } else {
      // In Easy & Medium, user-typed letters can override green hints/ghosts so starter words work freely,
      // while any untyped green position still contributes its green letter!
      for (const [k, v] of Object.entries(knownGreens)) {
        effectiveInput[Number(k)] = v;
      }
      Object.assign(effectiveInput, sanitizedTyped);
    }

    if (Object.keys(effectiveInput).length < slot.length) {
      state.currentInputMap = hardLocks ? effectiveInput : sanitizedTyped;
      state.bannerMessage = `Complete all ${slot.length} letters first`;
      renderGame();
      triggerInvalidShake();
      return;
    }

    let guessWord = '';
    for (let i = 0; i < slot.length; i++) {
      guessWord += effectiveInput[i];
    }

    state.isSubmitting = true;
    try {
      const data = await apiRequest('api/game/guess', 'POST', {
        slotId: slot.id,
        guess: guessWord
      });

      if (!data.valid) {
        state.bannerMessage = data.bannerMessage || `"${guessWord}" is not in word list`;
        renderGame();
        triggerInvalidShake();
        return;
      }

      state.board = data.board;
      state.stats = data.stats || state.stats;
      state.bannerMessage = data.bannerMessage || null;
      state.lastRevealedRowIndex = data.lastRevealedRowIndex ?? -1;
      state.newlyUnlockedKeys = new Set(
        (data.newlyUnlockedCoords || []).map((c) => `${c.row},${c.col}`)
      );
      syncInputForActiveSlot(state.board, false);

      if (data.showEndGameDialog) {
        state.shareSummaryText = data.shareSummaryText || '';
        state.activeModal = 'SUMMARY';
      }
      render();
    } catch (err) {
      showToast(err.message || 'Failed to submit guess');
    } finally {
      state.isSubmitting = false;
    }
  }

  async function onThreeWordHintClicked() {
    if (state.isSubmitting) return;
    const board = state.board;
    const slot = getActiveSlot(board);
    if (!board || !slot || slot.isCompleted || board.isBoardComplete) return;

    if (slot.hintCandidateWords && slot.hintCandidateWords.length > 0) {
      openModal('THREE_WORDS');
      return;
    }

    state.isSubmitting = true;
    try {
      const data = await apiRequest('api/game/hint/three-words', 'POST', { slotId: slot.id });
      if (!data.ok) {
        state.bannerMessage = data.bannerMessage;
        renderGame();
        triggerInvalidShake();
        return;
      }
      state.board = data.board;
      if (data.bannerMessage) state.bannerMessage = data.bannerMessage;
      state.activeModal = 'THREE_WORDS';
      render();
    } catch (err) {
      showToast(err.message || 'Could not load 3-Word Hint');
    } finally {
      state.isSubmitting = false;
    }
  }

  function onSelectHintCandidateWord(word) {
    const board = state.board;
    const slot = getActiveSlot(board);
    if (!board || !slot || slot.isCompleted || word.length !== slot.length) {
      closeModal();
      return;
    }
    const hardLocks = doesBoardLockGreenHints(board);
    const knownGreens = getKnownGreenIndices(slot);
    const filled = {};
    for (let i = 0; i < slot.length; i++) {
      filled[i] = hardLocks
        ? knownGreens[i] || word[i].toUpperCase()
        : word[i].toUpperCase();
    }
    state.currentInputMap = filled;
    state.cursorIndex = findNextEditableIndexAfter(slot, filled, slot.length - 1, board);
    state.bannerMessage = state.isDesktop
      ? `Loaded "${word}" — press Enter to submit!`
      : `Loaded "${word}" — tap GUESS to submit!`;
    closeModal();
    renderGame();
  }

  async function onFreeLetterHintClicked() {
    if (state.isSubmitting) return;
    const board = state.board;
    const slot = getActiveSlot(board);
    if (!board || !slot || slot.isCompleted || board.isBoardComplete) return;

    const prevLocks = new Set(Object.keys(slot.lockedIndices || {}).map(Number));
    state.isSubmitting = true;
    try {
      const data = await apiRequest('api/game/hint/free-letter', 'POST', { slotId: slot.id });
      if (!data.ok) {
        state.bannerMessage = data.bannerMessage;
        renderGame();
        triggerInvalidShake();
        return;
      }
      const prevSlotId = slot.id;
      state.board = data.board;
      state.stats = data.stats || state.stats;
      state.bannerMessage = data.bannerMessage || null;
      state.newlyUnlockedKeys = new Set(
        (data.newlyUnlockedCoords || []).map((c) => `${c.row},${c.col}`)
      );
      const keepTyped =
        data.outcome === 'CONTINUE_SLOT' && state.board.activeSlotId === prevSlotId;
      let newlyRevealedIndices = null;
      if (keepTyped && !doesBoardLockGreenHints(state.board)) {
        const updatedSlot = getActiveSlot(state.board);
        newlyRevealedIndices = new Set(
          Object.keys(updatedSlot?.lockedIndices || {})
            .map(Number)
            .filter((idx) => !prevLocks.has(idx))
        );
      }
      syncInputForActiveSlot(state.board, keepTyped, newlyRevealedIndices);
      if (keepTyped) {
        const updatedSlot = getActiveSlot(state.board);
        state.cursorIndex =
          findFirstEmptyEditableIndex(updatedSlot, state.currentInputMap, state.board) ??
          findFirstEditableIndex(updatedSlot, 0, state.board);
      }
      if (data.showEndGameDialog) {
        state.shareSummaryText = data.shareSummaryText || '';
        state.activeModal = 'SUMMARY';
      }
      render();
    } catch (err) {
      showToast(err.message || 'Could not unlock Free Letter');
    } finally {
      state.isSubmitting = false;
    }
  }

  async function confirmGiveUpWord() {
    if (state.isSubmitting) return;
    const slot = getActiveSlot();
    if (!slot) return;
    closeModal();
    state.isSubmitting = true;
    try {
      const data = await apiRequest('api/game/give-up', 'POST', { slotId: slot.id });
      state.board = data.board;
      state.stats = data.stats || state.stats;
      state.bannerMessage = data.bannerMessage || null;
      state.newlyUnlockedKeys = new Set(
        (data.newlyUnlockedCoords || []).map((c) => `${c.row},${c.col}`)
      );
      syncInputForActiveSlot(state.board, false);
      if (data.showEndGameDialog) {
        state.shareSummaryText = data.shareSummaryText || '';
        state.activeModal = 'SUMMARY';
      }
      render();
    } catch (err) {
      showToast(err.message || 'Could not reveal word');
    } finally {
      state.isSubmitting = false;
    }
  }

  async function shareResults() {
    const text = state.shareSummaryText || '';
    if (!text) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Crosswordie Result', text });
        return;
      } catch {
        // fall through to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied emoji summary to clipboard!');
    } catch {
      showToast('Select the summary box above to copy!');
    }
  }

  // --- Event Listeners ---
  el.menuResumeCard.addEventListener('click', resumeCurrentGame);
  el.btnMenuResume.addEventListener('click', (e) => {
    e.stopPropagation();
    resumeCurrentGame();
  });
  el.btnPlayDaily.addEventListener('click', () => startGame('DAILY', false));
  el.btnPlayEndless.addEventListener('click', () => startGame('ENDLESS', false));
  el.btnMenuStats.addEventListener('click', () => openModal('STATS'));
  el.btnMenuRules.addEventListener('click', () => openModal('RULES'));
  if (el.btnMenuStatsDesktop) {
    el.btnMenuStatsDesktop.addEventListener('click', () => openModal('STATS'));
  }
  if (el.btnMenuRulesDesktop) {
    el.btnMenuRulesDesktop.addEventListener('click', () => openModal('RULES'));
  }

  el.btnPause.addEventListener('click', () => openModal('PAUSE'));
  el.tabDaily.addEventListener('click', () => {
    if (state.board?.gameMode !== 'DAILY') startGame('DAILY', false);
  });
  el.tabEndless.addEventListener('click', () => {
    if (state.board?.gameMode !== 'ENDLESS') startGame('ENDLESS', false);
  });
  el.btnHdrSummary.addEventListener('click', async () => {
    if (!state.shareSummaryText) {
      const data = await apiRequest('api/state');
      state.shareSummaryText = data.shareSummaryText || '';
    }
    openModal('SUMMARY');
  });
  el.btnHdrStats.addEventListener('click', () => openModal('STATS'));
  el.btnHdrHelp.addEventListener('click', () => openModal('RULES'));

  el.btnPrevSlot.addEventListener('click', () => cycleWordSlot(false));
  el.btnNextSlot.addEventListener('click', () => cycleWordSlot(true));
  el.btnHintWords.addEventListener('click', onThreeWordHintClicked);
  el.btnHintLetter.addEventListener('click', onFreeLetterHintClicked);
  el.btnGiveUp.addEventListener('click', () => {
    const slot = getActiveSlot();
    if (slot && !slot.isCompleted) openModal('GIVE_UP');
  });

  if (el.btnDesktopBackspace) {
    el.btnDesktopBackspace.addEventListener('click', onBackspacePressed);
  }
  if (el.btnDesktopSubmit) {
    el.btnDesktopSubmit.addEventListener('click', onSubmitGuess);
  }

  el.modalBackdrop.addEventListener('click', (e) => {
    if (e.target === el.modalBackdrop) closeModal();
  });

  window.addEventListener('resize', () => {
    const modeChanged = applyViewportMode();
    if (modeChanged && !state.isLoading && !state.showOpeningMenu && state.board) {
      renderGame();
    }
    computeResponsiveSizes();
  });

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      syncAppHeight();
      computeResponsiveSizes();
    });
  }

  // Desktop Physical Keyboard Support
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === 'Escape') {
      if (state.activeModal) {
        closeModal();
      } else if (!state.showOpeningMenu && state.board) {
        openModal('PAUSE');
      }
      return;
    }

    if (state.activeModal || state.showOpeningMenu || state.isLoading || !state.board) return;

    if (/^[a-zA-Z]$/.test(e.key)) {
      e.preventDefault();
      onLetterTyped(e.key.toUpperCase());
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      onBackspacePressed();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      onSubmitGuess();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      cycleWordSlot(!e.shiftKey);
    } else if (
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight' ||
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown'
    ) {
      const slot = getActiveSlot();
      if (!slot || slot.isCompleted) return;
      e.preventDefault();
      const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
      let idx = state.cursorIndex + delta;
      while (idx >= 0 && idx < slot.length && isHardLockedAt(slot, idx, state.board)) {
        idx += delta;
      }
      if (idx >= 0 && idx < slot.length) {
        state.cursorIndex = idx;
        renderGame();
      }
    } else if (e.key === ' ') {
      const slot = getActiveSlot();
      const coord = slot?.coords?.[state.cursorIndex];
      if (coord) {
        e.preventDefault();
        onGridCellTapped(coord);
      }
    }
  });

  loadInitialState();
})();
