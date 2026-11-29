"""Export verified word2vec vectors to a static Float32 dataset.

Streaming input supports word2vec binary and gzip. No gensim/scipy required.
Normalization uses Float64 norms, with a single final Float32 conversion.
"""
import argparse
import csv
import gzip
import hashlib
import json
from pathlib import Path
import re
import tempfile
import unicodedata

import numpy as np

from download_data import MODEL_NAME, MODEL_URL, LEXIQUE_URL, SPELLING_DIRECTORY, digest
from lexical_filter import FrenchLexicon, WORD

TARGET_POS = {'NOM', 'VER', 'ADJ', 'ADV'}


def normalize(word):
    return unicodedata.normalize('NFC', word.strip().lower())


def verify_input(path, expected=None):
    actual = digest(path)
    sidecar = path.with_name(path.name + '.provenance.json')
    provenance = json.loads(sidecar.read_text('utf-8')) if sidecar.exists() else {}
    trusted = expected or provenance.get('sha256')
    if not trusted:
        raise ValueError(f'{path}: utiliser download_data.py ou fournir --expected-sha256 depuis une source fiable.')
    if not re.fullmatch('[a-fA-F0-9]{64}', trusted) or actual != trusted.lower():
        raise ValueError(f'{path}: SHA-256 incorrect ; export refusé.')
    return {**provenance, 'sha256': actual, 'verification':
            provenance.get('verification', 'supplied-sha256') if not expected else 'supplied-sha256'}


def read_lexique(path, min_frequency):
    """Accept all useful French forms, choose common lemmas independently."""
    playable, targets = set(), set()
    with path.open(encoding='utf-8-sig', newline='') as stream:
        reader = csv.DictReader(stream, delimiter='\t')
        required = {'ortho', 'lemme', 'cgram', 'freqlemfilms2'}
        if not required.issubset(reader.fieldnames or []):
            raise ValueError(f'Colonnes Lexique manquantes : {required - set(reader.fieldnames or [])}')
        for row in reader:
            word, lemma = normalize(row['ortho']), normalize(row['lemme'])
            pos = row['cgram'].upper()
            if pos in {'NPR', 'NAM'}:
                continue
            if WORD.fullmatch(word):
                playable.add(word)
            if WORD.fullmatch(lemma):
                playable.add(lemma)
            frequency = float((row['freqlemfilms2'] or '0').replace(',', '.'))
            if (word == lemma and pos in TARGET_POS and 4 <= len(word) <= 16
                    and frequency >= min_frequency and '-' not in word and "'" not in word and '’' not in word):
                targets.add(word)
    return playable, targets


def word2vec_rows(path, dimensions):
    opener = gzip.open if path.suffix == '.gz' else open
    with opener(path, 'rb') as stream:
        header = stream.readline(128).split()
        if len(header) != 2:
            raise ValueError('En-tête Word2Vec binaire invalide.')
        count, actual_dimensions = map(int, header)
        if actual_dimensions != dimensions or not 0 < count < 20_000_000:
            raise ValueError(f'Modèle incompatible : {count} entrées, {actual_dimensions} dimensions ; attendu {dimensions}.')
        for _ in range(count):
            token = bytearray()
            while True:
                char = stream.read(1)
                if not char:
                    raise ValueError('Modèle tronqué pendant la lecture du vocabulaire.')
                if char in (b'\n', b'\r') and not token:
                    continue
                if char == b' ':
                    break
                token.extend(char)
                if len(token) > 4096:
                    raise ValueError('Entrée Word2Vec excessivement longue.')
            raw = stream.read(4 * dimensions)
            if len(raw) != 4 * dimensions:
                raise ValueError('Modèle tronqué pendant la lecture des vecteurs.')
            try:
                word = token.decode('utf-8')
            except UnicodeDecodeError:
                continue
            yield word, np.frombuffer(raw, dtype='<f4')


