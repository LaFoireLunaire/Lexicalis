import { MotusGame } from './motus-engine.js?v=motus-2';
import { loadMotusDataset } from './data.js?v=motus-1';

let game;
self.onmessage = async ({ data: { id, action, payload } }) => {
  try {
    let result;
    if (action === 'init') {
      const dataset = await loadMotusDataset(payload.manifestUrl, (text, details) =>
        self.postMessage({ progress: text, progressDetails: details }));
      game = new MotusGame(dataset);
      result = { ...game.start(payload.snapshot), credits: dataset.credits };
    } else {
      if (!game) throw new Error('Le dictionnaire Motus est en cours de chargement.');
      switch (action) {
        case 'new': result = game.start(); break;
        case 'guess': result = game.guess(payload.word); break;
        case 'give-up': result = game.giveUp(); break;
        default: throw new Error('Action inconnue.');
      }
    }
    self.postMessage({ id, result });
  } catch (error) {
    self.postMessage({ id, error: error.name === 'AbortError'
      ? 'Le chargement a pris trop de temps. Vérifiez votre connexion et réessayez.' :
      ['SyntaxError', 'TypeError', 'RangeError'].includes(error.name)
        ? 'Le dictionnaire Motus est invalide. Réessayez le chargement.' : error.message });
  }
};
