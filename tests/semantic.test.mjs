import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeSemanticRecipe, semanticScores, validateSemanticNorms } from '../public/assets/semantic.js';
import { Game } from '../public/assets/engine.js';

const words = ['automobile', 'voiture', 'thé', 'tasse', 'seul'];
const dimensions = 2;
const vectors = Float32Array.from([1, 0, 0.6, 0.8, 0, 1, -0.8, 0.6, -1, 0]);
const links = [[1], [0], [3], [2], []];
function materialized() {
  const weight = Math.fround(0.35);
  return words.map((_, i) => Array.from({ length: dimensions }, (_, d) =>
    (links[i].length ? 1 - weight : 1) * vectors[i * dimensions + d] +
    (links[i].length ? weight * vectors[links[i][0] * dimensions + d] : 0)));
}
function binary() {
  const edges = 4;
  const buffer = new ArrayBuffer(16 + (words.length + 1) * 4 + edges * 8 + words.length * 8);
  const view = new DataView(buffer);
  view.setUint32(0, 0x3153584c, true); view.setUint32(4, words.length, true);
  view.setUint32(8, edges, true); view.setUint32(12, dimensions, true);
  let position = 16;
  for (const value of [0, 1, 2, 3, 4, 4]) { view.setUint32(position, value, true); position += 4; }
  for (const value of [1, 0, 3, 2]) { view.setUint32(position, value, true); position += 4; }
  for (let i = 0; i < edges; i++, position += 4) view.setFloat32(position, 0.35, true);
  for (const row of materialized()) { view.setFloat64(position, Math.hypot(...row), true); position += 8; }
  return buffer;
}
const classicData = { id: 'CLASSIC', spaceId: 'a'.repeat(24), words, vectors, dimensions, targets: [0] };
function semanticData() {
  return { ...classicData, id: 'SEMANTIC', spaceId: 'b'.repeat(24),
    semanticRecipe: decodeSemanticRecipe(binary(), words.length, dimensions) };
}

test('sparse scoring equals explicit cosines of the modified vectors for every target and word', () => {
  const recipe = decodeSemanticRecipe(binary(), words.length, dimensions);
  const rows = materialized();
  for (let target = 0; target < words.length; target++) {
    const scores = semanticScores(vectors, dimensions, target, recipe);
    for (let i = 0; i < words.length; i++) {
      const expected = 100 * rows[i].reduce((sum, value, d) => sum + value * rows[target][d], 0) /
        (Math.hypot(...rows[i]) * Math.hypot(...rows[target]));
      assert.ok(Math.abs(scores[i] - expected) < 1e-11, `${target}/${i}`);
    }
  }
});

test('semantic scoring strengthens a lexical link without changing classic scores or original bytes', () => {
  const before = vectors.slice();
  const classic = new Game(classicData, () => 0); classic.start();
  const scores = classic.scores.slice();
  const semantic = new Game(semanticData(), () => 0); semantic.start();
  assert.ok(semantic.scores[1] > classic.scores[1] + 20);
  assert.deepEqual(vectors, before);
  assert.deepEqual(classic.scores, scores);
  assert.equal(semantic.scores[0], 100);
  assert.equal(semantic.ranks[0], 1000);
  assert.equal(semantic.guess('voiture').state.attempts, 1);
});

test('separate identities prevent a classic save from becoming a semantic game; semantic hints and saves restore', () => {
  const classic = new Game(classicData, () => 0); classic.start();
  const old = classic.guess('voiture').snapshot;
  const semantic = new Game(semanticData(), () => 0);
  assert.equal(semantic.start(old).restored, false);
  assert.equal(semantic.result().state.attempts, 0);
  semantic.guess('voiture');
  const result = semantic.hint();
  assert.equal(result.state.hints, 1);
  assert.notEqual(result.state.entries.at(-1).word, 'automobile');
  const replay = new Game(semanticData(), () => 0);
  assert.equal(replay.start(result.snapshot).restored, true);
  assert.deepEqual(replay.result().state, result.state);
  assert.equal(replay.guess('automobile').state.outcome, 'won');
  assert.equal(classic.result().state.outcome, 'playing');
});

test('malformed recipes fail on bounds, duplicate/self edges, excessive mixing, norms and truncation', () => {
  const mutations = [
    view => view.setUint32(4, 999, true),
    view => view.setUint32(20, 33, true),
    view => view.setUint32(40, 0, true),
    view => view.setFloat32(56, 0.6, true),
    view => view.setFloat64(72, NaN, true),
  ];
  for (const change of mutations) {
    const buffer = binary(); change(new DataView(buffer));
    assert.throws(() => decodeSemanticRecipe(buffer, words.length, dimensions), /mode Sens/);
  }
  assert.throws(() => decodeSemanticRecipe(binary().slice(0, -1), words.length, dimensions), /mode Sens/);
  const recipe = decodeSemanticRecipe(binary(), words.length, dimensions);
  recipe.norms[0] -= 0.1;
  assert.throws(() => semanticScores(vectors, dimensions, 0, recipe), /mode Sens/);
});

test('every exported norm is checked against the actual shared vectors before caching', () => {
  const recipe = decodeSemanticRecipe(binary(), words.length, dimensions);
  validateSemanticNorms(vectors, dimensions, recipe);
  recipe.norms[4] = 0.9;
  assert.throws(() => validateSemanticNorms(vectors, dimensions, recipe), /mode Sens/);
});
