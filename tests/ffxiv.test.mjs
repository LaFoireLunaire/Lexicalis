import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { FfxivGame } from '../public/ffxiv/game.js';

async function publishedCatalogue() {
  const directory = new URL('../public/ffxiv/data/', import.meta.url);
  const manifest = JSON.parse(await readFile(new URL('manifest.json', directory), 'utf8'));
  return JSON.parse(await readFile(new URL(manifest.files.catalogue.url, directory), 'utf8'));
}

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
  assert.deepEqual(state.entries.map(entry => entry.word), ['Palette soustractive', 'Sahuagin', 'Sahuagin']);
  assert.deepEqual(snapshot.entries, previous.entries);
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

function makeGameWithArticles(draw = 0) {
  const catalogue = {
    entities: [{ id: 'amon', libelle_fr: 'Amon' },
      { id: 'dedale', libelle_fr: 'Dédale antique', formes_reference_fr: ['Dédale antique', 'Le Dédale antique'] }],
    aliases: [{ normalise: 'amon', entites: ['amon'] }, { normalise: 'dedale antique', entites: ['dedale'] },
      { normalise: 'le dedale antique', entites: ['dedale'] }, { normalise: 'labyrinth of the ancients', entites: ['dedale'] }],
    candidates: ['amon', 'dedale'], redirects: { 'le-dedale': 'dedale' }, previousLabels: { 'le-dedale': 'Le Dédale antique' },
  };
  return new FfxivGame({ catalogue, temperature: (a, b) => a === b ? 10000 : 8500 }, () => draw);
}

test('FFXIV shows reference labels and recalls equivalent spellings without changing the winning forms', () => {
  const game = makeGameWithArticles();
  game.start();
  const guess = game.guess('Labyrinth of the Ancients');
  assert.equal(guess.state.entries[0].word, 'Dédale antique');
  assert.equal(guess.snapshot.entries[0].text, 'Labyrinth of the Ancients');
  assert.deepEqual(game.start(guess.snapshot), guess);
  assert.deepEqual(game.guess('Le Dédale antique'), guess);
  assert.deepEqual(game.guess('Dédale antique'), guess);

  const previous = { ...guess.snapshot, lastSequence: 1, entries: [
    ...guess.snapshot.entries, { text: 'Le Dédale antique', entityId: 'dedale', kind: 'guess' },
  ] };
  const restored = game.start(previous);
  assert.deepEqual(restored.snapshot, previous);
  assert.equal(restored.state.attempts, 2);
  assert.equal(restored.state.tableEntries.length, 1);
  assert.equal(game.guess('Dédale antique').state.lastSequence, 0);
  assert.deepEqual(game.giveUp().state.neighbors.map(row => row.word), ['Amon', 'Dédale antique']);

  const target = makeGameWithArticles(1);
  for (const word of ['Dédale antique', 'Le Dédale antique']) {
    target.start();
    const alias = target.guess('Labyrinth of the Ancients').state.entries[0];
    assert.equal(alias.word, 'Labyrinth of the Ancients');
    assert.equal(alias.temperature, 99.99);
    const won = target.guess(word);
    assert.equal(won.state.outcome, 'won');
    assert.equal(won.state.entries[1].temperature, 100);
    assert.deepEqual(target.start(won.snapshot).state, won.state);
  }
});

test('FFXIV displays full grand company names from A Realm Reborn', async () => {
  const catalogue = await publishedCatalogue();
  const game = new FfxivGame({ catalogue, temperature: (a, b) => a === b ? 10000 : 8500 }, () => 0);
  const { snapshot: initial } = game.start(null, 'arr');
  assert.equal(initial.expansionLimit, 'arr');

  const companies = [
    ['Ordre des Deux Vipères', "L'Ordre des Deux Vipères"],
    ['Maelstrom', 'Le Maelstrom'],
    ['Immortels', 'Les Immortels'],
  ];
  for (const [shortName, fullName] of companies) {
    const result = game.guess(shortName);
    assert.equal(result.state.entries[result.state.lastSequence].word, fullName);
    assert.deepEqual(game.guess(fullName), result);
  }

  const { entite_id: companyId } = game.resolver.resolve('Immortels');
  const { state } = game.start({ ...initial, lastSequence: 0, entries: [
    { text: 'Immortels', entityId: companyId, kind: 'hint' },
  ] });
  assert.equal(state.hints, 1);
  assert.equal(state.entries[0].word, 'Les Immortels');
});

