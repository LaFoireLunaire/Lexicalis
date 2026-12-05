"""Compare FFXIV neighborhoods from two playable exports."""

import argparse
import json
import unicodedata
from pathlib import Path
from statistics import median

import numpy as np

from build_site import local_asset, sha256_file


def load_export(directory):
    manifest = json.loads((directory / 'manifest.json').read_text('utf-8'))
    paths = {}
    for kind, record in manifest['files'].items():
        path = local_asset(directory, record['url'])
        if path.stat().st_size != record['bytes'] or sha256_file(path) != record['sha256']:
            raise ValueError(f'Intégrité incorrecte pour {path.name}.')
        paths[kind] = path
    catalogue = json.loads(paths['catalogue'].read_text('utf-8'))
    n = len(catalogue['entities'])
    indices = np.triu_indices(n, 1)
    matrix = np.zeros((n, n), dtype=np.int16)
    matrix[indices] = np.fromfile(paths['temperatures'], dtype='<u2')
    matrix[(indices[1], indices[0])] = matrix[indices]
    return catalogue, matrix


def normalize(word):
    word = word.lower().replace('œ', 'oe').replace('æ', 'ae').translate(str.maketrans('’‘‑–—', "''---"))
    spelling = unicodedata.normalize('NFKD', word)
    return ' '.join(''.join(char for char in spelling if not unicodedata.combining(char)).split())


def compare(before_path, after_path, cases):
    before, base = load_export(before_path)
    after, updated = load_export(after_path)
    old_pos = {e['id']: i for i, e in enumerate(before['entities'])}
    new_pos = {e['id']: i for i, e in enumerate(after['entities'])}
    old_names = {e['libelle_fr']: e['id'] for e in before['entities']}
    aliases = {record['normalise']: record['entites'] for record in before['aliases']}

    def id_for(name):
        if name in old_names:
            return old_names[name]
        matches = aliases.get(normalize(name), [])
        if len(matches) != 1:
            raise ValueError(f'Appellation de contrôle absente ou ambiguë. {name}')
        return matches[0]

    def new_id(identifier):
        return after['redirects'].get(identifier, identifier)

    def ranks(matrix, pos):
        indices = np.argsort(-matrix[pos].astype(np.int32), kind='stable')
        rank = np.zeros(len(indices), dtype=np.int32)
        rank[indices[indices != pos]] = np.arange(1, len(indices))
        return rank

    results = []
    for case in cases:
        target = id_for(case['mystere'])
        observations = {'mystere': case['mystere']}
        for label, positions, matrix, resolve in [
                ('avant', old_pos, base, lambda i: i), ('apres', new_pos, updated, new_id)]:
            pos = positions[resolve(target)]
            rank = ranks(matrix, pos)
            expected = {name: int(rank[positions[resolve(id_for(name))]]) for name in case['proches']}
            secondary = {name: int(rank[positions[resolve(id_for(name))]]) for name in case.get('secondaires', [])}
            if any(value == 0 for value in [*expected.values(), *secondary.values()]):
                raise ValueError(f'Un voisin du contrôle désigne le mystère. {case["mystere"]}')
            observations[label] = {'rangsProches': expected, 'rangsSecondaires': secondary}
        results.append(observations)

    summary = {}
    focus = [id_for(name) for name in ('Forêt centrale', 'Vieille Gridania')]
    for label, positions, matrix, resolve in [
            ('avant', old_pos, base, lambda i: i), ('apres', new_pos, updated, new_id)]:
        sample = [row[label] for row in results]
        expected = [r for case in sample for r in case['rangsProches'].values()]
        comparisons = [positive < secondary for case in sample for positive in case['rangsProches'].values()
                       for secondary in case['rangsSecondaires'].values()]
        locations = dict.fromkeys(('Forêt centrale', 'Vieille Gridania'), 0)
        old_targets = {resolve(identifier) for identifier in before['candidates']}
        for target in old_targets:
            rank = ranks(matrix, positions[target])
            for name, identifier in zip(locations, focus):
                locations[name] += int(0 < rank[positions[resolve(identifier)]] <= 20)
        summary[label] = {
            'liensDansLeTop10': sum(r <= 10 for r in expected), 'liensDansLeTop20': sum(r <= 20 for r in expected),
            'liensEvalues': len(expected), 'rangMedian': median(expected),
            'comparaisonsRespectees': sum(comparisons), 'comparaisonsEvaluees': len(comparisons),
            'localisationsDansLeTop20': locations, 'mysteresPourLesLocalisations': len(old_targets),
        }
    return {'mysteres': len(cases), 'mesures': summary, 'resultats': results}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--before', required=True, type=Path)
    parser.add_argument('--after', required=True, type=Path)
    parser.add_argument('--cases', type=Path, default=Path('docs/references/ffxiv-voisinages.json'))
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    cases = json.loads(args.cases.read_text('utf-8'))
    if not cases:
        parser.error('La liste de comparaisons est vide.')
    report = compare(args.before, args.after, cases)
    if args.output:
        args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(report['mesures'], ensure_ascii=False, indent=2))
