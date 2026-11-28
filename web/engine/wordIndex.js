'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MIN_WORD_LEN = 3;
const MAX_WORD_LEN = 6;
const VOWELS = new Set(['A', 'E', 'I', 'O', 'U']);
const ALPHA_RE = /^[A-Z]+$/;

/**
 * Fast, in-memory dictionary index for 3-, 4-, 5-, and 6-letter words.
 * Mirrors WordIndex.kt: O(1) positional character lookup + plural/inflection stemmer.
 */
class WordIndex {
  constructor(targetWords, validGuessWords = []) {
    const uniqueTargets = new Set();
    for (const raw of targetWords) {
      const w = raw.trim().toUpperCase();
      if (w.length >= MIN_WORD_LEN && w.length <= MAX_WORD_LEN && ALPHA_RE.test(w)) {
        uniqueTargets.add(w);
      }
    }

    const cleanedTargets = Array.from(uniqueTargets).sort();
    this.wordsByLength = new Map();
    this.positionalIndex = new Map();

    for (const word of cleanedTargets) {
      const len = word.length;
      if (!this.wordsByLength.has(len)) {
        this.wordsByLength.set(len, []);
      }
      this.wordsByLength.get(len).push(word);

      for (let i = 0; i < len; i++) {
        const key = `${len}:${i}:${word[i]}`;
        let set = this.positionalIndex.get(key);
        if (!set) {
          set = new Set();
          this.positionalIndex.set(key, set);
        }
        set.add(word);
      }
    }

    const baseValid = new Set(cleanedTargets);
    for (const raw of validGuessWords) {
      const w = raw.trim().toUpperCase();
      if (w.length >= MIN_WORD_LEN && w.length <= MAX_WORD_LEN && ALPHA_RE.test(w)) {
        baseValid.add(w);
      }
    }

    const expandedForms = new Set();
    for (const w of baseValid) {
      expandedForms.add(w);
      for (const inflected of this._generatePluralAndInflectedForms(w)) {
        if (inflected.length >= MIN_WORD_LEN && inflected.length <= MAX_WORD_LEN) {
          expandedForms.add(inflected);
        }
      }
    }

    this.allKnownWords = expandedForms;
    this.validWordsByLength = new Map();
    for (const w of expandedForms) {
      let set = this.validWordsByLength.get(w.length);
      if (!set) {
        set = new Set();
        this.validWordsByLength.set(w.length, set);
      }
      set.add(w);
    }
    this.targetWordCount = cleanedTargets.length;
    this.validWordCount = expandedForms.size;
  }

  isValidGuess(word) {
    const upper = String(word || '').trim().toUpperCase();
    if (upper.length < MIN_WORD_LEN || upper.length > MAX_WORD_LEN || !ALPHA_RE.test(upper)) {
      return false;
    }
    const byLen = this.validWordsByLength.get(upper.length);
    if (byLen && byLen.has(upper)) return true;
    return this._isPluralOrInflectedFormOfKnownWord(upper);
  }

  _isPluralOrInflectedFormOfKnownWord(word) {
    const len = word.length;
    if (len >= 4 && (word.endsWith('IES') || word.endsWith('IED'))) {
      const stemY = word.slice(0, len - 3) + 'Y';
      if (this.allKnownWords.has(stemY)) return true;
    }

    if (len >= 4 && word.endsWith('S')) {
      const withoutS = word.slice(0, len - 1);
      if (this.allKnownWords.has(withoutS)) return true;
      if (word.endsWith('ES') && len >= 5) {
        const withoutEs = word.slice(0, len - 2);
        if (this.allKnownWords.has(withoutEs)) return true;
      }
    }

    if (len >= 4 && (word.endsWith('ED') || word.endsWith('ER'))) {
      const withoutLast1 = word.slice(0, len - 1);
      if (this.allKnownWords.has(withoutLast1)) return true;
      const withoutLast2 = word.slice(0, len - 2);
      if (this.allKnownWords.has(withoutLast2)) return true;
      if (
        withoutLast2.length >= 3 &&
        withoutLast2[withoutLast2.length - 1] === withoutLast2[withoutLast2.length - 2]
      ) {
        const undoubled = withoutLast2.slice(0, withoutLast2.length - 1);
        if (this.allKnownWords.has(undoubled)) return true;
      }
    }

    return false;
  }