def export(model, output, *, lexique=None, targets_file=None, expected_sha256=None,
           lexique_sha256=None, dimensions=500, min_frequency=5, min_targets=2000,
           min_words=1000, source_url=MODEL_URL, supplemental=None, progress=None):
    provenance = verify_input(model, expected_sha256)
    if lexique:
        lexique_provenance = verify_input(lexique, lexique_sha256)
        allowed, candidates = read_lexique(lexique, min_frequency)
    elif targets_file:
        allowed = None
        candidates = {normalize(word) for word in targets_file.read_text('utf-8').splitlines() if word.strip()}
        lexique_provenance = None
    else:
        raise ValueError('Fournir --lexique ou une liste --targets révisée manuellement.')
    if supplemental and not lexique:
        raise ValueError('Le complément lexical nécessite le socle Lexique pour conserver les mots mystères.')
    if supplemental and supplemental.exclusions.keys() & allowed:
        raise ValueError('Les exclusions du complément ne peuvent pas retirer un mot du socle Lexique.')
    rows = {}
    seen = 0
    for original, vector in word2vec_rows(model, dimensions):
        seen += 1
        if progress and seen % 200000 == 0:
            progress(f'{seen} entrées lues ; {len(rows)} mots retenus.')
        word = unicodedata.normalize('NFC', original)
        # No automatic case folding of model vocabulary: avoids proper-name collisions.
        if word != word.lower() or not WORD.fullmatch(word) or word in rows:
            continue
        if allowed is not None and word not in allowed and not (supplemental and supplemental.accepts(word)):
            continue
        norm = float(np.linalg.norm(vector.astype(np.float64)))
        if not np.isfinite(norm) or norm == 0:
            continue
        rows[word] = (vector.astype(np.float64) / norm).astype('<f4')
    if supplemental and supplemental.additions.keys() - rows.keys():
        missing = ', '.join(sorted(supplemental.additions.keys() - rows.keys()))
        raise ValueError(f'Ajouts manuels absents du modèle ou sans vecteur valide : {missing}.')
    words = sorted(rows)
    target_words = sorted(candidates.intersection(rows))
    if len(words) < min_words or len(target_words) < min_targets:
        raise ValueError(f'Vocabulaire insuffisant : {len(words)} jouables (minimum {min_words}), '
                         f'{len(target_words)} mystères (minimum {min_targets}). Ajuster le filtre explicitement.')
    indices = {word: index for index, word in enumerate(words)}
    if progress:
        progress(f'Écriture de {len(words)} mots et {len(target_words)} mystères.')
    matrix = np.stack([rows[word] for word in words]).astype('<f4')
    output.mkdir(parents=True, exist_ok=True)
    files = {}

    def asset_record(name, sha256, size, suffix):
        return {'url': f'{name}-{sha256[:16]}.{suffix}', 'sha256': sha256, 'bytes': size}

    def write_asset(name, content, suffix):
        sha256 = hashlib.sha256(content).hexdigest()
        filename = f'{name}-{sha256[:16]}.{suffix}'
        asset = output / filename
        if not asset.exists() or asset.stat().st_size != len(content) or digest(asset) != sha256:
            temporary_asset = None
            try:
                with tempfile.NamedTemporaryFile(dir=output, prefix=filename + '.', suffix='.tmp', delete=False) as stream:
                    temporary_asset = Path(stream.name)
                    stream.write(content)
                temporary_asset.replace(asset)
            finally:
                if temporary_asset is not None:
                    temporary_asset.unlink(missing_ok=True)
        files[name] = {'url': filename, 'sha256': sha256, 'bytes': len(content)}

    def encoded(value):
        return json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode('utf-8')

    write_asset('vocabulary', encoded(words), 'json')
    write_asset('targets', encoded([indices[word] for word in target_words]), 'json')
    write_asset('vectors', matrix.tobytes(order='C'), 'f32')
    compatibility = None
    baseline_words = words
    if supplemental:
        baseline_words = [word for word in words if word in allowed]
        baseline_indices = {word: index for index, word in enumerate(baseline_words)}
        baseline_vocabulary = encoded(baseline_words)
        baseline_targets = encoded([baseline_indices[word] for word in target_words])
        baseline_vectors = hashlib.sha256()
        for word in baseline_words:
            baseline_vectors.update(rows[word].tobytes())
        baseline_files = {
            'vocabulary': asset_record('vocabulary', hashlib.sha256(baseline_vocabulary).hexdigest(), len(baseline_vocabulary), 'json'),
            'targets': asset_record('targets', hashlib.sha256(baseline_targets).hexdigest(), len(baseline_targets), 'json'),
            'vectors': asset_record('vectors', baseline_vectors.hexdigest(), len(baseline_words) * dimensions * 4, 'f32'),
        }
        baseline_id = hashlib.sha256(encoded({'files': baseline_files, 'dimensions': dimensions, 'filter': 'lexique383'})).hexdigest()[:24]
        write_asset('legacyVocabulary', baseline_vocabulary, 'json')
        compatibility = {'fromDataId': baseline_id, 'vocabularyFile': 'legacyVocabulary', 'count': len(baseline_words)}
        for kind, path in supplemental.inputs.items():
            name = {'aff': 'orthographicAff', 'dic': 'orthographicDic', 'notice': 'orthographicNotice'}[kind]
            write_asset(name, path.read_bytes(), 'txt' if kind == 'notice' else kind)
        if supplemental.overrides_path:
            write_asset('lexicalOverrides', supplemental.overrides_path.read_bytes(), 'json')
    profile = 'lexique383+grammalecte-classique-v1' if supplemental else 'lexique383' if lexique else 'orthographic'
    configuration = {'files': files, 'dimensions': dimensions, 'filter': profile}
    identifier = hashlib.sha256(encoded(configuration)).hexdigest()[:24]
    manifest = {
        'schemaVersion': 1, 'id': identifier, 'dimensions': dimensions, 'count': len(words),
        'targetCount': len(target_words), 'dtype': 'float32-le', 'normalized': True, 'files': files,
        'spaceId': hashlib.sha256(encoded({'source': provenance['sha256'], 'dimensions': dimensions,
                                         'normalization': 'l2-float64-to-float32-le-v1'})).hexdigest()[:24],
        'source': {'name': MODEL_NAME, 'url': provenance.get('url', source_url),
                   'author': 'Jean-Philippe Fauconnier', 'year': 2015,
                   'license': 'CC BY 3.0', 'licenseUrl': 'https://creativecommons.org/licenses/by/3.0/',
                   'artifact': model.name, **provenance},
        'filtering': {'inputRows': seen, 'playableWords': len(words), 'mysteryWords': len(target_words),
                      'profile': profile, 'baselinePlayableWords': len(baseline_words),
                      'additionalPlayableWords': len(words) - len(baseline_words),
                      'minimumLemmaFilmFrequency': min_frequency if lexique else None,
                      'description': ('Socle Lexique383 conservé ; propositions supplémentaires du modèle validées par '
                                     'Grammalecte ou ajout manuel, sans découpage de composés ni ajout de mystères.' if supplemental else
                                     'Mots minuscules en alphabet français, accents conservés ; '
                                     'formes et lemmes Lexique hors noms propres.' if lexique else
                                     'Mots minuscules en alphabet français ; liste mystère révisée séparément.'),
                      'targetsSha256': digest(targets_file) if targets_file and not lexique else None},
        'lexique': ({'name': 'Lexique383', 'url': LEXIQUE_URL, 'license': 'CC BY-SA 4.0',
                     'licenseUrl': 'https://creativecommons.org/licenses/by-sa/4.0/',
                     'authors': 'Boris New, Christophe Pallier et collaborateurs', **lexique_provenance}
                    if lexique else None),
        'scoring': '100 × cosinus ; dot Float64 sur vecteurs normalisés Float32 ; aucun arrondi avant classement',
        'ties': 'Mot mystère en premier, puis index du vocabulaire trié par points de code Unicode.',
        'assetLicenses': {'vectors': 'CC BY 3.0',
                          'vocabulary': 'CC BY-SA 4.0' if lexique else 'CC BY 3.0',
                          'targets': 'CC BY-SA 4.0' if lexique else 'Droits de la liste fournie à vérifier séparément.'},
        'cemantixEquivalence': 'Hypothèse non confirmée : aucune identité officielle ou expérimentale établie.',
    }
    if supplemental:
        manifest['orthographicDictionary'] = supplemental.metadata()
        manifest['compatibility'] = compatibility
        for name in ('orthographicAff', 'orthographicDic', 'orthographicNotice'):
            if name in files:
                manifest['assetLicenses'][name] = 'MPL-2.0'
        manifest['assetLicenses']['legacyVocabulary'] = 'CC BY-SA 4.0'
    temporary = output / 'manifest.json.tmp'
    temporary.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    temporary.replace(output / 'manifest.json')
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--model', type=Path, required=True)
    parser.add_argument('--output', type=Path, default=Path('public/data'))
    parser.add_argument('--lexique', type=Path)
    parser.add_argument('--targets', type=Path)
    parser.add_argument('--expected-sha256')
    parser.add_argument('--lexique-sha256')
    parser.add_argument('--source-url', default=MODEL_URL)
    parser.add_argument('--supplemental-dictionary', type=Path, help='Préfixe des fichiers français .aff/.dic vérifiés.')
    parser.add_argument('--lexical-overrides', type=Path, help='Ajouts et exclusions persistants du complément lexical.')
    parser.add_argument('--classic-vocabulary', action='store_true', help='Exporter uniquement le socle Lexique, sans complément.')
    parser.add_argument('--without-semantic', action='store_true', help='Préparer uniquement les données classiques, sans le mode Sens.')
    parser.add_argument('--dimensions', type=int, default=500)
    parser.add_argument('--min-frequency', type=float, default=5)
    parser.add_argument('--min-targets', type=int, default=2000)
    parser.add_argument('--min-words', type=int, default=1000)
    args = parser.parse_args()
    if args.classic_vocabulary and (args.supplemental_dictionary or args.lexical_overrides):
        parser.error('--classic-vocabulary est incompatible avec un complément lexical.')
    if not args.lexique and (args.supplemental_dictionary or args.lexical_overrides):
        parser.error('Le complément lexical nécessite --lexique.')
    supplemental = None
    if args.lexique and not args.classic_vocabulary:
        prefix = args.supplemental_dictionary or args.lexique.parent / SPELLING_DIRECTORY / 'fr'
        overrides = args.lexical_overrides or Path(__file__).resolve().parents[1] / 'config/vocabulary-overrides.json'
        supplemental = FrenchLexicon(prefix, overrides)
    manifest = export(args.model, args.output, lexique=args.lexique, targets_file=args.targets,
                      expected_sha256=args.expected_sha256, lexique_sha256=args.lexique_sha256,
                      dimensions=args.dimensions, min_frequency=args.min_frequency,
                      min_targets=args.min_targets, min_words=args.min_words, source_url=args.source_url,
                      supplemental=supplemental, progress=lambda message: print(message, flush=True))
    if args.lexique and not args.classic_vocabulary and not args.without_semantic:
        from prepare_semantic import prepare
        semantic = prepare(args.output, args.lexique.parent / 'wolf-1.0b4.xml', args.lexique,
                           args.lexique.parent / 'WOLF-LICENSE.txt')
        print(f"Mode Sens {semantic['id']} : {semantic['coverage']['linkedMysteries']} mystères reliés.", flush=True)
    print(f"Export {manifest['id']} : {manifest['count']} mots, {manifest['targetCount']} mystères, "
          f"{manifest['dimensions']} dimensions.")


if __name__ == '__main__':
    main()
