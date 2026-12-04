import test from 'node:test';
import assert from 'node:assert/strict';
import { MotusGame, normalizeMotusWord, scoreMotusGuess } from '../public/assets/motus-engine.js';

const words = ['banane', 'cabane', 'canard', 'ananas', 'orange', 'cerise', 'pirate', 'étoile',
  'planète', 'ordinateur', 'contrôleur', 'pêches', 'été', 'électroaimant'];
const dataset = () => ({ id: 'MOTUS-UNIT-FIXTURE', words, targets: [0],
  ranking: words.map((_, i) => i).filter(i => i !== 11) });
function started(data = dataset()) { const game = new MotusGame(data, () => 0); game.start(); return game; }

test('Motus normalizes case, accents, combining marks and French ligatures', () => {
  assert.equal(normalizeMotusWord('  e\u0301TOILE  '), 'ETOILE');
  assert.equal(normalizeMotusWord('cœur'), 'COEUR');
  assert.equal(normalizeMotusWord('æther'), 'AETHER');
  assert.equal(normalizeMotusWord('porte-monnaie'), 'PORTE-MONNAIE');
});
test('Motus reserves exact matches before marking misplaced repeated letters', () => {
  assert.deepEqual(scoreMotusGuess('banane', 'aaaaaa'), ['absent', 'correct', 'absent', 'correct', 'absent', 'absent']);
  assert.deepEqual(scoreMotusGuess('banane', 'cabane'), ['absent', 'correct', 'present', 'correct', 'correct', 'correct']);
});
test('Motus never allocates more misplaced occurrences than the answer contains', () => {
  assert.deepEqual(scoreMotusGuess('banane', 'ananas'), ['present', 'present', 'present', 'present', 'absent', 'absent']);
  assert.deepEqual(scoreMotusGuess('étoile', 'ETOILE'), Array(6).fill('correct'));
  assert.throws(() => scoreMotusGuess('banane', 'mot'), /même nombre/);
});
test('Motus initially reveals only the first letter, word length and six attempts', () => {
  const game = started();
  const { state } = game.result();
  assert.equal(state.firstLetter, 'B');
  assert.equal(state.length, 6);
  assert.equal(state.maxAttempts, 6);
  assert.equal(state.answer, null);
  assert.equal(state.attempts, 0);
  assert.deepEqual(state.entries, []);
  assert.equal(state.outcome, 'playing');
});
test('Motus rejects empty, wrong-length, unknown and excluded inflected forms without changing the save', () => {
  const game = started();
  const before = game.result();
  for (const word of ['', 'mot', 'bananes', 'abcdef', 'pêches', 'l étoi']) {
    assert.throws(() => game.guess(word));
    assert.deepEqual(game.result(), before);
  }
});
test('Motus accepts a same-length dictionary word with a different first letter', () => {
  const game = started();
  const result = game.guess('  CABÂNE ');
  assert.equal(result.state.attempts, 1);
  assert.equal(result.state.entries[0].word, 'CABANE');
  assert.deepEqual(result.state.entries[0].marks, scoreMotusGuess('banane', 'cabane'));
  assert.equal(result.state.answer, null);
  const before = game.result();
  assert.throws(() => game.guess('cabane'), /déjà/);
  assert.deepEqual(game.result(), before);
});
test('Motus wins on a normalized exact guess and stops accepting proposals', () => {
  const game = started({ ...dataset(), targets: [7] });
  const result = game.guess('ETOILE');
  assert.equal(result.state.outcome, 'won');
  assert.equal(result.state.answer, 'étoile');
  assert.equal(result.state.attempts, 1);
  assert.deepEqual(result.state.entries[0].marks, Array(6).fill('correct'));
  assert.throws(() => game.guess('ETOILE'), /terminée/);
  assert.throws(() => game.giveUp(), /terminée/);
});
test('Motus reveals the answer after exactly six unsuccessful valid guesses', () => {
  const game = started();
  const guesses = ['cabane', 'canard', 'ananas', 'orange', 'cerise', 'pirate'];
  for (const [index, word] of guesses.entries()) {
    const result = game.guess(word);
    assert.equal(result.state.attempts, index + 1);
    assert.equal(result.state.outcome, index === 5 ? 'lost' : 'playing');
    assert.equal(result.state.answer, index === 5 ? 'banane' : null);
  }
  assert.throws(() => game.guess('banane'), /terminée/);
});
test('Motus can still win on its sixth guess', () => {
  const game = started();
  for (const word of ['cabane', 'canard', 'ananas', 'orange', 'cerise']) game.guess(word);
  assert.equal(game.guess('banane').state.outcome, 'won');
});
test('Motus giving up reveals the answer without adding a guess; new games clear the grid', () => {
  const game = started();
  game.guess('cabane');
  const result = game.giveUp();
  assert.equal(result.state.outcome, 'given-up');
  assert.equal(result.state.answer, 'banane');
  assert.equal(result.state.attempts, 1);
  assert.equal(game.start().state.attempts, 0);
  assert.equal(game.result().state.answer, null);
});
test('Motus saves restore guesses and outcomes and survive vocabulary reordering', () => {
  for (const outcome of ['playing', 'won', 'lost', 'given-up']) {
    const game = started();
    game.guess('cabane');
    if (outcome === 'won') game.guess('banane');
    if (outcome === 'given-up') game.giveUp();
    if (outcome === 'lost') for (const word of ['canard', 'ananas', 'orange', 'cerise', 'pirate']) game.guess(word);
    const saved = JSON.parse(JSON.stringify(game.result().snapshot));
    const reversed = [...words].reverse();
    const copy = new MotusGame({ id: 'NEW-MOTUS-FIXTURE', words: reversed,
      targets: [reversed.indexOf('banane')], ranking: reversed.map((_, i) => i).filter(i => reversed[i] !== 'pêches') });
    const restored = copy.start(saved);
    assert.ok(restored.restored);
    assert.deepEqual(restored.state, game.result().state);
  }
});
test('Motus restores a retired guess across successive reloads and refuses new submissions of it', () => {
  const previous = started({ ...dataset(), id: 'OLDER-MOTUS', ranking: words.map((_, i) => i) });
  const original = previous.guess('pêches');
  const game = new MotusGame(dataset(), () => 0);
  const restored = game.start(original.snapshot);
  assert.ok(restored.restored);
  assert.deepEqual(restored.state, original.state);
  assert.throws(() => game.guess('pêches'), /pas admis/);
  assert.deepEqual(game.result(), { state: restored.state, snapshot: restored.snapshot });
  assert.deepEqual(new MotusGame(dataset()).start(restored.snapshot), restored);
});
test('Motus rejects inconsistent saves instead of restoring impossible rows', () => {
  const game = started();
  const good = game.result().snapshot;
  for (const bad of [null, { ...good, target: 'INCONNU' }, { ...good, entries: ['CABANE', 'CABANE'] },
    { ...good, entries: ['BANANE'], outcome: 'playing' }, { ...good, outcome: 'won' },
    { ...good, entries: ['CABANE'], outcome: 'lost' }, { ...good, entries: [null] },
    { ...good, entries: ['INVENT'] }]) {
    assert.equal(game.start(bad).restored, false);
    assert.equal(game.result().state.attempts, 0);
  }
});
test('Motus draws only eligible reference words, with six to ten normalized letters', () => {
  const data = dataset();
  const game = new MotusGame({ ...data, targets: words.map((_, i) => i) });
  assert.ok(!game.targets.includes('PECHES'));
  assert.ok(!game.targets.includes('ETE'));
  assert.ok(!game.targets.includes('ELECTROAIMANT'));
  assert.ok(game.targets.includes('ORDINATEUR'));
  assert.ok(game.targets.every(word => word.length >= 6 && word.length <= 10));
  assert.throws(() => new MotusGame({ id: 'EMPTY', words: ['été'], targets: [0] }), /aucun mot adapté/);
});
