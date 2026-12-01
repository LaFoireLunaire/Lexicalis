import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, normalizeWord, randomIndex } from '../public/assets/engine.js';

function dataset(count = 1005) {
  const words = Array.from({ length: count }, (_, i) => `mot${i}`);
  words[0] = 'étoile'; words[1] = 'astre'; words[2] = 'lune';
  const vectors = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const angle = (i / (count - 1)) * Math.PI;
    vectors[i * 2] = Math.cos(angle);
    vectors[i * 2 + 1] = Math.sin(angle);
  }
  return { id: 'fixture-math-only', words, vectors, dimensions: 2, targets: [0] };
}
function started(data = dataset()) { const game = new Game(data); game.start(); return game; }
function expand(data, id, extra = 'blog', spaceId = 'a'.repeat(24)) {
  const words = [...data.words, extra].sort();
  const old = new Map(data.words.map((word, index) => [word, index]));
  const vectors = new Float32Array(words.length * data.dimensions);
  for (const [index, word] of words.entries()) {
    const source = old.get(word);
    vectors.set(source === undefined ? [0.5, Math.sqrt(0.75)] :
      data.vectors.subarray(source * data.dimensions, (source + 1) * data.dimensions), index * data.dimensions);
  }
  return { id, words, vectors, dimensions: data.dimensions, spaceId,
    targets: data.targets.map(index => words.indexOf(data.words[index])) };
}

