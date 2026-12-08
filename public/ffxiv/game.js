import { chooseHint, GameError, randomIndex } from '../assets/engine.js?v=ffxiv-proximity-1';
import './entites_runtime.js?v=ffxiv-appellations-1';

const { norm, createResolver, guess } = globalThis.LexicalisEntities;

function makeEntry(result, kind) {
  const targetAlias = result.statut === 'appellation_cible';
  return { word: result.saisie, key: norm(targetAlias ? result.saisie : result.libelle_fr),
    entityId: result.entite_id, index: result.index,
    temperature: result.temperature, targetAlias, kind };
}

export class FfxivGame {
  constructor({ catalogue, temperature }, draw) {
    const { entities, aliases, candidates, redirects, expansions = [] } = catalogue;
    const { previousLabels = {}, previousAliases = [], previousCandidates = [], previousEntryLimit = 0,
      retiredJobActions = [] } = catalogue;
    const retiredActions = new Set(retiredJobActions);
    this.entities = entities;
    this.candidates = candidates;
    this.expansions = expansions;
    this.activeIds = retiredActions.size ? new Set(entities.map(entity => entity.id)
      .filter(id => !retiredActions.has(id))) : null;
    this.candidateIds = new Set([...candidates, ...previousCandidates]);
    this.resolver = createResolver(entities, aliases, redirects, previousAliases);
    this.previousLabels = new Map(Object.entries(previousLabels));
    this.entryLimit = Math.max(previousEntryLimit, aliases.reduce((total, alias) => total + alias.entites.length, 0));
    this.temperature = temperature;
    this.draw = draw;
  }

  restore(snapshot) {
    if (!snapshot || ![1, 2].includes(snapshot.schemaVersion) || typeof snapshot.target !== 'string') return null;
    try {
      const target = this.resolver.entityId(snapshot.target);
      const legacy = snapshot.schemaVersion === 1;
      const stored = legacy ? snapshot.attempts : snapshot.entries;
      const outcome = legacy && snapshot.outcome === 'revealed' ? 'given-up' : snapshot.outcome;
      if (!this.candidateIds.has(target) || !Array.isArray(stored) || stored.length > this.entryLimit ||
          !['playing', 'won', 'given-up'].includes(outcome)) return null;

      const seen = new Set();
      const entries = [];
      let won = false;
      for (const [position, entry] of stored.entries()) {
        if (typeof entry?.text !== 'string' || typeof entry.entityId !== 'string' || won) return null;
        const kind = legacy ? 'guess' : entry.kind;
        if (kind !== 'guess' && kind !== 'hint') return null;
        const result = guess(this.resolver, entry.text, target, this.temperature, entry.entityId, true);
        const previousLabel = this.previousLabels.get(entry.entityId);
        if (!result.entite_id) return null;
        // A proposal could have named a distinct entry before its article forms were merged.
        const historicNeighbor = result.gagne && result.variante_article &&
          !(kind === 'guess' && outcome === 'won' && position === stored.length - 1);
        if (kind === 'hint') {
          const currentHint = result.entite_id !== target && entry.text === result.libelle_fr;
          const historicalHint = entry.entityId !== target && entry.text === previousLabel;
          const mergedHint = historicNeighbor && (entry.text === result.libelle_fr || entry.text === previousLabel);
          if (!currentHint && !historicalHint && !mergedHint) return null;
        }
        const row = makeEntry(result, kind);
        if (historicNeighbor) Object.assign(row, { temperature: 99.99, targetAlias: true, historicNeighbor });
        // Keep the original ID so two historical senses stay distinct in the save after a merge.
        row.entityId = entry.entityId;
        const spelling = norm(entry.text);
        const key = `${legacy ? spelling : `${entry.entityId}:${spelling}`}${historicNeighbor ? ':historic-neighbor' : ''}`;
        if (seen.has(key)) return null;
        seen.add(key);
        entries.push(row);
        won = result.gagne && !historicNeighbor;
      }
      if (won !== (outcome === 'won')) return null;
      const sequence = snapshot.lastSequence;
      const lastSequence = !legacy && Number.isInteger(sequence) && sequence >= 0 && sequence < entries.length
        ? sequence : entries.length - 1;
      return { target, outcome, entries, lastSequence: entries.length ? lastSequence : null };
    } catch { return null; }
  }

  scope(expansion) {
    const index = this.expansions.findIndex(option => option.id === expansion);
    if (index === -1) return { expansionLimit: '', candidates: this.candidates, allowed: this.activeIds };
    const groups = this.expansions.slice(0, index + 1);
    const candidateIds = new Set(groups.flatMap(group => group.candidates));
    const candidates = this.candidates.filter(id => candidateIds.has(id));
    const allowed = groups.every(group => Array.isArray(group.entries))
      ? new Set(groups.flatMap(group => group.entries)) : this.activeIds;
    return { expansionLimit: expansion, candidates, allowed };
  }

