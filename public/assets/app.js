import { setupMobileInput } from './mobile-input.js?v=input-loading-1';

const $ = id => document.getElementById(id);
const mode = document.documentElement.dataset.gameMode;
const expansionPicker = $('ffxiv-expansion');
const expansionNote = $('ffxiv-expansion-note');
const spellingSuggestion = $('spelling-suggestion');
const spellingWord = $('spelling-word');
const storageKey = mode === 'ffxiv' ? 'lexicalis.save.ffxiv.v2' : 'lexicalis.save.v1';
// Retired modes may still be selected in an older cached page. Keep only the
// original game and remove their small, optional browser state.
if (mode !== 'ffxiv') {
  for (const selector of ['.mode-picker', '#wolf-credit', '#semantic-neighbors-panel', '#classic-neighbors-title']) {
    document.querySelector(selector)?.remove();
  }
  try {
    for (const key of ['lexicalis.mode.v1', 'lexicalis.save.semantic.v1', 'lexicalis.save.comparison.v1']) localStorage.removeItem(key);
  } catch { /* Cleanup is optional when browser storage is unavailable. */ }
}
const formatter = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let worker;
let nextId = 0;
const pending = new Map();
let current;
let snapshot;
let busy = false;
let ready = false;
let saveWarning = '';
let saved;
try {
  const raw = localStorage.getItem(storageKey) ?? (mode === 'ffxiv' ? localStorage.getItem('lexicalis.save.ffxiv.v1') : null);
  saved = JSON.parse(raw ?? 'null');
}
catch (error) { saveWarning = error.name === 'SyntaxError'
  ? 'La sauvegarde n’a pas pu être lue : une nouvelle partie commence.'
  : 'La sauvegarde locale est indisponible dans ce navigateur.'; }
let nextExpansion = typeof saved?.expansion === 'string' ? saved.expansion : '';

function announce(text = '') {
  $('announcer').textContent = text;
}

function clearInputError() {
  const input = $('word-input');
  input.setCustomValidity('');
  input.removeAttribute('aria-invalid');
  if (spellingSuggestion && !spellingSuggestion.hidden) {
    spellingSuggestion.hidden = true;
    input.removeAttribute('aria-describedby');
    announce();
  }
}

function showInputError(message) {
  const input = $('word-input');
  input.setCustomValidity(message);
  input.setAttribute('aria-invalid', 'true');
  announce(message);
  input.reportValidity();
}

function showSpellingSuggestion(word) {
  const input = $('word-input');
  spellingWord.textContent = word;
  spellingWord.setAttribute('aria-label', `Proposer « ${word} »`);
  spellingSuggestion.hidden = false;
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', spellingSuggestion.id);
  announce(`Vouliez-vous écrire « ${word} » ?`);
}

function showLoading(message, details) {
  const bar = $('word-loading');
  const status = $('word-loading-status');
  if (!bar || !status) {
    $('word-input').placeholder = message;
    announce(message);
    return;
  }
  $('word-input').setAttribute('aria-describedby', 'word-loading-status');
  bar.hidden = false;
  status.hidden = false;
  bar.dataset.phase = details?.phase || '';
  bar.setAttribute('aria-label', message);
  const fraction = Number.isFinite(details?.loaded) && Number.isFinite(details.total) && details.total > 0
    ? Math.max(0, Math.min(1, details.loaded / details.total)) : null;
  const percent = fraction === null ? null : Math.floor(fraction * 100);
  if (percent === null) bar.removeAttribute('aria-valuenow');
  else bar.setAttribute('aria-valuenow', String(percent));
  bar.style.setProperty('--loaded', fraction ?? 0);
  status.textContent = message + (percent === null ? '' : ` ${percent} %`);
  // Announce stage changes, without reading out every byte/percentage update.
  if ($('announcer').textContent !== message) announce(message);
}

function hideLoading() {
  if ($('word-loading')) $('word-loading').hidden = true;
  if ($('word-loading-status')) $('word-loading-status').hidden = true;
  $('word-input').removeAttribute('aria-describedby');
}

function showLoadError(message) {
  hideLoading();
  $('word-input').placeholder = 'Chargement indisponible';
  $('retry-button').title = message;
  $('retry-button').hidden = false;
  announce(message);
}

