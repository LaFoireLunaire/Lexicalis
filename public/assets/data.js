import { openDatasetCache, readDatasetCache, writeDatasetCache, deleteDatasetCache } from './cache.js';
import { decodeSemanticRecipe, validateSemanticNorms } from './semantic.js?v=semantic-mode-1';

// Increase this if the rules for accepting normalized datasets change.
const VALIDATION_VERSION = 1;
const ASSETS = ['vocabulary', 'targets', 'vectors'];

function expect(condition, message = 'Données de jeu incompatibles ou endommagées.') {
  if (!condition) throw new Error(message);
}

async function fetchOK(url, options) {
  let response;
  try { response = await fetch(url, options); }
  catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Impossible de charger le dictionnaire. Vérifiez votre connexion et réessayez.');
  }
  if (!response.ok) throw new Error('Le dictionnaire n’est pas disponible pour le moment. Réessayez plus tard.');
  return response;
}

function assetRecord(record) {
  expect(record && typeof record.url === 'string' && /^[a-f0-9]{64}$/.test(record.sha256) &&
    Number.isSafeInteger(record.bytes) && record.bytes > 0);
  return record;
}

async function checkAsset(buffer, record) {
  expect(buffer instanceof ArrayBuffer && buffer.byteLength === record.bytes, 'Le téléchargement est incomplet. Réessayez.');
  const actual = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))]
    .map(byte => byte.toString(16).padStart(2, '0')).join('');
  expect(actual === record.sha256, 'L’intégrité du dictionnaire n’a pas pu être vérifiée.');
}

function decodeDataset(manifest, buffers, checkNorms, source) {
  const [wordBuffer, targetBuffer, vectorBuffer] = buffers;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const words = JSON.parse(decoder.decode(wordBuffer));
  const targets = JSON.parse(decoder.decode(targetBuffer));
  expect(Array.isArray(words) && words.length === manifest.count &&
    words.every(word => typeof word === 'string' && word && word === word.normalize('NFC').toLocaleLowerCase('fr')) &&
    new Set(words).size === words.length && Array.isArray(targets) && targets.length === manifest.targetCount &&
    targets.length >= 1 && new Set(targets).size === targets.length &&
    targets.every(index => Number.isInteger(index) && index >= 0 && index < words.length));
  expect(vectorBuffer.byteLength === words.length * manifest.dimensions * 4);
  const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
  let vectors;
  if (littleEndian) vectors = new Float32Array(vectorBuffer);
  else {
    const view = new DataView(vectorBuffer);
    vectors = new Float32Array(words.length * manifest.dimensions);
    for (let i = 0; i < vectors.length; i++) vectors[i] = view.getFloat32(i * 4, true);
  }
  if (checkNorms) {
    for (let row = 0; row < words.length; row++) {
      let norm = 0;
      for (let d = 0; d < manifest.dimensions; d++) {
        const value = vectors[row * manifest.dimensions + d];
        expect(Number.isFinite(value));
        norm += value * value;
      }
      expect(Math.abs(norm - 1) < 0.00001, 'Un vecteur du dictionnaire n’est pas normalisé.');
    }
  }
  expect(manifest.spaceId === undefined || /^[a-f0-9]{24}$/.test(manifest.spaceId));
  return { id: manifest.id, spaceId: manifest.spaceId || null, dimensions: manifest.dimensions, words, vectors, targets,
    manifestUrl: source, semanticConfig: manifest.semantic || null, semanticRecord: manifest.files?.lexicalRelations,
    credits: { lexique: Boolean(manifest.lexique), grammalecte: Boolean(manifest.orthographicDictionary) } };
}

async function attachLegacyVocabulary(dataset, manifest, source, previousDataId, signal, progress) {
  const compatible = manifest.compatibility;
  if (!previousDataId || previousDataId === manifest.id || compatible?.fromDataId !== previousDataId) return dataset;
  expect(compatible.vocabularyFile === 'legacyVocabulary' && Number.isInteger(compatible.count) &&
    compatible.count > 0 && compatible.count <= manifest.count);
  progress('Reprise de votre partie…');
  const record = assetRecord(manifest.files.legacyVocabulary);
  const buffer = await (await fetchOK(new URL(record.url, source), { signal })).arrayBuffer();
  await checkAsset(buffer, record);
  const words = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer));
  const available = new Set(dataset.words);
  expect(Array.isArray(words) && words.length === compatible.count && new Set(words).size === words.length &&
    words.every(word => typeof word === 'string' && available.has(word)));
  dataset.legacyVocabulary = { id: previousDataId, words };
  return dataset;
}

