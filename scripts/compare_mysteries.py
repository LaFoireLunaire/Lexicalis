"""Check historical, user-supplied answers against exported draw candidates.

This reference is evaluated after preparation; it is never used as a whitelist.
No requests to Cémantix or changes to the game data are made.
"""
import argparse
import hashlib
import json
from pathlib import Path
import unicodedata


def compare_mysteries(manifest_path, reference_path):
    manifest = json.loads(manifest_path.read_text('utf-8'))
    def asset(name):
        record = manifest['files'][name]
        content = (manifest_path.parent / record['url']).read_bytes()
        if len(content) != record['bytes'] or hashlib.sha256(content).hexdigest() != record['sha256']:
            raise ValueError(f'Intégrité incorrecte : {name}.')
        return json.loads(content)
    words = asset('vocabulary')
    target_indices = asset('targets')
    ranking = asset('ranking') if 'ranking' in manifest['files'] else list(range(len(words)))
    for indices in [target_indices, ranking]:
        if (not indices or len(set(indices)) != len(indices) or
                any(not isinstance(i, int) or i < 0 or i >= len(words) for i in indices)):
            raise ValueError('Indices de vocabulaire invalides.')
    accepted = {words[i] for i in ranking} if manifest.get('inputPolicy') == 'ranking-v1' else set(words)
    targets = {words[i] for i in target_indices}
    raw = reference_path.read_bytes()
    reference = [unicodedata.normalize('NFC', word.strip().lower()) for word in raw.decode('utf-8-sig').splitlines()]
    if not reference or any(not word for word in reference) or len(set(reference)) != len(reference):
        raise ValueError('Référence vide, avec lignes vides ou mots dupliqués.')
    return {
        'dataId': manifest['id'], 'referenceWords': len(reference),
        'referenceSha256': hashlib.sha256(raw).hexdigest(),
        'acceptedReferenceWords': sum(word in accepted for word in reference),
        'eligibleMysteries': sum(word in targets for word in reference),
        'missingFromDraw': [word for word in reference if word not in targets],
        'refusedGuesses': [word for word in reference if word not in accepted],
        'drawPoolSize': len(targets),
        'note': 'Historique transmis par le propriétaire ; dates et numéros de parties non vérifiés. '
                'Une couverture complète ne prouve pas une identité avec le filtre officiel.',
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', type=Path, default=Path('public/data/manifest.json'))
    parser.add_argument('--reference', type=Path, required=True)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    result = compare_mysteries(args.manifest, args.reference)
    content = json.dumps(result, ensure_ascii=False, indent=2) + '\n'
    if args.output:
        args.output.write_text(content, encoding='utf-8')
    print(content, end='')


if __name__ == '__main__':
    main()
