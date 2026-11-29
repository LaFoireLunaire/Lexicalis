// One lexical smoothing step, represented sparsely. Original Float32 vectors
// are shared with Classic; all arithmetic here accumulates in Float64.
function expect(value) {
  if (!value) throw new Error('Les données du mode Sens sont invalides. Réessayez ou choisissez le mode Classique.');
}

export function decodeSemanticRecipe(buffer, count, dimensions = 500) {
  expect(buffer instanceof ArrayBuffer && buffer.byteLength >= 16);
  const view = new DataView(buffer);
  expect(view.getUint32(0, true) === 0x3153584c && view.getUint32(4, true) === count &&
    view.getUint32(12, true) === dimensions);
  const edges = view.getUint32(8, true);
  expect(edges <= count * 32 && buffer.byteLength === 16 + (count + 1) * 4 + edges * 8 + count * 8);
  // DataView also supports big-endian platforms and unaligned Float64 norms.
  const offsets = new Uint32Array(count + 1);
  const neighbors = new Uint32Array(edges);
  const weights = new Float32Array(edges);
  const norms = new Float64Array(count);
  const retention = new Float64Array(count);
  let position = 16;
  for (let i = 0; i <= count; i++, position += 4) offsets[i] = view.getUint32(position, true);
  for (let i = 0; i < edges; i++, position += 4) neighbors[i] = view.getUint32(position, true);
  for (let i = 0; i < edges; i++, position += 4) weights[i] = view.getFloat32(position, true);
  for (let i = 0; i < count; i++, position += 8) norms[i] = view.getFloat64(position, true);
  expect(offsets[0] === 0 && offsets[count] === edges);
  for (let i = 0; i < count; i++) {
    expect(offsets[i] <= offsets[i + 1] && offsets[i + 1] - offsets[i] <= 32 &&
      Number.isFinite(norms[i]) && norms[i] >= 0.49 && norms[i] <= 1.00001);
    let sum = 0;
    let previous = -1;
    for (let edge = offsets[i]; edge < offsets[i + 1]; edge++) {
      expect(neighbors[edge] < count && neighbors[edge] !== i && neighbors[edge] > previous &&
        Number.isFinite(weights[edge]) && weights[edge] > 0 && weights[edge] < 0.5);
      previous = neighbors[edge];
      sum += weights[edge];
    }
    expect(sum < 0.5);
    retention[i] = 1 - sum;
  }
  return { offsets, neighbors, weights, norms, retention };
}

function lexicalVector(vectors, dimensions, index, recipe, result = new Float64Array(dimensions)) {
  const { offsets, neighbors, weights, retention } = recipe;
  for (let d = 0; d < dimensions; d++) result[d] = retention[index] * vectors[index * dimensions + d];
  for (let edge = offsets[index]; edge < offsets[index + 1]; edge++) {
    const base = neighbors[edge] * dimensions;
    for (let d = 0; d < dimensions; d++) result[d] += weights[edge] * vectors[base + d];
  }
  return result;
}

function normMatches(vector, expected) {
  let norm = 0;
  for (const value of vector) norm += value * value;
  expect(Math.abs(Math.sqrt(norm) - expected) < 1e-8);
}

export function validateSemanticNorms(vectors, dimensions, recipe) {
  expect(vectors.length === recipe.norms.length * dimensions);
  const scratch = new Float64Array(dimensions);
  for (let i = 0; i < recipe.norms.length; i++) normMatches(lexicalVector(vectors, dimensions, i, recipe, scratch), recipe.norms[i]);
}

export function semanticScores(vectors, dimensions, target, recipe) {
  const { offsets, neighbors, weights, norms, retention } = recipe;
  const count = norms.length;
  expect(vectors.length === count * dimensions && target >= 0 && target < count);
  const targetVector = lexicalVector(vectors, dimensions, target, recipe);
  normMatches(targetVector, norms[target]);
  const products = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    let dot = 0;
    const base = i * dimensions;
    for (let d = 0; d < dimensions; d++) dot += vectors[base + d] * targetVector[d];
    products[i] = dot;
  }
  const scores = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    let dot = retention[i] * products[i];
    for (let edge = offsets[i]; edge < offsets[i + 1]; edge++) dot += weights[edge] * products[neighbors[edge]];
    scores[i] = Math.max(-100, Math.min(100, 100 * dot / (norms[i] * norms[target])));
  }
  return scores;
}
