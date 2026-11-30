"""Compare a supplied completed-game neighbor list with an exported ranking.

One word per line, closest first including the answer. The file is evidence,
never a filter or whitelist. This command makes no requests to Cémantix.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from download_data import digest


def compare_ranking(manifest_path, reference_path, target):
    manifest = json.loads(manifest_path.read_text('utf-8'))
    root = manifest_path.parent
    for record in manifest['files'].values():
        if digest(root / record['url']) != record['sha256']:
            raise ValueError('Intégrité des données exportées incorrecte.')
    reference = reference_path.read_text('utf-8-sig').splitlines()
    if not reference or len(reference) != len(set(reference)) or reference[0] != target:
        raise ValueError('Référence vide, dupliquée ou sans la réponse en première position.')
    words = json.loads((root / manifest['files']['vocabulary']['url']).read_text())
    lookup = {word: i for i, word in enumerate(words)}
    if target not in lookup:
        raise ValueError('Mot de référence absent des vecteurs.')
    ranking = (json.loads((root / manifest['files']['ranking']['url']).read_text())
               if 'ranking' in manifest['files'] else list(range(len(words))))
    ranked = set(ranking)
    accepted = ranked if manifest.get('inputPolicy') == 'ranking-v1' else set(range(len(words)))
    matrix = np.fromfile(root / manifest['files']['vectors']['url'], dtype='<f4').reshape(len(words), manifest['dimensions'])
    matrix = matrix.astype(np.float64)
    ti = lookup[target]
    scores = np.clip(matrix @ matrix[ti] * 100, -100, 100)
    scores[ti] = 100
    pool = ranking if ti in ranked else [ti, *ranking]
    order = sorted(pool, key=lambda i: (-scores[i], i != ti, i))[:1000]
    ranks = {words[index]: position + 1 for position, index in enumerate(order)}
    shared = [word for word in reference if word in ranks]
    deltas = [ranks[word] - position for position, word in enumerate(reference, 1) if word in ranks]
    reference_set = set(reference)
    return {
        'dataId': manifest['id'], 'target': target, 'referenceWords': len(reference),
        'referenceSha256': hashlib.sha256(reference_path.read_bytes()).hexdigest(),
        'acceptedReferenceWords': sum(word in lookup and lookup[word] in accepted for word in reference),
        'rankableReferenceWords': sum(word in lookup and lookup[word] in ranked for word in reference),
        'top1000Overlap': len(shared), 'samePositions': sum(delta == 0 for delta in deltas),
        'meanAbsolutePositionDifferenceOnSharedWords': sum(abs(d) for d in deltas) / len(deltas),
        'meanAbsoluteProgressionDifferenceAcrossReference': sum(
            abs((1001 - position) - (1001 - ranks[word] if word in ranks else 0))
            for position, word in enumerate(reference, 1)) / len(reference),
        'missingFromVocabulary': [word for word in reference if word not in lookup],
        'acceptedButNotRankable': [word for word in reference if word in lookup and lookup[word] in accepted and lookup[word] not in ranked],
        'refusedReferenceWords': [word for word in reference if word in lookup and lookup[word] not in accepted],
        'extraNeighbors': [words[index] for index in order if words[index] not in reference_set],
        'note': 'Ordre fourni par le propriétaire pour une partie terminée ; aucune température serveur déduite. '
                'Les mots et rangs divergents sont rapportés sans modifier le filtre pour les forcer.',
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', type=Path, default=Path('public/data/manifest.json'))
    parser.add_argument('--reference', type=Path, required=True)
    parser.add_argument('--target', required=True)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    result = compare_ranking(args.manifest, args.reference, args.target)
    content = json.dumps(result, ensure_ascii=False, indent=2) + '\n'
    if args.output:
        args.output.write_text(content, encoding='utf-8')
    print(content, end='')


if __name__ == '__main__':
    main()
