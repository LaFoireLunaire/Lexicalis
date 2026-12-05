"""Prepare browser data from an unpacked, verified Lexicalis FFXIV 0.6 archive."""

import argparse
import hashlib
import json
from pathlib import Path
import tempfile

from build_site import local_asset, sha256_file

REQUIRED_FILES = (
    'index.json', 'temperatures.u16', 'entites.json', 'appellations.json',
    'candidats_mysteres.json', 'migration_v05.json',
)


def load_json(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def verified_files(source, required=REQUIRED_FILES):
    checksums = {}
    for line in local_asset(source, 'MANIFEST.sha256').read_text(encoding='utf-8-sig').splitlines():
        if line.strip():
            checksum, name = line.split(maxsplit=1)
            checksums[name] = checksum
    files = {}
    for name in required:
        path = local_asset(source, name)
        if sha256_file(path) != checksums.get(name):
            raise ValueError(f'Intégrité incorrecte dans l’archive FFXIV : {name}.')
        files[name] = path
    return files


def prepare(source, output):
    files = verified_files(source.resolve())
    index = load_json(files['index.json'])
    entities = load_json(files['entites.json'])['entites']
    appellations = load_json(files['appellations.json'])['appellations']
    candidates = load_json(files['candidats_mysteres.json'])['entites']
    redirects = load_json(files['migration_v05.json'])['redirections_identifiants']
    ids = {entity['id'] for entity in entities}
    if (index['version'] != '0.6'
            or len(ids) != len(entities) or index['entites'] != [entity['id'] for entity in entities]
            or index['termes'] != [entity['libelle_fr'] for entity in entities]
            or not candidates or len(candidates) != len(set(candidates))
            or not set(candidates) <= {entity['id'] for entity in entities if entity['libelle_fr_confirme']}):
        raise ValueError('Index, entités ou mystères FFXIV incompatibles.')
    if files['temperatures.u16'].stat().st_size != len(entities) * (len(entities) - 1):
        raise ValueError('Taille de matrice FFXIV incompatible.')
    if any(not record['entites'] or not set(record['entites']) <= ids for record in appellations):
        raise ValueError('Appellation FFXIV rattachée à une entité inconnue.')

    catalogue = {
        'entities': [{key: entity[key] for key in ('id', 'libelle_fr', 'type', 'libelle_fr_confirme')}
                     for entity in entities],
        'aliases': [{key: record[key] for key in ('id', 'normalise', 'entites')} for record in appellations],
        'candidates': candidates, 'redirects': redirects,
    }
    return write_bundle(output, index['version'], catalogue, files['temperatures.u16'].read_bytes())


def write_bundle(output, version, catalogue, temperatures):
    manifest = {'schemaVersion': 1, 'version': version, 'entityCount': len(catalogue['entities']), 'files': {}}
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

    write_asset('catalogue', 'catalogue', 'json',
                json.dumps(catalogue, ensure_ascii=False, separators=(',', ':')).encode())
    write_asset('temperatures', 'temperatures', 'u16', temperatures)
    write(output / 'manifest.json', (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode())
    return manifest


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--output', type=Path, default=Path('public/ffxiv/data'))
    arguments = parser.parse_args()
    print(json.dumps(prepare(arguments.source, arguments.output), ensure_ascii=False, indent=2))