test('FFXIV accepts either Aurum title and resolves Galuf from Heavensward', async () => {
  const catalogue = await publishedCatalogue();
  const game = new FfxivGame({ catalogue, temperature: (a, b) => a === b ? 10000 : 8500 }, () => 0);
  const dungeon = "Le Val d'Aurum";
  const target = catalogue.entities.find(entity => entity.libelle_fr === dungeon).id;
  const { snapshot } = game.start(null, 'arr');
  for (const form of [dungeon, 'Val d’Aurum']) {
    game.start({ ...snapshot, target });
    assert.throws(() => game.guess('Galuf'), /hors du vocabulaire/);
    const { state } = game.guess(form);
    assert.equal(state.outcome, 'won');
    assert.equal(state.answer, dungeon);
    assert.equal(state.entries[0].temperature, 100);
  }

  game.start(null, 'heavensward');
  const { state } = game.guess('Galuf');
  assert.equal(state.attempts, 1);
  assert.equal(state.entries[0].word, 'Galuf Baldesion');
  const recalled = game.guess('Galuf Baldesion').state;
  assert.equal(recalled.attempts, 1);
  assert.equal(recalled.lastSequence, 0);
});

test('FFXIV scopes the revised peoples and restores retired Ao Ra clan forms', async () => {
  const catalogue = await publishedCatalogue();
  const game = new FfxivGame({ catalogue, temperature: (a, b) => a === b ? 10000 : 8500 }, () => 0);
  game.start(null, 'arr');
  assert.equal(game.guess('Lalafell').state.entries[0].word, 'Lalafell');
  assert.throws(() => game.guess('Gnath'), /hors du vocabulaire/);
  assert.throws(() => game.guess('Nain'), /hors du vocabulaire/);
  assert.throws(() => game.guess('Hanu Hanu'), /hors du vocabulaire/);
  game.start(null, 'shadowbringers');
  assert.equal(game.guess('Nain').state.entries[0].word, 'Nain');
  game.start(null, 'dawntrail');
  assert.equal(game.guess('Hanu Hanu').state.entries[0].word, 'Hanu Hanu');

  const { snapshot } = game.start(null, 'heavensward');
  const entries = [{ text: 'Ao Ra Raen', kind: 'guess' }, { text: 'Ao Ra Xaela', kind: 'hint' }]
    .map(entry => ({ ...entry, entityId: Object.keys(catalogue.previousLabels)
      .find(id => catalogue.previousLabels[id] === entry.text) }));
  const previous = { ...snapshot, entries, lastSequence: 1 };
  const restored = game.start(previous);
  assert.deepEqual(restored.snapshot, previous);
  assert.deepEqual(restored.state.entries.map(entry => entry.word), ['Raen', 'Xaela']);
  assert.equal(restored.state.attempts, 1);
  assert.equal(restored.state.hints, 1);
  for (const { text } of entries) assert.throws(() => game.guess(text), /absente du dictionnaire/);
  const recalled = game.guess('Raen').state;
  assert.equal(recalled.attempts, 1);
  assert.equal(recalled.lastSequence, 0);
  assert.ok(game.giveUp().state.neighbors.every(row => !entries.some(entry => entry.text === row.word)));
});

test('FFXIV leaves job actions out of new games and restores saved action entries', async () => {
  const catalogue = await publishedCatalogue();
  const retired = new Set(catalogue.retiredJobActions);
  const retiredNames = new Set(catalogue.entities.filter(entity => retired.has(entity.id)).map(entity => entity.libelle_fr));
  for (const action of ['Miracle', 'Arts ténébreux', 'Palette soustractive', 'Ferrage']) {
    assert.ok(retiredNames.has(action), action);
  }
  assert.ok(catalogue.candidates.every(id => !retired.has(id)));
  for (const group of catalogue.expansions) {
    assert.ok([...group.entries, ...group.candidates].every(id => !retired.has(id)));
  }

  const game = new FfxivGame({ catalogue, temperature: (a, b) => a === b ? 10000 : 8500 }, () => 0);
  for (const expansion of ['', 'arr']) {
    game.start(null, expansion);
    assert.throws(() => game.guess('Miracle'), /hors du vocabulaire/);
    assert.throws(() => game.guess('Palete soustractive'),
      error => error.message.includes('absente du dictionnaire') && !error.suggestion);
    assert.equal(game.guess('Soin').state.attempts, 1);
    assert.equal(game.guess('Rempart').state.attempts, 2);
    const hint = game.hint().snapshot.entries.at(-1);
    assert.ok(!retired.has(hint.entityId));
    assert.ok(game.giveUp().state.neighbors.every(row => !retiredNames.has(row.word)));
  }

  const miracle = catalogue.entities.find(entity => entity.libelle_fr === 'Miracle').id;
  const initial = game.start().snapshot;
  const olderHint = { ...initial, lastSequence: 0, entries: [{ text: 'Miracle', entityId: miracle, kind: 'hint' }] };
  assert.deepEqual(game.start(olderHint).snapshot, olderHint);
  assert.equal(game.start({ ...initial, target: miracle }).snapshot.target, miracle);
  assert.equal(game.guess('Miracle').state.outcome, 'won');
  game.start();
  assert.throws(() => game.guess('Miracle'), /hors du vocabulaire/);
});

