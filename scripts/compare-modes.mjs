// Descriptive comparisons on real data, not a human semantic-similarity benchmark.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { Game } from '../public/assets/engine.js';
import { decodeSemanticRecipe } from '../public/assets/semantic.js';

const root = path.resolve(process.argv[2] || 'public/data');
const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
const words = JSON.parse(await readFile(path.join(root, manifest.files.vocabulary.url), 'utf8'));
const targets = JSON.parse(await readFile(path.join(root, manifest.files.targets.url), 'utf8'));
const bytes = await readFile(path.join(root, manifest.files.vectors.url));
const vectors = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
const recipe = await readFile(path.join(root, manifest.files.lexicalRelations.url));
const semanticRecipe = decodeSemanticRecipe(recipe.buffer.slice(recipe.byteOffset, recipe.byteOffset + recipe.byteLength), words.length, manifest.dimensions);
const data = { id: manifest.id, spaceId: manifest.spaceId, words, targets, dimensions: manifest.dimensions, vectors };
const classic = new Game(data, () => 0);
const semantic = new Game({ ...data, id: manifest.semantic.id, spaceId: manifest.semantic.spaceId, semanticRecipe }, () => 0);
const pairs = [
  ['voiture', 'automobile', 'synonymes'], ['vélo', 'bicyclette', 'synonymes'],
  ['maison', 'habitation', 'synonymes'], ['médecin', 'docteur', 'synonymes'],
  ['bateau', 'navire', 'synonymes'], ['content', 'heureux', 'sens proches'],
  ['triste', 'malheureux', 'sens proches'], ['acheter', 'acquérir', 'sens proches'],
  ['chien', 'animal', 'catégorie'], ['chat', 'félin', 'catégorie'], ['cheval', 'animal', 'catégorie'],
  ['café', 'tasse', 'association d’usage'], ['boire', 'verre', 'association d’usage'],
  ['lire', 'livre', 'association d’usage'], ['dormir', 'lit', 'association d’usage'],
  ['chaud', 'froid', 'antonymes'], ['ouvrir', 'fermer', 'antonymes'],
  ['haut', 'bas', 'antonymes'], ['acheter', 'vendre', 'antonymes'],
  ['avocat', 'justice', 'polysémie'], ['avocat', 'fruit', 'polysémie'],
];
const records = [], neighborhoods = [];
for (const targetWord of new Set(pairs.map(pair => pair[0]))) {
  const target = words.indexOf(targetWord);
  if (!targets.includes(target)) throw new Error(`Cible de comparaison absente des mystères : ${targetWord}`);
  classic.start({ schemaVersion: 1, dataId: classic.id, target, entries: [], outcome: 'playing' });
  semantic.start({ schemaVersion: 1, dataId: semantic.id, target, entries: [], outcome: 'playing' });
  for (const [, proposal, relation] of pairs.filter(pair => pair[0] === targetWord)) {
    const index = words.indexOf(proposal);
    if (index < 0) throw new Error(`Proposition absente : ${proposal}`);
    records.push({ target: targetWord, proposal, relation, classic: classic.wordInfo(index), semantic: semantic.wordInfo(index) });
  }
  neighborhoods.push({ target: targetWord, classic: classic.nearest.slice(1, 11).map(i => classic.wordInfo(i)),
    semantic: semantic.nearest.slice(1, 11).map(i => semantic.wordInfo(i)) });
}
const report = { classicId: manifest.id, semanticId: manifest.semantic.id, words: words.length, mysteries: targets.length,
  coverage: manifest.semantic.coverage, additionalRuntimeBytes: manifest.files.lexicalRelations.bytes,
  pairs: records, neighborhoods,
  limitations: ['Échantillon descriptif choisi avant la comparaison ; aucun jugement humain ni preuve de qualité globale.',
    'Couverture lexicale partielle ; les homographes et les antonymes peuvent rester proches.',
    'Une étape de lissage lexical à 35 %, sans prétendre implémenter le rétroajustement itératif complet.'] };
await mkdir('test-results', { recursive: true });
await writeFile('test-results/semantic-comparison.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ classicId: report.classicId, semanticId: report.semanticId,
  pairs: records.map(({ target, proposal, classic, semantic }) => ({ target, proposal,
    classic: Number(classic.temperature.toFixed(2)), semantic: Number(semantic.temperature.toFixed(2)) })) }, null, 2));
