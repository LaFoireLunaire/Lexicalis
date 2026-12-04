import { normalizeMotusWord } from './motus-engine.js?v=motus-2';
import { setupMobileInput } from './mobile-input.js?v=input-loading-1';

const $ = id => document.getElementById(id);
const storageKey = 'lexicalis.save.motus.v1';
const pending = new Map();
let worker, current, snapshot, saved;
let nextId = 0, ready = false, busy = false, warning = '';
try { saved = JSON.parse(localStorage.getItem(storageKey) || 'null'); }
catch { warning = 'La sauvegarde locale est indisponible : la partie reste jouable dans cette page.'; }
const announce = message => { $('announcer').textContent = message; };

function controls() {
  const playing = ready && current?.outcome === 'playing';
  const finished = Boolean(current && current.outcome !== 'playing');
  $('word-input').disabled = !playing;
  $('guess-button').disabled = !playing || busy;
  $('give-up-button').disabled = !playing || busy;
  $('give-up-button').hidden = finished;
  $('new-button').disabled = !ready || busy;
  $('new-button').hidden = !finished;
  $('guess-form').setAttribute('aria-busy', String(busy));
}
function call(action, payload = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, action, payload });
  });
}
function persist() {
  try { localStorage.setItem(storageKey, JSON.stringify({ game: snapshot })); }
  catch { warning = 'La sauvegarde locale est indisponible. Gardez cette page ouverte pour conserver la partie.'; }
  $('word-input').title = warning;
}
function clearError() {
  $('word-input').setCustomValidity('');
  $('word-input').removeAttribute('aria-invalid');
}
function showError(message) {
  $('word-input').setCustomValidity(message);
  $('word-input').setAttribute('aria-invalid', 'true');
  announce(message);
  $('word-input').reportValidity();
}
function loading(message, details) {
  const bar = $('word-loading');
  bar.hidden = false;
  $('word-loading-status').hidden = false;
  $('word-input').setAttribute('aria-describedby', 'word-loading-status');
  bar.dataset.phase = details?.phase || '';
  bar.setAttribute('aria-label', message);
  const fraction = Number.isFinite(details?.loaded) && Number.isFinite(details.total) && details.total > 0
    ? Math.max(0, Math.min(1, details.loaded / details.total)) : null;
  if (fraction === null) bar.removeAttribute('aria-valuenow');
  else bar.setAttribute('aria-valuenow', String(Math.floor(fraction * 100)));
  bar.style.setProperty('--loaded', fraction ?? 0);
  $('word-loading-status').textContent = message + (fraction === null ? '' : ` ${Math.floor(fraction * 100)} %`);
  if ($('announcer').textContent !== message) announce(message);
}
function hideLoading() {
  $('word-loading').hidden = true;
  $('word-loading-status').hidden = true;
  $('word-input').removeAttribute('aria-describedby');
}
function loadError(message) {
  hideLoading();
  $('word-input').placeholder = 'Chargement indisponible';
  $('retry-button').title = message;
  $('retry-button').hidden = false;
  announce(message);
}

const markLabels = { correct: 'bien placée', present: 'mal placée', absent: 'absente ou occurrence supplémentaire' };
function renderGrid() {
  if (!current) return;
  const grid = $('motus-grid');
  const draft = normalizeMotusWord($('word-input').value);
  grid.hidden = false;
  grid.style.setProperty('--motus-length', current.length);
  grid.setAttribute('aria-label', `Grille de Motus : ${current.length} lettres, ${current.maxAttempts} essais`);
  grid.setAttribute('aria-rowcount', String(current.maxAttempts));
  grid.setAttribute('aria-colcount', String(current.length));
  const rows = document.createDocumentFragment();
  for (let rowIndex = 0; rowIndex < current.maxAttempts; rowIndex++) {
    const entry = current.entries[rowIndex];
    const active = !entry && rowIndex === current.attempts && current.outcome === 'playing';
    const row = document.createElement('div');
    row.className = 'motus-row';
    row.setAttribute('role', 'row');
    row.setAttribute('aria-rowindex', String(rowIndex + 1));
    if (active) row.setAttribute('aria-current', 'true');
    for (let column = 0; column < current.length; column++) {
      const cell = document.createElement('span');
      const letter = entry?.word[column] || (active ? draft[column] : '') || (column === 0 ? current.firstLetter : '');
      const mark = entry?.marks[column];
      cell.className = 'motus-cell' + (mark ? ` ${mark}` : column === 0 && !(active && draft[0]) ? ' given' : '');
      cell.setAttribute('role', 'cell');
      cell.setAttribute('aria-colindex', String(column + 1));
      cell.setAttribute('aria-label', mark ? `${letter}, ${markLabels[mark]}` : letter
        ? `${letter}, ${column === 0 && !(active && draft[0]) ? 'première lettre révélée' : 'proposition en cours'}` : 'Case vide');
      cell.textContent = letter;
      row.append(cell);
    }
    rows.append(row);
  }
  grid.replaceChildren(rows);
  $('motus-letter-count').textContent = current.outcome === 'playing' ? `${draft.length} / ${current.length}` : '';
}

