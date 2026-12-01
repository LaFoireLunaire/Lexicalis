// Streamed synthetic fixtures only. No generated words are written to public/.
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const publicRoot = path.join(root, 'public');
const count = 1005, dimensions = 500;
const words = Array.from({ length: count }, (_, i) => `mot${i}`);
words[0] = 'étoile'; words[1] = 'astre'; words[2] = 'lune'; words[3] = 'école';
const vectors = Buffer.alloc(count * dimensions * 4);
for (let i = 0; i < count; i++) {
  const angle = i * Math.PI / (count - 1);
  vectors.writeFloatLE(Math.cos(angle), i * dimensions * 4);
  vectors.writeFloatLE(Math.sin(angle), i * dimensions * 4 + 4);
}
const assets = { vocabulary: Buffer.from(JSON.stringify(words)), targets: Buffer.from('[0]'), vectors,
  ranking: Buffer.from(JSON.stringify(words.map((_, i) => i))) };
const manifest = { schemaVersion: 1, id: 'INPUT-TEST-FIXTURE', dimensions, count, targetCount: 1,
  rankedCount: count, acceptedCount: count, inputPolicy: 'ranking-v1', dtype: 'float32-le', normalized: true,
  files: Object.fromEntries(Object.entries(assets).map(([name, bytes]) => [name, {
    url: name, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
  }])) };
let mode = 'normal', assetRequests = 0;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const pathname = new URL(req.url, 'http://fixture.test').pathname;
  if (pathname === '/data/manifest.json') {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(manifest)); return;
  }
  const name = pathname.slice('/data/'.length);
  if (pathname.startsWith('/data/') && assets[name]) {
    assetRequests++;
    if (name !== 'vectors') { res.end(assets[name]); return; }
    let bytes = assets[name];
    if (mode === 'truncated') bytes = bytes.subarray(0, bytes.length - 4);
    if (mode === 'oversized') bytes = Buffer.concat([bytes, Buffer.from([1])]);
    if (mode === 'gzip') {
      bytes = gzipSync(bytes);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', bytes.length);
    }
    const chunk = mode === 'gzip' ? Math.ceil(bytes.length / 8) : 32768;
    for (let offset = 0; offset < bytes.length; offset += chunk) {
      if (res.destroyed) return;
      res.write(bytes.subarray(offset, offset + chunk));
      await pause(8);
    }
    res.end(); return;
  }
  try {
    const file = path.resolve(publicRoot, '.' + (pathname === '/' ? '/index.html' : decodeURIComponent(pathname)));
    if (!file.startsWith(publicRoot + path.sep)) { res.writeHead(403).end(); return; }
    let bytes = await readFile(file);
    if (pathname === '/assets/worker.js' && mode === 'no-stream-api') {
      bytes = Buffer.concat([Buffer.from("Object.defineProperty(Response.prototype, 'body', { get() { return null; } });\n"), bytes]);
    }
    res.setHeader('Content-Type', { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[path.extname(file)] || 'application/octet-stream');
    res.end(bytes);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true });
const cases = [], issues = [];
let blog;

