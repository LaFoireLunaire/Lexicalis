import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../public/assets/engine.js';
import { ComparisonGame } from '../public/assets/comparison.js';

const words = ['étoile', 'astre', 'lune', 'comète', 'soleil', 'autre'];
const dimensions = 2;
const vectors = Float32Array.from([1, 0, 0.6, 0.8, 0, 1, -0.6, 0.8, 0.8, 0.6, -1, 0]);
const weight = Math.fround(0.35);
const norms = Float64Array.from(words, (_, index) => Math.hypot(...Array.from({ length: dimensions }, (_, d) =>
  index < 2 ? (1 - weight) * vectors[index * 2 + d] + weight * vectors[(1 - index) * 2 + d] : vectors[index * 2 + d])));
const recipe = { offsets: Uint32Array.from([0, 1, 2, 2, 2, 2, 2]), neighbors: Uint32Array.from([1, 0]),
  weights: Float32Array.from([weight, weight]), retention: Float64Array.from([1 - weight, 1 - weight, 1, 1, 1, 1]), norms };
const classicData = { id: 'CLASSIC', spaceId: 'c'.repeat(24), words, dimensions, vectors, targets: [0, 2] };
const semanticData = { ...classicData, id: 'SEMANTIC', spaceId: 's'.repeat(24), semanticRecipe: recipe };

function standalone(data, target = 0) {
  const game = new Game(data, () => 0);
  game.start({ schemaVersion: 1, dataId: data.id, target, entries: [], outcome: 'playing' });
  return game;
}

test('one draw and one mystery produce both original temperatures and ranks for every proposal', () => {
  let draws = 0;
  const comparison = new ComparisonGame(classicData, semanticData, () => { draws++; return 0; });
  const started = comparison.start();
  assert.equal(draws, 1);
  assert.equal(started.state.answer, null);
  assert.equal(started.state.comparison, true);
  const classic = standalone(classicData), semantic = standalone(semanticData);
  for (const word of words.slice(1)) {
    const row = comparison.guess(word).state.entries.at(-1);
    const index = words.indexOf(word);
    assert.equal(row.temperature, classic.wordInfo(index).temperature);
    assert.equal(row.progression, classic.wordInfo(index).progression);
    assert.deepEqual(row.semantic, semantic.wordInfo(index));
  }
  assert.equal(comparison.primary.target, comparison.secondary.target);
  assert.equal(comparison.result().state.attempts, 5);
});

test('first entry copies either source game, including hints and recall, without mutating it', () => {
  for (const data of [classicData, semanticData]) {
    const source = standalone(data);
    source.guess('astre'); source.hint(); source.guess('astre');
    const seed = source.result().snapshot;
    const before = JSON.stringify(seed);
    const comparison = new ComparisonGame(classicData, semanticData, () => 1);
    const imported = comparison.start(null, seed);
    assert.equal(imported.imported, true);
    assert.equal(comparison.primary.target, source.target);
    assert.equal(imported.state.attempts, 1);
    assert.equal(imported.state.hints, 1);
    assert.equal(imported.state.lastSequence, 0);
    assert.notEqual(imported.snapshot.dataId, seed.dataId);
    comparison.guess('autre');
    assert.equal(JSON.stringify(seed), before);
    assert.equal(source.result().state.attempts, 1);
    assert.equal(source.result().state.outcome, 'playing');
  }
});

test('unknown or inconsistent source saves cannot seed comparison; existing comparison takes priority', () => {
  const comparison = new ComparisonGame(classicData, semanticData, () => 0);
  const seed = standalone(classicData).guess('astre').snapshot;
  for (const bad of [{ ...seed, dataId: 'FOREIGN' }, { ...seed, spaceId: 'FOREIGN' },
                     { ...seed, targetWord: 'autre' }, { ...seed, entries: [{ index: 999, kind: 'guess' }] }]) {
    const result = comparison.start(null, bad);
    assert.equal(result.imported, false);
    assert.equal(result.state.attempts, 0);
  }
  comparison.start(null, seed); comparison.guess('comète');
  const saved = comparison.result().snapshot;
  const restored = comparison.start(saved, standalone(semanticData, 2).guess('soleil').snapshot);
  assert.equal(restored.restored, true);
  assert.equal(restored.imported, false);
  assert.equal(restored.state.attempts, 2);
  assert.equal(comparison.primary.target, 0);
});

test('one shared history preserves duplicate numbering; hints follow Classic without showing the answer', () => {
  const comparison = new ComparisonGame(classicData, semanticData, () => 0);
  comparison.start();
  const single = standalone(classicData);
  comparison.guess('astre'); single.guess('astre');
  const hint = comparison.hint(), expected = single.hint();
  assert.equal(hint.state.entries.at(-1).word, expected.state.entries.at(-1).word);
  assert.equal(hint.state.entries.at(-1).kind, 'hint');
  assert.notEqual(hint.state.entries.at(-1).word, 'étoile');
  const recall = comparison.guess(' ASTRE ');
  assert.equal(recall.state.entries.length, 2);
  assert.equal(recall.state.lastSequence, 0);
  assert.equal(recall.state.attempts, 1);
  assert.equal(recall.state.hints, 1);
  assert.throws(() => comparison.guess('inconnu'), /dictionnaire/);
  assert.equal(comparison.result().state.attempts, 1);
});

test('win, give-up, finished imports, restore and new game expose the two actual ordered neighbor lists', () => {
  const comparison = new ComparisonGame(classicData, semanticData, () => 0);
  comparison.start();
  const won = comparison.guess('étoile');
  assert.equal(won.state.outcome, 'won');
  assert.equal(won.state.entries[0].temperature, 100);
  assert.equal(won.state.entries[0].semantic.temperature, 100);
  assert.equal(won.state.entries[0].semantic.progression, 1000);
  const restored = comparison.start(won.snapshot);
  assert.deepEqual(restored.state, won.state);
  assert.throws(() => comparison.hint(), /terminée/);
  comparison.start();
  const lost = comparison.giveUp();
  const classic = standalone(classicData), semantic = standalone(semanticData);
  assert.deepEqual(lost.state.neighbors, classic.giveUp().state.neighbors);
  assert.deepEqual(lost.state.semanticNeighbors, semantic.giveUp().state.neighbors);
  const imported = comparison.start(null, classic.result().snapshot);
  assert.equal(imported.imported, true);
  assert.equal(imported.state.outcome, 'given-up');
  assert.deepEqual(imported.state.semanticNeighbors, lost.state.semanticNeighbors);
  const fresh = comparison.start();
  assert.equal(fresh.state.outcome, 'playing');
  assert.equal(fresh.state.entries.length, 0);
  assert.equal(fresh.state.neighbors.length, 0);
  assert.equal(fresh.state.semanticNeighbors.length, 0);
});

test('mismatched vocabularies or target pools are rejected instead of comparing different mysteries', () => {
  assert.throws(() => new ComparisonGame(classicData, { ...semanticData, words: [...words].reverse() }), /mêmes mots/);
  assert.throws(() => new ComparisonGame(classicData, { ...semanticData, targets: [0] }), /mêmes mots/);
});