  start(snapshot = null, expansion) {
    let restored = this.restore(snapshot);
    const savedLimit = snapshot?.expansionLimit ?? '';
    if (restored?.outcome === 'playing' && !restored.entries.length && expansion !== undefined && expansion !== savedLimit) {
      restored = null;
    }
    const { expansionLimit, candidates, allowed } = this.scope(restored ? savedLimit : expansion);
    this.target = restored?.target ?? candidates[randomIndex(candidates.length, this.draw)];
    this.targetIndex = this.resolver.byId.get(this.target).index;
    this.expansionLimit = expansionLimit;
    // Keep a saved target playable while limiting the exception to this puzzle.
    this.allowed = allowed && !allowed.has(this.target) ? new Set(allowed).add(this.target) : allowed;
    this.entries = restored?.entries ?? [];
    this.lastSequence = restored?.lastSequence ?? null;
    this.outcome = restored?.outcome ?? 'playing';
    this.scores = this.entities.map((_, index) => this.temperature(index, this.targetIndex));
    this.nearest = this.entities.map((_, index) => index)
      .filter(index => !this.allowed || this.allowed.has(this.entities[index].id))
      .sort((a, b) => this.scores[b] - this.scores[a] ||
        Number(b === this.targetIndex) - Number(a === this.targetIndex) || a - b).slice(0, 1000);
    this.ranks = new Uint16Array(this.entities.length);
    // Keep progression spread over the full scale when the selected vocabulary has fewer than 1,000 entries.
    const rankScale = this.allowed ? this.nearest.length : 1000;
    this.nearest.forEach((index, position) => { this.ranks[index] = Math.ceil(1000 * (rankScale - position) / rankScale); });
    return this.result();
  }

  assertPlaying() {
    if (this.outcome !== 'playing') throw new GameError('Cette partie est terminée. Commencez une nouvelle partie.');
  }

  record(entry) {
    this.entries.push(entry);
    this.lastSequence = this.entries.length - 1;
  }

  guess(value, selectedId) {
    this.assertPlaying();
    const word = value.trim();
    if (!word) throw new GameError('Écrivez un mot pour commencer.');
    const result = guess(this.resolver, word, this.target, this.temperature, selectedId, false, this.allowed);
    if (result.statut === 'absent') {
      // The spelling check uses the expansion vocabulary, even when a restored target is kept playable.
      const error = new GameError('Cette appellation est absente du dictionnaire FFXIV.');
      error.suggestion = this.resolver.suggest(word, this.scope(this.expansionLimit).allowed);
      throw error;
    }
    if (result.statut === 'hors_extension') throw new GameError('Cette appellation est hors du vocabulaire de cette partie.');
    if (result.statut === 'ambigu') return { choices: result.candidats };

    const entry = makeEntry(result, 'guess');
    const previous = this.entries.findIndex(row => row.index === entry.index && row.key === entry.key &&
      row.targetAlias === entry.targetAlias);
    if (previous !== -1) this.lastSequence = previous;
    else {
      this.record(entry);
      if (result.gagne) this.outcome = 'won';
    }
    return this.result();
  }

  hint() {
    this.assertPlaying();
    const seen = new Set(this.entries.map(entry => entry.index));
    const best = this.entries.reduce((rank, entry) => Math.max(rank, this.progression(entry)), 0);
    const index = chooseHint(this.nearest, this.ranks, this.targetIndex, seen, best);
    const entity = this.entities[index];
    const result = guess(this.resolver, entity.libelle_fr, this.target, this.temperature, entity.id);
    this.record(makeEntry(result, 'hint'));
    return this.result();
  }

  giveUp() {
    this.assertPlaying();
    this.outcome = 'given-up';
    return this.result();
  }

  progression(entry) {
    return entry.targetAlias ? 999 : this.ranks[entry.index];
  }

  result() {
    let attempts = 0;
    const entries = this.entries.map((entry, sequence) => ({
      word: entry.targetAlias ? entry.word : this.entities[entry.index].libelle_fr,
      index: entry.index, temperature: entry.temperature,
      targetAlias: entry.targetAlias && !entry.historicNeighbor,
      progression: this.progression(entry), kind: entry.kind, sequence,
      attempt: entry.kind === 'guess' ? ++attempts : null,
    }));
    const grouped = new Map();
    for (const row of entries) {
      const previous = grouped.get(row.index);
      if (!previous || row.temperature >= previous.temperature) grouped.set(row.index, row);
    }
    const last = entries[this.lastSequence];
    if (last && last.temperature === grouped.get(last.index).temperature) grouped.set(last.index, last);
    const finished = this.outcome !== 'playing';
    return {
      state: { outcome: this.outcome, entries, tableEntries: [...grouped.values()], lastSequence: this.lastSequence,
        attempts, hints: entries.length - attempts,
        answer: finished ? this.entities[this.targetIndex].libelle_fr : null,
        neighbors: finished ? this.nearest.map(index => ({ word: this.entities[index].libelle_fr,
          temperature: this.scores[index] / 100, progression: this.ranks[index] })) : [] },
      snapshot: { schemaVersion: 2, target: this.target, outcome: this.outcome, lastSequence: this.lastSequence,
        ...(this.expansionLimit ? { expansionLimit: this.expansionLimit } : {}),
        entries: this.entries.map(({ word, entityId, kind }) => ({ text: word, entityId, kind })) },
    };
  }
}