test('FFXIV restores a game whose target and earlier proposal were later merged as article forms', () => {
  const old = { schemaVersion: 2, target: 'le-dedale', outcome: 'playing', lastSequence: 0,
    entries: [{ text: 'Dédale antique', entityId: 'dedale', kind: 'guess' }] };
  const game = makeGameWithArticles();
  const ongoing = game.start(old);
  assert.equal(ongoing.snapshot.target, 'dedale');
  assert.equal(ongoing.state.outcome, 'playing');
  assert.equal(ongoing.state.entries[0].temperature, 99.99);
  assert.equal(ongoing.state.entries[0].targetAlias, false);
  const won = game.guess('Dédale antique');
  assert.equal(won.state.outcome, 'won');
  assert.equal(won.state.attempts, 2);
  assert.deepEqual(game.start(won.snapshot).state, won.state);

  const hint = game.start({ ...old, entries: [{ ...old.entries[0], kind: 'hint' }] });
  assert.equal(hint.state.hints, 1);
  assert.deepEqual(game.start(hint.snapshot).state, hint.state);
  const earlierWin = game.start({ ...old, outcome: 'won', lastSequence: 1,
    entries: [...old.entries, { text: 'Le Dédale antique', entityId: 'le-dedale', kind: 'guess' }] });
  assert.equal(earlierWin.state.outcome, 'won');
  assert.deepEqual(earlierWin.state.entries.map(row => row.temperature), [99.99, 100]);
});

test('FFXIV suggests accepted spellings for close typos without playing the correction', () => {
  const game = makeGameWithArticles(1);
  const starting = game.start();
  assert.throws(() => game.guess('Le Dedal anitqeu'), { suggestion: 'Le Dédale antique' });
  assert.throws(() => game.guess('labyrint of the anciens'), { suggestion: 'labyrinth of the ancients' });
  assert.deepEqual(game.result(), starting);
  const won = game.guess('Le Dédale antique');
  assert.equal(won.state.outcome, 'won');
  assert.equal(won.state.attempts, 1);
});

test('FFXIV declines corrections when several spellings are equally close', () => {
  const game = makeGame();
  const { snapshot } = game.start();
  assert.throws(() => game.guess('Terme 9x'), { suggestion: null });
  assert.deepEqual(game.result().snapshot, snapshot);
});

