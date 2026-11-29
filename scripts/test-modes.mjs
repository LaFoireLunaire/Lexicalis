// Synthetic fixtures only. Actual Worker, IndexedDB, two saves and mode control.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const root = path.resolve(import.meta.dirname, '../public');
const count = 1005, dimensions = 500;
const words = Array.from({ length: count }, (_, i) => `mot${i}`);
words[0] = 'étoile'; words[1] = 'astre'; words[2] = 'lune';
words[900] = 'électromécanicien';
const vectors = Buffer.alloc(count * dimensions * 4);
for (let i = 0; i < count; i++) {
  const angle = i === 1 ? Math.PI / 3 : i === 2 ? Math.PI / 2 : i * Math.PI / (count - 1);
  vectors.writeFloatLE(Math.cos(angle), i * dimensions * 4);
  vectors.writeFloatLE(Math.sin(angle), i * dimensions * 4 + 4);
}
const lexical = Buffer.alloc(16 + (count + 1) * 4 + 2 * 8 + count * 8);
lexical.write('LXS1'); lexical.writeUInt32LE(count, 4); lexical.writeUInt32LE(2, 8); lexical.writeUInt32LE(dimensions, 12);
let position = 16;
for (let i = 0; i <= count; i++, position += 4) lexical.writeUInt32LE(Math.min(i, 2), position);
for (const neighbor of [1, 0]) { lexical.writeUInt32LE(neighbor, position); position += 4; }
for (let i = 0; i < 2; i++, position += 4) lexical.writeFloatLE(0.35, position);
for (let i = 0; i < count; i++, position += 8) {
  const weight = Math.fround(0.35);
  const row = Array.from({ length: dimensions }, (_, d) => i < 2 ?
    (1 - weight) * vectors.readFloatLE((i * dimensions + d) * 4) +
      weight * vectors.readFloatLE(((1 - i) * dimensions + d) * 4) : vectors.readFloatLE((i * dimensions + d) * 4));
  lexical.writeDoubleLE(Math.hypot(...row), position);
}
const assets = { vocabulary: Buffer.from(JSON.stringify(words)), targets: Buffer.from('[0]'), vectors, lexicalRelations: lexical };
const manifest = { schemaVersion: 1, id: 'MODES-TEST-CLASSIC', spaceId: 'a'.repeat(24), count, targetCount: 1,
  dimensions, dtype: 'float32-le', normalized: true,
  semantic: { schemaVersion: 1, id: 'b'.repeat(24), spaceId: 'c'.repeat(24), baseDataId: 'MODES-TEST-CLASSIC',
    method: 'wolf-lexical-smoothing-v1', file: 'lexicalRelations' },
  files: Object.fromEntries(Object.entries(assets).map(([name, bytes]) => [name,
    { url: name, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }])) };
const seed = { schemaVersion: 1, dataId: manifest.id, target: 0, outcome: 'playing', lastSequence: 0,
  entries: [{ index: 1, kind: 'guess' }, { index: 2, kind: 'hint' }] };
const requests = { core: 0, lexical: 0, manifests: 0 };
let brokenLexical = false;
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const pathname = new URL(req.url, 'http://fixture.local').pathname;
  if (pathname === '/data/manifest.json') {
    requests.manifests++; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(manifest)); return;
  }
  if (pathname.startsWith('/data/') && assets[pathname.slice(6)]) {
    const name = pathname.slice(6);
    if (name === 'lexicalRelations') requests.lexical++; else requests.core++;
    const bytes = Buffer.from(assets[name]);
    if (brokenLexical && name === 'lexicalRelations') bytes[0] ^= 1;
    res.end(bytes); return;
  }
  try {
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : decodeURIComponent(pathname)));
    if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    res.setHeader('Content-Type', { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.png': 'image/png' }[path.extname(file)] || 'application/octet-stream');
    let bytes = await readFile(file);
    if (pathname === '/' && new URL(req.url, 'http://fixture.local').searchParams.has('legacy')) {
      bytes = Buffer.from(bytes.toString().replace(/    <div class="mode-picker">[\s\S]*?<\/div>\n/, '')
        .replace(/<p id="wolf-credit"[\s\S]*?<\/p>/, ''));
    }
    res.end(bytes);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true });