test('NFC, accents, case and surrounding whitespace are normalized without ambiguous substitution', () => {
  assert.equal(normalizeWord('  E\u0301TOILE  '), 'étoile');
  assert.notEqual(normalizeWord('etoile'), 'étoile');
  assert.equal(normalizeWord(' deux   mots '), 'deux mots');
});
test('self is 100 and 1000, cold temperatures can be negative', () => {
  const game = started();
  assert.equal(game.scores[0], 100);
  assert.equal(game.ranks[0], 1000);
  assert.equal(game.scores[1004], -100);
  assert.equal(game.ranks[1004], 0);
  assert.equal(game.nearest.length, 1000);
  assert.equal(game.ranks[999], 1);
});
test('rank uses unrounded scores even when displayed temperatures are identical', () => {
  const game = started();
  assert.ok(game.scores[1] > game.scores[2]);
  assert.equal(game.scores[1].toFixed(2), game.scores[2].toFixed(2));
  assert.equal(game.ranks[1], 999);
  assert.equal(game.ranks[2], 998);
});
test('ties follow vocabulary order, target always first even for identical vectors', () => {
  const data = dataset();
  data.vectors.set([1, 0], 2); data.vectors.set([1, 0], 4);
  data.targets = [2];
  const game = started(data);
  assert.deepEqual(game.nearest.slice(0, 3), [2, 0, 1]);
});
test('cosine is symmetric', () => {
  const data = dataset();
  const a = started(data);
  const b = started({ ...data, targets: [340] });
  assert.equal(a.scores[340], b.scores[0]);
});
test('unknown, empty and duplicate guesses never increase attempts', () => {
  const game = started();
  assert.throws(() => game.guess(''), /Écrivez/);
  assert.throws(() => game.guess('etoile'), /dictionnaire/);
  const original = game.guess('  LUNE  ').state.entries[0];
  const before = game.guess('astre');
  const repeated = game.guess('lune');
  assert.equal(repeated.state.attempts, 2);
  assert.equal(repeated.state.lastSequence, 0);
  assert.deepEqual(repeated.state.entries, before.state.entries);
  assert.deepEqual(repeated.snapshot.entries, before.snapshot.entries);
  assert.deepEqual(repeated.state.entries[repeated.state.lastSequence], original);
});
test('winning and losing reveal true top 1000 and prohibit further guesses', () => {
  const game = started();
  const win = game.guess('E\u0301TOILE');
  assert.equal(win.state.outcome, 'won');
  assert.equal(win.state.answer, 'étoile');
  assert.equal(win.state.neighbors[0].progression, 1000);
  assert.equal(win.state.neighbors.length, 1000);
  assert.throws(() => game.hint(), /terminée/);
  game.start();
  const loss = game.giveUp();
  assert.equal(loss.state.outcome, 'given-up');
  assert.equal(loss.state.answer, 'étoile');
  assert.throws(() => game.guess('lune'), /terminée/);
});
test('hints advance, remain distinct, exclude answer, and are counted separately', () => {
  const game = started();
  let best = 0;
  for (let i = 0; i < 8; i++) {
    const result = game.hint();
    const entry = result.state.entries.at(-1);
    assert.notEqual(entry.word, 'étoile');
    if (best < 999) assert.ok(entry.progression > best);
    else assert.ok(entry.progression < 1000); // At rank 999 the next unused hint cannot be closer.
    best = entry.progression;
    assert.equal(result.state.attempts, 0);
    assert.equal(result.state.hints, i + 1);
    const repeated = game.guess(entry.word);
    assert.equal(repeated.state.hints, i + 1);
    assert.equal(repeated.state.attempts, 0);
    assert.deepEqual(repeated.state.entries, result.state.entries);
  }
});
test('hints advance by 100 until 800, then halve the remaining gap and cap at 999', () => {
  for (const [best, expected] of [[0, 100], [100, 200], [620, 720], [799, 899],
                                 [800, 900], [900, 950], [980, 990], [998, 999]]) {
    const game = started();
    // At zero, explicitly include a cold guess outside the top 1000.
    game.guess(game.words[game.ranks.indexOf(best)]);
    const result = game.hint();
    assert.equal(result.state.entries.at(-1).progression, expected, `best=${best}`);
    assert.equal(result.state.attempts, 1);
    assert.equal(result.state.hints, 1);
    assert.equal(result.state.outcome, 'playing');
  }
});
test('repeated hints use the best current progression including hints, also after restoration', () => {
  let game = started();
  const expected = [100, 200, 300, 400, 500, 600, 700, 800, 900, 950, 975, 988, 994, 997, 999];
  for (const [index, progression] of expected.entries()) {
    const result = game.hint();
    assert.equal(result.state.entries.at(-1).progression, progression);
    assert.equal(result.state.hints, index + 1);
    assert.equal(result.state.attempts, 0);
    if (index === 2) {
      game = new Game(dataset());
      const restored = game.start(JSON.parse(JSON.stringify(result.snapshot)));
      assert.ok(restored.restored);
      assert.deepEqual(restored.state, result.state);
    }
  }
  // The target stays excluded once the best available progression is known.
  assert.equal(game.hint().state.entries.at(-1).progression, 998);
});
test('fractional hint targets keep the existing vocabulary tie break without rounding first', () => {
  for (const swap of [false, true]) {
    const data = dataset();
    // Swap only the vectors at ranks 900 and 901 to reverse the tied words'
    // vocabulary order. Both are exactly 0.5 from the desired rank 900.5.
    if (swap) {
      const first = data.vectors.slice(99 * 2, 100 * 2);
      data.vectors.copyWithin(99 * 2, 100 * 2, 101 * 2);
      data.vectors.set(first, 100 * 2);
    }
    const game = started(data);
    game.guess(game.words[game.ranks.indexOf(801)]);
    assert.equal(game.hint().state.entries.at(-1).progression, swap ? 900 : 901);
  }
});
test('re-entering an earlier hint preserves its kind, order and counters', () => {
  const game = started();
  const hint = game.hint().state.entries[0];
  const before = game.guess('lune');
  const repeated = game.guess(hint.word);
  assert.equal(repeated.state.attempts, 1);
  assert.equal(repeated.state.hints, 1);
  assert.equal(repeated.state.lastSequence, 0);
  assert.deepEqual(repeated.state.entries, before.state.entries);
  assert.deepEqual(repeated.state.entries[repeated.state.lastSequence], hint);
  assert.equal(hint.kind, 'hint');
  assert.equal(hint.attempt, null);
});
test('exhausted hints do not reveal the target or mutate the game', () => {
  const game = started(dataset(3));
  game.hint(); game.hint();
  assert.throws(() => game.hint(), /déjà été découverts/);
  assert.equal(game.result().state.hints, 2);
  assert.equal(game.result().state.outcome, 'playing');
});
test('save and restore recalculate scores and preserve all entries, hints and outcome', () => {
  const game = started();
  game.guess('lune'); game.hint();
  const original = game.guess('étoile');
  const copy = new Game(dataset());
  const restored = copy.start(JSON.parse(JSON.stringify(original.snapshot)));
  assert.ok(restored.restored);
  assert.deepEqual(restored.state, original.state);
  assert.deepEqual(restored.snapshot, original.snapshot);
});
test('recalled entries survive reload and old or invalid selections fall back without losing the game', () => {
  const game = started();
  game.guess('lune'); game.guess('astre');
  const recalled = game.guess('  LUNE  ');
  const copy = new Game(dataset());
  const restored = copy.start(JSON.parse(JSON.stringify(recalled.snapshot)));
  assert.ok(restored.restored);
  assert.deepEqual(restored.state, recalled.state);
  for (const lastSequence of [undefined, null, -1, 1005, 0.5, '0']) {
    const fallback = copy.start({ ...recalled.snapshot, lastSequence });
    assert.ok(fallback.restored);
    assert.equal(fallback.state.attempts, 2);
    assert.equal(fallback.state.lastSequence, 1);
    assert.deepEqual(fallback.state.entries, recalled.state.entries);
  }
});
test('classic index-only saves migrate by verified old vocabulary without changing guesses or counters', () => {
  const data = dataset();
  const original = started(data);
  original.guess('lune'); original.guess('astre'); original.hint();
  const previous = original.guess('lune');
  const oldSave = { ...previous.snapshot };
  delete oldSave.spaceId; delete oldSave.targetWord;
  oldSave.entries = oldSave.entries.map(({ index, kind }) => ({ index, kind }));
  const expanded = expand(data, 'expanded-dataset');
  const game = new Game({ ...expanded, legacyVocabulary: { id: data.id, words: data.words } });
  const restored = game.start(oldSave);
  assert.ok(restored.restored);
  assert.equal(restored.state.attempts, 2);
  assert.equal(restored.state.hints, 1);
  assert.equal(restored.state.lastSequence, 0);
  assert.equal(restored.snapshot.targetWord, 'étoile');
  assert.equal(restored.snapshot.spaceId, expanded.spaceId);
  for (let i = 0; i < previous.state.entries.length; i++) {
    for (const key of ['word', 'temperature', 'attempt', 'kind']) {
      assert.equal(restored.state.entries[i][key], previous.state.entries[i][key]);
    }
  }
  assert.notEqual(restored.snapshot.target, oldSave.target);
  const added = game.guess('blog');
  assert.equal(added.state.outcome, 'playing');
  assert.equal(added.state.attempts, 3);
});
test('word-based saves survive later vocabulary changes only within the same vector space', () => {
  const firstData = expand(dataset(), 'first-expansion');
  const original = started(firstData);
  const previous = original.guess('lune');
  const nextData = expand(firstData, 'second-expansion', 'webcam');
  const restored = new Game(nextData).start(previous.snapshot);
  assert.ok(restored.restored);
  assert.equal(restored.state.entries[0].word, 'lune');
  assert.equal(restored.state.entries[0].temperature, previous.state.entries[0].temperature);
  const foreign = new Game({ ...nextData, spaceId: 'b'.repeat(24) }).start(previous.snapshot);
  assert.ok(foreign.reset);
  assert.equal(foreign.state.attempts, 0);
});
test('migration rejects missing legacy words and inconsistent saved names', () => {
  const data = dataset();
  const previous = started(data).guess('lune').snapshot;
  const expanded = expand(data, 'expanded');
  const missing = [...data.words]; missing[2] = 'absent';
  const reset = new Game({ ...expanded, legacyVocabulary: { id: data.id, words: missing } }).start(previous);
  assert.ok(reset.reset);
  const current = started(expanded).guess('lune').snapshot;
  assert.ok(new Game(expanded).start({ ...current, targetWord: 'astre' }).reset);
  assert.ok(new Game(expanded).start({ ...current, entries: [{ ...current.entries[0], word: 'astre' }] }).reset);
});
test('incompatible and malformed saves reset safely', () => {
  const game = started();
  const saved = game.guess('lune').snapshot;
  for (const invalid of [
    { ...saved, dataId: 'obsolete' }, { ...saved, target: -1 },
    { ...saved, entries: [{ index: 0, kind: 'hint' }] },
    { ...saved, entries: [...saved.entries, ...saved.entries] },
    { ...saved, outcome: 'won' }, { ...saved, entries: null },
  ]) {
    assert.ok(game.start(invalid).reset);
    assert.equal(game.entries.length, 0);
  }
});
test('random selection rejects biased tail values and can reach each target', () => {
  const draws = [0xffffffff, 2];
  assert.equal(randomIndex(3, () => draws.shift()), 2);
  for (let i = 0; i < 3; i++) assert.equal(randomIndex(3, () => i), i);
  assert.throws(() => randomIndex(0));
  const data = dataset(); data.targets = [0, 1, 2];
  for (let i = 0; i < 3; i++) {
    const game = new Game(data, () => i); game.start(); assert.equal(game.target, i);
  }
});
test('new game clears state and hints', () => {
  const game = started(); game.guess('lune'); game.hint();
  const fresh = game.start();
  assert.equal(fresh.state.attempts, 0);
  assert.equal(fresh.state.hints, 0);
  assert.equal(fresh.state.outcome, 'playing');
  assert.equal(fresh.state.answer, null);
  assert.equal(fresh.state.lastSequence, null);
});

