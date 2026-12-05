const manifestUrl = new URL('./data/manifest.json', import.meta.url);
const decoder = new TextDecoder('utf-8', { fatal: true });

function loadOnce(load) {
  let pending;
  return () => (pending ??= load().catch(error => {
    pending = undefined;
    throw error;
  }));
}

function temperatureReader(buffer, size) {
  if (buffer.byteLength !== size * (size - 1)) throw new Error('Taille de matrice incompatible.');
  const matrix = new DataView(buffer);
  return (a, b) => {
    if (a === b) return 10000;
    const first = Math.min(a, b);
    const second = Math.max(a, b);
    const offset = first * (2 * size - first - 1) / 2 + second - first - 1;
    return matrix.getUint16(2 * offset, true);
  };
}

export async function loadFFXIV() {
  const response = await fetch(manifestUrl, { cache: 'no-cache' });
  if (!response.ok) throw new Error('Manifeste FFXIV indisponible.');
  const manifest = await response.json();
  if (manifest.schemaVersion !== 1 || !Number.isSafeInteger(manifest.entityCount) || manifest.entityCount < 1 ||
      !Number.isSafeInteger(manifest.legacyCount) || manifest.legacyCount < 1) {
    throw new Error('Manifeste FFXIV incompatible.');
  }

  async function file(key, cache = 'force-cache') {
    const record = manifest.files?.[key];
    if (!record || !/^[a-z0-9-]+\.(?:json|u16)$/.test(record.url) || !/^[a-f0-9]{64}$/.test(record.sha256) ||
        !Number.isSafeInteger(record.bytes) || record.bytes < 1) throw new Error('Ressource FFXIV invalide.');
    const asset = await fetch(new URL(record.url, manifestUrl), { cache });
    if (!asset.ok) throw new Error('Ressource FFXIV indisponible.');
    const bytes = await asset.arrayBuffer();
    if (bytes.byteLength === record.bytes) {
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      const hash = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
      if (hash === record.sha256) return bytes;
    }
    if (cache === 'force-cache') return file(key, 'reload');
    throw new Error('Ressource FFXIV incomplète ou endommagée.');
  }

  const json = async key => JSON.parse(decoder.decode(await file(key)));
  const [catalogue, matrix] = await Promise.all([json('catalogue'), file('temperatures')]);
  if (catalogue.entities.length !== manifest.entityCount || !catalogue.candidates.length) {
    throw new Error('Catalogue FFXIV incompatible.');
  }

  return {
    catalogue,
    temperature: temperatureReader(matrix, manifest.entityCount),
    loadLegacy: loadOnce(async () => {
      const [terms, matrix] = await Promise.all([json('legacyTerms'), file('legacyTemperatures')]);
      if (terms.length !== manifest.legacyCount) throw new Error('Catalogue FFXIV 0.5 incompatible.');
      return { terms, temperature: temperatureReader(matrix, manifest.legacyCount) };
    }),
    loadEvidence: loadOnce(() => json('evidence')),
  };
}
