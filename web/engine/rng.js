'use strict';

/**
 * Deterministic 48-bit LCG matching java.util.Random so seeded Daily and Endless
 * puzzles behave deterministically across restarts and players.
 */
class SeededRandom {
  constructor(seedBigIntOrNum) {
    const raw = BigInt.asIntN(64, BigInt(seedBigIntOrNum));
    this.multiplier = 0x5deece66dn;
    this.addend = 0xbn;
    this.mask = (1n << 48n) - 1n;
    this.seed = (raw ^ this.multiplier) & this.mask;
  }

  next(bits) {
    this.seed = (this.seed * this.multiplier + this.addend) & this.mask;
    return Number(this.seed >> BigInt(48 - bits));
  }

  nextInt(bound) {
    if (bound <= 0) throw new Error('bound must be positive');
    if ((bound & -bound) === bound) {
      return Number((BigInt(bound) * BigInt(this.next(31))) >> 31n);
    }
    let bits;
    let val;
    do {
      bits = this.next(31);
      val = bits % bound;
    } while (bits - val + (bound - 1) < 0);
    return val;
  }

  shuffle(array) {
    const copy = array.slice();
    for (let i = copy.length; i > 1; i--) {
      const j = this.nextInt(i);
      const tmp = copy[i - 1];
      copy[i - 1] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  shuffleInPlace(array) {
    for (let i = array.length; i > 1; i--) {
      const j = this.nextInt(i);
      const tmp = array[i - 1];
      array[i - 1] = array[j];
      array[j] = tmp;
    }
    return array;
  }
}

function javaStringHashCode(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return h;
}

module.exports = {
  SeededRandom,
  javaStringHashCode
};