  _generatePluralAndInflectedForms(stem) {
    const len = stem.length;
    if (len >= MAX_WORD_LEN) return [];
    const results = [];

    const endsWithSibilant =
      stem.endsWith('S') ||
      stem.endsWith('Z') ||
      stem.endsWith('X') ||
      stem.endsWith('CH') ||
      stem.endsWith('SH');

    const endsWithConsonantY =
      len >= 2 && stem[len - 1] === 'Y' && !VOWELS.has(stem[len - 2]);

    if (endsWithConsonantY) {
      const prefix = stem.slice(0, len - 1);
      results.push(`${prefix}IES`, `${prefix}IED`, `${prefix}IER`);
    } else if (endsWithSibilant) {
      results.push(`${stem}ES`, `${stem}ED`, `${stem}ER`);
    } else if (stem.endsWith('E')) {
      results.push(`${stem}S`, `${stem}D`, `${stem}R`);
    } else {
      results.push(`${stem}S`, `${stem}ED`, `${stem}ER`, `${stem}ING`);
    }

    return results;
  }

  getCandidates(length, constraints = {}, excludedWords = new Set()) {
    const allOfLength = this.wordsByLength.get(length);
    if (!allOfLength) return [];

    const entries = constraints instanceof Map
      ? Array.from(constraints.entries())
      : Object.entries(constraints);

    if (entries.length === 0) {
      if (!excludedWords || excludedWords.size === 0) return allOfLength.slice();
      return allOfLength.filter((w) => !excludedWords.has(w));
    }

    let smallestSet = null;
    const otherSets = [];

    for (const [posRaw, chRaw] of entries) {
      const pos = Number(posRaw);
      const ch = String(chRaw).toUpperCase();
      const matching = this.positionalIndex.get(`${length}:${pos}:${ch}`);
      if (!matching) return [];
      if (smallestSet === null || matching.size < smallestSet.size) {
        if (smallestSet !== null) otherSets.push(smallestSet);
        smallestSet = matching;
      } else {
        otherSets.push(matching);
      }
    }

    if (!smallestSet) return [];
    const result = [];
    for (const candidate of smallestSet) {
      if (excludedWords && excludedWords.has(candidate)) continue;
      let matchesAll = true;
      for (const s of otherSets) {
        if (!s.has(candidate)) {
          matchesAll = false;
          break;
        }
      }
      if (matchesAll) result.push(candidate);
    }
    return result;
  }

  hasAnyCandidate(length, constraints = {}, excludedWords = new Set()) {
    const allOfLength = this.wordsByLength.get(length);
    if (!allOfLength) return false;

    const entries = constraints instanceof Map
      ? Array.from(constraints.entries())
      : Object.entries(constraints);

    if (entries.length === 0) {
      for (const w of allOfLength) {
        if (!excludedWords || !excludedWords.has(w)) return true;
      }
      return false;
    }

    let smallestSet = null;
    const otherSets = [];

    for (const [posRaw, chRaw] of entries) {
      const pos = Number(posRaw);
      const ch = String(chRaw).toUpperCase();
      const matching = this.positionalIndex.get(`${length}:${pos}:${ch}`);
      if (!matching) return false;
      if (smallestSet === null || matching.size < smallestSet.size) {
        if (smallestSet !== null) otherSets.push(smallestSet);
        smallestSet = matching;
      } else {
        otherSets.push(matching);
      }
    }

    if (!smallestSet) return false;
    for (const candidate of smallestSet) {
      if (excludedWords && excludedWords.has(candidate)) continue;
      let matchesAll = true;
      for (const s of otherSets) {
        if (!s.has(candidate)) {
          matchesAll = false;
          break;
        }
      }
      if (matchesAll) return true;
    }
    return false;
  }

  static loadFromDataDir(dataDir = path.join(__dirname, '..', 'data')) {
    const targetPath = path.join(dataDir, 'words_target.txt');
    const validPath = path.join(dataDir, 'words_valid.txt');
    const targetLines = fs.readFileSync(targetPath, 'utf8').split(/\r?\n/);
    const validLines = fs.readFileSync(validPath, 'utf8').split(/\r?\n/);
    return new WordIndex(targetLines, validLines);
  }
}

WordIndex.MIN_WORD_LEN = MIN_WORD_LEN;
WordIndex.MAX_WORD_LEN = MAX_WORD_LEN;

module.exports = { WordIndex };
