import { randomIndex } from './engine.js?v=hint-progression-1';

export const MOTUS_ATTEMPTS = 6;
export const MOTUS_MIN_LENGTH = 6;
export const MOTUS_MAX_LENGTH = 10;

export function normalizeMotusWord(value) {
  return String(value).trim().toLocaleUpperCase('fr').replaceAll('Œ', 'OE').replaceAll('Æ', 'AE')
    .normalize('NFD').replace(/\p{M}/gu, '');
}

function eligible(word) {
  return /^[A-Z]+$/.test(word) && word.length >= MOTUS_MIN_LENGTH && word.length <= MOTUS_MAX_LENGTH;
}

export function scoreMotusGuess(answer, proposal) {
  const target = normalizeMotusWord(answer), guess = normalizeMotusWord(proposal);
  if (!/^[A-Z]+$/.test(target) || !/^[A-Z]+$/.test(guess) || target.length !== guess.length) {
    throw new Error('Les mots doivent contenir le même nombre de lettres.');
  }
  const result = Array(guess.length).fill('absent');
  const remaining = new Map();
  // Reserve exact matches before allocating the remaining occurrences.
  for (let i = 0; i < target.length; i++) {
    if (guess[i] === target[i]) result[i] = 'correct';
    else remaining.set(target[i], (remaining.get(target[i]) || 0) + 1);
  }
  for (let i = 0; i < guess.length; i++) {
    if (result[i] !== 'correct' && remaining.get(guess[i]) > 0) {
      result[i] = 'present';
      remaining.set(guess[i], remaining.get(guess[i]) - 1);
    }
  }
  return result;
}

export class MotusGame {
  constructor({ id, words, targets, ranking = null }, draw) {
    const validIndex = index => Number.isInteger(index) && index >= 0 && index < words.length;
    if (!id || !Array.isArray(words) || !words.length || words.some(word => typeof word !== 'string') ||
        !Array.isArray(targets) || !targets.length || targets.some(index => !validIndex(index)) ||
        ranking !== null && (!Array.isArray(ranking) || !ranking.length || ranking.some(index => !validIndex(index)))) {
      throw new Error('Le dictionnaire Motus est invalide.');
    }
    this.id = id;
    this.words = words;
    this.spellings = new Map();
    for (const index of ranking || words.map((_, i) => i)) {
      const word = normalizeMotusWord(words[index]);
      if (eligible(word) && !this.spellings.has(word)) this.spellings.set(word, words[index]);
    }
    this.targets = [...new Set(targets.map(index => normalizeMotusWord(words[index])))]
      .filter(word => eligible(word) && this.spellings.has(word)).sort();
    if (!this.targets.length) throw new Error('Le dictionnaire ne contient aucun mot adapté à Motus.');
    this.draw = draw;
  }

  validSnapshot(snapshot) {
    if (!snapshot || snapshot.schemaVersion !== 1 || typeof snapshot.target !== 'string' ||
        !eligible(snapshot.target) || !this.spellings.has(snapshot.target) ||
        !Array.isArray(snapshot.entries) || snapshot.entries.length > MOTUS_ATTEMPTS ||
        new Set(snapshot.entries).size !== snapshot.entries.length ||
        snapshot.entries.some(word => typeof word !== 'string' || word.length !== snapshot.target.length ||
          !eligible(word))) return false;
    // The full vocabulary retains old guesses when the accepted list changes.
    const historicalEntries = new Set(snapshot.entries.filter(word => !this.spellings.has(word)));
    for (const word of this.words) {
      if (!historicalEntries.size) break;
      historicalEntries.delete(normalizeMotusWord(word));
    }
    if (historicalEntries.size) return false;
    const found = snapshot.entries.indexOf(snapshot.target);
    if (snapshot.outcome === 'won') return found === snapshot.entries.length - 1 && found >= 0;
    if (found >= 0) return false;
    if (snapshot.outcome === 'lost') return snapshot.entries.length === MOTUS_ATTEMPTS;
    return ['playing', 'given-up'].includes(snapshot.outcome) && snapshot.entries.length < MOTUS_ATTEMPTS;
  }

  start(snapshot = null) {
    const restored = this.validSnapshot(snapshot);
    this.target = restored ? snapshot.target : this.targets[randomIndex(this.targets.length, this.draw)];
    this.entries = restored ? [...snapshot.entries] : [];
    this.outcome = restored ? snapshot.outcome : 'playing';
    return { restored, ...this.result() };
  }

  assertPlaying() {
    if (this.outcome !== 'playing') throw new Error('Cette partie est terminée. Commencez une nouvelle partie.');
  }

  guess(value) {
    this.assertPlaying();
    const word = normalizeMotusWord(value);
    if (!word) throw new Error('Écrivez un mot pour commencer.');
    if (!/^[A-Z]+$/.test(word) || word.length !== this.target.length) {
      throw new Error(`Proposez un mot de ${this.target.length} lettres.`);
    }
    if (!this.spellings.has(word)) throw new Error('Ce mot n’est pas admis. Proposez une forme de référence du dictionnaire.');
    if (this.entries.includes(word)) throw new Error('Ce mot a déjà été proposé.');
    this.entries.push(word);
    if (word === this.target) this.outcome = 'won';
    else if (this.entries.length === MOTUS_ATTEMPTS) this.outcome = 'lost';
    return this.result();
  }

  giveUp() {
    this.assertPlaying();
    this.outcome = 'given-up';
    return this.result();
  }

  result() {
    return {
      state: { outcome: this.outcome, length: this.target.length, firstLetter: this.target[0],
        maxAttempts: MOTUS_ATTEMPTS, attempts: this.entries.length,
        entries: this.entries.map(word => ({ word, marks: scoreMotusGuess(this.target, word) })),
        answer: this.outcome === 'playing' ? null : this.spellings.get(this.target) },
      snapshot: { schemaVersion: 1, dataId: this.id, target: this.target,
        entries: [...this.entries], outcome: this.outcome },
    };
  }
}
