import { openDatasetCache, readDatasetCache, readPreviousDatasetCache, writeDatasetCache, deleteDatasetCache } from './cache.js?v=mystery-calibration-1';

// Increase this if the rules for accepting normalized datasets change.
const VALIDATION_VERSION = 2;
const ASSETS = ['vocabulary', 'targets', 'vectors'];

function expect(condition, message = 'Données de jeu incompatibles ou endommagées.') {
  if (!condition) throw new Error(message);
}

export async function fetchOK(url, options) {
  let response;
  try { response = await fetch(url, options); }
  catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Impossible de charger le dictionnaire. Vérifiez votre connexion et réessayez.');
  }
  if (!response.ok) throw new Error('Le dictionnaire n’est pas disponible pour le moment. Réessayez plus tard.');
  return response;
}

export function assetRecord(record) {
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

// Measure decoded bytes against the manifest, rather than Content-Length:
// HTTP compression can make the latter differ from the actual asset size.
export async function fetchAsset(url, record, signal, received, cache) {
  const response = await fetchOK(url, { signal, cache });
  if (!response.body?.getReader) {
    const buffer = await response.arrayBuffer();
    received(buffer.byteLength);
    return buffer;
  }
  const reader = response.body.getReader();
  const bytes = new Uint8Array(record.bytes);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      expect(length + value.byteLength <= bytes.length, 'La taille du dictionnaire téléchargé est incorrecte.');
      bytes.set(value, length);
      length += value.byteLength;
      received(length);
    }
    expect(length === record.bytes, 'Le téléchargement est incomplet. Réessayez.');
    return bytes.buffer;
  } finally {
    reader.releaseLock();
  }
}

export function assetProgress(progress, message, phase, records) {
  const loaded = records.map(() => 0);
  const total = records.reduce((sum, record) => sum + record.bytes, 0);
  let lastPercent = -1;
  const update = (index, bytes) => {
    if (index !== null) loaded[index] = bytes;
    const completed = loaded.reduce((sum, value) => sum + value, 0);
    const percent = Math.floor(completed / total * 100);
    if (percent !== lastPercent) {
      lastPercent = percent;
      progress(message, { phase, loaded: completed, total });
    }
  };
  update(null, 0);
  return update;
}

export async function verifyAssets(buffers, records, progress, alreadyVerified = []) {
  const update = assetProgress(progress, 'Vérification de l’intégrité…', 'integrity', records);
  await Promise.all(records.map(async (record, index) => {
    if (!alreadyVerified[index]) await checkAsset(buffers[index], record);
    update(index, record.bytes);
  }));
}

