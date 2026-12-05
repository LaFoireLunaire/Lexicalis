import './entites_runtime.js?v=ffxiv-06';
import { loadFFXIV } from './data.js?v=ffxiv-06';

const api = globalThis.LexicalisEntities;
const $ = id => document.getElementById(id);
const storageKey = 'lexicalis.save.ffxiv.v1';
const centi = value => (value / 100).toFixed(2).replace('.', ',');
const degrees = value => `${centi(value)} °C`;
const typeNames = new Map(Object.entries({
  personnage: 'personnage', profession: 'classe ou job', objet: 'objet ou matériau',
  instance: 'instance', bestiaire: 'bestiaire', lieu: 'lieu', peuple: 'peuple', boss: 'boss ou créature',
}));

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function color(value) {
  if (value >= 9000) return '#ff8b7b';
  if (value >= 7000) return '#f8b678';
  if (value >= 5000) return '#e4cc91';
  if (value >= 2500) return '#94c9b0';
  return '#97b6e4';
}

function choices(container, result, select) {
  const title = element('p', 'Ce nom a plusieurs sens. Choisissez celui de votre proposition.');
  const buttons = result.candidats.map(entity => {
    const button = element('button', `${entity.libelle_fr} · ${typeNames.get(entity.type) || entity.type}`);
    button.type = 'button';
    button.addEventListener('click', () => select(entity.id));
    return button;
  });
  container.replaceChildren(title, ...buttons);
  buttons[0]?.focus();
}

function row(label, value, id, onClick) {
  const result = element('div', undefined, 'row');
  result.dataset.entityId = id;
  const name = element(onClick ? 'button' : 'span', label, 'name');
  if (onClick) {
    name.type = 'button';
    name.addEventListener('click', onClick);
  }
  const score = element('span', degrees(value), 'temp');
  score.style.color = color(value);
  const track = element('div', undefined, 'bar');
  track.setAttribute('aria-hidden', 'true');
  const fill = element('div', undefined, 'fill');
  fill.style.width = `${value / 100}%`;
  fill.style.backgroundColor = color(value);
  track.append(fill);
  result.append(name, score, track);
  return result;
}

function renderSources(container, evidence, sources) {
  const list = element('ul');
  const seen = new Set();
  for (const id of evidence) {
    const source = sources[id];
    if (!source || seen.has(source.url)) continue;
    let url;
    try { url = new URL(source.url); }
    catch { continue; }
    if (url.protocol !== 'https:' || url.username || url.password) continue;
    seen.add(source.url);
    if (source.revision) url.searchParams.set('oldid', source.revision);
    const link = element('a', `${source.source} · ${source.title}`);
    link.href = url.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const item = element('li');
    item.append(link);
    list.append(item);
  }
  if (list.childElementCount) container.append(list);
}