test('inflected forms are refused without changing attempts, the last guess or the save', () => {
  const data = dataset(1005);
  data.words[1] = 'étoiles';
  data.ranking = Array.from({ length: 1004 }, (_, i) => i === 0 ? 0 : i + 1);
  const game = started(data);
  const before = game.guess('lune');
  assert.throws(() => game.guess('ÉTOILES'), /forme de référence/);
  assert.deepEqual(game.result(), before);
  assert.equal(game.ranks[2], 999);
  assert.ok(!game.nearest.includes(1));
  for (let i = 0; i < 10; i++) {
    assert.notEqual(game.hint().state.entries.at(-1).word, 'étoiles');
  }
  // Eligible words remain accepted even outside the nearest thousand.
  const cold = game.guess(data.words.at(-1));
  assert.equal(cold.state.entries.at(-1).progression, null);
});

test('historical inflected guesses survive restoration but cannot be proposed again', () => {
  const data = dataset();
  data.words[1] = 'étoiles';
  const previous = started(data).guess('étoiles');
  const ranking = Array.from({ length: data.words.length - 1 }, (_, i) => i === 0 ? 0 : i + 1);
  const game = new Game({ ...data, ranking });
  const restored = game.start(previous.snapshot);
  assert.ok(restored.restored);
  assert.equal(restored.state.entries[0].word, 'étoiles');
  assert.equal(restored.state.entries[0].temperature, previous.state.entries[0].temperature);
  assert.equal(restored.state.entries[0].attempt, 1);
  assert.equal(restored.state.entries[0].progression, null);
  assert.throws(() => game.guess('étoiles'), /forme de référence/);
  assert.deepEqual(game.result().snapshot, restored.snapshot);
});