function showSaveWarning() {
  $('word-input').title = saveWarning;
  announce(saveWarning);
}

function controls() {
  const playing = ready && current?.outcome === 'playing';
  const finished = Boolean(current && current.outcome !== 'playing');
  $('word-input').disabled = !playing;
  $('guess-button').disabled = !playing || busy;
  $('new-button').disabled = !ready || busy;
  $('new-button').hidden = !finished;
  $('hint-button').disabled = !playing || busy;
  $('give-up-button').disabled = !playing || busy;
  $('give-up-button').hidden = finished;
  if (expansionPicker) expansionPicker.disabled = !ready || busy || expansionPicker.options.length < 2;
  if (expansionNote) expansionNote.hidden = !ready || nextExpansion === (snapshot?.expansionLimit ?? '');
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
  if (!snapshot) return;
  try {
    const savedGame = { game: snapshot };
    if (expansionPicker && nextExpansion) savedGame.expansion = nextExpansion;
    localStorage.setItem(storageKey, JSON.stringify(savedGame));
  } catch { saveWarning = 'La sauvegarde locale est indisponible. Gardez cette page ouverte pour conserver la partie.'; }
}

function temperature(value) {
  // Avoid displaying a negative zero introduced only by two-decimal formatting.
  return `${formatter.format(Math.abs(value) < 0.005 ? 0 : value)} °C`;
}

