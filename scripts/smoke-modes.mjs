// Real data, including the actual sparse recipe. Local throughput is not Internet speed.
import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { readFile, stat, mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium, devices } from 'playwright';

const root = path.resolve(process.argv[2] || 'public');
const manifest = JSON.parse(await readFile(path.join(root, 'data/manifest.json'), 'utf8'));
const words = JSON.parse(await readFile(path.join(root, 'data', manifest.files.vocabulary.url), 'utf8'));
const targets = JSON.parse(await readFile(path.join(root, 'data', manifest.files.targets.url), 'utf8'));
const comparison = JSON.parse(await readFile('test-results/semantic-comparison.json', 'utf8'));
assert.equal(manifest.semantic.id, comparison.semanticId);
const pair = comparison.pairs.find(pair => pair.target === 'voiture' && pair.proposal === 'automobile');
assert.ok(pair);
const target = words.indexOf(pair.target), proposal = words.indexOf(pair.proposal);
assert.ok(targets.includes(target) && proposal >= 0);
const baseSave = { schemaVersion: 1, target, targetWord: pair.target, outcome: 'playing', lastSequence: 0,
  entries: [{ index: proposal, word: pair.proposal, kind: 'guess' }] };
const saves = { classic: { ...baseSave, dataId: manifest.id, spaceId: manifest.spaceId },
  semantic: { ...baseSave, dataId: manifest.semantic.id, spaceId: manifest.semantic.spaceId } };
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://test.local').pathname);
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    const info = await stat(file);
    res.setHeader('Content-Type', { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' }[path.extname(file)] || 'application/octet-stream');
    res.setHeader('Content-Length', info.size);
    createReadStream(file).pipe(res);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const core = new Set(['vocabulary', 'targets', 'vectors'].map(key => '/data/' + manifest.files[key].url));
const lexical = '/data/' + manifest.files.lexicalRelations.url;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true });
const results = [], errors = [];
const format = value => `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)} °C`;
try {
  await mkdir('test-results', { recursive: true });
  for (const device of ['desktop', 'mobile-emulated']) {
    const context = await browser.newContext(device === 'desktop' ? { viewport: { width: 1440, height: 1000 } } : { ...devices['Pixel 7'] });
    await context.addInitScript(saves => {
      if (!localStorage.getItem('lexicalis.save.v1')) localStorage.setItem('lexicalis.save.v1', JSON.stringify({ game: saves.classic }));
      if (!localStorage.getItem('lexicalis.save.semantic.v1')) localStorage.setItem('lexicalis.save.semantic.v1', JSON.stringify({ game: saves.semantic }));
    }, saves);
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    const session = await context.newCDPSession(page);
    await session.send('Network.setCacheDisabled', { cacheDisabled: true });
    if (device !== 'desktop') await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const requests = { core: 0, lexical: 0, manifests: 0 };
    page.on('request', request => {
      const pathname = new URL(request.url()).pathname;
      if (core.has(pathname)) requests.core++;
      if (pathname === lexical) requests.lexical++;
      if (pathname === '/data/manifest.json') requests.manifests++;
    });
    const start = performance.now();
    await page.goto(url); await page.locator('#word-input:enabled').waitFor({ timeout: 180000 });
    const coldClassicMs = Math.round(performance.now() - start);
    assert.equal(await page.locator('#last-guess-temperature').innerText(), format(pair.classic.temperature));
    assert.equal(requests.core, 3); assert.equal(requests.lexical, 0);
    const classicSave = await page.evaluate(() => localStorage.getItem('lexicalis.save.v1'));
    const switchStart = performance.now();
    await page.locator('#game-mode').selectOption('semantic');
    await page.locator('#word-input:enabled').waitFor();
    const firstSemanticMs = Math.round(performance.now() - switchStart);
    assert.equal(await page.locator('#last-guess-temperature').innerText(), format(pair.semantic.temperature));
    assert.equal(await page.locator('#attempts').innerText(), '1');
    assert.ok(await page.locator('#wolf-credit').isVisible());
    assert.equal(requests.core, 3); assert.equal(requests.lexical, 1);
    await page.screenshot({ path: `test-results/modes-real-${device}.png`, fullPage: true });
    const beforeReload = { ...requests };
    const reloadStart = performance.now();
    await page.reload(); await page.locator('#word-input:enabled').waitFor({ timeout: 180000 });
    const warmSemanticMs = Math.round(performance.now() - reloadStart);
    assert.equal(await page.locator('#game-mode').inputValue(), 'semantic');
    assert.equal(await page.locator('#last-guess-temperature').innerText(), format(pair.semantic.temperature));
    assert.equal(requests.core, beforeReload.core); assert.equal(requests.lexical, beforeReload.lexical);
    assert.equal(requests.manifests, beforeReload.manifests + 1);
    await page.locator('#word-input').fill(pair.target); await page.locator('#guess-button').click();
    await page.locator('#result').waitFor(); assert.equal(await page.locator('#neighbors li').count(), 1000);
    await page.locator('#game-mode').selectOption('classic'); await page.locator('#word-input:enabled').waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('lexicalis.save.v1')), classicSave);
    assert.equal(await page.locator('#last-guess-temperature').innerText(), format(pair.classic.temperature));
    assert.equal(requests.core, 3); assert.equal(requests.lexical, 1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const semanticSave = await page.evaluate(() => localStorage.getItem('lexicalis.save.semantic.v1'));
    const comparisonStart = performance.now();
    await page.locator('#game-mode').selectOption('comparison'); await page.locator('#word-input:enabled').waitFor();
    const firstComparisonMs = Math.round(performance.now() - comparisonStart);
    assert.equal(await page.locator('#last-guess-classic-temperature').innerText(), format(pair.classic.temperature));
    assert.equal(await page.locator('#last-guess-semantic-temperature').innerText(), format(pair.semantic.temperature));
    assert.equal(await page.locator('#attempts').innerText(), '1');
    for (const model of ['classic', 'semantic']) {
      const expected = pair[model];
      const rank = await page.locator(`#last-guess-${model}-progression`).innerText();
      assert.equal(rank.trim(), expected.progression === null ? '—' : String(expected.progression));
    }
    assert.equal(requests.core, 3); assert.equal(requests.lexical, 1);
    await page.screenshot({ path: `test-results/comparison-real-${device}.png`, fullPage: true });
    const beforeComparisonReload = { ...requests };
    const comparisonReloadStart = performance.now();
    await page.reload(); await page.locator('#word-input:enabled').waitFor({ timeout: 180000 });
    const warmComparisonMs = Math.round(performance.now() - comparisonReloadStart);
    assert.equal(await page.locator('#game-mode').inputValue(), 'comparison');
    assert.equal(await page.locator('#last-guess-classic-temperature').innerText(), format(pair.classic.temperature));
    assert.equal(await page.locator('#last-guess-semantic-temperature').innerText(), format(pair.semantic.temperature));
    assert.equal(requests.core, beforeComparisonReload.core); assert.equal(requests.lexical, beforeComparisonReload.lexical);
    assert.equal(requests.manifests, beforeComparisonReload.manifests + 1);
    await page.locator('#word-input').fill(pair.target); await page.locator('#guess-button').click();
    await page.locator('#result').waitFor();
    assert.equal(await page.locator('#neighbors li').count(), 1000);
    assert.equal(await page.locator('#semantic-neighbors li').count(), 1000);
    assert.equal(await page.evaluate(() => localStorage.getItem('lexicalis.save.v1')), classicSave);
    assert.equal(await page.evaluate(() => localStorage.getItem('lexicalis.save.semantic.v1')), semanticSave);
    await page.locator('#game-mode').selectOption('classic'); await page.locator('#word-input:enabled').waitFor();
    assert.equal(await page.locator('#last-guess-temperature').innerText(), format(pair.classic.temperature));
    results.push({ device, coldClassicMs, firstSemanticMs, warmSemanticMs, requestCounts: requests,
      firstComparisonMs, warmComparisonMs, comparisonScoresAndRanksMatch: true,
      comparisonWon: true, comparisonBothTop1000: true, threeSeparateSaves: true,
      nodeScoresMatch: true, classicSaveUnchanged: true, semanticWon: true, cacheReloadDataFetches: 0 });
    await context.close();
  }
  assert.deepEqual(errors, []);
  const report = { classicId: manifest.id, semanticId: manifest.semantic.id, words: words.length, mysteries: targets.length,
    additionalRuntimeBytes: manifest.files.lexicalRelations.bytes, results,
    limitation: 'Serveur local cloud ; mobile émulé avec CPU ×4, aucun appareil physique ni débit Internet mesuré.' };
  await writeFile('test-results/modes-real.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