function decodeDataset(manifest, buffers, checkNorms, progress) {
  progress('Vérification du vocabulaire…');
  const [wordBuffer, targetBuffer, vectorBuffer] = buffers;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const words = JSON.parse(decoder.decode(wordBuffer));
  const targets = JSON.parse(decoder.decode(targetBuffer));
  const ranking = manifest.files.ranking ? JSON.parse(decoder.decode(buffers[3])) : null;
  expect(Array.isArray(words) && words.length === manifest.count &&
    words.every(word => typeof word === 'string' && word && word === word.normalize('NFC').toLocaleLowerCase('fr')) &&
    new Set(words).size === words.length && Array.isArray(targets) && targets.length === manifest.targetCount &&
    targets.length >= 1 && new Set(targets).size === targets.length &&
    targets.every(index => Number.isInteger(index) && index >= 0 && index < words.length));
  if (manifest.files.ranking) {
    expect(Array.isArray(ranking) && ranking.length === manifest.rankedCount && ranking.length >= 1 &&
      new Set(ranking).size === ranking.length &&
      ranking.every(index => Number.isInteger(index) && index >= 0 && index < words.length));
    const ranked = new Set(ranking);
    expect(targets.every(index => ranked.has(index)));
  }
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
    progress('Vérification des vecteurs…', { phase: 'vectors', loaded: 0, total: words.length });
    for (let row = 0; row < words.length; row++) {
      let norm = 0;
      for (let d = 0; d < manifest.dimensions; d++) {
        const value = vectors[row * manifest.dimensions + d];
        expect(Number.isFinite(value));
        norm += value * value;
      }
      expect(Math.abs(norm - 1) < 0.00001, 'Un vecteur du dictionnaire n’est pas normalisé.');
      if ((row + 1) % 1024 === 0 || row === words.length - 1) {
        progress('Vérification des vecteurs…', { phase: 'vectors', loaded: row + 1, total: words.length });
      }
    }
  }
  expect(manifest.spaceId === undefined || /^[a-f0-9]{24}$/.test(manifest.spaceId));
  return { id: manifest.id, spaceId: manifest.spaceId || null, dimensions: manifest.dimensions, words, vectors, targets, ranking,
    credits: { lexique: Boolean(manifest.lexique), grammalecte: Boolean(manifest.orthographicDictionary),
      morphalou: Boolean(manifest.morphology), frequencies: Boolean(manifest.frequencyLexicon) } };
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
    expect(manifest.files?.ranking ? Number.isInteger(manifest.rankedCount) && manifest.rankedCount >= 1 &&
      manifest.rankedCount <= manifest.count : manifest.rankedCount === undefined);
    expect(manifest.inputPolicy === undefined || manifest.inputPolicy === 'ranking-v1' &&
      Boolean(manifest.files?.ranking) && manifest.acceptedCount === manifest.rankedCount);
    const names = manifest.files?.ranking ? [...ASSETS, 'ranking'] : ASSETS;
    const records = names.map(name => assetRecord(manifest.files?.[name]));
    const fingerprint = JSON.stringify([VALIDATION_VERSION, 'blob-v1', manifest.schemaVersion, manifest.id, manifest.spaceId || null,
      manifest.count, manifest.targetCount, manifest.rankedCount ?? null, manifest.dimensions, manifest.dtype, manifest.normalized,
      ...records.map(record => [new URL(record.url, source).href, record.sha256, record.bytes])]);
    cache = await openDatasetCache();
    // Remove the retired optional recipe without invalidating the vector cache.
    await deleteDatasetCache(cache, source + '#semantic');
    const cached = await readDatasetCache(cache, source, fingerprint);
    if (cached && cached.validationVersion === VALIDATION_VERSION) {
      let dataset;
      try {
        expect(Array.isArray(cached.blobs) && cached.blobs.length === names.length &&
          cached.blobs.every((blob, i) => blob instanceof Blob && blob.size === records[i].bytes));
        const update = assetProgress(progress, 'Lecture de l’espace des mots enregistré…', 'cache', records);
        const buffers = await Promise.all(cached.blobs.map(async (blob, index) => {
          const buffer = await blob.arrayBuffer();
          update(index, buffer.byteLength);
          return buffer;
        }));
        // Integrity is checked even on local copies. Identical bytes were fully normalized
        // and validated before this atomic cache entry was committed.
        await verifyAssets(buffers, records, progress);
        dataset = decodeDataset(manifest, buffers, false, progress);
      } catch {
        await deleteDatasetCache(cache, source);
      }
      // A migration fetch failure must preserve the valid vector cache and save.
      if (dataset) return await attachLegacyVocabulary(dataset, manifest, source, previousDataId, controller.signal, progress);
    }
    // A mystery-list update should fetch that list, not the unchanged vector
    // file. Only a different fingerprint may reuse prior, fully checked blobs.
    // An invalid exact cache entry is repaired by the normal full download.
    const previous = !cached ? await readPreviousDatasetCache(cache, source) : null;
    const update = assetProgress(progress, 'Chargement de l’espace des mots…', 'download', records);
    const verified = records.map(() => false);
    const buffers = await Promise.all(records.map(async (record, index) => {
      const blob = previous?.validationVersion === VALIDATION_VERSION && previous.blobs?.[index];
      if (blob instanceof Blob && blob.size === record.bytes) {
        try {
          const buffer = await blob.arrayBuffer();
          await checkAsset(buffer, record);
          verified[index] = true;
          update(index, buffer.byteLength);
          return buffer;
        } catch { /* Changed or damaged resource: fetch the new, checked bytes. */ }
      }
      return fetchAsset(new URL(record.url, source), record, controller.signal,
        bytes => update(index, bytes));
    }));
    await verifyAssets(buffers, records, progress, verified);
    const dataset = decodeDataset(manifest, buffers, true, progress);
    // Only validated data can be cached. Quota/security/storage failures are optional.
    if (cache) {
      progress('Enregistrement de l’espace des mots…');
      await writeDatasetCache(cache, source, fingerprint, buffers, VALIDATION_VERSION);
    }
    return await attachLegacyVocabulary(dataset, manifest, source, previousDataId, controller.signal, progress);
  } finally {
    controller.abort();
    cache?.close();
    clearTimeout(timer);
  }
}

