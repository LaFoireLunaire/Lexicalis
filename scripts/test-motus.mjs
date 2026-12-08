// Isolated French-word fixtures; never replaces the published word lists.
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..'), pub = path.join(root, 'public');
const count = 1005, dimensions = 500;
const words = Array.from({ length: count }, (_, i) => `mot${i}`);
['banane', 'cabane', 'canard', 'ananas', 'orange', 'cerise', 'pirate', 'étoile', 'planète',
  'ordinateur', 'contrôleur', 'pêches'].forEach((word, i) => { words[i] = word; });
const vectors = Buffer.alloc(count * dimensions * 4);
for (let i = 0; i < count; i++) {
  vectors.writeFloatLE(Math.cos(i * Math.PI / (count - 1)), i * dimensions * 4);
  vectors.writeFloatLE(Math.sin(i * Math.PI / (count - 1)), i * dimensions * 4 + 4);
}
const ranking = words.map((_, i) => i).filter(i => i !== 11);
let corrupt = false, invalidRanking = false, workerStorageDenied = false;
const requests = { lists: 0, vectors: 0 };
const manifest = () => {
  const assets = { vocabulary: Buffer.from(JSON.stringify(words)), targets: Buffer.from('[0]'), vectors,
    ranking: Buffer.from(invalidRanking ? 'null' : JSON.stringify(ranking)) };
  return { assets, value: { schemaVersion: 1, id: 'MOTUS-BROWSER-FIXTURE', spaceId: 'c'.repeat(24),
    count, targetCount: 1, dimensions, normalized: true, dtype: 'float32-le',
    rankedCount: ranking.length, acceptedCount: ranking.length, inputPolicy: 'ranking-v1',
    files: Object.fromEntries(Object.entries(assets).map(([name, bytes]) => [name, {
      url: name, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
    }])) } };
};
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const pathname = new URL(req.url, 'http://fixture.local').pathname;
  const fixture = manifest();
  if (pathname === '/data/manifest.json') {
    res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(fixture.value)); return;
  }
  if (pathname.startsWith('/data/')) {
    const name = pathname.slice(6), bytes = fixture.assets[name];
    if (bytes) {
      if (name === 'vectors') requests.vectors++; else requests.lists++;
      const sent = Buffer.from(bytes);
      if (corrupt && name === 'ranking') sent[0] ^= 1;
      res.end(sent); return;
    }
  }
  try {
    const file = path.resolve(pub, '.' + (pathname === '/' ? '/index.html' : decodeURIComponent(pathname)));
    if (!file.startsWith(pub + path.sep)) { res.writeHead(403).end(); return; }
    let bytes = await readFile(file);
    if (pathname === '/assets/motus-worker.js') {
      // Reading the old Classic entry must not materialize its vector Blob.
      const guard = `const originalArrayBuffer=Blob.prototype.arrayBuffer;Blob.prototype.arrayBuffer=function(){if(this.size===${vectors.length})throw new Error('Test: vector Blob read by Motus');return originalArrayBuffer.call(this);};\n`;
      const denied = workerStorageDenied ? "Object.defineProperty(globalThis,'indexedDB',{get(){throw new DOMException('Test only','SecurityError');}});\n" : '';
      bytes = Buffer.concat([Buffer.from(guard + denied), bytes]);
    }
    res.setHeader('Content-Type', { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css' }[path.extname(file)] || 'application/octet-stream');
    res.end(bytes);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true });
const cases = [], issues = [];
const ready = page => page.locator('#word-input:enabled').waitFor();
async function submit(page, word) {
  await page.locator('#word-input').fill(word);
  await page.locator('#guess-button').click();
  await page.waitForFunction(() => document.getElementById('guess-form').getAttribute('aria-busy') === 'false');
}
async function save(page, key = 'lexicalis.save.motus.v1') {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
}
async function corruptMotusCache(page) {
  await page.evaluate(async key => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('lexicalis-vector-cache', 1);
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    const value = await new Promise(resolve => {
      const request = db.transaction('datasets').objectStore('datasets').get(key);
      request.onsuccess = () => resolve(request.result);
    });
    const bytes = await value.blobs[0].arrayBuffer(); new Uint8Array(bytes)[0] ^= 1;
    value.blobs[0] = new Blob([bytes]);
    await new Promise(resolve => {
      const tx = db.transaction('datasets', 'readwrite'); tx.objectStore('datasets').put(value); tx.oncomplete = resolve;
    });
    db.close();
  }, base + 'data/manifest.json#motus');
}
try {
  await mkdir('test-results', { recursive: true });
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const page = await context.newPage();
  page.on('pageerror', error => issues.push(error.message));
  await page.goto(base + 'motus.html'); await ready(page);
  assert.equal(requests.vectors, 0); assert.equal(requests.lists, 3);
  assert.equal(await page.locator('.motus-row').count(), 6);
  assert.equal(await page.locator('.motus-row:first-child .motus-cell').count(), 6);
  assert.deepEqual(await page.locator('.motus-row:first-child .motus-cell').allTextContents(), ['B', '', '', '', '', '']);
  assert.ok(await page.locator('#result').isHidden());
  assert.equal(await save(page, 'lexicalis.save.v1'), null);
  cases.push('Motus seul : première lettre et grille 6 × 6, trois listes vérifiées, aucun téléchargement de vecteurs');

  assert.ok(await page.locator('#new-button').isVisible());
  assert.ok(await page.locator('#give-up-button').isHidden());
  await page.locator('#word-input').fill('cabane');
  await page.locator('#new-button').click();
  await page.waitForFunction(() => document.getElementById('word-input').value === '');
  assert.ok(await page.locator('#confirm-dialog').isHidden());
  assert.equal(await page.locator('#attempts').innerText(), '0');

  for (const word of ['mot', 'abcdef', 'pêches']) {
    const before = await save(page);
    await submit(page, word);
    assert.ok(await page.locator('#word-input').evaluate(node => node.validity.customError));
    assert.equal(await page.locator('#attempts').innerText(), '0');
    assert.deepEqual(await save(page), before);
  }
  cases.push('Longueur incorrecte, mot inconnu et flexion exclue : aucun essai ni sauvegarde modifiés');
  await page.locator('#word-input').fill('cabane');
  assert.deepEqual(await page.locator('.motus-row:first-child .motus-cell').allTextContents(), [...'CABANE']);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.getElementById('attempts').textContent === '1');
  assert.ok(await page.locator('#new-button').isHidden());
  assert.ok(await page.locator('#give-up-button').isVisible());
  const classes = await page.locator('.motus-row:first-child .motus-cell').evaluateAll(cells => cells.map(cell => [...cell.classList].filter(name => name !== 'motus-cell')[0]));
  assert.deepEqual(classes, ['absent', 'correct', 'present', 'correct', 'correct', 'correct']);
  assert.equal(await page.locator('.motus-row:first-child .present').evaluate(node => getComputedStyle(node).borderRadius), '50%');
  assert.match(await page.locator('.motus-row:first-child .present').getAttribute('aria-label'), /B, mal placée/);
  assert.equal(await page.locator('#word-input').getAttribute('type'), 'search');
  cases.push('Saisie et Entrée : aperçu, couleurs/cercle et libellés accessibles, comptage des occurrences');
  const first = await save(page);
  await submit(page, 'CABANE');
  assert.deepEqual(await save(page), first);
  await submit(page, '  canârd  ');
  assert.equal(await page.locator('#attempts').innerText(), '2');
  const beforeReload = { ...requests }, motusSave = await save(page);
  await page.reload(); await ready(page);
  assert.deepEqual(requests, beforeReload);
  assert.deepEqual(await save(page), motusSave);
  cases.push('Accents et casse ignorés, doublon refusé, reprise après rechargement sans aucune requête de données');

  const classic = { schemaVersion: 1, dataId: manifest().value.id, spaceId: manifest().value.spaceId,
    target: 0, targetWord: 'banane', entries: [{ index: 4, word: 'orange', kind: 'guess' }], lastSequence: 0, outcome: 'playing' };
  await page.evaluate(game => localStorage.setItem('lexicalis.save.v1', JSON.stringify({ game })), classic);
  await page.getByRole('link', { name: 'Proximité', exact: true }).click(); await ready(page);
  assert.equal(await page.locator('#attempts').innerText(), '1');
  assert.equal(await page.locator('#last-guess-word').innerText(), 'orange');
  assert.deepEqual(await save(page), motusSave);
  const classicSave = await save(page, 'lexicalis.save.v1'), afterClassic = { ...requests };
  await page.getByRole('link', { name: 'Motus', exact: true }).click(); await ready(page);
  assert.deepEqual(requests, afterClassic);
  assert.deepEqual(await save(page), motusSave);
  assert.deepEqual(await save(page, 'lexicalis.save.v1'), classicSave);
  cases.push('Aller-retour Proximité/Motus : deux parties indépendantes, compteurs et dernières propositions conservés');
  await corruptMotusCache(page);
  await page.reload(); await ready(page);
  assert.deepEqual(requests, afterClassic);
  assert.deepEqual(await save(page, 'lexicalis.save.v1'), classicSave);
  cases.push('Cache Motus corrompu : reprise avec les listes Classiques sans lire ni télécharger leur Blob de vecteurs');
  await page.screenshot({ path: 'test-results/motus-desktop.png', fullPage: true });
  await submit(page, 'BANANE');
  await page.locator('#result').waitFor();
  assert.equal(await page.locator('#result strong').innerText(), 'BANANE');
  assert.equal(await page.locator('.motus-row:nth-child(3) .correct').count(), 6);
  assert.ok(await page.locator('#word-input').isDisabled());
  assert.ok(await page.locator('#new-button').isVisible());
  await page.reload(); await page.locator('#result').waitFor();
  assert.equal(await page.locator('#attempts').innerText(), '3');
  await page.locator('#new-button').click(); await ready(page);
  assert.equal(await page.locator('#attempts').innerText(), '0');
  assert.ok(await page.locator('#result').isHidden());
  cases.push('Victoire, reprise de partie terminée et nouvelle grille');
  await context.close();

  const losing = await browser.newContext();
  const losingPage = await losing.newPage();
  await losingPage.goto(base + 'motus.html'); await ready(losingPage);
  for (const word of ['cabane', 'canard', 'ananas', 'orange', 'cerise', 'pirate']) await submit(losingPage, word);
  await losingPage.locator('#result').waitFor();
  assert.match(await losingPage.locator('#result').innerText(), /BANANE.*six essais/s);
  assert.equal(await losingPage.locator('#attempts').innerText(), '6');
  await losingPage.locator('#new-button').click(); await ready(losingPage);
  await submit(losingPage, 'cabane');
  const started = await save(losingPage);
  await losingPage.locator('#give-up-button').click(); await losingPage.locator('#cancel-confirm').click();
  assert.deepEqual(await save(losingPage), started);
  await losingPage.locator('#give-up-button').click(); await losingPage.locator('#accept-confirm').click();
  await losingPage.locator('#result').waitFor();
  assert.equal(await losingPage.locator('#attempts').innerText(), '1');
  cases.push('Six erreurs : réponse révélée ; abandon confirmé séparément, sans essai supplémentaire');
  await losing.close();

  const mobile = await browser.newContext({ ...devices['Pixel 7'] });
  await mobile.addInitScript(game => localStorage.setItem('lexicalis.save.motus.v1', JSON.stringify({ game })),
    { schemaVersion: 1, dataId: manifest().value.id, target: 'ORDINATEUR', entries: [], outcome: 'playing' });
  const phone = await mobile.newPage();
  await phone.goto(base + 'motus.html'); await ready(phone);
  assert.equal(await phone.evaluate(() => document.activeElement.id), '');
  for (const width of [320, 360, 390, 768, 1024]) {
    await phone.setViewportSize({ width, height: 844 });
    assert.equal(await phone.locator('.motus-row:first-child .motus-cell').count(), 10);
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await phone.setViewportSize({ width: 320, height: 700 });
  await phone.locator('#word-input').tap();
  await phone.waitForFunction(() => Math.abs(document.getElementById('word-input').getBoundingClientRect().top - (visualViewport?.offsetTop || 0) - 12) < 2);
  await phone.locator('#word-input').fill('contrôleur'); await phone.keyboard.press('Enter');
  await phone.waitForFunction(() => document.getElementById('attempts').textContent === '1');
  await phone.screenshot({ path: 'test-results/motus-mobile.png' });
  cases.push('Mobile émulé : grille jusqu’à dix lettres sans débordement à 320–1024 px, focus haut et validation clavier');
  await mobile.close();

  for (const failure of ['corrupt', 'indices', 'storage']) {
    corrupt = failure === 'corrupt'; invalidRanking = failure === 'indices'; workerStorageDenied = failure === 'storage';
    const context = await browser.newContext(); const page = await context.newPage();
    await page.goto(base + 'motus.html');
    if (failure !== 'storage') {
      await page.locator('#retry-button').waitFor();
      assert.ok(await page.locator('#word-input').isDisabled());
      assert.ok(await page.locator('#word-loading').isHidden());
      corrupt = false; invalidRanking = false;
      await page.locator('#retry-button').click();
    }
    await ready(page);
    cases.push({ corrupt: 'SHA-256 incorrect : jeu bloqué puis nouvelle tentative réussie',
      indices: 'Classement null avec SHA-256 valide : refusé avant mise en cache',
      storage: 'IndexedDB refusé dans le Worker : jeu toujours utilisable' }[failure]);
    await context.close();
  }
  assert.deepEqual(issues, []);
  assert.equal(requests.vectors, 1, 'Only the explicitly selected Proximité page may request vectors');
  const report = { checks: cases.length, cases, fixtureOnly: true, httpCache: 'no-store',
    actualWorkerAndIndexedDB: true, browser: await browser.version(),
    limit: 'Mobile émulé ; pas de clavier Android physique. Les tests de données réelles et d’iframe sont effectués sur le paquet séparément.' };
  await writeFile('test-results/motus-browser.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
