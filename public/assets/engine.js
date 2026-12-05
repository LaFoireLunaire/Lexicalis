// Reference engine: Float32 storage, double-precision accumulation, exact ranking.
export function normalizeWord(value) {
  return String(value).normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('fr');
}

export function randomIndex(length, draw = () => crypto.getRandomValues(new Uint32Array(1))[0]) {
  if (!Number.isInteger(length) || length < 1 || length > 0xffffffff) throw new Error('Tirage impossible.');
  const limit = 0x100000000 - (0x100000000 % length);
  let value;
  do { value = draw(); } while (value >= limit);
  return value % length;
}

export class GameError extends Error {}

export function chooseHint(nearest, ranks, target, seen, best) {
  const desired = Math.min(999, best + 100, best + (1000 - best) / 2);
  const available = nearest.filter(index => index !== target && !seen.has(index));
  if (!available.length) throw new GameError('Tous les indices ont déjà été découverts.');
  available.sort((a, b) => Math.abs(ranks[a] - desired) - Math.abs(ranks[b] - desired) || a - b);
  return available[0];
}

export class Game {
  constructor({ id, words, vectors, dimensions, targets, ranking = null, spaceId = null, legacyVocabulary = null }, draw) {
    const ranked = Array.isArray(ranking) ? new Set(ranking) : null;
    if (!id || !Number.isInteger(dimensions) || dimensions < 1 || !Array.isArray(words) || words.length < 2 ||
        !(vectors instanceof Float32Array) || vectors.length !== words.length * dimensions ||
        !Array.isArray(targets) || !targets.length || new Set(words).size !== words.length ||
        targets.some(i => !Number.isInteger(i) || i < 0 || i >= words.length) ||
        (ranking !== null && (!ranked || !ranking.length || ranked.size !== ranking.length ||
          ranking.some(i => !Number.isInteger(i) || i < 0 || i >= words.length) ||
          targets.some(i => !ranked.has(i))))) {
      throw new Error('Données de jeu incompatibles.');
    }
    this.id = id;
    this.spaceId = spaceId;
    this.legacyVocabulary = legacyVocabulary;
    this.words = words;
    this.vectors = vectors;
    this.dimensions = dimensions;
    this.targets = [...new Set(targets)];
    this.ranking = ranking === null ? Array.from(words, (_, i) => i) : [...ranking];
    this.accepted = ranked || new Set(this.ranking);
    this.lookup = new Map(words.map((word, i) => [word, i]));
    this.draw = draw;
  }

  start(snapshot = null) {
    this.entries = [];
    this.lastSequence = null;
    this.outcome = 'playing';
    snapshot = this.migrateSnapshot(snapshot);
    const valid = this.validSnapshot(snapshot);
    this.target = valid ? snapshot.target : this.targets[randomIndex(this.targets.length, this.draw)];
    this.scores = new Float64Array(this.words.length);
    const offset = this.target * this.dimensions;
    for (let i = 0; i < this.words.length; i++) {
      let dot = 0;
      const base = i * this.dimensions;
      for (let d = 0; d < this.dimensions; d++) dot += this.vectors[base + d] * this.vectors[offset + d];
      this.scores[i] = Math.max(-100, Math.min(100, 100 * dot));
    }
    this.scores[this.target] = 100;
    // The ordered vocabulary index is the tie breaker; never round scores here.
    // A compatible saved game can finish with an older mystery outside the new
    // draw/ranking pools. Always reserve its own rank without drawing it again.
    const order = this.ranking.includes(this.target) ? [...this.ranking] : [this.target, ...this.ranking];
    order.sort((a, b) => this.scores[b] - this.scores[a] ||
      (a === this.target ? -1 : b === this.target ? 1 : a - b));
    this.nearest = order.slice(0, Math.min(1000, order.length));
    this.ranks = new Uint16Array(this.words.length);
    this.nearest.forEach((index, position) => { this.ranks[index] = 1000 - position; });
    if (valid) {
      this.entries = snapshot.entries.map(entry => ({ ...entry }));
      this.outcome = snapshot.outcome;
      this.lastSequence = Number.isInteger(snapshot.lastSequence) && snapshot.lastSequence >= 0 &&
        snapshot.lastSequence < this.entries.length ? snapshot.lastSequence : this.entries.length - 1;
      if (!this.entries.length) this.lastSequence = null;
    }
    return { restored: valid, reset: Boolean(snapshot && !valid), ...this.result() };
  }

