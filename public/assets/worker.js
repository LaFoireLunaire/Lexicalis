import { Game } from './engine.js?v=ffxiv-proximity-1';
import { loadDataset } from './data.js?v=ffxiv-proximity-1';

let game;
const progress = (text, details) => self.postMessage({ progress: text, progressDetails: details });

async function initialize({ mode, manifestUrl, snapshot, expansion }) {
  if (mode === 'ffxiv') {
    const [{ FfxivGame }, { loadFFXIV }] = await Promise.all([
      import('../ffxiv/game.js?v=ffxiv-appellations-1'), import('../ffxiv/data.js?v=ffxiv-proximity-1'),
    ]);
    const dataset = await loadFFXIV(progress);
    progress('Préparation de votre partie…');
    game = new FfxivGame(dataset);
    return { ...game.start(snapshot, expansion), expansions: game.expansions.map(({ id, label }) => ({ id, label })) };
  }
  const dataset = await loadDataset(manifestUrl, progress, snapshot?.dataId);
  progress('Préparation de votre partie…');
  game = new Game(dataset);
  return { ...game.start(snapshot), credits: dataset.credits };
}

self.onmessage = async ({ data: message }) => {
  const { id, action, payload } = message;
  try {
    let result;
    if (action === 'init') {
      result = await initialize(payload);
    } else {
      if (!game) throw new Error('Le dictionnaire est en cours de chargement.');
      switch (action) {
        case 'new': result = game.start(null, payload?.expansion); break;
        case 'guess': result = game.guess(payload.word, payload.selectedId); break;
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
        ? 'Les données du dictionnaire sont invalides. Réessayez le chargement.' : error.message,
      suggestion: error.suggestion });
  }
};