const cases = [], errors = [];
async function context(denyStorage = false) {
  const ctx = await browser.newContext();
  await ctx.addInitScript(({ seed, denyStorage }) => {
    if (denyStorage) Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Fixture only', 'SecurityError'); } });
    else if (!localStorage.getItem('lexicalis.save.v1')) localStorage.setItem('lexicalis.save.v1', JSON.stringify({ game: seed }));
  }, { seed, denyStorage });
  const page = await ctx.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url); await ready(page);
  return { ctx, page };
}
const ready = page => page.locator('#word-input:enabled').waitFor();
const save = (page, mode = 'classic') => page.evaluate(mode => localStorage.getItem({
  classic: 'lexicalis.save.v1', semantic: 'lexicalis.save.semantic.v1', comparison: 'lexicalis.save.comparison.v1',
}[mode]), mode);
async function choose(page, mode) {
  await page.locator('#game-mode:enabled').selectOption(mode);
  await ready(page);
  assert.equal(await page.locator('#game-mode').inputValue(), mode);
}
async function guess(page, word) {
  await page.locator('#word-input').fill(word); await page.locator('#guess-button').click();
  await page.locator('#guess-form[aria-busy="false"]').waitFor();
}
try {
  const { ctx, page } = await context();
  assert.equal(await page.locator('#game-mode').inputValue(), 'classic');
  assert.equal(await page.locator('#attempts').innerText(), '1');
  assert.equal(await page.locator('#hint-count').innerText(), '1');
  const classicTemperature = await page.locator('#last-guess-temperature').innerText();
  const classicSave = await save(page);
  assert.equal(requests.core, 3); assert.equal(requests.lexical, 0);
  cases.push('Ancienne sauvegarde classique reprise ; aucun complément lexical téléchargé en mode Classique');

  await choose(page, 'semantic');
  assert.equal(await page.locator('#attempts').innerText(), '0');
  assert.equal(await save(page), classicSave);
  assert.equal(requests.core, 3); assert.equal(requests.lexical, 1);
  await guess(page, 'astre');
  const semanticTemperature = await page.locator('#last-guess-temperature').innerText();
  assert.notEqual(await page.locator('#last-guess-temperature').innerText(), classicTemperature);
  await page.locator('#hint-button').click(); await page.locator('#hint-count').filter({ hasText: '1' }).waitFor();
  const semanticSave = await save(page, 'semantic');
  const lastRow = await page.locator('#last-guess-row').innerText();
  cases.push('Mode Sens : score différent, indice distinct, identité et sauvegarde indépendantes ; mêmes vecteurs en mémoire');

  await choose(page, 'classic');
  assert.equal(await save(page), classicSave);
  assert.equal(await page.locator('#last-guess-temperature').innerText(), classicTemperature);
  await guess(page, 'astre'); assert.equal(await page.locator('#attempts').innerText(), '1');
  await choose(page, 'semantic');
  assert.equal(await save(page, 'semantic'), semanticSave);
  assert.equal(await page.locator('#last-guess-row').innerText(), lastRow);
  assert.equal(requests.core, 3); assert.equal(requests.lexical, 1);
  cases.push('Allers-retours : essais, indices, sélection et scores de chaque mode conservés sans nouvelle requête');

  const beforeReload = { ...requests };
  await page.reload(); await ready(page);
  assert.equal(await page.locator('#game-mode').inputValue(), 'semantic');
  assert.equal(await page.locator('#last-guess-row').innerText(), lastRow);
  assert.equal(requests.core, beforeReload.core); assert.equal(requests.lexical, beforeReload.lexical);
  assert.equal(requests.manifests, beforeReload.manifests + 1);
  cases.push('Actualisation : mode sélectionné et partie repris ; caches natifs des vecteurs et du complément réutilisés');

  await page.evaluate(async source => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('lexicalis-vector-cache', 1);
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('datasets', 'readwrite');
      const store = tx.objectStore('datasets');
      const get = store.get(source + '#semantic');
      get.onsuccess = () => {
        const record = get.result;
        record.blobs = [new Blob([new Uint8Array([0])])];
        store.put(record);
      };
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, url + 'data/manifest.json');
  const beforeRepair = { ...requests };
  await page.reload(); await ready(page);
  assert.equal(requests.core, beforeRepair.core); assert.equal(requests.lexical, beforeRepair.lexical + 1);
  assert.equal(await save(page, 'semantic'), semanticSave);
  cases.push('Cache lexical corrompu : réparation isolée, sauvegardes et cache classique préservés');

  await guess(page, 'étoile'); await page.locator('#result').waitFor();
  assert.equal(await page.locator('#neighbors li').count(), 1000);
  assert.equal(await save(page), classicSave);
  await page.locator('#new-button').click(); await ready(page);
  assert.equal(await page.locator('#attempts').innerText(), '0');
  await choose(page, 'classic'); assert.equal(await page.locator('#attempts').innerText(), '1');
  assert.equal(await page.locator('#hint-count').innerText(), '1');
  cases.push('Victoire et nouvelle partie Sens : le mode Classique reste en cours avec ses essais et indices');
  await mkdir('test-results', { recursive: true });
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(await page.locator('#game-mode').isVisible());
  }
  await page.screenshot({ path: 'test-results/modes-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/modes-mobile.png', fullPage: true });
  cases.push('Sélecteur utilisable sans débordement horizontal à 320, 390 et 1 440 px');

  const sourceClassic = await save(page), sourceSemantic = await save(page, 'semantic');
  const beforeComparison = { ...requests };
  await choose(page, 'comparison');
  assert.equal(await page.locator('#attempts').innerText(), '1');
  assert.equal(await page.locator('#hint-count').innerText(), '1');
  assert.equal(await page.locator('#last-guess-classic-temperature').innerText(), classicTemperature);
  assert.equal(await page.locator('#last-guess-semantic-temperature').innerText(), semanticTemperature);
  assert.match(await page.locator('#mode-description').innerText(), /Tri et indices : Classique/);
  assert.equal(await save(page), sourceClassic); assert.equal(await save(page, 'semantic'), sourceSemantic);
  assert.deepEqual(requests, beforeComparison);
  cases.push('Comparaison : copie de la partie ouverte, deux scores exacts sur le même mystère, sources et téléchargements préservés');

  await guess(page, 'mot500');
  assert.equal(await page.locator('#attempts').innerText(), '2');
  await guess(page, 'mot1004');
  assert.equal(await page.locator('#last-guess-classic-progression').innerText(), '—');
  assert.equal(await page.locator('#last-guess-semantic-progression').innerText(), '—');
  await guess(page, 'astre');
  assert.equal(await page.locator('#attempts').innerText(), '3');
  assert.equal(await page.locator('#last-guess-number').innerText(), '1');
  assert.equal(await page.locator('.animate-progress').count(), 0);
  assert.equal(await page.locator('#guesses tr').count(), 4);
  cases.push('Deux températures et deux progressions par mot, un seul essai ; rappel sans renumérotation ni nouvelle animation');

  const comparisonSave = await save(page, 'comparison');
  await choose(page, 'semantic'); assert.equal(await page.locator('#attempts').innerText(), '0');
  await choose(page, 'comparison'); assert.equal(await save(page, 'comparison'), comparisonSave);
  const beforeComparisonReload = { ...requests };
  await page.reload(); await ready(page);
  assert.equal(await page.locator('#game-mode').inputValue(), 'comparison');
  assert.equal(await save(page, 'comparison'), comparisonSave);
  assert.equal(requests.core, beforeComparisonReload.core); assert.equal(requests.lexical, beforeComparisonReload.lexical);
  assert.equal(requests.manifests, beforeComparisonReload.manifests + 1);
  cases.push('Troisième sauvegarde et préférence reprises après bascule et actualisation, sans nouvelle requête de vecteurs ou de recette');

  await guess(page, 'mot1004');
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await page.evaluate(() => ({ page: document.documentElement.scrollWidth <= innerWidth,
      cells: [...document.querySelectorAll('#last-guess-row td')].map(cell => ({ width: cell.clientWidth, content: cell.scrollWidth })),
      table: document.querySelector('.table-wrap').scrollWidth <= document.querySelector('.table-wrap').clientWidth + 1 }));
    assert.ok(layout.page && layout.table && layout.cells.every(cell => cell.content <= cell.width + 1), JSON.stringify({ width, layout }));
  }
  await page.screenshot({ path: 'test-results/comparison-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await guess(page, 'électromécanicien');
  await page.screenshot({ path: 'test-results/comparison-mobile.png', fullPage: true });
  cases.push('Comparaison lisible à 320, 390 et 1 440 px : deux résultats visibles, températures négatives et mot long sans débordement');

  await page.evaluate(() => {
    const key = 'lexicalis.save.comparison.v1'; const saved = JSON.parse(localStorage.getItem(key));
    for (let index = 20; index < 100; index++) saved.game.entries.push({ index, kind: 'guess' });
    saved.game.lastSequence = 0; localStorage.setItem(key, JSON.stringify(saved));
  });
  await page.reload(); await ready(page);
  await page.locator('.table-wrap').evaluate(node => { node.scrollTop = 300; });
  const scroll = await page.locator('.table-wrap').evaluate(node => node.scrollTop);
  await guess(page, 'mot3');
  assert.ok(Math.abs(await page.locator('.table-wrap').evaluate(node => node.scrollTop) - scroll) < 1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const beforeGuess = Number(await page.locator('#attempts').innerText());
  await guess(page, 'mot4');
  assert.equal(Number(await page.locator('#attempts').innerText()), beforeGuess + 1);
  assert.ok((await page.locator('.animate-progress').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).animationName))).every(name => name === 'none'));
  const matching = await page.evaluate(() => ({
    last: [...document.querySelector('#last-guess-row tr').cells].map(cell => cell.textContent),
    listed: [...document.querySelector('#guesses .guess-latest').cells].map(cell => cell.textContent),
    widths: [...document.querySelector('#last-guess-row tr').cells].map((cell, i) =>
      Math.abs(cell.getBoundingClientRect().width - document.querySelector('#guesses .guess-latest').cells[i].getBoundingClientRect().width)),
  }));
  assert.deepEqual(matching.last, matching.listed); assert.ok(matching.widths.every(value => value < 1));
  cases.push('Long historique : défilement conservé, dernière ligne identique à la liste et réduction des mouvements pour les deux barres');

  await guess(page, 'étoile'); await page.locator('#result').waitFor();
  assert.equal(await page.locator('#neighbors li').count(), 1000);
  assert.equal(await page.locator('#semantic-neighbors li').count(), 1000);
  assert.equal(await save(page), sourceClassic); assert.equal(await save(page, 'semantic'), sourceSemantic);
  await choose(page, 'classic');
  await page.locator('#game-mode').selectOption('comparison'); await page.locator('#new-button:visible').waitFor();
  assert.equal(await page.locator('#result strong').innerText(), 'étoile');
  await page.locator('#new-button').click(); await ready(page);
  assert.equal(await page.locator('#attempts').innerText(), '0');
  assert.equal(await page.locator('#guesses tr').count(), 0);
  assert.equal(await save(page), sourceClassic); assert.equal(await save(page, 'semantic'), sourceSemantic);
  cases.push('Victoire : deux top 1 000 distincts ; nouvelle partie et retours entre modes ne remplacent aucune des deux parties sources');
  await ctx.close();

  const failure = await context();
  const failureClassic = await save(failure.page);
  brokenLexical = true;
  await failure.page.locator('#game-mode').selectOption('semantic');
  await failure.page.locator('#retry-button').waitFor();
  assert.match(await failure.page.locator('#retry-button').getAttribute('title'), /intégrité/);
  await choose(failure.page, 'classic');
  assert.equal(await save(failure.page), failureClassic);
  assert.equal(await failure.page.locator('#attempts').innerText(), '1');
  brokenLexical = false;
  await choose(failure.page, 'semantic'); assert.equal(await failure.page.locator('#attempts').innerText(), '0');
  cases.push('Complément indisponible ou corrompu : retour au Classique possible et reprise Sens après correction');
  await guess(failure.page, 'étoile'); await failure.page.locator('#result').waitFor();
  const finishedSource = await save(failure.page, 'semantic');
  await failure.page.locator('#game-mode').selectOption('comparison'); await failure.page.locator('#new-button:visible').waitFor();
  assert.equal(await failure.page.locator('#result strong').innerText(), 'étoile');
  assert.equal(await failure.page.locator('#semantic-neighbors li').count(), 1000);
  assert.equal(await save(failure.page, 'semantic'), finishedSource);
  cases.push('Premier accès depuis une partie Sens terminée : mystère, propositions et fin de partie copiés pour consulter les deux classements');
  await failure.ctx.close();

  const retry = await context();
  const retrySource = await save(retry.page); brokenLexical = true;
  await retry.page.locator('#game-mode').selectOption('comparison'); await retry.page.locator('#retry-button').waitFor();
  assert.equal(await save(retry.page, 'comparison'), null); assert.equal(await save(retry.page), retrySource);
  brokenLexical = false;
  await retry.page.locator('#retry-button').click(); await ready(retry.page);
  assert.equal(await retry.page.locator('#attempts').innerText(), '1');
  assert.equal(await retry.page.locator('#hint-count').innerText(), '1');
  assert.equal(await retry.page.locator('#last-guess-classic-temperature').innerText(), classicTemperature);
  cases.push('Erreur au premier chargement Comparaison : source intacte, copie conservée pour Réessayer, aucune partie créée à tort');
  await retry.ctx.close();

  const denied = await context(true);
  await guess(denied.page, 'astre');
  await choose(denied.page, 'semantic'); await guess(denied.page, 'lune');
  await choose(denied.page, 'classic');
  assert.equal(await denied.page.locator('#last-guess-word').innerText(), 'astre');
  assert.match(await denied.page.locator('#word-input').getAttribute('title'), /sauvegarde locale/);
  cases.push('Stockage local refusé : les deux parties restent jouables et séparées en mémoire pendant la session');
  await choose(denied.page, 'comparison'); await guess(denied.page, 'mot3');
  await choose(denied.page, 'semantic'); assert.equal(await denied.page.locator('#last-guess-word').innerText(), 'lune');
  await choose(denied.page, 'comparison'); assert.equal(await denied.page.locator('#attempts').innerText(), '2');
  cases.push('Stockage refusé : la troisième partie et ses résultats doubles restent indépendants en mémoire');
  await denied.ctx.close();
  const legacy = await context();
  await legacy.page.goto(url + '?legacy'); await ready(legacy.page);
  assert.equal(await legacy.page.locator('#game-mode').count(), 0);
  assert.equal(await legacy.page.locator('#attempts').innerText(), '1');
  assert.equal(await legacy.page.locator('#last-guess-temperature').innerText(), classicTemperature);
  cases.push('Ancien HTML conservé en cache : le nouveau code permet encore de reprendre le Classique');
  await legacy.ctx.close();
  assert.deepEqual(errors, []);
  const report = { checks: cases.length, cases, fixtureOnly: true, realWorkerAndIndexedDB: true };
  await writeFile('test-results/modes.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