test('a saved retired mystery outside the accepted pool can still be found', () => {
  const data = { ...dataset(), spaceId: 'a'.repeat(24), targets: [1] };
  const previous = started(data).guess('lune');
  const ranking = [0, 2, 3];
  const game = new Game({ ...data, id: 'strict-admission', targets: [0], ranking });
  assert.ok(game.start(previous.snapshot).restored);
  assert.equal(game.guess(data.words[1]).state.outcome, 'won');
});

test('independent feminine nouns and reference words ending in s remain admissible', () => {
  const data = dataset(5);
  data.words = ['frappe', 'offensive', 'temps', 'jouée', 'attaquants'];
  data.ranking = [0, 1, 2, 3];
  const game = started(data);
  for (const word of ['offensive', 'temps', 'jouée']) game.guess(word);
  assert.equal(game.result().state.attempts, 3);
  assert.throws(() => game.guess('attaquants'), /forme de référence/);
  assert.equal(game.guess('frappe').state.outcome, 'won');
});

test('a compatible saved verb can finish even when future draws allow only nouns and adjectives', () => {
  const data = { ...dataset(), spaceId: 'a'.repeat(24) };
  data.words[1] = 'courir'; data.targets = [1];
  const previous = started(data).guess('lune');
  const next = { ...data, id: 'canonical', targets: [0], ranking: [0, 2, 3, 4] };
  const game = new Game(next);
  const restored = game.start(previous.snapshot);
  assert.ok(restored.restored);
  assert.equal(restored.state.attempts, 1);
  assert.equal(game.wordInfo(1).progression, 1000);
  assert.equal(game.guess('courir').state.outcome, 'won');
  game.start();
  assert.equal(game.target, 0);
});

test('invalid ranking pools and draw targets outside the pool are rejected', () => {
  for (const ranking of [[], [0, 0], [0, -1], [0, 1005], [0, 0.5], [1, 2], {}]) {
    assert.throws(() => new Game({ ...dataset(), ranking }), /incompatibles/);
  }
});
