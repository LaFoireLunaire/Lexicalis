import { Game } from './engine.js?v=comparison-mode-1';

// One history and one target, scored by both unchanged engines. Hints and list
// order use Classic. The comparison save has an identity distinct from either.
export class ComparisonGame {
  constructor(classicData, semanticData, draw) {
    const secondaryTargets = new Set(semanticData.targets);
    if (classicData.words.length !== semanticData.words.length ||
        classicData.words.some((word, index) => word !== semanticData.words[index]) ||
        new Set(classicData.targets).size !== secondaryTargets.size ||
        classicData.targets.some(index => !secondaryTargets.has(index))) {
      throw new Error('Les deux modes doivent partager les mêmes mots et mystères pour être comparés.');
    }
    this.sources = new Map([[classicData.id, classicData.spaceId], [semanticData.id, semanticData.spaceId]]);
    this.primary = new Game({ ...classicData, id: `comparison:${classicData.id}:${semanticData.id}`,
      spaceId: classicData.spaceId && semanticData.spaceId ? `comparison:${classicData.spaceId}:${semanticData.spaceId}` : null,
      legacyVocabulary: null }, draw);
    this.secondary = new Game(semanticData);
  }

  start(snapshot = null, seedSnapshot = null) {
    let imported = false;
    // Copy only a recognized current mode, and only before a comparison exists.
    // Normal saved comparisons use Game's existing validation and word migration.
    if (!snapshot && seedSnapshot && this.sources.has(seedSnapshot.dataId) &&
        (seedSnapshot.spaceId === undefined || seedSnapshot.spaceId === this.sources.get(seedSnapshot.dataId))) {
      const copy = { ...seedSnapshot, dataId: this.primary.id, spaceId: this.primary.spaceId };
      if (this.primary.validSnapshot(copy)) { snapshot = copy; imported = true; }
    }
    const result = this.primary.start(snapshot);
    const paired = this.secondary.start({ ...result.snapshot, dataId: this.secondary.id, spaceId: this.secondary.spaceId,
      entries: [], lastSequence: null, outcome: 'playing' });
    if (!paired.restored || this.primary.target !== this.secondary.target) throw new Error('Le mot mystère des deux modèles doit être identique.');
    return { ...this.combine(result), imported };
  }

  combine(result) {
    const state = result.state;
    return { ...result, state: { ...state, comparison: true,
      entries: state.entries.map(entry => ({ ...entry,
        semantic: this.secondary.wordInfo(this.primary.lookup.get(entry.word)) })),
      semanticNeighbors: state.outcome === 'playing' ? [] : this.secondary.nearest.map(index => this.secondary.wordInfo(index)),
    } };
  }

  result() { return this.combine(this.primary.result()); }
  guess(word) { return this.combine(this.primary.guess(word)); }
  hint() { return this.combine(this.primary.hint()); }
  giveUp() { return this.combine(this.primary.giveUp()); }
}
