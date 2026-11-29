import { Game } from './engine.js?v=comparison-mode-1';
import { ComparisonGame } from './comparison.js?v=comparison-mode-1';
import { loadDataset, loadSemanticDataset } from './data.js?v=comparison-mode-1';

let game;
let dataset;
let semanticDataset;
self.onmessage = async ({ data: message }) => {
  const { id, action, payload } = message;
  try {
    let result;
    if (action === 'init') {
      const mode = payload.mode || 'classic';
      if (!['classic', 'semantic', 'comparison'].includes(mode)) throw new Error('Mode de jeu inconnu.');
      const progress = text => self.postMessage({ progress: text });
      const needsLegacy = mode === 'classic' && payload.snapshot && dataset &&
        payload.snapshot.dataId !== dataset.id && payload.snapshot.spaceId !== dataset.spaceId && !dataset.legacyVocabulary;
      if (!dataset || dataset.manifestUrl !== payload.manifestUrl || needsLegacy) {
        dataset = await loadDataset(payload.manifestUrl, progress, mode === 'classic' ? payload.snapshot?.dataId : null);
        semanticDataset = null;
      }
      if (mode !== 'classic' && !semanticDataset) semanticDataset = await loadSemanticDataset(dataset, progress);
      const selected = mode !== 'classic' ? semanticDataset : dataset;
      game = mode === 'comparison' ? new ComparisonGame(dataset, semanticDataset) : new Game(selected);
      result = { ...game.start(payload.snapshot, payload.seedSnapshot), credits: selected.credits,
        semanticAvailable: Boolean(dataset.semanticConfig) };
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
