// Synthetic data only: exercise the actual loader, Worker, cache and saved-game migration.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const publicRoot = path.resolve(import.meta.dirname, '../public');
const baseWords = Array.from({ length: 1005 }, (_, index) => `mot${index}`);
baseWords[0] = 'étoile'; baseWords[1] = 'astre'; baseWords[2] = 'lune';
const dimensions = 500;
const oldId = 'UPGRADE-TEST-CLASSIC';
const saved = { schemaVersion: 1, dataId: oldId, target: 0, outcome: 'playing', lastSequence: 0,
  entries: [{ index: 1, kind: 'guess' }, { index: 2, kind: 'guess' }, { index: 500, kind: 'hint' }] };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
let generation = 1;
let badLegacy = false;
let missingLegacyWord = false;
function dataset() {
  const words = [...baseWords, 'blog', ...(generation >= 2 ? ['webcam'] : [])].sort();
  const indices = new Map(baseWords.map((word, index) => [word, index]));
  const vectors = Buffer.alloc(words.length * dimensions * 4);
  for (const [index, word] of words.entries()) {
    const original = indices.get(word);
    const angle = original === undefined ? Math.PI / 3 : original * Math.PI / (baseWords.length - 1);
    vectors.writeFloatLE(Math.cos(angle), index * dimensions * 4);
    vectors.writeFloatLE(Math.sin(angle), index * dimensions * 4 + 4);
  }
  const legacy = [...baseWords];
  if (missingLegacyWord) legacy[1] = 'absent';
  const assets = { vocabulary: Buffer.from(JSON.stringify(words)), targets: Buffer.from(JSON.stringify([words.indexOf('étoile')])),
    vectors, legacyVocabulary: Buffer.from(JSON.stringify(legacy)) };
  const manifest = { schemaVersion: 1, id: `UPGRADE-TEST-${generation}`, count: words.length, targetCount: 1,
    dimensions, dtype: 'float32-le', normalized: true, spaceId: (generation === 3 ? 'b' : 'a').repeat(24),
    compatibility: { fromDataId: oldId, vocabularyFile: 'legacyVocabulary', count: baseWords.length },
    files: Object.fromEntries(Object.entries(assets).map(([name, bytes]) => [name,
      { url: name, sha256: sha(bytes), bytes: bytes.length }])) };
  return { assets, manifest };
}
const requests = { core: 0, legacy: 0 };
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const pathname = new URL(req.url, 'http://fixture.local').pathname;
  if (pathname.startsWith('/data/')) {
    const { manifest, assets } = dataset();
    const name = pathname.slice(6);
    if (name === 'manifest.json') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(manifest)); return; }
    if (assets[name]) {
      if (name === 'legacyVocabulary') requests.legacy++; else requests.core++;
      const bytes = Buffer.from(assets[name]);
      if (name === 'legacyVocabulary' && badLegacy) bytes[0] ^= 1;
      res.end(bytes); return;
    }
  }
  try {
    const file = path.resolve(publicRoot, '.' + (pathname === '/' ? '/index.html' : decodeURIComponent(pathname)));
    if (!file.startsWith(publicRoot + path.sep)) { res.writeHead(403).end(); return; }
    res.setHeader('Content-Type', { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.png': 'image/png' }[path.extname(file)] || 'application/octet-stream');
    res.end(await readFile(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true });
const cases = [];
const errors = [];
async function context(snapshot = saved) {
  const context = await browser.newContext();
  await context.addInitScript(game => {
    if (!localStorage.getItem('lexicalis.save.v1')) localStorage.setItem('lexicalis.save.v1', JSON.stringify({ game }));
  }, snapshot);
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  return { context, page };
}
const snapshot = page => page.evaluate(() => JSON.parse(localStorage.getItem('lexicalis.save.v1')).game);
async function verifyRestored(page) {
  await page.locator('#word-input:enabled').waitFor();
  assert.equal(await page.locator('#attempts').innerText(), '2');
  assert.equal(await page.locator('#hint-count').innerText(), '1');
  assert.equal(await page.locator('#guesses tr').count(), 3);
  assert.equal(await page.locator('#last-guess-word').innerText(), 'astre');
  assert.equal(await page.locator('#last-guess-number').innerText(), '1');
  assert.equal((await snapshot(page)).targetWord, 'étoile');
}
try {
  const main = await context();
  await main.page.goto(url);
  await verifyRestored(main.page);
  assert.equal(requests.core, 3); assert.equal(requests.legacy, 1);
  const firstScore = await main.page.locator('#last-guess-temperature').innerText();
  const migrated = await snapshot(main.page);
  assert.notEqual(migrated.target, saved.target);
  assert.equal(migrated.spaceId, 'a'.repeat(24));
  cases.push('Sauvegarde classique : même mystère, essais, indice et dernière ligne après renumérotation du dictionnaire');
  const beforeReload = { ...requests };
  await main.page.reload(); await verifyRestored(main.page);
  assert.deepEqual(requests, beforeReload);
  cases.push('Après migration : cache réutilisé sans nouvelle requête de vecteurs ni de vocabulaire historique');
  generation = 2;
  await main.page.reload(); await verifyRestored(main.page);
  assert.equal(await main.page.locator('#last-guess-temperature').innerText(), firstScore);
  assert.equal(requests.legacy, beforeReload.legacy);
  const currentSave = await snapshot(main.page);
  cases.push('Extension ultérieure dans le même espace : reprise par les noms sauvegardés, température conservée');
  await main.context.close();

  badLegacy = true;
  const corrupt = await context();
  await corrupt.page.goto(url);
  await corrupt.page.locator('#retry-button').waitFor();
  assert.match(await corrupt.page.locator('#retry-button').getAttribute('title'), /intégrité/);
  assert.equal((await snapshot(corrupt.page)).dataId, oldId);
  const beforeRetry = { ...requests };
  badLegacy = false;
  await corrupt.page.locator('#retry-button').click(); await verifyRestored(corrupt.page);
  assert.equal(requests.core, beforeRetry.core);
  assert.equal(requests.legacy, beforeRetry.legacy + 1);
  cases.push('Fichier de migration corrompu : sauvegarde intacte, reprise après correction sans retélécharger les vecteurs');
  await corrupt.context.close();

  missingLegacyWord = true;
  const missing = await context();
  await missing.page.goto(url);
  await missing.page.locator('#retry-button').waitFor();
  assert.equal((await snapshot(missing.page)).dataId, oldId);
  missingLegacyWord = false;
  await missing.page.locator('#retry-button').click(); await verifyRestored(missing.page);
  cases.push('Migration structurellement invalide : aucune association silencieuse à un autre mot');
  await missing.context.close();

  generation = 3;
  const foreign = await context(currentSave);
  await foreign.page.goto(url);
  await foreign.page.locator('#word-input:enabled').waitFor();
  assert.equal(await foreign.page.locator('#attempts').innerText(), '0');
  cases.push('Autre espace vectoriel : les anciens indices et scores ne sont pas réutilisés');
  await foreign.context.close();
  assert.deepEqual(errors, []);
  const report = { checks: cases.length, cases, fixtureOnly: true, httpCache: 'no-store', actualWorkerAndIndexedDB: true };
  await mkdir('test-results', { recursive: true });
  await writeFile('test-results/vocabulary-upgrade.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
