import { assetProgress, assetRecord, fetchAsset, fetchOK, verifyAssets } from '../assets/data.js?v=ffxiv-proximity-1';

const manifestUrl = new URL('./data/manifest.json', import.meta.url);

function temperatureReader(buffer, size) {
  if (buffer.byteLength !== size * (size - 1)) throw new Error('Taille de matrice FFXIV incompatible.');
  const matrix = new DataView(buffer);
  return (a, b) => {
    if (a === b) return 10000;
    const first = Math.min(a, b);
    const second = Math.max(a, b);
    const offset = first * (2 * size - first - 1) / 2 + second - first - 1;
    return matrix.getUint16(2 * offset, true);
  };
}

export async function loadFFXIV(progress) {
  if (!globalThis.crypto?.subtle) throw new Error('Une connexion HTTPS est nécessaire pour charger le jeu.');
  const controller = new AbortController();
  const { signal } = controller;
  const timer = setTimeout(() => controller.abort(), 90000);
  try {
    const manifest = await (await fetchOK(manifestUrl, { signal, cache: 'no-cache' })).json();
    if (manifest.schemaVersion !== 1 || !Number.isSafeInteger(manifest.entityCount) || manifest.entityCount < 2) {
      throw new Error('Manifeste FFXIV incompatible.');
    }
    const records = ['catalogue', 'temperatures'].map(name => assetRecord(manifest.files?.[name]));
    if (records.some(record => !/^[a-z0-9-]+\.(?:json|u16)$/.test(record.url)) ||
      records[1].bytes !== manifest.entityCount * (manifest.entityCount - 1)) {
      throw new Error('Ressource FFXIV incompatible.');
    }

    async function download(cache) {
      const update = assetProgress(progress, 'Chargement de l’espace des mots…', 'download', records);
      const reads = await Promise.allSettled(records.map((record, index) =>
        fetchAsset(new URL(record.url, manifestUrl), record, signal, bytes => update(index, bytes), cache)));
      const failure = reads.find(read => read.status === 'rejected');
      if (failure) throw failure.reason;
      const buffers = reads.map(read => read.value);
      await verifyAssets(buffers, records, progress);
      return buffers;
    }

    let buffers;
    try { buffers = await download('force-cache'); }
    catch (error) {
      if (signal.aborted) throw error;
      buffers = await download('reload');
    }
    progress('Vérification du lexique FFXIV…');
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const catalogue = JSON.parse(decoder.decode(buffers[0]));
    if (catalogue.entities.length !== manifest.entityCount || !catalogue.candidates.length) {
      throw new Error('Catalogue FFXIV incompatible.');
    }
    return { catalogue, temperature: temperatureReader(buffers[1], manifest.entityCount) };
  } finally {
    controller.abort();
    clearTimeout(timer);
  }
}
