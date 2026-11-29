"""Build an optional lexical smoothing recipe; never rewrite the classic vectors.

Y_i = (1 - sum_j b_ij) X_i + sum_j b_ij X_j. Store sparse b and ||Y_i||,
not a second full vector matrix. The browser computes the exact cosines of Y.
Only reviewed/multisource WOLF senses are used. This is an experimental model,
not a claim of better human judgements or an implementation of full retrofitting.
"""
import argparse
from collections import defaultdict
import csv
import gzip
import hashlib
import json
import math
from pathlib import Path
import re
import struct
import tempfile
import unicodedata
import xml.etree.ElementTree as ET

import numpy as np

from download_data import WOLF_SOURCE, digest
from prepare_data import verify_input

METHOD = 'wolf-lexical-smoothing-v1'
MIX = 0.35
MAX_NEIGHBORS = 32
MIN_COSINE = 0.05
RELATIONS = {'hypernym': 0.2, 'similar_to': 0.5}


def encoded(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode('utf-8')


def reliable(note):
    if re.search(r'ManVal\d*AN', note):
        return False
    match = re.match(r'(\d+)/(\d+):', note)
    return bool(re.search(r'ManVal\d*OK', note) or match and int(match[2]) >= 2)


def lexical_graph(wolf, lexique, words):
    lookup = {word: index for index, word in enumerate(words)}
    senses, links = {}, []
    for _, node in ET.iterparse(wolf, events=('end',)):
        if node.tag != 'SYNSET':
            continue
        members = set()
        for literal in node.findall('SYNONYM/LITERAL'):
            word = unicodedata.normalize('NFC', (literal.text or '').strip())
            if word in lookup and reliable(literal.get('lnote', '')):
                members.add(lookup[word])
        identifier = node.findtext('ID')
        if not identifier or identifier in senses:
            raise ValueError('Identifiant de sens WOLF absent ou dupliqué.')
        senses[identifier] = sorted(members)
        links.extend((identifier, relation.text, RELATIONS[relation.get('type')])
                     for relation in node.findall('ILR') if relation.get('type') in RELATIONS)
        node.clear()
    graph = defaultdict(dict)

    def add(a, b, weight):
        if a != b:
            graph[a][b] = max(graph[a].get(b, 0), weight)
            graph[b][a] = max(graph[b].get(a, 0), weight)

    for members in senses.values():
        for position, a in enumerate(members):
            for b in members[position + 1:]:
                add(a, b, 1.0)
    for child, parent, weight in links:
        for a in senses[child]:
            for b in senses.get(parent, []):
                add(a, b, weight)
    wolf_nodes = set(graph)
    # Extend reviewed concepts to unambiguous Lexique inflections. Ambiguous
    # forms such as "suis" do not merge unrelated lemmas.
    lemmas = defaultdict(set)
    with Path(lexique).open(encoding='utf-8-sig', newline='') as stream:
        reader = csv.DictReader(stream, delimiter='\t')
        if not {'ortho', 'lemme', 'cgram'}.issubset(reader.fieldnames or []):
            raise ValueError('Colonnes Lexique manquantes pour les flexions.')
        for row in reader:
            if row['cgram'].upper() in {'NPR', 'NAM'}:
                continue
            word, lemma = (unicodedata.normalize('NFC', row[key].strip()) for key in ('ortho', 'lemme'))
            if word in lookup and lemma in lookup:
                lemmas[lookup[word]].add(lookup[lemma])
    for word, candidates in lemmas.items():
        if len(candidates) == 1:
            lemma = next(iter(candidates))
            if lemma in wolf_nodes:
                add(word, lemma, 0.75)
    return graph, {'sourceSynsets': len(senses), 'reviewedPlayableLemmas': len({word for members in senses.values() for word in members}),
                   'wolfLinkedWords': len(wolf_nodes)}


def recipe_bytes(graph, matrix, mix=MIX):
    if not 0 < mix < 0.5:
        raise ValueError('Le mélange lexical doit rester entre 0 et 0,5.')
    count, dimensions = matrix.shape
    offsets, neighbors, weights = [0], [], []
    norms = np.empty(count, dtype='<f8')
    for index in range(count):
        original = matrix[index].astype(np.float64)
        candidates = [(neighbor, weight) for neighbor, weight in graph.get(index, {}).items()
                      if np.dot(original, matrix[neighbor].astype(np.float64)) >= MIN_COSINE]
        candidates.sort(key=lambda pair: (-pair[1], pair[0]))
        candidates = sorted(candidates[:MAX_NEIGHBORS])
        total = sum(weight for _, weight in candidates)
        actual = np.asarray([mix * weight / total for _, weight in candidates], dtype='<f4')
        vector = (1 - sum(float(weight) for weight in actual)) * original
        for (neighbor, _), weight in zip(candidates, actual):
            vector += float(weight) * matrix[neighbor].astype(np.float64)
            neighbors.append(neighbor)
            weights.append(weight)
        # A fixed, correctly rounded sum avoids BLAS-dependent Float64 hashes.
        norms[index] = math.sqrt(math.fsum(float(value) * float(value) for value in vector))
        offsets.append(len(neighbors))
    data = (struct.pack('<4sIII', b'LXS1', count, len(neighbors), dimensions) +
            np.asarray(offsets, dtype='<u4').tobytes() + np.asarray(neighbors, dtype='<u4').tobytes() +
            np.asarray(weights, dtype='<f4').tobytes() + norms.tobytes())
    return data, {'linkedWords': sum(offsets[i] != offsets[i + 1] for i in range(count)),
                  'directedEdges': len(neighbors)}


def prepare(data_dir, wolf, lexique, license_file, *, source=WOLF_SOURCE):
    data_dir, wolf, lexique, license_file = map(Path, (data_dir, wolf, lexique, license_file))
    for kind, path in [('xml', wolf), ('license', license_file)]:
        if digest(path) != source['files'][kind]['sha256']:
            raise ValueError(f'SHA-256 WOLF incorrect : {kind}.')
    lexique_provenance = verify_input(lexique)
    manifest_path = data_dir / 'manifest.json'
    manifest = json.loads(manifest_path.read_text('utf-8'))
    if manifest['lexique']['sha256'] != lexique_provenance['sha256']:
        raise ValueError('Le complément utilise un autre Lexique que le mode classique.')
    for name in ['vocabulary', 'targets', 'vectors']:
        record = manifest['files'][name]
        if Path(record['url']).name != record['url'] or digest(data_dir / record['url']) != record['sha256']:
            raise ValueError(f'Asset classique endommagé : {name}.')
    words = json.loads((data_dir / manifest['files']['vocabulary']['url']).read_text('utf-8'))
    targets = json.loads((data_dir / manifest['files']['targets']['url']).read_text('utf-8'))
    matrix = np.memmap(data_dir / manifest['files']['vectors']['url'], dtype='<f4', mode='r',
                       shape=(len(words), manifest['dimensions']))
    print('Lecture des relations WOLF et des flexions Lexique…', flush=True)
    graph, coverage = lexical_graph(wolf, lexique, words)
    print('Préparation de la recette lexicale et de ses normes…', flush=True)
    content, stats = recipe_bytes(graph, matrix)
    coverage.update(stats)
    offsets = np.frombuffer(content, dtype='<u4', count=len(words) + 1, offset=16)
    coverage['linkedMysteries'] = sum(int(offsets[index] != offsets[index + 1]) for index in targets)
    if coverage['linkedMysteries'] < min(1000, len(targets)):
        raise ValueError('Couverture WOLF insuffisante pour publier le mode expérimental.')

    def asset(name, content, suffix):
        sha = hashlib.sha256(content).hexdigest()
        filename = f'{name}-{sha[:16]}.{suffix}'
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(dir=data_dir, delete=False) as stream:
                temporary = Path(stream.name)
                stream.write(content)
            temporary.replace(data_dir / filename)
        finally:
            if temporary:
                temporary.unlink(missing_ok=True)
        manifest['files'][name] = {'url': filename, 'bytes': len(content), 'sha256': sha}
        return sha

    recipe_sha = asset('lexicalRelations', content, 'bin')
    asset('wolfSource', gzip.compress(wolf.read_bytes(), mtime=0), 'xml.gz')
    license_html = license_file.read_bytes().decode('latin1').replace('charset=iso-8859-1', 'charset=utf-8')
    asset('wolfLicense', license_html.encode('utf-8'), 'html')
    settings = {'method': METHOD, 'mix': MIX, 'maximumNeighbors': MAX_NEIGHBORS,
                'minimumOriginalCosine': MIN_COSINE, 'relations': {'synonym': 1.0, **RELATIONS, 'inflection': 0.75},
                'sensePolicy': 'ManVal*OK ou au moins deux sources ; ManVal*AN exclu ; casse et accents conservés.'}
    manifest['semantic'] = {
        'schemaVersion': 1, 'id': hashlib.sha256(encoded({'base': manifest['id'], 'recipe': recipe_sha, **settings})).hexdigest()[:24],
        'baseDataId': manifest['id'],
        'spaceId': hashlib.sha256(encoded({'baseSpace': manifest['spaceId'], 'wolf': source['files']['xml']['sha256'],
                                         'lexique': lexique_provenance['sha256'], **settings})).hexdigest()[:24],
        'file': 'lexicalRelations', 'source': source, **settings, 'coverage': coverage,
        'scoring': '100 × cosinus des vecteurs lissés ; recette creuse et normes Float64, vecteurs originaux partagés.',
        'experimental': True,
    }
    for name in ['lexicalRelations', 'wolfSource']:
        manifest['assetLicenses'][name] = 'CECILL-C ; attribution frWaC CC BY 3.0 et Lexique383 CC BY-SA 4.0 conservée pour les éléments dérivés.'
    manifest['assetLicenses']['wolfLicense'] = 'CECILL-C'
    temporary = manifest_path.with_suffix('.json.tmp')
    temporary.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    temporary.replace(manifest_path)
    return manifest['semantic']


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data', type=Path, default=Path('public/data'))
    parser.add_argument('--wolf', type=Path, default=Path('.cache/sources/wolf-1.0b4.xml'))
    parser.add_argument('--lexique', type=Path, default=Path('.cache/sources/Lexique383.tsv'))
    parser.add_argument('--license', type=Path, default=Path('.cache/sources/WOLF-LICENSE.txt'))
    args = parser.parse_args()
    print(json.dumps(prepare(args.data, args.wolf, args.lexique, args.license), ensure_ascii=False, indent=2))