function heat(value) {
  if (value < 0) return '#91c7e8';
  if (value < 20) return '#8bc6b3';
  if (value < 35) return '#e1cc83';
  if (value < 50) return '#efab7d';
  return '#f29382';
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function progression(entry, animate = false) {
  const wrapper = element('div', undefined, 'progression');
  const track = element('span', undefined, 'progress-track');
  track.setAttribute('role', 'meter');
  track.setAttribute('aria-label', 'Progression du mot');
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', '1000');
  track.setAttribute('aria-valuenow', String(entry.progression));
  track.setAttribute('aria-valuetext', `${entry.progression} sur 1 000`);
  const fill = element('span', undefined, 'progress-fill');
  fill.setAttribute('aria-hidden', 'true');
  fill.style.setProperty('--progress', entry.progression / 1000);
  if (animate) fill.classList.add('animate-progress');
  track.append(fill);
  wrapper.append(track, element('span', entry.progression, 'progress-count'));
  return wrapper;
}

function guessRow(entry, { latest = false, animate = false, summary = false } = {}) {
  const row = element('tr');
  if (latest) row.className = 'guess-latest';
  row.style.setProperty('--temperature', heat(entry.temperature));
  const number = element('td', entry.kind === 'hint' ? '✦' : entry.attempt);
  if (entry.kind === 'hint') number.title = 'Indice — ne compte pas comme un essai';
  const word = element('td', entry.word);
  if (latest) {
    const dot = element('span', undefined, 'latest-dot');
    dot.setAttribute('aria-label', 'Dernier mot');
    word.append(dot);
  }
  if (entry.kind === 'hint') word.append(element('span', ' · indice', 'hint-tag'));
  if (entry.targetAlias) word.append(element('span', ' · nom français requis', 'hint-tag'));
  const score = element('td', temperature(entry.temperature), 'numeric temperature');
  const rank = element('td');
  if (entry.progression) rank.append(progression(entry, animate));
  else {
    rank.textContent = '—';
    rank.setAttribute('aria-label', 'Hors des 1 000 mots les plus proches');
  }
  if (summary) {
    number.id = 'last-guess-number';
    word.id = 'last-guess-word';
    score.id = 'last-guess-temperature';
    rank.id = 'last-guess-progression';
  }
  row.append(number, word, score, rank);
  return row;
}

function renderLastGuess(animatedSequence = null) {
  const entry = current.entries[current.lastSequence ?? current.entries.length - 1];
  $('last-guess').hidden = !entry;
  $('last-guess-row').replaceChildren(...(entry ? [guessRow(entry, {
    latest: true, animate: entry.sequence === animatedSequence, summary: true,
  })] : []));
}

function renderTable({ animatedSequence = null, resetScroll = false } = {}) {
  const wrap = document.querySelector('.table-wrap');
  const scrollTop = resetScroll ? 0 : wrap.scrollTop;
  const entries = [...(current.tableEntries ?? current.entries)];
  entries.sort((a, b) => b.temperature - a.temperature || a.sequence - b.sequence);
  const fragment = document.createDocumentFragment();
  for (const entry of entries) fragment.append(guessRow(entry, {
    latest: entry.sequence === (current.lastSequence ?? current.entries.length - 1),
    animate: entry.sequence === animatedSequence,
  }));
  $('guesses').replaceChildren(fragment);
  // Keep the player's scroll position even when a new row sorts above it.
  wrap.scrollTop = scrollTop;
}

function render({ animateLatest = false, resetScroll = false } = {}) {
  $('attempts').textContent = current.attempts;
  $('attempt-label').textContent = current.attempts > 1 ? 'essais' : 'essai';
  $('hint-count').textContent = current.hints;
  $('hint-label').textContent = current.hints > 1 ? 'indices' : 'indice';
  const animatedSequence = animateLatest ? current.entries.at(-1)?.sequence : null;
  renderTable({ animatedSequence, resetScroll });
  renderLastGuess(animatedSequence);
  const finished = current.outcome !== 'playing';
  $('result').hidden = !finished;
  $('neighbors-section').hidden = !finished;
  if (finished) {
    const result = [element('strong', current.answer),
      element('p', `${current.attempts} essai${current.attempts > 1 ? 's' : ''} et ${current.hints} indice${current.hints > 1 ? 's' : ''}.`)];
    if (current.outcome === 'given-up') result.unshift(element('span', 'Le mot mystère était…'));
    $('result').replaceChildren(...result);
    const fragment = document.createDocumentFragment();
    for (const neighbor of current.neighbors) {
      const item = element('li');
      item.append(element('b', neighbor.word), element('span', `${temperature(neighbor.temperature)} · ${neighbor.progression}/1 000`));
      fragment.append(item);
    }
    $('neighbors').replaceChildren(fragment);
  } else {
    $('neighbors').replaceChildren();
  }
  controls();
}

function chooseMeaning(word, choices) {
  const dialog = $('choice-dialog');
  $('choice-word').textContent = `« ${word.trim()} » désigne plusieurs éléments.`;
  $('choice-options').replaceChildren(...choices.map(choice => {
    const button = element('button', `${choice.libelle_fr} · ${choice.type}`, 'secondary');
    button.type = 'button';
    button.addEventListener('click', () => {
      dialog.close();
      void action('guess', { word, selectedId: choice.id });
    });
    return button;
  }));
  dialog.showModal();
}

async function action(name, payload, focusTarget = $('word-input')) {
  if (busy || !ready) return;
  clearInputError();
  busy = true;
  controls();
  try {
    const result = await call(name, name === 'new' && expansionPicker ? { expansion: nextExpansion } : payload);
    if (result.choices) {
      if ($('word-input').value === payload.word) chooseMeaning(payload.word, result.choices);
      return;
    }
    const addedEntry = result.state.entries.length > current.entries.length;
    current = result.state;
    snapshot = result.snapshot;
    persist();
    render({ animateLatest: addedEntry && (name === 'guess' || name === 'hint'), resetScroll: name === 'new' });
    showSaveWarning();
    if (name === 'new' || (name === 'guess' && $('word-input').value === payload.word)) $('word-input').value = '';
  } catch (error) {
    if (name === 'guess' && mode === 'ffxiv' && $('word-input').value !== payload.word) return;
    if (ready && current?.outcome === 'playing') {
      if (error.suggestion && spellingSuggestion) showSpellingSuggestion(error.suggestion);
      else showInputError(error.message);
    } else announce(error.message);
  } finally {
    busy = false;
    controls();
    if (current?.outcome === 'playing' && !$('choice-dialog')?.open) focusTarget.focus({ preventScroll: true });
  }
}

function confirmAction(name) {
  if (!ready || busy) return;
  if (name === 'new') {
    if (current.outcome !== 'playing') void action('new');
    return;
  }
  const giveUp = name === 'give-up';
  $('confirm-title').textContent = giveUp ? 'Dévoiler le mot mystère ?' : 'Commencer une nouvelle partie ?';
  $('confirm-text').textContent = giveUp ? 'Cette exploration prendra fin et le mot mystère sera révélé.' :
    'Votre partie en cours sera remplacée par un nouveau mot mystère.';
  $('accept-confirm').textContent = giveUp ? 'Abandonner et révéler' : 'Nouvelle partie';
  $('accept-confirm').onclick = () => {
    $('confirm-dialog').close();
    void action(name);
  };
  $('confirm-dialog').showModal();
  $('cancel-confirm').focus();
}

async function initialize() {
  ready = false;
  busy = true;
  controls();
  $('retry-button').hidden = true;
  clearInputError();
  $('word-input').placeholder = 'Préparation du jeu…';
  showLoading('Lecture du dictionnaire…');
  worker?.terminate();
  worker = new Worker(new URL('./worker.js?v=ffxiv-appellations-1', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.progress) {
      if (busy && !ready) showLoading(data.progress, data.progressDetails);
      return;
    }
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    if (data.error) request.reject(Object.assign(new Error(data.error), { suggestion: data.suggestion }));
    else request.resolve(data.result);
  };
  worker.onerror = () => {
    const error = new Error('Le moteur du jeu n’a pas pu démarrer. Réessayez le chargement.');
    for (const request of pending.values()) request.reject(error);
    pending.clear();
    ready = false;
    busy = false;
    controls();
    showLoadError(error.message);
  };
  try {
    const manifestUrl = new URL(globalThis.LEXICALIS_CONFIG?.manifestUrl || '../data/manifest.json', import.meta.url).href;
    const result = await call('init', {
      mode, manifestUrl, snapshot: snapshot ?? saved?.game ?? (mode === 'ffxiv' ? saved : null),
      expansion: nextExpansion,
    });
    current = result.state;
    snapshot = result.snapshot;
    if (expansionPicker) {
      const expansions = result.expansions ?? [];
      expansionPicker.replaceChildren(new Option('Tout le jeu', ''),
        ...expansions.map(({ id, label }) => new Option(label, id)));
      if (!expansions.some(({ id }) => id === nextExpansion)) nextExpansion = '';
      expansionPicker.value = nextExpansion;
    }
    const lexiqueCredit = $('lexique-credit');
    if (lexiqueCredit) lexiqueCredit.hidden = !result.credits?.lexique;
    const spellingCredit = $('grammalecte-credit');
    if (spellingCredit) spellingCredit.hidden = !result.credits?.grammalecte;
    const morphologyCredit = $('morphalou-credit');
    if (morphologyCredit) morphologyCredit.hidden = !result.credits?.morphalou;
    const frequencyCredit = $('frequency-credit');
    if (frequencyCredit) frequencyCredit.hidden = !result.credits?.frequencies;
    ready = true;
    hideLoading();
    persist();
    render();
    $('word-input').placeholder = 'Écrivez un mot…';
    showSaveWarning();
    // Avoid opening the mobile keyboard automatically on initial page load.
    if (matchMedia('(pointer: fine)').matches) $('word-input').focus({ preventScroll: true });
  } catch (error) {
    showLoadError(error.message);
  } finally {
    busy = false;
    controls();
  }
}

$('guess-form').addEventListener('submit', event => {
  event.preventDefault();
  void action('guess', { word: $('word-input').value });
});
$('word-input').addEventListener('input', clearInputError);
spellingWord?.addEventListener('click', () => {
  const word = spellingWord.textContent;
  $('word-input').value = word;
  void action('guess', { word });
});
setupMobileInput($('word-input'));
$('hint-button').addEventListener('click', () => void action('hint'));
$('give-up-button').addEventListener('click', () => confirmAction('give-up'));
$('new-button').addEventListener('click', () => confirmAction('new'));
$('rules-button').addEventListener('click', () => $('rules-dialog').showModal());
$('cancel-confirm').addEventListener('click', () => $('confirm-dialog').close());
$('choice-dialog')?.addEventListener('close', () => {
  if (!busy && current?.outcome === 'playing') $('word-input').focus({ preventScroll: true });
});
$('retry-button').addEventListener('click', () => void initialize());
expansionPicker?.addEventListener('change', () => {
  if (!ready || busy) return;
  nextExpansion = expansionPicker.value;
  if (current.outcome === 'playing' && !current.entries.length) {
    void action('new', undefined, expansionPicker);
  } else {
    persist();
    controls();
    announce(expansionNote?.hidden ? '' : 'Ce choix sera appliqué à la prochaine partie.');
  }
});
void initialize();
