"""Download frWaC, Lexique383 and the pinned French spelling dictionary.

Uses HTTPS with the system trust store. No authentication or paid service.
Large model files and generated data belong in ignored directories, never Git.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import urllib.request

MODEL_NAME = 'frWac_no_postag_phrase_500_cbow_cut10.bin'
MODEL_URL = 'https://embeddings.net/embeddings/' + MODEL_NAME
MODEL_CHECKSUMS = 'https://embeddings.net/embeddings/md5sum.txt'
LEXIQUE_INFO = 'https://raw.githubusercontent.com/chrplr/openlexicon/master/datasets-info/_json/Lexique383.json'
LEXIQUE_URL = 'https://www.lexique.org/databases/Lexique383/Lexique383.tsv'
SPELLING_REVISION = '836d7c2032167880e639a1fe522748733e528c2d'
SPELLING_ROOT = f'https://raw.githubusercontent.com/wooorm/dictionaries/{SPELLING_REVISION}/dictionaries/fr/'
SPELLING_DIRECTORY = 'grammalecte-fr-7.5'
SPELLING_SOURCE = {
    'name': 'Grammalecte — dictionnaire français classique', 'version': '7.5',
    'author': 'Olivier R. et contributeurs', 'license': 'MPL-2.0',
    'url': 'https://grammalecte.net/', 'revision': SPELLING_REVISION,
    'repository': f'https://github.com/wooorm/dictionaries/tree/{SPELLING_REVISION}/dictionaries/fr',
    'files': {
        'aff': {'remote': 'index.aff', 'sha256': '05a735d34c912e4e381ff08ee7c747923ccf5cf9dca81d8467982fa1ca51c2b7'},
        'dic': {'remote': 'index.dic', 'sha256': '984e933237bc1224a48f42828233be9b03228260ef67aa8e2bdddcd03a26230d'},
        'notice': {'remote': 'license', 'sha256': '0c785aebc7aae8aa00b8163e9b3219a8785a9900b71e85475204e48a5651ced4'},
    },
}
MORPHOLOGY_DIRECTORY = 'morphalou-3.1'
MORPHOLOGY_REVISION = 'd60ff950b8129b3f17c6bfc054d6d8a3b4c030ce'
MORPHOLOGY_ROOT = f'https://raw.githubusercontent.com/GuillaumePressiat/lemmatisr/{MORPHOLOGY_REVISION}/inst/'
MORPHOLOGY_SOURCE = {
    'name': 'Morphalou', 'version': '3.1', 'author': 'ATILF — CNRS et Université de Lorraine',
    'url': 'https://hdl.handle.net/11403/morphalou/v3.1', 'license': 'LGPL-LR',
    'revision': MORPHOLOGY_REVISION,
    'repository': f'https://github.com/GuillaumePressiat/lemmatisr/tree/{MORPHOLOGY_REVISION}',
    'transformation': 'CSV remis en forme par Guillaume Pressiat ; lemmes et flexions distingués, graphies conservées.',
    'files': {
        'source': {'remote': 'tidy_morphalou3.1.csv.gz', 'sha256': '0fad4fb3ad0418d60f94787251692144ebd6071f5032ee98bde72636e445da6e'},
        'license': {'remote': 'licenceLGPLLR.txt', 'sha256': '301c33ad62b3a431975ecb325c3855b95a7c8bf6f2df9a7a4d479146c904193c'},
        'notice': {'remote': 'LISEZ-MOI.html', 'sha256': '0c06f2a0c4f0fc7e2b9d4e2b0558d8d75735f1a59c315745e7dd46c6213c2853'},
    },
}


def digest(path, algorithm='sha256'):
    result = hashlib.new(algorithm)
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            result.update(block)
    return result.hexdigest()


def fetch_text(url):
    with urllib.request.urlopen(url, timeout=60) as response:
        return response.read().decode('utf-8-sig')


def download(url, destination, expected_checksum, authority, *, algorithm='md5', revision=None):
    if algorithm not in {'md5', 'sha256'}:
        raise ValueError('Algorithme de vérification non pris en charge.')
    destination = Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists() and digest(destination, algorithm) == expected_checksum:
        print(f'Déjà vérifié : {destination}')
    else:
        partial = destination.with_name(destination.name + '.part')
        try:
            print(f'Téléchargement : {url}', flush=True)
            with urllib.request.urlopen(url, timeout=120) as source, partial.open('wb') as output:
                while block := source.read(1024 * 1024):
                    output.write(block)
            if digest(partial, algorithm) != expected_checksum:
                raise ValueError(f'Le {algorithm.upper()} ne correspond pas à la référence vérifiée ; fichier refusé.')
            partial.replace(destination)
        finally:
            partial.unlink(missing_ok=True)
    provenance = {
        'url': url, 'checksumSource': authority,
        'sha256': digest(destination),
    }
    if algorithm == 'md5':
        provenance.update(publisherMd5=expected_checksum, verification='publisher-md5-over-https')
    else:
        provenance.update(pinnedSha256=expected_checksum, revision=revision,
                          verification='pinned-revision-sha256-over-https')
    destination.with_name(destination.name + '.provenance.json').write_text(
        json.dumps(provenance, indent=2) + '\n', encoding='utf-8')
    return destination


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--directory', type=Path, default=Path('.cache/sources'))
    parser.add_argument('--only', choices=['model', 'lexique', 'spelling', 'morphology', 'all'], default='all')
    args = parser.parse_args()
    if args.only in ('all', 'model'):
        checksums = fetch_text(MODEL_CHECKSUMS)
        matches = re.findall(r'^([a-fA-F0-9]{32})\s+\*?(?:\./)?' + re.escape(MODEL_NAME) + r'\s*$', checksums, re.M)
        if len(matches) != 1:
            raise ValueError('Somme MD5 officielle introuvable ou ambiguë ; aucun modèle téléchargé.')
        download(MODEL_URL, args.directory / MODEL_NAME, matches[0].lower(), MODEL_CHECKSUMS)
    if args.only in ('all', 'lexique'):
        info = json.loads(fetch_text(LEXIQUE_INFO))
        record = next(row for row in info['urls'] if row['url'].endswith('/Lexique383.tsv'))
        download(LEXIQUE_URL, args.directory / 'Lexique383.tsv', record['md5sum'], LEXIQUE_INFO)
    if args.only in ('all', 'spelling'):
        for kind, record in SPELLING_SOURCE['files'].items():
            name = 'NOTICE.txt' if kind == 'notice' else f'fr.{kind}'
            download(SPELLING_ROOT + record['remote'], args.directory / SPELLING_DIRECTORY / name,
                     record['sha256'], SPELLING_SOURCE['repository'], algorithm='sha256', revision=SPELLING_REVISION)
    if args.only in ('all', 'morphology'):
        for record in MORPHOLOGY_SOURCE['files'].values():
            download(MORPHOLOGY_ROOT + record['remote'], args.directory / MORPHOLOGY_DIRECTORY / record['remote'],
                     record['sha256'], MORPHOLOGY_SOURCE['repository'], algorithm='sha256', revision=MORPHOLOGY_REVISION)


if __name__ == '__main__':
    main()
