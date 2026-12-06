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

test('FFXIV restores a retired mystery, renamed hints and guesses whose senses were merged', () => {
  const entities = ['Pictomancien', 'Palette soustractive', 'Sahuagin', 'Archer']
    .map((label, index) => ({ id: String(index), libelle_fr: label, libelle_fr_confirme: true, type: 'terme' }));
  const aliases = entities.map(entity => ({ normalise: entity.libelle_fr.toLowerCase(), entites: [entity.id] }));
  aliases.push({ normalise: 'subtractive palette', entites: ['1'] }, { normalise: 'sahagin', entites: ['2'] });
  const catalogue = { entities, aliases, candidates: ['3'], redirects: { retiredSahagin: '2' },
    previousCandidates: ['0'], previousLabels: { 1: 'Subtractive palette' } };
  const game = new FfxivGame({ catalogue, temperature: (a, b) => a === b ? 10000 : 9400 - Math.max(a, b) });
  const previous = { schemaVersion: 2, target: '0', outcome: 'playing', lastSequence: 1, entries: [
    { text: 'Subtractive palette', entityId: '1', kind: 'hint' },
    { text: 'Sahagin', entityId: 'retiredSahagin', kind: 'guess' },
    { text: 'Sahagin', entityId: '2', kind: 'guess' },
  ] };
  const { state, snapshot } = game.start(previous);
  assert.equal(snapshot.target, '0');
  assert.equal(state.hints, 1);
  assert.equal(state.attempts, 2);
  assert.equal(state.tableEntries.length, 2);
  assert.equal(state.entries[state.lastSequence].attempt, 1);
  assert.equal(state.entries[0].word, 'Subtractive palette');
  assert.deepEqual(game.start(snapshot).snapshot, snapshot);
  assert.equal(game.guess('Pictomancien').state.outcome, 'won');
  assert.equal(game.start().snapshot.target, '3');
});

test('FFXIV restores a hint that only became a target alias after an identity merge', () => {
  const catalogue = {
    entities: [{ id: 'target', libelle_fr: 'Sahuagin', libelle_fr_confirme: true },
      { id: 'neighbor', libelle_fr: 'Sastasha', libelle_fr_confirme: true }],
    aliases: [{ normalise: 'sahuagin', entites: ['target'] }, { normalise: 'sahagin', entites: ['target'] },
      { normalise: 'sastasha', entites: ['neighbor'] }],
    candidates: ['target'], redirects: { old: 'target' }, previousLabels: { old: 'Sahagin' },
  };
  const game = new FfxivGame({ catalogue, temperature: () => 8500 });
  const previous = { schemaVersion: 2, target: 'target', outcome: 'playing', lastSequence: 0,
    entries: [{ text: 'Sahagin', entityId: 'old', kind: 'hint' }] };
  const { state, snapshot } = game.start(previous);
  assert.equal(state.hints, 1);
  assert.equal(state.outcome, 'playing');
  assert.deepEqual(game.start(snapshot).snapshot, snapshot);
  assert.equal(game.guess('Sahuagin').state.outcome, 'won');
});

function makeGameWithFilters() {
  const entities = [
    { id: 'pct', libelle_fr: 'Pictomancien', type: 'profession' },
    { id: 'bow', libelle_fr: 'Arc', type: 'objet' },
    { id: 'archer', libelle_fr: 'Archer', type: 'profession' },
    { id: 'sastasha', libelle_fr: 'Sastasha', type: 'instance' },
  ];
  const aliases = entities.map(entity => ({ normalise: entity.libelle_fr.toLowerCase(), entites: [entity.id] }));
  const catalogue = {
    entities, aliases, candidates: ['pct', 'sastasha'],
    previousAliases: [{ normalise: 'pct', entites: ['pct'] }, { normalise: 'arc', entites: ['archer', 'bow'] }],
    expansions: [
      { id: 'arr', label: 'A Realm Reborn', candidates: ['sastasha'] },
      { id: 'dawntrail', label: 'Dawntrail', candidates: ['pct'] },
    ],
  };
  return new FfxivGame({ catalogue, temperature: () => 8500 }, () => 0);
}

test('FFXIV restores retired job abbreviations and still accepts a word with the same spelling', () => {
  const game = makeGameWithFilters();
  const previous = { schemaVersion: 2, target: 'pct', outcome: 'playing', entries: [
    { text: 'ARC', entityId: 'archer', kind: 'guess' },
    { text: 'PCT', entityId: 'pct', kind: 'guess' },
  ] };
  const { snapshot, state } = game.start(previous);
  assert.deepEqual(snapshot.entries, previous.entries);
  assert.equal(state.entries[1].temperature, 99.99);
  assert.throws(() => game.guess('PCT'), /absente du dictionnaire/);
  assert.throws(() => game.guess('ARC', 'archer'), /Sens incompatible/);
  assert.equal(game.guess('ARC').snapshot.entries.at(-1).entityId, 'bow');
  assert.equal(game.guess('Pictomancien').state.outcome, 'won');
});

test('FFXIV filters new mysteries by expansion and restores a mystery outside the selected pool', () => {
  const game = makeGameWithFilters();
  assert.equal(game.start(null, 'arr').snapshot.target, 'sastasha');
  const { snapshot } = game.guess('Pictomancien');
  assert.equal(snapshot.entries[0].entityId, 'pct');
  assert.deepEqual(game.start(snapshot, 'dawntrail').snapshot, snapshot);
  assert.equal(game.start(null, 'dawntrail').snapshot.target, 'pct');
  assert.equal(game.start(null, 'unknown').snapshot.target, 'pct');
});