async function observe(context) {
  await context.addInitScript(() => {
    window.loadingSamples = [];
    document.addEventListener('DOMContentLoaded', () => {
      const bar = document.getElementById('word-loading');
      const record = () => {
        if (!bar.hidden) window.loadingSamples.push({ phase: bar.dataset.phase,
          value: bar.hasAttribute('aria-valuenow') ? Number(bar.getAttribute('aria-valuenow')) : null });
      };
      new MutationObserver(record).observe(bar, { attributes: true });
      record();
    });
  });
}
async function ready(page) { await page.locator('#word-input:enabled').waitFor(); }
async function aligned(frame) {
  await frame.waitForFunction(() => {
    const top = document.getElementById('word-input').getBoundingClientRect().top - (visualViewport?.offsetTop || 0);
    return Math.abs(top - 12) < 2;
  });
}
try {
  await mkdir(path.join(root, 'test-results'), { recursive: true });
  const context = await browser.newContext();
  await observe(context);
  const page = await context.newPage();
  page.on('pageerror', error => issues.push(error.message));
  await page.goto(url);
  await page.waitForFunction(() => {
    const bar = document.getElementById('word-loading');
    const value = Number(bar.getAttribute('aria-valuenow'));
    return bar.dataset.phase === 'download' && value > 0 && value < 100;
  });
  assert.ok(await page.locator('#word-input').isDisabled());
  assert.equal(await page.locator('#guess-form').getAttribute('aria-busy'), 'true');
  await page.screenshot({ path: path.join(root, 'test-results/input-loading-progress.png') });
  await ready(page);
  const samples = await page.evaluate(() => window.loadingSamples);
  for (const phase of ['download', 'integrity', 'vectors']) {
    const values = samples.filter(sample => sample.phase === phase).map(sample => sample.value);
    assert.ok(values.includes(0) && values.includes(100), `${phase}: ${JSON.stringify(values)}`);
    assert.ok(values.every((value, i) => value >= 0 && value <= 100 && (i === 0 || value >= values[i - 1])));
  }
  assert.ok(await page.locator('#word-loading').isHidden());
  assert.ok(await page.locator('#word-loading-status').isHidden());
  assert.equal(await page.locator('#word-input').getAttribute('aria-describedby'), null);
  cases.push('Progression réelle du flux sans Content-Length, de l’intégrité et des normes ; champ bloqué jusqu’à validation');
  assert.equal(await page.locator('#word-input').getAttribute('type'), 'search');
  assert.equal(await page.locator('#word-input').getAttribute('autocomplete'), 'off');
  assert.equal(await page.locator('#guess-form').getAttribute('autocomplete'), 'off');
  assert.equal(await page.locator('#word-input').getAttribute('autocorrect'), 'off');
  assert.equal(await page.locator('#word-input').getAttribute('enterkeyhint'), 'send');
  cases.push('Champ déclaré comme recherche, sans remplissage automatique ni correction automatique');
  const before = assetRequests;
  await page.reload();
  await ready(page);
  assert.equal(assetRequests, before);
  const warm = await page.evaluate(() => window.loadingSamples);
  assert.ok(warm.some(sample => sample.phase === 'cache'));
  assert.ok(warm.some(sample => sample.phase === 'integrity' && sample.value === 100));
  cases.push('Actualisation : progression de lecture/vérification du cache, zéro téléchargement de données');
  await context.close();

  for (const policy of ['gzip', 'no-stream-api', 'truncated', 'oversized']) {
    mode = policy;
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.on('pageerror', error => issues.push(error.message));
    await page.goto(url);
    if (policy === 'truncated' || policy === 'oversized') {
      await page.locator('#retry-button').waitFor();
      assert.ok(await page.locator('#word-input').isDisabled());
      assert.ok(await page.locator('#word-loading').isHidden());
      assert.match(await page.locator('#retry-button').getAttribute('title'), /incomplet|taille/);
      mode = 'normal';
      await page.locator('#retry-button').click();
    }
    await ready(page);
    assert.ok(await page.locator('#word-loading').isHidden());
    cases.push({ gzip: 'Compression HTTP : progression et intégrité fondées sur les octets décodés',
      'no-stream-api': 'Sans API de flux : téléchargement classique toujours utilisable',
      truncated: 'Flux tronqué : refus, arrêt de la barre, puis nouvelle tentative réussie',
      oversized: 'Flux trop grand : refus avant débordement, puis nouvelle tentative réussie' }[policy]);
    await context.close();
  }
  mode = 'normal';

  const mobile = await browser.newContext({ ...devices['Pixel 7'] });
  await mobile.addInitScript(game => localStorage.setItem('lexicalis.save.v1', JSON.stringify({ game })),
    { schemaVersion: 1, dataId: manifest.id, target: 0,
      entries: Array.from({ length: 80 }, (_, i) => ({ index: i + 20, kind: 'guess' })), outcome: 'playing' });
  const phone = await mobile.newPage();
  phone.on('pageerror', error => issues.push(error.message));
  await phone.goto(url);
  await ready(phone);
  assert.equal(await phone.evaluate(() => document.activeElement.id), '');
  const listPosition = await phone.locator('.table-wrap').evaluate(node => { node.scrollTop = 120; return node.scrollTop; });
  await phone.locator('#word-input').tap();
  await aligned(phone);
  assert.equal(await phone.locator('.table-wrap').evaluate(node => node.scrollTop), listPosition);
  await phone.setViewportSize({ width: 393, height: 420 });
  await aligned(phone);
  await phone.setViewportSize({ width: 393, height: 851 });
  await aligned(phone);
  await phone.keyboard.type('astre');
  await phone.keyboard.press('Enter');
  await phone.waitForFunction(() => document.getElementById('attempts').textContent === '81');
  await aligned(phone);
  await phone.locator('#word-input').fill('école');
  await phone.locator('#guess-button').tap();
  await phone.waitForFunction(() => document.getElementById('attempts').textContent === '82');
  assert.equal(await phone.locator('.table-wrap').evaluate(node => node.scrollTop), listPosition);
  await phone.screenshot({ path: path.join(root, 'test-results/mobile-input-focused.png') });
  await phone.locator('#rules-button').tap();
  await phone.locator('#rules-dialog').waitFor();
  await phone.waitForFunction(() => document.getElementById('mobile-input-spacer').hidden);
  cases.push('Mobile émulé : focus à 12 px du haut, redimensionnement, Entrée et tap Proposer ; position de la liste conservée');
  await mobile.close();

  const shifted = await browser.newContext({ ...devices['Pixel 7'] });
  await shifted.addInitScript(() => {
    const viewport = Object.assign(new EventTarget(), { offsetTop: 0, scale: 1, height: innerHeight });
    Object.defineProperty(window, 'visualViewport', { value: viewport });
  });
  const shiftedPage = await shifted.newPage();
  await shiftedPage.goto(url);
  await ready(shiftedPage);
  await shiftedPage.locator('#word-input').tap();
  await aligned(shiftedPage);
  await shiftedPage.evaluate(() => {
    visualViewport.offsetTop = 60; visualViewport.height = 360;
    visualViewport.dispatchEvent(new Event('resize'));
  });
  await aligned(shiftedPage);
  const scrollBeforeZoom = await shiftedPage.evaluate(() => scrollY);
  await shiftedPage.evaluate(() => {
    visualViewport.scale = 2; visualViewport.offsetTop = 90;
    visualViewport.dispatchEvent(new Event('resize'));
  });
  await shiftedPage.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await shiftedPage.evaluate(() => scrollY), scrollBeforeZoom);
  cases.push('VisualViewport simulé : décalage visible pris en compte ; aucun repositionnement pendant un zoom');
  await shifted.close();

  blog = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;overflow:hidden}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style><iframe src="${url}"></iframe>`);
  });
  await new Promise(resolve => blog.listen(0, '127.0.0.1', resolve));
  const embedded = await browser.newContext({ ...devices['Pixel 7'] });
  const blogPage = await embedded.newPage();
  await blogPage.goto(`http://localhost:${blog.address().port}/`);
  const child = blogPage.frames().find(frame => frame.parentFrame());
  await ready(child);
  await child.locator('#word-input').tap();
  await aligned(child);
  assert.equal(await blogPage.evaluate(() => scrollY), 0);
  cases.push('Iframe plein écran d’une autre origine : alignement dans le jeu, sans défilement du parent');
  await embedded.close();
  assert.deepEqual(issues, []);
  const report = { checks: cases.length, cases, fixtureOnly: true, httpCache: 'no-store',
    actualWorkerAndIndexedDB: true, browser: await browser.version(),
    limit: 'Mobile émulé et VisualViewport simulé ; pas de clavier Android physique ni contrôle des boutons natifs de Chrome.' };
  await writeFile(path.join(root, 'test-results/input-experience.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
  if (blog) await new Promise(resolve => blog.close(resolve));
  await new Promise(resolve => server.close(resolve));
}
