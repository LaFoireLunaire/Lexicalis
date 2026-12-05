"""Prepare browser data from an unpacked, verified Lexicalis FFXIV 0.6 archive."""

import argparse
import gzip
import hashlib
import json
from collections import defaultdict
from pathlib import Path
import tempfile
import unicodedata

from build_site import local_asset, sha256_file

REQUIRED_FILES = (
    'index.json', 'temperatures.u16', 'entites.json', 'appellations.json',
    'candidats_mysteres.json', 'diagnostic.json', 'migration_v05.json',
    'graphe_connaissances.jsonl.gz', 'heritage_v05/index.json',
    'heritage_v05/temperatures.u16', 'heritage_v05/sources/documents.jsonl.gz',
)


def load_json(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def read_json_lines(path):
    with gzip.open(path, 'rt', encoding='utf-8') as stream:
        for line in stream:
            if line.strip():
                yield json.loads(line)


def normalize(text):
    text = text.casefold().translate(str.maketrans({'œ': 'oe', 'æ': 'ae', '’': "'", '‘': "'",
                                                     '‑': '-', '–': '-', '—': '-'}))
    text = ''.join(char for char in unicodedata.normalize('NFKD', text) if not unicodedata.combining(char))
    return ' '.join(text.split())


def verified_files(source):
    checksums = {}
    for line in local_asset(source, 'MANIFEST.sha256').read_text(encoding='utf-8-sig').splitlines():
        if line.strip():
            checksum, name = line.split(maxsplit=1)
            checksums[name] = checksum
    files = {}
    for name in REQUIRED_FILES:
        path = local_asset(source, name)
        if sha256_file(path) != checksums.get(name):
            raise ValueError(f'Intégrité incorrecte dans l’archive FFXIV : {name}.')
        files[name] = path
    return files


def evidence_data(files):
    evidence, wanted = {}, set()
    for row in read_json_lines(files['graphe_connaissances.jsonl.gz']):
        if row['poids'] >= 0.45:
            documents = [proof['document'] for proof in row['preuves'][:3]]
            evidence[f"{row['a']}-{row['b']}"] = documents
            wanted.update(documents)
    # Keep the references used by the demo and none of the underlying text.
    sources = {}
    for doc in read_json_lines(files['heritage_v05/sources/documents.jsonl.gz']):
        if doc['id'] in wanted:
            sources[doc['id']] = {key: doc[key] for key in ('title', 'url', 'source')}
            if doc.get('revision'):
                sources[doc['id']]['revision'] = doc['revision']
    return {'evidence': evidence, 'sources': sources}


def prepare(source, output):
    files = verified_files(source.resolve())
    index = load_json(files['index.json'])
    old_index = load_json(files['heritage_v05/index.json'])
    entities = load_json(files['entites.json'])['entites']
    appellations = load_json(files['appellations.json'])['appellations']
    candidates = load_json(files['candidats_mysteres.json'])['entites']
    redirects = load_json(files['migration_v05.json'])['redirections_identifiants']
    diagnostics = load_json(files['diagnostic.json'])
    ids = {entity['id'] for entity in entities}
    old_terms = old_index['termes']
    if (index['version'] != '0.6' or old_index['version'] != '0.5'
            or len(ids) != len(entities) or index['entites'] != [entity['id'] for entity in entities]
            or index['termes'] != [entity['libelle_fr'] for entity in entities]
            or not candidates or len(candidates) != len(set(candidates))
            or not set(candidates) <= {entity['id'] for entity in entities if entity['libelle_fr_confirme']}
            or any(not 0 <= entity['indice_reference_v05'] < len(old_terms) for entity in entities)):
        raise ValueError('Index, entités ou mystères FFXIV incompatibles.')
    for name, count in [('temperatures.u16', len(entities)), ('heritage_v05/temperatures.u16', len(old_terms))]:
        if files[name].stat().st_size != count * (count - 1):
            raise ValueError(f'Taille de matrice FFXIV incompatible : {name}.')

    aliases = defaultdict(set)
    for record in appellations:
        if not record['entites'] or not set(record['entites']) <= ids:
            raise ValueError('Appellation FFXIV rattachée à une entité inconnue.')
        for form in record['formes']:
            aliases[form['entite_id']].add(form['texte'])
    catalogue = []
    for entity in entities:
        label = entity['libelle_fr']
        display = {normalize(word): word for word in entity['appellations_historiques']}
        for word in sorted(aliases[entity['id']]):
            display.setdefault(normalize(word), word)
        display[normalize(label)] = label
        stats = diagnostics[entity['id']]
        fields = ('id', 'libelle_fr', 'type', 'indice_reference_v05', 'libelle_fr_confirme')
        catalogue.append({key: entity[key] for key in fields} | {
            'appellations': sorted(display.values(), key=normalize),
            'documents': stats['documents'], 'voisins_50': stats['voisins_50'],
        })

    manifest = {'schemaVersion': 1, 'version': index['version'], 'entityCount': len(entities),
                'legacyCount': len(old_terms), 'files': {}}
    output.mkdir(parents=True, exist_ok=True)

    def write(path, content):
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(dir=output, delete=False) as stream:
                temporary = Path(stream.name)
                stream.write(content)
            temporary.replace(path)
        finally:
            if temporary:
                temporary.unlink(missing_ok=True)

    def write_asset(key, name, suffix, content):
        sha = hashlib.sha256(content).hexdigest()
        filename = f'{name}-{sha[:16]}.{suffix}'
        path = output / filename
        if not path.is_file() or sha256_file(path) != sha:
            write(path, content)
        manifest['files'][key] = {'url': filename, 'bytes': len(content), 'sha256': sha}

    def write_json(key, name, data):
        write_asset(key, name, 'json', json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode())

    write_json('catalogue', 'catalogue', {
        'entities': catalogue, 'aliases': [{key: record[key] for key in ('id', 'normalise', 'entites')}
                                          for record in appellations],
        'candidates': candidates, 'redirects': redirects,
    })
    write_asset('temperatures', 'temperatures', 'u16', files['temperatures.u16'].read_bytes())
    write_json('legacyTerms', 'appellations-v05', old_terms)
    write_asset('legacyTemperatures', 'temperatures-v05', 'u16', files['heritage_v05/temperatures.u16'].read_bytes())
    write_json('evidence', 'sources', evidence_data(files))
    write(output / 'manifest.json', (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode())
    return manifest


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--output', type=Path, default=Path('public/ffxiv/data'))
    arguments = parser.parse_args()
    print(json.dumps(prepare(arguments.source, arguments.output), ensure_ascii=False, indent=2))