export async function loadDataset(manifestUrl, progress = () => {}, previousDataId = null) {
  if (!globalThis.crypto?.subtle) throw new Error('Une connexion HTTPS est nécessaire pour charger le jeu.');
  const source = new URL(manifestUrl).href;
  progress('Lecture du dictionnaire…');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 300000);
  let cache = null;
  try {
    // Always check the small manifest for a new dataset; assets are content-addressed.
    const manifest = await (await fetchOK(source, { signal: controller.signal, cache: 'no-cache' })).json();
    expect(manifest.schemaVersion === 1 && typeof manifest.id === 'string' && manifest.id &&
      Number.isInteger(manifest.count) && manifest.count >= 1000 &&
      Number.isInteger(manifest.dimensions) && manifest.dimensions === 500 &&
      manifest.normalized === true && manifest.dtype === 'float32-le');
    const records = ASSETS.map(name => assetRecord(manifest.files?.[name]));
    const fingerprint = JSON.stringify([VALIDATION_VERSION, 'blob-v1', manifest.schemaVersion, manifest.id, manifest.spaceId || null,
      manifest.count, manifest.targetCount, manifest.dimensions, manifest.dtype, manifest.normalized,
      ...records.map(record => [new URL(record.url, source).href, record.sha256, record.bytes])]);
    cache = await openDatasetCache();
    const cached = await readDatasetCache(cache, source, fingerprint);
    if (cached && cached.validationVersion === VALIDATION_VERSION) {
      let dataset;
      try {
        progress('Lecture de l’espace des mots enregistré…');
        expect(Array.isArray(cached.blobs) && cached.blobs.length === ASSETS.length &&
          cached.blobs.every((blob, i) => blob instanceof Blob && blob.size === records[i].bytes));
        const buffers = await Promise.all(cached.blobs.map(blob => blob.arrayBuffer()));
        // Integrity is checked even on local copies. Identical bytes were fully normalized
        // and validated before this atomic cache entry was committed.
        await Promise.all(records.map((record, i) => checkAsset(buffers[i], record)));
        dataset = decodeDataset(manifest, buffers, false, source);
      } catch {
        await deleteDatasetCache(cache, source);
      }
      // A migration fetch failure must preserve the valid vector cache and save.
      if (dataset) return await attachLegacyVocabulary(dataset, manifest, source, previousDataId, controller.signal, progress);
    }
    progress('Chargement de l’espace des mots…');
    const buffers = await Promise.all(records.map(async record => {
      const buffer = await (await fetchOK(new URL(record.url, source), { signal: controller.signal })).arrayBuffer();
      await checkAsset(buffer, record);
      return buffer;
    }));
    progress('Vérification des vecteurs…');
    const dataset = decodeDataset(manifest, buffers, true, source);
    // Only validated data can be cached. Quota/security/storage failures are optional.
    if (cache) {
      progress('Enregistrement de l’espace des mots…');
      await writeDatasetCache(cache, source, fingerprint, buffers, VALIDATION_VERSION);
    }
    return await attachLegacyVocabulary(dataset, manifest, source, previousDataId, controller.signal, progress);
  } finally {
    cache?.close();
    clearTimeout(timer);
  }
}

export async function loadSemanticDataset(dataset, progress = () => {}) {
  const config = dataset.semanticConfig;
  expect(config?.schemaVersion === 1 && config.method === 'wolf-lexical-smoothing-v1' &&
    config.baseDataId === dataset.id && /^[a-f0-9]{24}$/.test(config.id) && /^[a-f0-9]{24}$/.test(config.spaceId) &&
    config.file === 'lexicalRelations', 'Le mode Sens est indisponible pour ces données. Vous pouvez choisir le mode Classique.');
  const record = assetRecord(dataset.semanticRecord);
  expect(record.bytes <= 32 * 1024 * 1024);
  const source = dataset.manifestUrl + '#semantic';
  const fingerprint = JSON.stringify([config.id, config.baseDataId, record]);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  const cache = await openDatasetCache();
  function decode(buffer) { return decodeSemanticRecipe(buffer, dataset.words.length, dataset.dimensions); }
  try {
    progress('Préparation du mode Sens…');
    const cached = await readDatasetCache(cache, source, fingerprint);
    let recipe;
    if (cached?.validationVersion === 1) {
      try {
        expect(cached.blobs?.length === 1 && cached.blobs[0] instanceof Blob);
        const buffer = await cached.blobs[0].arrayBuffer();
        await checkAsset(buffer, record);
        recipe = decode(buffer);
      } catch { await deleteDatasetCache(cache, source); }
    }
    if (!recipe) {
      const buffer = await (await fetchOK(new URL(record.url, dataset.manifestUrl), { signal: controller.signal })).arrayBuffer();
      await checkAsset(buffer, record);
      recipe = decode(buffer);
      validateSemanticNorms(dataset.vectors, dataset.dimensions, recipe);
      await writeDatasetCache(cache, source, fingerprint, [buffer], 1);
    }
    return { ...dataset, id: config.id, spaceId: config.spaceId, semanticRecipe: recipe, legacyVocabulary: null,
      credits: { ...dataset.credits, wolf: true } };
  } finally {
    clearTimeout(timer);
    cache?.close();
  }
}