// Motus needs words and their eligibility, never the vector matrix. Keep its
// small cache under a different key while allowing verified Classic blobs to
// supply the same three lists without reading the vectors' Blob.
export async function loadMotusDataset(manifestUrl, progress = () => {}) {
  if (!globalThis.crypto?.subtle) throw new Error('Une connexion HTTPS est nécessaire pour charger le jeu.');
  const source = new URL(manifestUrl).href;
  const key = source + '#motus';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 300000);
  let cache;
  try {
    progress('Lecture du dictionnaire Motus…');
    const manifest = await (await fetchOK(source, { signal: controller.signal, cache: 'no-cache' })).json();
    expect(manifest.schemaVersion === 1 && typeof manifest.id === 'string' && manifest.id &&
      Number.isInteger(manifest.count) && manifest.count >= 1000 &&
      Number.isInteger(manifest.targetCount) && manifest.targetCount > 0);
    expect(!manifest.files?.ranking || Number.isInteger(manifest.rankedCount) &&
      manifest.rankedCount > 0 && manifest.rankedCount <= manifest.count);
    expect(manifest.inputPolicy === undefined || manifest.inputPolicy === 'ranking-v1' &&
      Boolean(manifest.files?.ranking) && manifest.acceptedCount === manifest.rankedCount);
    const names = ['vocabulary', 'targets', ...(manifest.files?.ranking ? ['ranking'] : [])];
    const records = names.map(name => assetRecord(manifest.files?.[name]));
    const fingerprint = JSON.stringify(['motus-words-v1', manifest.id, manifest.count, manifest.targetCount,
      manifest.rankedCount ?? null, ...records.map(record => [new URL(record.url, source).href, record.sha256, record.bytes])]);
    const decode = buffers => {
      const decoder = new TextDecoder('utf-8', { fatal: true });
      const [words, targets, ranking = null] = buffers.map(buffer => JSON.parse(decoder.decode(buffer)));
      expect(Array.isArray(words) && words.length === manifest.count && new Set(words).size === words.length &&
        words.every(word => typeof word === 'string' && word && word === word.normalize('NFC').toLocaleLowerCase('fr')));
      const validIndices = (indices, count) => Array.isArray(indices) && indices.length === count &&
        new Set(indices).size === indices.length && indices.every(index => Number.isInteger(index) && index >= 0 && index < words.length);
      expect(validIndices(targets, manifest.targetCount));
      if (manifest.files?.ranking) {
        expect(validIndices(ranking, manifest.rankedCount));
        const accepted = new Set(ranking);
        expect(targets.every(index => accepted.has(index)));
      }
      return { id: manifest.id, words, targets, ranking,
        credits: { lexique: Boolean(manifest.lexique), grammalecte: Boolean(manifest.orthographicDictionary),
          morphalou: Boolean(manifest.morphology), frequencies: Boolean(manifest.frequencyLexicon) } };
    };
    cache = await openDatasetCache();
    const cached = await readDatasetCache(cache, key, fingerprint);
    if (cached?.validationVersion === 1) {
      try {
        progress('Lecture du dictionnaire Motus enregistré…');
        expect(Array.isArray(cached.blobs) && cached.blobs.length === names.length &&
          cached.blobs.every((blob, i) => blob instanceof Blob && blob.size === records[i].bytes));
        const buffers = await Promise.all(cached.blobs.map(blob => blob.arrayBuffer()));
        await verifyAssets(buffers, records, progress);
        return decode(buffers);
      } catch { await deleteDatasetCache(cache, key); }
    }
    const classic = await readPreviousDatasetCache(cache, source);
    const update = assetProgress(progress, 'Chargement du dictionnaire Motus…', 'download', records);
    const verified = names.map(() => false);
    const buffers = await Promise.all(records.map(async (record, index) => {
      const classicIndex = { vocabulary: 0, targets: 1, ranking: 3 }[names[index]];
      const blob = classic?.blobs?.[classicIndex];
      if (blob instanceof Blob && blob.size === record.bytes) {
        try {
          const buffer = await blob.arrayBuffer();
          await checkAsset(buffer, record);
          verified[index] = true;
          update(index, buffer.byteLength);
          return buffer;
        } catch { /* Re-fetch this list; leave the Classic cache intact. */ }
      }
      return fetchAsset(new URL(record.url, source), record, controller.signal, bytes => update(index, bytes));
    }));
    await verifyAssets(buffers, records, progress, verified);
    const dataset = decode(buffers);
    await writeDatasetCache(cache, key, fingerprint, buffers, 1);
    return dataset;
  } finally {
    controller.abort();
    cache?.close();
    clearTimeout(timer);
  }
}
