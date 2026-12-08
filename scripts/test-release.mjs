// Validate the actual archive, project subpath and a separate Blogger-like origin.
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat, mkdtemp, mkdir, copyFile, rm, writeFile, readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const root = path.resolve(import.meta.dirname, '..');
const release = path.resolve(process.argv[2] || path.join(root, 'dist/release'));
const temp = await mkdtemp(path.join(os.tmpdir(), 'lexicalis-release-'));
function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`${command}: exit ${code}`)));
  });
}
let siteServer, blogServer, browser, delayedMatrix;
try {
  await run('python3', ['-c', `
import hashlib,json,sys,zipfile
from pathlib import Path
release=Path(sys.argv[1]); target=Path(sys.argv[2])/'Lexicalis'
archive=release/'lexicalis-site.zip'
expected=(release/'lexicalis-site.zip.sha256').read_text().split()[0]
assert hashlib.file_digest(archive.open('rb'),'sha256').hexdigest()==expected
with zipfile.ZipFile(archive) as z:
 assert z.testzip() is None
 for info in z.infolist():
  assert not Path(info.filename).is_absolute() and '..' not in Path(info.filename).parts
  assert not info.filename.startswith(('.git/', '.cache/', '.venv/', 'node_modules/'))
 z.extractall(target)
report=json.loads((release/'release.json').read_text())
for record in report['files']:
 p=target/record['path']
 assert p.stat().st_size==record['bytes']
 assert hashlib.file_digest(p.open('rb'),'sha256').hexdigest()==record['sha256']
print('Archive : CRC, SHA-256 et inventaire vérifiés ; extraction sous /Lexicalis/.')
`, release, temp]);
  siteServer = createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://local.test').pathname);
      if (pathname === delayedMatrix?.path) await delayedMatrix.ready;
      let filename = path.resolve(temp, '.' + pathname);
      if (!filename.startsWith(temp + path.sep)) { res.writeHead(403).end(); return; }
      let info = await stat(filename);
      if (info.isDirectory()) {
        if (!pathname.endsWith('/')) { res.writeHead(302, { Location: pathname + '/' }).end(); return; }
        filename = path.join(filename, 'index.html');
        info = await stat(filename);
      }
      const type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
        '.json': 'application/json' }[path.extname(filename)] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': info.size });
      createReadStream(filename).pipe(res);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => siteServer.listen(0, '127.0.0.1', resolve));
  const appUrl = `http://127.0.0.1:${siteServer.address().port}/Lexicalis/`;
  await run('node', ['scripts/smoke-real-data.mjs', appUrl]);
  await mkdir(path.join(root, 'test-results'), { recursive: true });
  await copyFile(path.join(root, 'test-results/real-browser.json'), path.join(root, 'test-results/release-browser.json'));

  const releaseInfo = JSON.parse(await readFile(path.join(release, 'release.json'), 'utf8'));
  const dataManifest = JSON.parse(await readFile(path.join(temp, 'Lexicalis/data/manifest.json'), 'utf8'));
  assert.equal(dataManifest.semantic, undefined);
  assert.ok(!['lexicalRelations', 'wolfSource', 'wolfLicense'].some(name => Object.hasOwn(dataManifest.files, name)));
  const manifestUrl = new URL('data/manifest.json', appUrl).href;
  const assetUrls = new Set(Object.values(dataManifest.files).map(record => new URL(record.url, manifestUrl).href));
  const motusUrl = new URL('motus.html', appUrl).href;
  const ffxivUrl = new URL('ffxiv/', appUrl).href;
  const ffxivManifest = JSON.parse(await readFile(path.join(temp, 'Lexicalis/ffxiv/data/manifest.json'), 'utf8'));
  const catalogue = JSON.parse(await readFile(path.join(temp, 'Lexicalis/ffxiv/data', ffxivManifest.files.catalogue.url), 'utf8'));
  const embed = (await readFile(path.join(release, 'blogger.html'), 'utf8')).replace(releaseInfo.siteUrl, appUrl);
  blogServer = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><html lang="fr"><title>Blogger — test isolé</title><style>
      body{margin:0;background:#ffe0e0}table{display:none}input{font-size:60px}
      .blog-column{width:440px;max-width:80%;margin:100px auto;transform:translateZ(0);overflow:hidden}
      iframe{max-width:300px!important;height:200px!important;border:8px solid red}
      </style><header>En-tête du blog</header><main class="blog-column"><h1>Titre Blogger</h1>${embed}</main><aside>Colonne du blog</aside></html>`);
  });
  await new Promise(resolve => blogServer.listen(0, '127.0.0.1', resolve));
  const blogUrl = `http://localhost:${blogServer.address().port}/`;
  // Restore Chromium's feature defaults: Playwright disables third-party storage
  // partitioning by default, which prevents IndexedDB in a cross-site iframe.
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    headless: true, args: ['--disable-features='] });
  const context = await browser.newContext({ ...devices['Pixel 7'] });
  const targets = JSON.parse(await readFile(path.join(temp, 'Lexicalis/data', dataManifest.files.targets.url), 'utf8'));
  const vocabulary = JSON.parse(await readFile(path.join(temp, 'Lexicalis/data', dataManifest.files.vocabulary.url), 'utf8'));
  const target = targets.find(index => vocabulary[index] !== 'ordinateur');
  assert.ok(Number.isInteger(target));
  await context.addInitScript(({ target, id, spaceId }) => {
    // A real controlled target prevents an accidental instant win in this flow.
    if (!localStorage.getItem('lexicalis.save.v1')) localStorage.setItem('lexicalis.save.v1', JSON.stringify({
      game: { schemaVersion: 1, dataId: id, spaceId, target, entries: [], outcome: 'playing', lastSequence: null },
    }));
  }, { target, id: dataManifest.id, spaceId: dataManifest.spaceId });
  const page = await context.newPage();
  const errors = [];
  const requests = { manifests: 0, assets: 0 };
  const ffxivRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (request.url() === manifestUrl) requests.manifests++;
    if (assetUrls.has(request.url())) requests.assets++;
    if (request.url().startsWith(ffxivUrl)) ffxivRequests.push(request.url());
  });
  // A different hostname also exercises the browser's third-party storage rules.
  await page.goto(blogUrl);
  const frame = page.frameLocator('iframe');
  await frame.locator('#word-input:enabled').waitFor({ timeout: 180000 });
  assert.equal(requests.assets, dataManifest.files.ranking ? 4 : 3);
  assert.equal(await frame.locator('#guesses-table').evaluate(node => getComputedStyle(node).display), 'table');
  assert.equal(await frame.locator('.mode-picker, #game-mode, #wolf-credit, #semantic-neighbors-panel').count(), 0);
  assert.ok(await frame.locator('html').evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await frame.locator('#word-input').fill('ordinateur');
  await frame.locator('#guess-button').click();
  await frame.locator('#guesses tr').waitFor();
  assert.equal(await frame.locator('#attempts').innerText(), '1');
  const lastTemperature = await frame.locator('#last-guess-temperature').innerText();
  const beforeReload = { ...requests };
  await page.reload();
  await frame.locator('#word-input:enabled').waitFor({ timeout: 180000 });
  assert.equal(requests.assets - beforeReload.assets, 0);
  assert.equal(requests.manifests - beforeReload.manifests, 1);
  assert.equal(await frame.locator('#attempts').innerText(), '1');
  assert.equal(await frame.locator('#last-guess-temperature').innerText(), lastTemperature);
  assert.equal(await page.locator('#lexicalis-blogger-frame').evaluate(node => node.parentNode === document.body), true);
  for (const viewport of [{ width: 320, height: 700 }, { width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    const bounds = await page.locator('#lexicalis-blogger-frame').boundingBox();
    assert.ok(Math.abs(bounds.x) < 1 && Math.abs(bounds.y) < 1);
    assert.ok(Math.abs(bounds.width - viewport.width) < 1 && Math.abs(bounds.height - viewport.height) < 1, JSON.stringify({ bounds, viewport }));
    assert.ok(await frame.locator('html').evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await frame.getByRole('heading', { name: 'Lexicalis', exact: true }).count(), 1);
    const logo = await frame.locator('.game-logo').boundingBox();
    assert.ok(Math.abs(logo.width - (viewport.width <= 680 ? 120 : 240)) < 1);
    assert.ok(Math.abs(logo.width / logo.height - 2170 / 725) < 0.01);
    assert.equal(await frame.locator('.brand, .introduction, .unlimited, .panel-foot, .privacy, .compass-card, .list-toolbar, #feedback, #sort, .sidebar, .help-card, #empty').count(), 0);
    assert.equal(await frame.locator('.game-panel #hint-button').count(), 1);
    assert.ok(await frame.locator('#new-button').isHidden());
    assert.ok(await frame.locator('#give-up-button').isVisible());
    const layout = await frame.locator('.game-layout').boundingBox();
    const panel = await frame.locator('.game-panel').boundingBox();
    assert.ok(Math.abs(layout.width - panel.width) < 1);
    const gameWidth = await frame.locator('.lexicalis').evaluate(node => node.getBoundingClientRect().width);
    assert.ok(Math.abs(gameWidth - viewport.width) < 1);
  }
  assert.deepEqual(errors, []);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: path.join(root, 'test-results/release-blogger.png'), fullPage: true });
  // Start the interactive mobile flow at its final viewport after the wide
  // layout sweep; a reload also rechecks the existing Classic save/cache.
  await page.reload();
  await frame.locator('#word-input:enabled').waitFor({ timeout: 180000 });
  const classicSave = await frame.locator('html').evaluate(() => localStorage.getItem('lexicalis.save.v1'));
  assert.ok(vocabulary.includes('banane') && vocabulary.includes('cabane'));
  await frame.locator('html').evaluate(dataId => localStorage.setItem('lexicalis.save.motus.v1', JSON.stringify({
    game: { schemaVersion: 1, dataId, target: 'BANANE', entries: [], outcome: 'playing' },
  })), dataManifest.id);
  const beforeMotus = { ...requests };
  try {
    await frame.getByRole('link', { name: 'Motus', exact: true }).click({ timeout: 5000 });
  } catch (error) {
    const geometry = await frame.locator('.game-modes').evaluate(node => ({
      scrollY, width: innerWidth, height: innerHeight,
      viewport: { top: visualViewport.offsetTop, left: visualViewport.offsetLeft, scale: visualViewport.scale },
      links: [...node.children].map(link => {
        const r = link.getBoundingClientRect();
        return { label: link.textContent, rect: { x: r.x, y: r.y, width: r.width, height: r.height },
          hit: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.outerHTML };
      }),
    }));
    const parent = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, scrollY,
      scale: visualViewport.scale, viewportWidth: visualViewport.width }));
    const bounds = await frame.getByRole('link', { name: 'Motus', exact: true }).boundingBox();
    console.log(JSON.stringify({ motusNavigationGeometry: geometry, parent, bounds }));
    await page.screenshot({ path: path.join(root, 'test-results/motus-iframe-click.png') });
    throw error;
  }
  await frame.locator('#word-input:enabled').waitFor({ timeout: 180000 });
  assert.equal(await frame.locator('.motus-row').count(), 6);
  assert.equal(await frame.locator('.motus-row:first-child .motus-cell').count(), 6);
  assert.equal(await frame.locator('.motus-row:first-child .motus-cell:first-child').innerText(), 'B');
  assert.equal(requests.assets, beforeMotus.assets);
  await frame.locator('#word-input').fill('cabane');
  await frame.locator('#guess-button').click();
  await frame.locator('.motus-row:first-child .present').waitFor();
  assert.equal(await frame.locator('#attempts').innerText(), '1');
  const motusSave = await frame.locator('html').evaluate(() => localStorage.getItem('lexicalis.save.motus.v1'));
  await frame.getByRole('link', { name: 'Proximité', exact: true }).click();
  await frame.locator('#word-input:enabled').waitFor({ timeout: 180000 });
  assert.equal(await frame.locator('#last-guess-temperature').innerText(), lastTemperature);
  assert.equal(await frame.locator('html').evaluate(() => localStorage.getItem('lexicalis.save.v1')), classicSave);
  assert.equal(requests.assets, beforeMotus.assets);
  await frame.getByRole('link', { name: 'Motus', exact: true }).click();
  await frame.locator('#word-input:enabled').waitFor({ timeout: 180000 });
  assert.equal(await frame.locator('html').evaluate(() => localStorage.getItem('lexicalis.save.motus.v1')), motusSave);
  for (const viewport of [{ width: 320, height: 700 }, { width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    assert.ok(await frame.locator('html').evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await frame.locator('.motus-row:first-child .present').evaluate(node => getComputedStyle(node).borderRadius), '50%');
  }
  await frame.locator('#word-input').fill('BANANE');
  await frame.locator('#guess-button').click();
  await frame.locator('#result').waitFor();
  assert.equal(await frame.locator('#result strong').innerText(), 'BANANE');
  assert.equal(await frame.locator('.motus-row:nth-child(2) .correct').count(), 6);
  assert.equal(requests.assets, beforeMotus.assets);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: path.join(root, 'test-results/release-blogger-motus.png'), fullPage: true });
  assert.deepEqual(ffxivRequests, []);
  const finishedMotus = await frame.locator('html').evaluate(() => localStorage.getItem('lexicalis.save.motus.v1'));
  const targetFFXIV = catalogue.entities.find(entity => entity.libelle_fr === 'Pictomancien').id;
  const krile = catalogue.entities.find(entity => entity.libelle_fr === 'Krile').id;
  const palette = catalogue.entities.find(entity => entity.libelle_fr === 'Palette soustractive').id;
  const sahuagin = catalogue.entities.find(entity => entity.libelle_fr === 'Sahuagin').id;
  const arc = catalogue.entities.find(entity => entity.libelle_fr === 'Arc').id;
  const amon = catalogue.entities.find(entity => entity.libelle_fr === 'Amon').id;
  const kobold = catalogue.entities.find(entity => entity.libelle_fr === 'Kobold').id;
  const maze = catalogue.entities.find(entity => entity.libelle_fr === 'Dédale antique');
  const groupsThrough = id => catalogue.expansions.slice(0, catalogue.expansions.findIndex(group => group.id === id) + 1);
  const stormblood = groupsThrough('stormblood').flatMap(group => group.candidates);
  const stormbloodIds = new Set(groupsThrough('stormblood').flatMap(group => group.entries));
  const heavenswardIds = new Set(groupsThrough('heavensward').flatMap(group => group.entries));
  const endwalker = groupsThrough('endwalker').flatMap(group => group.candidates);
  const endwalkerIds = new Set(groupsThrough('endwalker').flatMap(group => group.entries));
  const endwalkerNames = new Set(catalogue.entities.filter(entity => endwalkerIds.has(entity.id)).map(entity => entity.libelle_fr));
  assert.ok(catalogue.candidates.includes(targetFFXIV));
  assert.ok(catalogue.retiredJobActions.includes(palette) && catalogue.previousCandidates.includes(palette));
  assert.ok(catalogue.expansions[0].entries.includes(amon));
  assert.ok(catalogue.expansions[0].entries.includes(kobold));
  for (const [expansionId, name] of [
    ['arr', 'Nedrick'], ['heavensward', 'Khloe'], ['stormblood', 'Gabranth'],
    ['shadowbringers', 'Sicinius'], ['endwalker', 'Corvos'], ['dawntrail', 'Lindblum'],
  ]) {
    const id = catalogue.entities.find(entity => entity.libelle_fr === name).id;
    assert.deepEqual(catalogue.expansions.filter(group => group.entries.includes(id)).map(group => group.id),
      [expansionId], name);
  }
  assert.ok(catalogue.expansions[0].candidates.includes(maze.id));
  assert.deepEqual(maze.formes_reference_fr, ['Dédale antique', 'Le Dédale antique']);
  assert.deepEqual(catalogue.aliases.find(alias => alias.normalise === 'le dedale antique').entites, [maze.id]);
  for (const name of ['Eurêka', 'Pilier des Cieux', 'Arsenal de Baldesion']) {
    const id = catalogue.entities.find(entity => entity.libelle_fr === name).id;
    assert.ok(stormbloodIds.has(id) && !heavenswardIds.has(id), name);
  }
  assert.ok(heavenswardIds.has(catalogue.entities.find(entity => entity.libelle_fr === 'Palais des morts').id));
  assert.ok(!stormbloodIds.has(catalogue.entities.find(entity => entity.libelle_fr === 'Eurêka Orthos').id));
  assert.deepEqual(catalogue.aliases.find(alias => alias.normalise === 'sahagin').entites, [sahuagin]);
  assert.deepEqual(catalogue.aliases.find(alias => alias.normalise === 'arc').entites, [arc]);
  await context.addInitScript(({ target, krile, url }) => {
    const key = 'lexicalis.save.ffxiv.v1';
    if (location.href.startsWith(url) && !localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify({ schemaVersion: 1, target, outcome: 'playing',
        attempts: [{ text: 'Krile', entityId: krile }] }));
    }
  }, { target: targetFFXIV, krile, url: ffxivUrl });
  let releaseMatrix;
  delayedMatrix = {
    path: new URL(`data/${ffxivManifest.files.temperatures.url}`, ffxivUrl).pathname,
    ready: new Promise(resolve => { releaseMatrix = resolve; }),
  };
  try {
    await frame.getByRole('link', { name: 'FFXIV', exact: true }).click();
    await frame.locator('#word-loading[data-phase="download"]').waitFor();
    assert.ok(await frame.locator('#word-input').isDisabled());
  } finally {
    releaseMatrix();
    delayedMatrix = null;
  }
  const readyFFXIV = frame.locator('html[data-game-mode="ffxiv"] #word-input:enabled');
  await readyFFXIV.waitFor({ timeout: 60000 });
  const readFFXIV = () => frame.locator('html').evaluate(() => localStorage.getItem('lexicalis.save.ffxiv.v2'));
  const migratedFFXIV = JSON.parse(await readFFXIV()).game;
  assert.equal(migratedFFXIV.target, targetFFXIV);
  assert.equal(migratedFFXIV.schemaVersion, 2);
  assert.equal(await frame.locator('#last-guess-word').innerText(), 'Krile');
  assert.equal(await frame.locator('#last-guess-temperature').innerText(), '93,33 °C');
  assert.equal(await frame.locator('nav[aria-label="Mode de jeu"] a[aria-current="page"]').innerText(), 'FFXIV');
  assert.equal(requests.assets, beforeMotus.assets);
  assert.equal(await frame.getByText('Explorer le lexique', { exact: true }).count(), 0);
  assert.equal(await frame.getByText('Comparer deux appellations', { exact: true }).count(), 0);
  const ffxivInput = frame.locator('#word-input');
  const ffxivLatest = frame.locator('#last-guess-word');
  const submitFFXIV = async word => {
    await ffxivInput.fill(word);
    await frame.locator('#guess-button').click();
  };
  const spelling = frame.locator('#spelling-suggestion');
  const proposeSpelling = word => spelling.getByRole('button', { name: `Proposer « ${word} »`, exact: true });
  const beforeSpelling = await readFFXIV();
  await submitFFXIV('Yshtola');
  await proposeSpelling("Y'shtola").waitFor();
  assert.equal(await readFFXIV(), beforeSpelling);
  assert.equal(await ffxivLatest.innerText(), 'Krile');
  assert.equal(await ffxivInput.getAttribute('aria-describedby'), 'spelling-suggestion');
  await ffxivInput.fill('ARC');
  await spelling.waitFor({ state: 'hidden' });
  assert.equal(await ffxivInput.getAttribute('aria-describedby'), null);
  await submitFFXIV('ARC');
  await ffxivLatest.filter({ hasText: /^Arc$/ }).waitFor();
  const choices = frame.getByRole('dialog', { name: 'Quel sens voulez-vous proposer ?' });
  assert.ok(await choices.isHidden());
  assert.equal(JSON.parse(await readFFXIV()).game.entries.at(-1).entityId, arc);
  await submitFFXIV('Doma Caslte');
  await proposeSpelling('doma castle').click();
  await choices.waitFor();
  assert.equal(await frame.locator('#attempts').innerText(), '2');
  await choices.getByRole('button', { name: 'Annuler' }).click();
  assert.equal(await frame.locator('#attempts').innerText(), '2');
  await submitFFXIV('Doma Caslte');
  await proposeSpelling('doma castle').click();
  await choices.getByRole('button', { name: 'Château de Doma · lieu', exact: true }).click();
  await ffxivLatest.filter({ hasText: /^Château de Doma$/ }).waitFor();
  assert.equal(await frame.locator('#attempts').innerText(), '3');

  for (const abbreviation of ['DNS', 'MEN', 'OCC', 'PEC', 'PCT']) {
    await submitFFXIV(abbreviation);
    await frame.locator('#word-input[aria-invalid="true"]').waitFor();
    assert.match(await ffxivInput.evaluate(input => input.validationMessage), /absente du dictionnaire/);
    assert.equal(await frame.locator('#attempts').innerText(), '3');
  }

  await frame.locator('#hint-button').click();
  await ffxivLatest.filter({ hasText: 'Pinceau' }).waitFor();
  assert.equal(await frame.locator('#last-guess-temperature').innerText(), '95,18 °C');
  assert.equal(await frame.locator('#last-guess-progression .progress-count').innerText(), '999');
  await frame.locator('#last-guess-row .animate-progress').waitFor({ state: 'attached' });
  assert.equal(await frame.locator('#attempts').innerText(), '3');
  assert.equal(await frame.locator('#hint-count').innerText(), '1');

  await submitFFXIV('Pictomancer');
  await ffxivLatest.filter({ hasText: 'Pictomancer' }).waitFor();
  assert.equal(await frame.locator('#last-guess-temperature').innerText(), '99,99 °C');
  assert.ok(await frame.locator('#result').isHidden());
  await submitFFXIV('pictomancer');
  await frame.locator('#guess-button:enabled').waitFor();
  assert.equal(await frame.locator('#last-guess-word').innerText(), 'Pictomancer · nom français requis');
  assert.equal(await frame.locator('#last-guess-number').innerText(), '4');
  assert.equal(await frame.locator('#attempts').innerText(), '4');
  assert.equal(await frame.locator('#guesses tr').count(), 5);
  assert.equal(await frame.locator('#last-guess-row .animate-progress').count(), 0);

  await submitFFXIV('Foulkes');
  await proposeSpelling('Foulques').click();
  await ffxivLatest.filter({ hasText: /^Foulques$/ }).waitFor();
  assert.equal(await frame.locator('#attempts').innerText(), '5');
  await submitFFXIV('Limsa');
  await ffxivLatest.filter({ hasText: /^Limsa Lominsa$/ }).waitFor();
  await frame.locator('#guesses').getByText('Limsa Lominsa', { exact: true }).waitFor();
  assert.equal(await frame.locator('#attempts').innerText(), '6');
  const afterLimsa = await readFFXIV();
  assert.equal(JSON.parse(afterLimsa).game.entries.at(-1).text, 'Limsa');
  await submitFFXIV('Limsa Lominsa');
  await frame.locator('#guess-button:enabled').waitFor();
  assert.equal(await readFFXIV(), afterLimsa);
  assert.equal(await frame.locator('#last-guess-number').innerText(), '6');

  const expansion = frame.getByLabel('Extension maximale de la partie');
  const pendingExpansion = frame.locator('#ffxiv-expansion-note');
  const beforeFiltering = JSON.parse(await readFFXIV()).game;
  await expansion.selectOption('stormblood');
  const ffxivSave = await readFFXIV();
  assert.equal(JSON.parse(ffxivSave).expansion, 'stormblood');
  assert.deepEqual(JSON.parse(ffxivSave).game, beforeFiltering);
  assert.ok(await pendingExpansion.isVisible());
  await frame.getByRole('link', { name: 'Proximité', exact: true }).click();
  await frame.locator('html:not([data-game-mode]) #word-input:enabled').waitFor({ timeout: 180000 });
  assert.equal(await frame.locator('html').evaluate(() => localStorage.getItem('lexicalis.save.v1')), classicSave);
  await frame.getByRole('link', { name: 'FFXIV', exact: true }).click();
  await readyFFXIV.waitFor({ timeout: 60000 });
  assert.equal(await readFFXIV(), ffxivSave);
  assert.equal(await expansion.inputValue(), 'stormblood');
  assert.equal(await frame.locator('html').evaluate(() => localStorage.getItem('lexicalis.save.motus.v1')), finishedMotus);
  assert.equal(await frame.locator('#attempts').innerText(), '6');
  await ffxivLatest.filter({ hasText: /^Limsa Lominsa$/ }).waitFor();
  const ffxivFrame = page.frame({ url: ffxivUrl });
  for (const size of [{ width: 320, height: 700 }, { width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(size);
    await ffxivFrame.waitForFunction(width => innerWidth === width, size.width, { timeout: 10000 });
    assert.ok(await frame.locator('html').evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await frame.locator('.game-logo').evaluate(logo => getComputedStyle(logo).width),
      size.width <= 680 ? '120px' : '240px');
    assert.ok(await expansion.evaluate(select => select.getBoundingClientRect().height <= 36));
  }
  await submitFFXIV('Pictomancine');
  await proposeSpelling('Pictomancien').click();
  await frame.locator('#result strong').waitFor();
  assert.equal(await frame.locator('#result strong').innerText(), 'Pictomancien');
  assert.equal(await frame.locator('#last-guess-progression .progress-count').innerText(), '1000');
  assert.ok(await ffxivInput.isDisabled());
  await frame.getByText('Voir les mots voisins', { exact: true }).click();
  assert.equal(await frame.locator('#neighbors li').count(), 1000);
  assert.equal(await frame.locator('#neighbors li').nth(1).locator('b').innerText(), 'Pinceau');
  assert.match(await frame.locator('#neighbors li').nth(1).locator('span').innerText(), /95,18 °C/);

  await frame.locator('#new-button').click();
  await frame.locator('#word-input:enabled').waitFor();
  assert.equal(await frame.locator('#attempts').innerText(), '0');
  assert.equal(await frame.locator('#hint-count').innerText(), '0');
  assert.ok(await frame.locator('#new-button').isVisible());
  assert.ok(await frame.locator('#give-up-button').isHidden());
  const stormbloodGame = JSON.parse(await readFFXIV()).game;
  assert.equal(stormbloodGame.expansionLimit, 'stormblood');
  assert.ok(stormblood.includes(stormbloodGame.target));
  assert.ok(await pendingExpansion.isHidden());
  for (const word of ['Pictomancien', 'Firmament', 'Corvos', 'Lindblum']) {
    await submitFFXIV(word);
    await frame.locator('#word-input[aria-invalid="true"]').waitFor();
    assert.match(await ffxivInput.evaluate(input => input.validationMessage), /hors du vocabulaire/);
    assert.deepEqual(JSON.parse(await readFFXIV()).game, stormbloodGame);
  }
  await submitFFXIV('Corvoss');
  await frame.locator('#word-input[aria-invalid="true"]').waitFor();
  assert.ok(await spelling.isHidden());
  assert.deepEqual(JSON.parse(await readFFXIV()).game, stormbloodGame);
  await expansion.selectOption('endwalker');
  await ffxivFrame.waitForFunction(candidates => {
    const saved = JSON.parse(localStorage.getItem('lexicalis.save.ffxiv.v2'));
    return saved.game.expansionLimit === 'endwalker' && candidates.includes(saved.game.target) &&
      !document.querySelector('#guess-button').disabled;
  }, endwalker);
  await submitFFXIV('Corvoss');
  await proposeSpelling('Corvos').waitFor();
  assert.equal(await frame.locator('#attempts').innerText(), '0');
  await proposeSpelling('Corvos').click();
  await ffxivLatest.filter({ hasText: /^Corvos$/ }).waitFor();
  assert.equal(await frame.locator('#attempts').innerText(), '1');
  assert.ok(await frame.locator('#new-button').isHidden());
  assert.ok(await frame.locator('#give-up-button').isVisible());
  await submitFFXIV('Arc');
  await ffxivLatest.filter({ hasText: 'Arc' }).waitFor();
  assert.equal(JSON.parse(await readFFXIV()).game.entries.at(-1).entityId, arc);
  await frame.locator('#hint-button').click();
  await frame.locator('#hint-count').filter({ hasText: /^1$/ }).waitFor();
  assert.ok(endwalkerIds.has(JSON.parse(await readFFXIV()).game.entries.at(-1).entityId));
  await frame.locator('#give-up-button').click();
  await frame.locator('#cancel-confirm').click();
  assert.ok(await ffxivInput.isEnabled());
  await frame.locator('#give-up-button').click();
  await frame.locator('#accept-confirm').click();
  await frame.getByText('Le mot mystère était…', { exact: true }).waitFor();
  assert.ok(await frame.locator('#new-button').isVisible());
  const limitedNeighbors = await frame.locator('#neighbors li b').allTextContents();
  assert.equal(limitedNeighbors.length, Math.min(1000, endwalkerIds.size));
  assert.ok(limitedNeighbors.every(name => endwalkerNames.has(name)));

  await context.addInitScript(({ target, url }) => {
    if (location.href === url) localStorage.setItem('lexicalis.save.ffxiv.v2', JSON.stringify({
      game: { schemaVersion: 2, target, outcome: 'playing', lastSequence: null, entries: [] },
    }));
  }, { target: palette, url: ffxivUrl });
  await ffxivFrame.goto(ffxivUrl);
  await readyFFXIV.waitFor({ timeout: 60000 });
  assert.equal(JSON.parse(await readFFXIV()).game.target, palette);
  await submitFFXIV('Subtractive palette');
  await ffxivLatest.filter({ hasText: 'Subtractive palette' }).waitFor();
  assert.equal(await frame.locator('#last-guess-temperature').innerText(), '99,99 °C');
  assert.ok(await frame.locator('#result').isHidden());
  await submitFFXIV('Palette soustractive');
  await frame.locator('#result strong').filter({ hasText: /^Palette soustractive$/ }).waitFor();

  const ffxivDataUrls = ffxivRequests.filter(url => url.startsWith(ffxivUrl + 'data/'));
  assert.deepEqual(new Set(ffxivDataUrls.map(url => url.split('/').at(-1))),
    new Set(['manifest.json', ffxivManifest.files.catalogue.url, ffxivManifest.files.temperatures.url]));
  assert.deepEqual(errors, []);
  const coldContext = await browser.newContext({ ...devices['Pixel 7'] });
  const coldPage = await coldContext.newPage();
  const coldRequests = [];
  coldPage.on('request', request => { if (assetUrls.has(request.url())) coldRequests.push(request.url()); });
  await coldPage.goto(motusUrl);
  await coldPage.locator('#word-input:enabled').waitFor({ timeout: 180000 });
  assert.equal(coldRequests.length, 3);
  assert.ok(!coldRequests.includes(new URL(dataManifest.files.vectors.url, manifestUrl).href));
  assert.ok(await coldPage.locator('.motus-row:first-child .motus-cell').count() >= 6);
  const coldCount = coldRequests.length;
  await coldPage.reload();
  await coldPage.locator('#word-input:enabled').waitFor({ timeout: 180000 });
  assert.equal(coldRequests.length, coldCount);
  await coldContext.close();

  const linkedPage = await context.newPage();
  const linkedFrame = linkedPage.frameLocator('#lexicalis-blogger-frame');
  const gameNavigations = [];
  linkedPage.on('request', request => {
    if (request.isNavigationRequest() && request.url().startsWith(appUrl)) gameNavigations.push(request.url());
  });
  const modeLinks = [
    ['/p/lexicalis.html?m=1&mode=ffxiv', ffxivUrl, 'html[data-game-mode="ffxiv"]'],
    ['/p/lexicalis-ffxiv.html', ffxivUrl, 'html[data-game-mode="ffxiv"]'],
    ['/p/lexicalis.html?mode=motus', motusUrl, '.motus-panel'],
    ['/p/lexicalis-motus.html', motusUrl, '.motus-panel'],
    ['/p/lexicalis-ffxiv.html?mode=proximite', appUrl, '#guesses-table'],
    ['/p/lexicalis.html?mode=autre', appUrl, '#guesses-table'],
  ];
  for (const [pagePath, gameUrl, selector] of modeLinks) {
    gameNavigations.length = 0;
    await linkedPage.goto(new URL(pagePath, blogUrl).href);
    await linkedFrame.locator(selector).waitFor({ state: 'attached' });
    assert.deepEqual(gameNavigations, [gameUrl], pagePath);
  }
  await linkedPage.close();

  const report = { archiveIntegrity: true, allInventoryHashesValid: true, projectSubpath: '/Lexicalis/',
    realDataDesktopAndMobile: true, separateOriginIframe: true, parentStylesIsolated: true,
    iframeGuessAccepted: true, iframeCrossSite: true, iframeCacheReload: true,
    iframeDataFetchesOnReload: 0, iframeManifestRechecked: true, bloggerModeLinks: true,
    modes: ['proximity', 'motus', 'ffxiv'], experimentalAssetsAbsent: true,
    ffxivSeparateOriginIframe: true, ffxivClassicInterface: true, ffxivKnownTemperatures: true,
    ffxivHintsAndGuessRecall: true, ffxivRetiredFeaturesAbsent: true, ffxivSaveMigratedAndIndependent: true,
    ffxivPromotedFrenchLabelWins: true, ffxivMergedAliasUnambiguous: true,
    motusRealDictionary: true, motusSeparateOriginIframe: true, independentModeSaves: true,
    motusDataRequestsFromClassicCache: 0, classicReturnWithoutDataRequests: true,
    motusColdDataRequests: 3, motusVectorRequests: 0, motusWarmReloadDataRequests: 0,
    motusGivenFirstLetter: true, motusColorAndOccurrenceFeedback: true, motusWon: true,
    horizontalOverflow: false, fullViewportIframe: true,
    themeColumnEscaped: true, compactHeaderAndRequestedRemovals: true,
    limit: 'Le test du paquet utilise une iframe Blogger simulée et un navigateur mobile émulé.' };
  await writeFile(path.join(root, 'test-results/release.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
  await context.close();
} finally {
  if (browser) await browser.close();
  if (blogServer) await new Promise(resolve => blogServer.close(resolve));
  if (siteServer) await new Promise(resolve => siteServer.close(resolve));
  await rm(temp, { recursive: true, force: true });
}
