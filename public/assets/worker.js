import { Game } from './engine.js?v=semantic-mode-1';
import { loadDataset, loadSemanticDataset } from './data.js?v=semantic-mode-1';

let game;
let dataset;
let semanticDataset;
self.onmessage = async ({ data: message }) => {
  const { id, action, payload } = message;
  try {
    let result;
    if (action === 'init') {
      const progress = text => self.postMessage({ progress: text });
      const needsLegacy = payload.mode !== 'semantic' && payload.snapshot && dataset &&
        payload.snapshot.dataId !== dataset.id && payload.snapshot.spaceId !== dataset.spaceId && !dataset.legacyVocabulary;
      if (!dataset || dataset.manifestUrl !== payload.manifestUrl || needsLegacy) {
        dataset = await loadDataset(payload.manifestUrl, progress, payload.mode === 'semantic' ? null : payload.snapshot?.dataId);
        semanticDataset = null;
      }
      if (payload.mode && !['classic', 'semantic'].includes(payload.mode)) throw new Error('Mode de jeu inconnu.');
      if (payload.mode === 'semantic' && !semanticDataset) semanticDataset = await loadSemanticDataset(dataset, progress);
      const selected = payload.mode === 'semantic' ? semanticDataset : dataset;
      game = new Game(selected);
      result = { ...game.start(payload.snapshot), credits: selected.credits, semanticAvailable: Boolean(dataset.semanticConfig) };
    } else {
      if (!game) throw new Error('Le dictionnaire est en cours de chargement.');
      switch (action) {
        case 'new': result = game.start(); break;
        case 'guess': result = game.guess(payload.word); break;
        case 'hint': result = game.hint(); break;
        case 'give-up': result = game.giveUp(); break;
        default: throw new Error('Action inconnue.');
      }
    }
    self.postMessage({ id, result });
  } catch (error) {
    self.postMessage({ id, error: error.name === 'AbortError'
      ? 'Le chargement a pris trop de temps. Vérifiez votre connexion et réessayez.' :
      ['SyntaxError', 'TypeError', 'RangeError'].includes(error.name)
        ? 'Les données du dictionnaire sont invalides. Réessayez le chargement.' : error.message });
  }
};