function render() {
  $('attempts').textContent = current.attempts;
  $('motus-word-length').textContent = `${current.length} lettres`;
  $('word-input').placeholder = `Un mot de ${current.length} lettres…`;
  renderGrid();
  const finished = current.outcome !== 'playing';
  $('result').hidden = !finished;
  if (finished) {
    const answer = document.createElement('strong');
    answer.textContent = current.answer.toLocaleUpperCase('fr');
    const message = document.createElement('p');
    message.textContent = current.outcome === 'won'
      ? `Trouvé en ${current.attempts} essai${current.attempts > 1 ? 's' : ''}.`
      : current.outcome === 'lost' ? 'Les six essais ont été utilisés.' : 'Le mot mystère est révélé.';
    $('result').replaceChildren(answer, message);
  }
  controls();
}

async function action(name, payload = {}) {
  if (!ready || busy) return;
  clearError();
  busy = true;
  controls();
  try {
    const result = await call(name, payload);
    current = result.state;
    snapshot = result.snapshot;
    persist();
    if (name === 'new' || name === 'guess' && $('word-input').value === payload.word) $('word-input').value = '';
    render();
    if (current.outcome !== 'playing') announce(`${current.outcome === 'won' ? 'Bravo !' : 'Le mot était'} ${current.answer}. ${current.attempts} essais.`);
    else if (name === 'guess') {
      const marks = current.entries.at(-1).marks;
      announce(`Essai ${current.attempts} sur ${current.maxAttempts}. ${marks.filter(mark => mark === 'correct').length} lettres bien placées, ${marks.filter(mark => mark === 'present').length} mal placées.`);
    } else announce(`Nouveau mot de ${current.length} lettres. Première lettre : ${current.firstLetter}.`);
    if (warning) announce(warning);
  } catch (error) {
    if (ready && current.outcome === 'playing') showError(error.message);
    else announce(error.message);
  } finally {
    busy = false;
    controls();
    if (current?.outcome === 'playing') $('word-input').focus({ preventScroll: true });
  }
}

async function initialize() {
  ready = false;
  busy = true;
  controls();
  clearError();
  $('retry-button').hidden = true;
  loading('Lecture du dictionnaire Motus…');
  worker?.terminate();
  worker = new Worker(new URL('./motus-worker.js?v=motus-2', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.progress) {
      if (busy && !ready) loading(data.progress, data.progressDetails);
      return;
    }
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    if (data.error) request.reject(new Error(data.error));
    else request.resolve(data.result);
  };
  worker.onerror = () => {
    const error = new Error('Le moteur de Motus n’a pas pu démarrer. Réessayez le chargement.');
    for (const request of pending.values()) request.reject(error);
    pending.clear();
    ready = false;
    busy = false;
    controls();
    loadError(error.message);
  };
  try {
    const manifestUrl = new URL(globalThis.LEXICALIS_CONFIG?.manifestUrl || '../data/manifest.json', import.meta.url).href;
    const result = await call('init', { manifestUrl, snapshot: snapshot || saved?.game || null });
    current = result.state;
    snapshot = result.snapshot;
    for (const [credit, name] of [['lexique', 'lexique'], ['grammalecte', 'grammalecte'], ['morphalou', 'morphalou'], ['frequency', 'frequencies']]) {
      $(credit + '-credit').hidden = !result.credits?.[name];
    }
    ready = true;
    hideLoading();
    persist();
    render();
    announce(warning || `Mot de ${current.length} lettres. Première lettre : ${current.firstLetter}. Six essais.`);
    if (matchMedia('(pointer: fine)').matches && current.outcome === 'playing') $('word-input').focus({ preventScroll: true });
  } catch (error) { loadError(error.message); }
  finally { busy = false; controls(); }
}

$('guess-form').addEventListener('submit', event => {
  event.preventDefault();
  void action('guess', { word: $('word-input').value });
});
$('word-input').addEventListener('input', () => { clearError(); renderGrid(); });
setupMobileInput($('word-input'));
$('new-button').addEventListener('click', () => { if (current?.outcome !== 'playing') void action('new'); });
$('give-up-button').addEventListener('click', () => {
  if (ready && !busy) $('confirm-dialog').showModal();
});
$('cancel-confirm').addEventListener('click', () => $('confirm-dialog').close());
$('accept-confirm').addEventListener('click', () => { $('confirm-dialog').close(); void action('give-up'); });
$('rules-button').addEventListener('click', () => $('rules-dialog').showModal());
$('retry-button').addEventListener('click', () => void initialize());
void initialize();