  migrateSnapshot(snapshot) {
    if (!snapshot || snapshot.dataId === this.id || !Array.isArray(snapshot.entries)) return snapshot;
    let targetWord;
    let words;
    if (this.spaceId && snapshot.spaceId === this.spaceId) {
      targetWord = snapshot.targetWord;
      words = snapshot.entries.map(entry => entry?.word);
    } else if (snapshot.dataId === this.legacyVocabulary?.id && Array.isArray(this.legacyVocabulary.words)) {
      const vocabulary = this.legacyVocabulary.words;
      targetWord = Number.isInteger(snapshot.target) ? vocabulary[snapshot.target] : undefined;
      words = snapshot.entries.map(entry => Number.isInteger(entry?.index) ? vocabulary[entry.index] : undefined);
    } else return snapshot;
    if (typeof targetWord !== 'string' || !this.lookup.has(targetWord) ||
        words.some(word => typeof word !== 'string' || !this.lookup.has(word))) return snapshot;
    return { ...snapshot, dataId: this.id, spaceId: this.spaceId, target: this.lookup.get(targetWord),
      entries: snapshot.entries.map((entry, i) => ({ index: this.lookup.get(words[i]), kind: entry.kind })) };
  }

  validSnapshot(snapshot) {
    if (!snapshot || snapshot.schemaVersion !== 1 || snapshot.dataId !== this.id ||
        !Number.isInteger(snapshot.target) || snapshot.target < 0 || snapshot.target >= this.words.length ||
        (!this.targets.includes(snapshot.target) && !(this.spaceId && snapshot.spaceId === this.spaceId &&
          snapshot.targetWord === this.words[snapshot.target])) || !Array.isArray(snapshot.entries) ||
        (snapshot.targetWord !== undefined && snapshot.targetWord !== this.words[snapshot.target]) ||
        !['playing', 'won', 'given-up'].includes(snapshot.outcome) ||
        snapshot.entries.length > this.words.length) return false;
    const seen = new Set();
    for (const entry of snapshot.entries) {
      if (!entry || !Number.isInteger(entry.index) || entry.index < 0 || entry.index >= this.words.length ||
          (entry.word !== undefined && entry.word !== this.words[entry.index]) ||
          !['guess', 'hint'].includes(entry.kind) || seen.has(entry.index) ||
          (entry.kind === 'hint' && entry.index === snapshot.target)) return false;
      seen.add(entry.index);
    }
    const found = seen.has(snapshot.target);
    return snapshot.outcome === 'won' ? found : !found;
  }

  assertPlaying() {
    if (this.outcome !== 'playing') throw new GameError('Cette partie est terminée. Commencez une nouvelle partie.');
  }

  guess(value) {
    this.assertPlaying();
    const word = normalizeWord(value);
    if (!word) throw new GameError('Écrivez un mot pour commencer.');
    const index = this.lookup.get(word);
    if (index === undefined) throw new GameError('Ce mot n’est pas dans le dictionnaire du jeu. Vérifiez les accents.');
    // Keep historical rows for save restoration, but refuse new submissions
    // outside the reference vocabulary. A saved, retired mystery can finish.
    if (!this.accepted.has(index) && index !== this.target) {
      throw new GameError('Ce mot n’est pas admis. Proposez une forme de référence : singulier, masculin ou infinitif.');
    }
    const existing = this.entries.findIndex(entry => entry.index === index);
    if (existing !== -1) {
      this.lastSequence = existing;
      return this.result();
    }
    this.entries.push({ index, kind: 'guess' });
    this.lastSequence = this.entries.length - 1;
    if (index === this.target) this.outcome = 'won';
    return this.result();
  }

  hint() {
    this.assertPlaying();
    const seen = new Set(this.entries.map(entry => entry.index));
    const best = this.entries.reduce((rank, entry) => Math.max(rank, this.ranks[entry.index]), 0);
    const index = chooseHint(this.nearest, this.ranks, this.target, seen, best);
    this.entries.push({ index, kind: 'hint' });
    this.lastSequence = this.entries.length - 1;
    return this.result();
  }

  giveUp() {
    this.assertPlaying();
    this.outcome = 'given-up';
    return this.result();
  }

  wordInfo(index) {
    return { word: this.words[index], temperature: this.scores[index], progression: this.ranks[index] || null };
  }

  result() {
    let attempt = 0;
    const entries = this.entries.map((entry, sequence) => ({
      ...this.wordInfo(entry.index), kind: entry.kind, sequence,
      attempt: entry.kind === 'guess' ? ++attempt : null,
    }));
    return {
      state: { outcome: this.outcome, entries, lastSequence: this.lastSequence, attempts: attempt,
        hints: this.entries.length - attempt,
        answer: this.outcome === 'playing' ? null : this.words[this.target],
        neighbors: this.outcome === 'playing' ? [] : this.nearest.map(index => this.wordInfo(index)) },
      snapshot: { schemaVersion: 1, dataId: this.id, target: this.target,
        spaceId: this.spaceId, targetWord: this.words[this.target],
        entries: this.entries.map(entry => ({ ...entry, word: this.words[entry.index] })),
        lastSequence: this.lastSequence, outcome: this.outcome },
    };
  }
}