function makeGameWithFilters(draw = 0) {
  const entities = [
    { id: 'pct', libelle_fr: 'Pictomancien', type: 'profession' },
    { id: 'bow', libelle_fr: 'Arc', type: 'objet' },
    { id: 'archer', libelle_fr: 'Archer', type: 'profession' },
    { id: 'sastasha', libelle_fr: 'Sastasha', type: 'instance' },
    { id: 'ishgard', libelle_fr: 'Ishgard', type: 'lieu' },
    { id: 'hien', libelle_fr: 'Hien', type: 'personnage' },
    { id: 'unclassified', libelle_fr: 'Vocabulaire', type: 'concept' },
  ];
  const aliases = entities.map(entity => ({ normalise: entity.libelle_fr.toLowerCase(), entites: [entity.id] }));
  aliases.push({ normalise: 'portail', entites: ['sastasha', 'ishgard', 'pct'] });
  const catalogue = {
    entities, aliases, candidates: ['pct', 'sastasha', 'ishgard', 'hien'],
    previousAliases: [{ normalise: 'pct', entites: ['pct'] }, { normalise: 'arc', entites: ['archer', 'bow'] }],
    expansions: [
      { id: 'arr', label: 'A Realm Reborn', candidates: ['sastasha'], entries: ['sastasha', 'bow', 'archer'] },
      { id: 'heavensward', label: 'Heavensward', candidates: ['ishgard'], entries: ['ishgard'] },
      { id: 'stormblood', label: 'Stormblood', candidates: ['hien'], entries: ['hien'] },
      { id: 'dawntrail', label: 'Dawntrail', candidates: ['pct'], entries: ['pct'] },
    ],
  };
  return new FfxivGame({ catalogue, temperature: (a, b) => a === b ? 10000 : 8500 }, () => draw);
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

test('FFXIV draws new mysteries from the chosen and earlier expansions', () => {
  const game = makeGameWithFilters();
  const { snapshot } = game.start(null, 'arr');
  assert.equal(snapshot.target, 'sastasha');
  assert.equal(snapshot.expansionLimit, 'arr');
  assert.equal(game.start(snapshot, 'stormblood').snapshot.expansionLimit, 'stormblood');
  for (const [draw, target] of ['sastasha', 'ishgard', 'hien'].entries()) {
    assert.equal(makeGameWithFilters(draw).start(null, 'stormblood').snapshot.target, target);
  }
  assert.equal(game.start(null, 'unknown').snapshot.target, 'pct');
});

test('FFXIV restricts guesses, ambiguous senses, hints and neighbors to the same vocabulary', () => {
  const game = makeGameWithFilters();
  const { snapshot } = game.start(null, 'stormblood');
  assert.throws(() => game.guess('Pictomancien'), /hors du vocabulaire/);
  assert.throws(() => game.guess('Vocabulaire'), /hors du vocabulaire/);
  assert.throws(() => game.guess('Portail', 'pct'), /hors du vocabulaire/);
  assert.deepEqual(game.result().snapshot, snapshot);
  assert.deepEqual(game.guess('Portail').choices.map(choice => choice.id), ['sastasha', 'ishgard']);
  for (const [word, id] of [['Arc', 'bow'], ['Ishgard', 'ishgard'], ['Hien', 'hien']]) {
    assert.equal(game.guess(word).snapshot.entries.at(-1).entityId, id);
  }
  assert.equal(game.hint().snapshot.entries.at(-1).entityId, 'archer');
  const { neighbors } = game.giveUp().state;
  assert.deepEqual(neighbors.map(row => row.word), ['Sastasha', 'Arc', 'Archer', 'Ishgard', 'Hien']);
  assert.deepEqual(neighbors.map(row => row.progression), [1000, 800, 600, 400, 200]);

  game.start(null, 'arr');
  assert.equal(game.guess('Portail').snapshot.entries[0].entityId, 'sastasha');
});

test('FFXIV saves the active expansion independently of the choice for the next game', () => {
  const game = makeGameWithFilters();
  game.start(null, 'stormblood');
  const { snapshot } = game.guess('Arc');
  assert.deepEqual(game.start(snapshot, 'dawntrail').snapshot, snapshot);
  assert.throws(() => game.guess('Pictomancien'), /hors du vocabulaire/);
  assert.equal(game.guess('Hien').snapshot.expansionLimit, 'stormblood');

  game.start();
  const legacy = game.guess('Vocabulaire');
  assert.deepEqual(game.start(legacy.snapshot, 'stormblood').snapshot, legacy.snapshot);
  assert.equal(game.guess('Pictomancien').state.outcome, 'won');
});

test('FFXIV spelling suggestions use the active expansion even for a restored out-of-scope target', () => {
  const game = makeGameWithFilters();
  const { snapshot } = game.start(null, 'arr');
  assert.throws(() => game.guess('Satsasha'), { suggestion: 'Sastasha' });
  assert.throws(() => game.guess('Pictomancine'), { suggestion: null });
  assert.throws(() => game.guess('Portial'), { suggestion: 'portail' });
  assert.equal(game.guess('portail').snapshot.entries[0].entityId, 'sastasha');

  const restored = game.start({ ...snapshot, target: 'pct' }, 'arr');
  assert.equal(restored.snapshot.target, 'pct');
  assert.throws(() => game.guess('Pictomancine'), { suggestion: null });
  assert.equal(game.guess('Pictomancien').state.outcome, 'won');

  game.start(null, 'dawntrail');
  assert.throws(() => game.guess('Pictomancine'), { suggestion: 'Pictomancien' });
});
