import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FfxivGame } from '../public/ffxiv/game.js';

function makeGame() {
  const entities = ['Pictomancien', 'Arc', 'Archer', ...Array.from({ length: 999 }, (_, i) => `Terme ${i}`)]
    .map((label, index) => ({ id: String(index), libelle_fr: label, libelle_fr_confirme: true, type: 'terme' }));
  const aliases = entities.map(entity => ({ normalise: entity.libelle_fr.toLowerCase(), entites: [entity.id] }));
  aliases[1].entites.push('2');
  aliases.push({ normalise: 'pct', entites: ['0'] });
  return new FfxivGame({ catalogue: { entities, aliases, candidates: ['0'], redirects: { old: '0' } },
    temperature: (a, b) => a === b ? 10000 : 10000 - Math.max(a, b) }, () => 0);
}

test('FFXIV uses the best previous hint after restoring a game', () => {
  const game = makeGame();
  game.start();
  const first = game.hint();
  assert.equal(first.state.entries[0].progression, 100);
  const restored = makeGame();
  restored.start(first.snapshot);
  const second = restored.hint();
  assert.deepEqual(second.state.entries.map(entry => entry.progression), [100, 200]);
  assert.equal(second.state.hints, 2);
  assert.equal(second.state.attempts, 0);
  assert.equal(second.state.answer, null);
});

test('FFXIV accepts distinct senses and recalls the original attempt for a repeated sense', () => {
  const game = makeGame();
  game.start();
  assert.deepEqual(game.guess('ARC').choices.map(choice => choice.id), ['1', '2']);
  assert.equal(game.guess('ARC', '1').state.entries[0].attempt, 1);
  assert.equal(game.guess('Arc', '2').state.attempts, 2);
  const recalled = game.guess('arc', '1');
  const { state } = makeGame().start(recalled.snapshot);
  assert.equal(state.attempts, 2);
  assert.equal(state.entries[state.lastSequence].attempt, 1);
  assert.equal(state.tableEntries.length, 2);
});

test('FFXIV restores revealed and won games from the previous save format', () => {
  const previous = { schemaVersion: 1, target: 'old', outcome: 'revealed', attempts: [{ text: 'PCT', entityId: 'old' }] };
  const game = makeGame();
  const revealed = game.start(previous);
  assert.equal(revealed.state.outcome, 'given-up');
  assert.equal(revealed.state.answer, 'Pictomancien');
  assert.equal(revealed.state.entries[0].temperature, 99.99);
  assert.equal(revealed.state.entries[0].progression, 999);
  assert.equal(revealed.snapshot.target, '0');
  const won = game.start({ ...previous, outcome: 'won',
    attempts: [...previous.attempts, { text: 'PICTOMANCIEN', entityId: '0' }] });
  assert.equal(won.state.outcome, 'won');
  assert.equal(won.state.attempts, 2);
  assert.equal(won.state.tableEntries.length, 1);
  assert.equal(won.state.tableEntries[0].progression, 1000);
});