function start({ catalogue, temperature, loadLegacy, loadEvidence }) {
  const { entities, aliases, candidates, redirects } = catalogue;
  const resolver = api.createResolver(entities, aliases, redirects);
  const candidateIds = new Set(candidates);
  let target, outcome, attempts, analysisEntity, oldIds;
  let comparison = 0;

  function readSave() {
    try {
      const save = JSON.parse(localStorage.getItem(storageKey));
      if (save?.schemaVersion !== 1 || !Array.isArray(save.attempts) ||
          !['playing', 'won', 'revealed'].includes(save.outcome)) return false;
      const targetId = resolver.entityId(save.target);
      if (!candidateIds.has(targetId) || save.attempts.length > aliases.length) return false;
      const restored = new Map();
      let won = false;
      for (const { text, entityId } of save.attempts) {
        if (typeof text !== 'string' || typeof entityId !== 'string' || won) return false;
        const key = api.norm(text);
        const guess = api.guess(resolver, text, targetId, temperature, entityId);
        if (!guess.entite_id || restored.has(key)) return false;
        restored.set(key, guess);
        won = guess.gagne;
      }
      if (won !== (save.outcome === 'won')) return false;
      target = targetId;
      outcome = save.outcome;
      attempts = restored;
      return true;
    } catch { return false; }
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ schemaVersion: 1, target, outcome,
        attempts: [...attempts.values()].map(guess => ({ text: guess.saisie, entityId: guess.entite_id })),
      }));
    } catch { /* The game is still usable when storage is disabled. */ }
  }

  function renderGame(last = [...attempts.values()].at(-1)) {
    const grouped = new Map();
    for (const guess of attempts.values()) {
      if (!grouped.has(guess.entite_id) || grouped.get(guess.entite_id).temperature_centi <= guess.temperature_centi) {
        grouped.set(guess.entite_id, guess);
      }
    }
    const sorted = [...grouped.values()].sort((a, b) => b.temperature_centi - a.temperature_centi || a.index - b.index);
    $('results').replaceChildren(...sorted.map(guess => row(guess.saisie, guess.temperature_centi, guess.entite_id)));
    $('attempts').textContent = `${attempts.size} essai${attempts.size > 1 ? 's' : ''}`;
    $('guess').disabled = $('guess-submit').disabled = $('reveal').disabled = outcome !== 'playing';
    const answer = resolver.byId.get(target).libelle_fr;
    if (outcome === 'won') $('msg').textContent = `Trouvé : ${answer} !`;
    else if (outcome === 'revealed') $('msg').textContent = `Le nom français était : ${answer}`;
    else if (last?.statut === 'appellation_cible') $('msg').textContent = '99,99 °C. Saisissez le nom français de référence pour gagner.';
    else $('msg').textContent = last ? `${last.saisie} : ${degrees(last.temperature_centi)}` : '';
  }

  function fresh() {
    target = candidates[Math.floor(Math.random() * candidates.length)];
    attempts = new Map();
    outcome = 'playing';
    $('guess').value = '';
    $('gameChoices').replaceChildren();
    renderGame();
    save();
  }

  function guess(selected) {
    if (outcome !== 'playing') return;
    const text = $('guess').value;
    const result = api.guess(resolver, text, target, temperature, selected);
    $('gameChoices').replaceChildren();
    if (result.statut === 'ambigu') {
      choices($('gameChoices'), result, id => guess(id));
      $('msg').textContent = 'Précisez le sens pour enregistrer cet essai.';
      return;
    }
    if (result.statut === 'absent') {
      $('msg').textContent = 'Cette appellation est absente du dictionnaire.';
      return;
    }
    const key = api.norm(text);
    attempts.delete(key);
    attempts.set(key, result);
    if (result.gagne) outcome = 'won';
    $('guess').value = '';
    renderGame(result);
    save();
    if (outcome === 'playing') $('guess').focus();
  }

  function analyze(selected) {
    const result = resolver.resolve($('word').value, selected);
    analysisEntity = undefined;
    $('neighbors').replaceChildren();
    $('analysisChoices').replaceChildren();
    $('aliasesPanel').hidden = true;
    if (result.statut === 'ambigu') {
      $('quality').textContent = '';
      choices($('analysisChoices'), result, id => analyze(id));
      return;
    }
    if (result.statut === 'absent') {
      $('quality').textContent = 'Appellation absente du dictionnaire.';
      return;
    }
    analysisEntity = result.entite_id;
    const source = entities[result.index];
    $('word').value = result.libelle_fr;
    $('quality').textContent = `${source.documents} documents repérés · ${source.voisins_50} voisins distincts à 50 °C ou plus.`;
    $('aliasesPanel').hidden = false;
    const reference = source.libelle_fr_confirme === false ? 'référence française à valider' : `référence française : ${source.libelle_fr}`;
    $('aliasesTitle').textContent = `${source.appellations.length} appellations connues · ${reference}`;
    $('aliasList').textContent = source.appellations.join(' · ');
    const neighbors = entities.map((_, index) => ({ index, score: temperature(result.index, index) }))
      .filter(({ index }) => index !== result.index).sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, Number($('limit').value));
    $('neighbors').append(...neighbors.map(({ index, score }) => {
      const other = entities[index];
      return row(other.libelle_fr, score, other.id, () => {
        $('pairA').value = source.libelle_fr;
        $('pairB').value = other.libelle_fr;
        void compare(source.id, other.id);
      });
    }));
  }

  function resetComparison() {
    comparison++;
    $('pairScore').textContent = '';
    $('pairChoices').replaceChildren();
    $('pairBaseline').hidden = true;
    $('proof').hidden = true;
    $('proof').replaceChildren();
  }

  async function compare(hintA, hintB) {
    resetComparison();
    const request = comparison;
    const a = $('pairA').value, b = $('pairB').value;
    const result = api.compare(resolver, a, b, temperature, hintA, hintB);
    if (result.statut !== 'ok') {
      if (result.a.statut === 'ambigu') choices($('pairChoices'), result.a, id => void compare(id, hintB));
      else if (result.b.statut === 'ambigu') choices($('pairChoices'), result.b, id => void compare(hintA, id));
      else $('pairScore').textContent = 'Appellation absente du dictionnaire.';
      return;
    }
    const { a: left, b: right, temperature_centi: score } = result;
    $('pairScore').textContent = degrees(score);
    $('pairBaseline').textContent = 'Chargement de la comparaison avec la v0.5…';
    $('pairBaseline').hidden = false;
    $('proof').hidden = false;

    const baseline = loadLegacy().then(legacy => {
      if (request !== comparison) return;
      oldIds ??= new Map(legacy.terms.map((term, index) => [api.norm(term), index]));
      const oldLeft = oldIds.get(api.norm(a));
      const oldRight = oldIds.get(api.norm(b));
      const old = legacy.temperature(oldLeft ?? entities[left.index].indice_reference_v05,
        oldRight ?? entities[right.index].indice_reference_v05);
      const label = oldLeft !== undefined && oldRight !== undefined ? 'Version 0.5' : 'Version 0.5 sur les libellés de référence';
      const delta = score - old;
      $('pairBaseline').textContent = `${label} : ${degrees(old)} · écart ${delta >= 0 ? '+' : ''}${degrees(delta)}`;
    }).catch(() => {
      if (request === comparison) $('pairBaseline').textContent = 'Comparaison avec la v0.5 indisponible. Réessayez.';
    });

    if (result.meme_entite) {
      const source = entities[left.index];
      let message = `Même entité. Le nom français de référence est ${source.libelle_fr}.`;
      if (!source.libelle_fr_confirme) message = 'Même entité. Son libellé français de référence reste à valider.';
      else if (left.est_reference_fr && right.est_reference_fr) message = 'Même entité et libellé français de référence.';
      $('proof').append(element('p', message));
      return baseline;
    }
    const sources = loadEvidence().then(({ evidence, sources }) => {
      if (request !== comparison) return;
      const key = `${Math.min(left.index, right.index)}-${Math.max(left.index, right.index)}`;
      const documents = evidence[key];
      $('proof').append(element('p', documents ? 'Relation du corpus ou des connaissances héritées.' :
        'Association indirecte issue des contextes et du graphe.'));
      if (documents) renderSources($('proof'), documents, sources);
    }).catch(() => {
      if (request === comparison) $('proof').textContent = 'Sources de cette association indisponibles. Réessayez.';
    });
    await Promise.all([baseline, sources]);
  }

  function showExplorer(enabled) {
    $('game').hidden = enabled;
    $('analysis').hidden = !enabled;
    $('gameMode').setAttribute('aria-pressed', String(!enabled));
    $('analysisMode').setAttribute('aria-pressed', String(enabled));
    if (enabled && !analysisEntity) analyze();
  }

  $('guessForm').addEventListener('submit', event => { event.preventDefault(); guess(); });
  $('guess').addEventListener('input', () => $('gameChoices').replaceChildren());
  $('new').addEventListener('click', () => { fresh(); $('guess').focus(); });
  $('reveal').addEventListener('click', () => {
    if (outcome !== 'playing') return;
    outcome = 'revealed';
    $('gameChoices').replaceChildren();
    renderGame();
    save();
  });
  $('analysisForm').addEventListener('submit', event => { event.preventDefault(); analyze(); });
  $('limit').addEventListener('change', () => analyze(analysisEntity));
  $('word').addEventListener('input', () => { analysisEntity = undefined; $('analysisChoices').replaceChildren(); });
  $('gameMode').addEventListener('click', () => showExplorer(false));
  $('analysisMode').addEventListener('click', () => showExplorer(true));
  $('pairForm').addEventListener('submit', event => { event.preventDefault(); void compare(); });
  $('pairA').addEventListener('input', resetComparison);
  $('pairB').addEventListener('input', resetComparison);
  $('words').append(...entities.map(entity => {
    const option = element('option');
    option.value = entity.libelle_fr;
    return option;
  }));
  $('entity-count').textContent = entities.length.toLocaleString('fr-FR');
  if (readSave()) renderGame();
  else fresh();
}

async function initialize() {
  $('retry').hidden = true;
  $('loading').textContent = 'Chargement du lexique FFXIV…';
  try {
    start(await loadFFXIV());
    $('loading').hidden = true;
    $('content').hidden = false;
  } catch {
    $('loading').textContent = 'Le lexique FFXIV ne se charge pas. Vérifiez votre connexion et réessayez.';
    $('retry').hidden = false;
  }
}

$('retry').addEventListener('click', initialize);
void initialize();
