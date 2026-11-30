// Real IndexedDB and dedicated Workers, with synthetic vectors isolated to tests.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const publicRoot = path.join(root, 'public');
const count = 1005, dimensions = 500;
const words = Array.from({ length: count }, (_, i) => `mot${i}`);
words[0] = 'étoile'; words[1] = 'astre'; words[2] = 'astres';
const vectors = Buffer.alloc(count * dimensions * 4);
for (let i = 0; i < count; i++) {
  const angle = i * Math.PI / (count - 1);
  vectors.writeFloatLE(Math.cos(angle), i * dimensions * 4);
  vectors.writeFloatLE(Math.sin(angle), i * dimensions * 4 + 4);
}
const buffers = { vocabulary: Buffer.from(JSON.stringify(words)), targets: Buffer.from('[0]'), vectors,
  ranking: Buffer.from(JSON.stringify(Array.from({ length: count }, (_, i) => i).filter(i => i !== 2))) };
const assetCount = Object.keys(buffers).length;
let dataId = 'CACHE-TEST-FIXTURE-v1';
let strictPolicyPublished = false;
let badNetwork = false;
let badTargets = false;
let workerPolicy = 'normal';
const requests = { manifests: 0, assets: 0 };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = () => ({ schemaVersion: 1, id: dataId, dimensions, count, targetCount: JSON.parse(buffers.targets).length,
  rankedCount: JSON.parse(buffers.ranking).length,
  ...(strictPolicyPublished ? { inputPolicy: 'ranking-v1', acceptedCount: JSON.parse(buffers.ranking).length } : {}),
  dtype: 'float32-le', normalized: true,
  files: Object.fromEntries(Object.entries(buffers).map(([name, bytes]) => [name,
    { url: name, bytes: bytes.length, sha256: digest(bytes) }])) });
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store'); // A warm pass must use IndexedDB, not the HTTP cache.
  const pathname = new URL(req.url, 'http://test.local').pathname;
  if (pathname === '/data/manifest.json') {
    requests.manifests++;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(manifest())); return;
  }
  if (pathname.startsWith('/data/') && buffers[pathname.slice(6)]) {
    requests.assets++;
    const bytes = Buffer.from(buffers[pathname.slice(6)]);
    if (badNetwork && pathname === '/data/vectors') bytes[0] ^= 1;
    if (badTargets && pathname === '/data/targets') bytes[0] ^= 1;
    res.end(bytes); return;
  }
  try {
    const pathnameDecoded = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
    const file = path.resolve(publicRoot, '.' + pathnameDecoded);
    if (!file.startsWith(publicRoot + path.sep)) { res.writeHead(403).end(); return; }
    let bytes = await readFile(file);
    if (pathname === '/' && new URL(req.url, 'http://test.local').searchParams.has('retired-ui')) {
      // Reproduce an old HTML page receiving the current JavaScript.
      bytes = Buffer.from(bytes.toString().replace('<main>', '<div class="mode-picker"><select id="game-mode"><option>Retired mode</option></select></div><main>')
        .replace('</main>', '<section id="semantic-neighbors-panel">Retired neighbors</section><h3 id="classic-neighbors-title">Classique</h3></main>')
        .replace('</footer>', '<p id="wolf-credit">Retired credit</p></footer>'));
    }
    if (pathname === '/assets/worker.js') {
      let prefix = '';
      if (workerPolicy === 'denied') prefix = `Object.defineProperty(globalThis, 'indexedDB', { get() { throw new DOMException('Test only', 'SecurityError'); } });\n`;
      if (workerPolicy === 'quota') prefix = `
const originalTransaction = IDBDatabase.prototype.transaction;
IDBDatabase.prototype.transaction = function(stores, mode, ...args) {
  if (mode === 'readwrite') throw new DOMException('Test only', 'QuotaExceededError');
  return originalTransaction.call(this, stores, mode, ...args);
};\n`;
      bytes = Buffer.concat([Buffer.from(prefix), bytes]);
    }
    res.setHeader('Content-Type', { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[path.extname(file)] || 'application/octet-stream');
    res.end(bytes);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}`;
const source = url + '/data/manifest.json';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true });
const cases = [];
const errors = [];
async function context() {
  const context = await browser.newContext();
  // The Blogger image is unrelated to the cache and is denied by this cloud's policy.
  await context.route('https://blogger.googleusercontent.com/**', route => route.abort());
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  return { context, page };
}
async function ready(page, reload = false) {
  if (reload) await page.reload(); else await page.goto(url);
  await page.locator('#word-input:enabled').waitFor();
}
async function storage(page, mutation = null) {
  return page.evaluate(async ({ source, mutation }) => {
    const db = await new Promise((resolve, reject) => {
      const opened = indexedDB.open('lexicalis-vector-cache', 1);
      opened.onerror = () => reject(opened.error);
      opened.onsuccess = () => resolve(opened.result);
    });
    const execute = (mode, operation) => new Promise((resolve, reject) => {
      const tx = db.transaction('datasets', mode);
      const request = operation(tx.objectStore('datasets'));
      let value;
      request.onsuccess = () => { value = request.result; };
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(tx.error);
    });
    try {
      const value = await execute('readonly', store => store.get(source));
      if (mutation && value) {
        if (mutation === 'corrupt') {
          const bytes = await value.blobs[2].arrayBuffer();
          new Uint8Array(bytes)[0] ^= 1;
          value.blobs[2] = new Blob([bytes]);
        }
        if (mutation === 'obsolete-validator') value.validationVersion = 0;
        await execute('readwrite', store => store.put(value));
      }
      return value ? { fingerprint: value.fingerprint, validationVersion: value.validationVersion } : null;
    } finally { db.close(); }
  }, { source, mutation });
}

try {
  const main = await context();
  await ready(main.page);
  assert.equal(requests.assets, assetCount);
  assert.equal((await storage(main.page)).validationVersion, 2);
  await main.page.locator('#word-input').fill('astre');
  await main.page.locator('#guess-button').click();
  await main.page.locator('#last-guess-row tr').waitFor();
  const firstScore = await main.page.locator('#last-guess-temperature').innerText();
  assert.equal(await main.page.locator('#last-guess-progression .progress-count').innerText(), '999');
  const beforeRejected = await main.page.evaluate(() => localStorage.getItem('lexicalis.save.v1'));
  await main.page.locator('#word-input').fill('astres');
  await main.page.locator('#guess-button').click();
  await main.page.waitForFunction(() => document.getElementById('word-input').validity.customError);
  assert.match(await main.page.locator('#word-input').evaluate(node => node.validationMessage), /forme de référence/);
  assert.equal(await main.page.locator('#attempts').innerText(), '1');
  assert.equal(await main.page.locator('#last-guess-word').innerText(), 'astre');
  assert.equal(await main.page.evaluate(() => localStorage.getItem('lexicalis.save.v1')), beforeRejected);
  cases.push('Forme fléchie refusée par le Worker : validation native, essai et dernière ligne conservés, sauvegarde inchangée');
  cases.push('Premier chargement : quatre ressources téléchargées, classement séparé et cache validé écrit');

  const beforeWarm = { ...requests };
  strictPolicyPublished = true;
  badNetwork = true;
  await ready(main.page, true);
  assert.equal(requests.assets, beforeWarm.assets);
  assert.equal(requests.manifests, beforeWarm.manifests + 1);
  assert.equal(await main.page.locator('#attempts').innerText(), '1');
  assert.equal(await main.page.locator('#last-guess-temperature').innerText(), firstScore);
  badNetwork = false;
  cases.push('Actualisation et politique de saisie stricte : manifeste recontrôlé, zéro requête de données, partie et score repris');

  const originalSave = await main.page.evaluate(() => localStorage.getItem('lexicalis.save.v1'));
  const originalCache = await storage(main.page);
  await main.page.evaluate(async source => {
    localStorage.setItem('lexicalis.mode.v1', 'comparison');
    localStorage.setItem('lexicalis.save.semantic.v1', 'obsolete-save');
    localStorage.setItem('lexicalis.save.comparison.v1', 'obsolete-save');
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('lexicalis-vector-cache', 1);
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('datasets', 'readwrite');
      tx.objectStore('datasets').put({ manifestUrl: source + '#semantic', fingerprint: 'retired',
        validationVersion: 1, blobs: [new Blob(['retired-recipe'])] });
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, source);
  const beforeCleanup = { ...requests };
  badNetwork = true;
  await main.page.goto(url + '/?retired-ui'); await main.page.locator('#word-input:enabled').waitFor();
  assert.equal(requests.assets, beforeCleanup.assets);
  assert.equal(requests.manifests, beforeCleanup.manifests + 1);
  assert.deepEqual(await storage(main.page), originalCache);
  assert.equal(await main.page.locator('#last-guess-temperature').innerText(), firstScore);
  assert.equal(await main.page.evaluate(() => localStorage.getItem('lexicalis.save.v1')), originalSave);
  assert.deepEqual(await main.page.evaluate(() => ['lexicalis.mode.v1', 'lexicalis.save.semantic.v1', 'lexicalis.save.comparison.v1'].map(key => localStorage.getItem(key))), [null, null, null]);
  assert.equal(await main.page.locator('.mode-picker, #game-mode, #wolf-credit, #semantic-neighbors-panel, #classic-neighbors-title').count(), 0);
  assert.equal(await main.page.evaluate(async source => {
    const db = await new Promise(resolve => { const request = indexedDB.open('lexicalis-vector-cache', 1); request.onsuccess = () => resolve(request.result); });
    const found = await new Promise(resolve => { const request = db.transaction('datasets').objectStore('datasets').get(source + '#semantic'); request.onsuccess = () => resolve(Boolean(request.result)); });
    db.close(); return found;
  }, source), false);
  badNetwork = false;
  cases.push('Retrait des modes : anciennes préférences, sauvegardes et recette supprimées ; HTML ancien nettoyé, partie et cache Classique conservés sans téléchargement');

  // A rank-only update must invalidate the cached pool even if id and vectors
  // stay identical. The compatible saved guess receives its recalculated rank.
  buffers.ranking = Buffer.from(JSON.stringify(Array.from({ length: count }, (_, i) => i)));
  const beforeRanking = requests.assets;
  await ready(main.page, true);
  assert.equal(requests.assets, beforeRanking + 1);
  assert.equal(await main.page.locator('#last-guess-progression .progress-count').innerText(), '999');
  assert.equal(await main.page.locator('#last-guess-temperature').innerText(), firstScore);
  await main.page.locator('#word-input').fill('astres');
  await main.page.locator('#guess-button').click();
  await main.page.waitForFunction(() => document.getElementById('attempts').textContent === '2');
  assert.equal(await main.page.locator('#last-guess-progression .progress-count').innerText(), '998');
  await main.page.locator('#word-input').fill('astre');
  await main.page.locator('#guess-button').click();
  await main.page.waitForFunction(() => document.getElementById('last-guess-word').textContent === 'astre');
  cases.push('Classement modifié seul : empreinte invalidée, progression recalculée et température conservée');

  await storage(main.page, 'corrupt');
  const beforeRepair = requests.assets;
  await ready(main.page, true);
  assert.equal(requests.assets, beforeRepair + assetCount);
  const repaired = requests.assets;
  await ready(main.page, true);
  assert.equal(requests.assets, repaired);
  cases.push('Cache corrompu : SHA-256 détecté, ressources retéléchargées puis cache réparé');

  dataId = 'CACHE-TEST-FIXTURE-v2';
  buffers.vectors.writeFloatLE(0.5, dimensions * 4);
  buffers.vectors.writeFloatLE(Math.sqrt(0.75), dimensions * 4 + 4);
  const beforeVersion = requests.assets;
  await ready(main.page, true);
  assert.equal(requests.assets, beforeVersion + 1);
  assert.equal(await main.page.locator('#attempts').innerText(), '0');
  await main.page.locator('#word-input').fill('astre');
  await main.page.locator('#guess-button').click();
  await main.page.locator('#last-guess-row tr').waitFor();
  assert.equal(await main.page.locator('#last-guess-temperature').innerText(), '50,00 °C');
  cases.push('Nouvelle version : données remplacées et ancienne partie invalidée');

  buffers.vectors.writeFloatLE(0, dimensions * 4);
  buffers.vectors.writeFloatLE(1, dimensions * 4 + 4);
  const beforeNewHash = requests.assets;
  await ready(main.page, true);
  assert.equal(requests.assets, beforeNewHash + 1);
  assert.equal(await main.page.locator('#last-guess-temperature').innerText(), '0,00 °C');
  cases.push('Empreinte modifiée avec même identifiant : aucune réutilisation de données périmées');

  await storage(main.page, 'obsolete-validator');
  const beforeValidator = requests.assets;
  await ready(main.page, true);
  assert.equal(requests.assets, beforeValidator + assetCount);
  assert.equal((await storage(main.page)).validationVersion, 2);
  cases.push('Version de validation obsolète : nouvelle validation complète');

  const beforeTargetsCache = await storage(main.page);
  const beforeTargetsSave = await main.page.evaluate(() => localStorage.getItem('lexicalis.save.v1'));
  const beforeTargetsRequests = requests.assets;
  buffers.targets = Buffer.from('[0,3]');
  badTargets = true;
  await main.page.reload();
  await main.page.locator('#retry-button').waitFor();
  assert.match(await main.page.locator('#retry-button').getAttribute('title'), /intégrité/);
  assert.equal(requests.assets, beforeTargetsRequests + 1);
  assert.deepEqual(await storage(main.page), beforeTargetsCache);
  assert.equal(await main.page.evaluate(() => localStorage.getItem('lexicalis.save.v1')), beforeTargetsSave);
  badTargets = false;
  await main.page.locator('#retry-button').click();
  await main.page.locator('#word-input:enabled').waitFor();
  assert.equal(requests.assets, beforeTargetsRequests + 2);
  assert.equal(await main.page.locator('#last-guess-temperature').innerText(), '0,00 °C');
  assert.notEqual((await storage(main.page)).fingerprint, beforeTargetsCache.fingerprint);
  const afterTargetsRequests = requests.assets;
  await ready(main.page, true);
  assert.equal(requests.assets, afterTargetsRequests);
  cases.push('Mots mystères modifiés seuls : une petite liste téléchargée ; vecteurs conservés, ancien cache et sauvegarde préservés en cas de fichier corrompu');
  await main.context.close();

  for (const policy of ['denied', 'quota']) {
    workerPolicy = policy;
    const restricted = await context();
    const before = requests.assets;
    await ready(restricted.page);
    await ready(restricted.page, true);
    assert.equal(requests.assets, before + 2 * assetCount);
    if (policy === 'quota') assert.equal(await storage(restricted.page), null);
    cases.push(policy === 'denied' ? 'IndexedDB refusé dans le Worker : deux chargements réseau jouables' : 'Quota insuffisant : écriture refusée, jeu utilisable et aucune entrée partielle');
    await restricted.context.close();
  }

  workerPolicy = 'normal';
  badNetwork = true;
  const invalid = await context();
  await invalid.page.goto(url);
  await invalid.page.locator('#retry-button').waitFor();
  assert.match(await invalid.page.locator('#retry-button').getAttribute('title'), /intégrité/);
  assert.equal(await storage(invalid.page), null);
  badNetwork = false;
  await invalid.page.locator('#retry-button').click();
  await invalid.page.locator('#word-input:enabled').waitFor();
  assert.equal((await storage(invalid.page)).validationVersion, 2);
  cases.push('Réseau corrompu : jeu bloqué, cache vide, reprise après ressource corrigée');
  await invalid.context.close();

  buffers.vectors.writeFloatLE(2, dimensions * 4);
  const nonUnit = await context();
  await nonUnit.page.goto(url);
  await nonUnit.page.locator('#retry-button').waitFor();
  assert.match(await nonUnit.page.locator('#retry-button').getAttribute('title'), /normalisé/);
  assert.equal(await storage(nonUnit.page), null);
  await nonUnit.context.close();
  cases.push('Vecteur non normalisé avec SHA-256 valide : refusé avant toute mise en cache');
  buffers.vectors.writeFloatLE(0, dimensions * 4);
  buffers.vectors.writeFloatLE(1, dimensions * 4 + 4);
  for (const invalidRanking of [[0, 0], [1, 2], [0, count], [0, 1.5]]) {
    buffers.ranking = Buffer.from(JSON.stringify(invalidRanking));
    const invalid = await context();
    await invalid.page.goto(url);
    await invalid.page.locator('#retry-button').waitFor();
    assert.equal(await storage(invalid.page), null);
    await invalid.context.close();
  }
  cases.push('Classement avec SHA-256 valide mais doublons, cible absente ou indices invalides : refusé sans cache');
  assert.deepEqual(errors, []);
  const report = { checks: cases.length, cases, fixtureOnly: true, httpCache: 'no-store',
    indexedDB: 'natif', execution: 'Dedicated Web Workers Chromium', browser: await browser.version() };
  await mkdir(path.join(root, 'test-results'), { recursive: true });
  await writeFile(path.join(root, 'test-results/data-cache.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
