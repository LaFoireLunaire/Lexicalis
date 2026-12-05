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

from download_data import MODEL_NAME, MODEL_URL, LEXIQUE_URL, SPELLING_DIRECTORY, MORPHOLOGY_DIRECTORY, digest
from lexical_filter import FrenchLexicon, WORD
from morphology import Morphology
from frequency_filter import FrenchFrequencies

LEGACY_TARGET_POS = {'NOM', 'VER', 'ADJ', 'ADV'}
RANK_LEXIQUE_POS = {'NOM', 'ADJ', 'VER', 'ADV', 'ONO'}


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
    """Historical selection, retained for audits and index-only save migration."""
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
            if (word == lemma and pos in LEGACY_TARGET_POS and 4 <= len(word) <= 16
                    and frequency >= min_frequency and '-' not in word and "'" not in word and '’' not in word):
                targets.add(word)
    return playable, targets


def read_canonical_lexique(path, min_frequency, *, frequencies=None):
    """Draw common reference nouns, adjectives and infinitive verbs.

    A feminine noun is a valid answer. An adjective must have a masculine or
    invariant reading. Empty number fields can represent invariant spelling
    (palais, confus); explicitly plural entries remain excluded. Multi-corpus
    frequencies supplement films/books without any historical-answer whitelist.
    """
    lemmas, targets = set(), set()
    with path.open(encoding='utf-8-sig', newline='') as stream:
        reader = csv.DictReader(stream, delimiter='\t')
        required = {'ortho', 'lemme', 'cgram', 'genre', 'nombre', 'infover', 'freqlemfilms2', 'freqlemlivres'}
        if not required.issubset(reader.fieldnames or []):
            raise ValueError('Colonnes Lexique manquantes pour la sélection des formes de référence.')
        for row in reader:
            word, lemma, pos = normalize(row['ortho']), normalize(row['lemme']), row['cgram'].upper()
            if pos in {'NPR', 'NAM'}:
                continue
            # Keep a word whenever it has an autonomous lexical reading. Pure
            # articles/pronouns/prepositions and grammatical variants are not
            # ranking candidates merely because Lexique repeats their form in
            # its lemma column (e.g. "les"). Homographs with a noun/adjective/
            # verb/adverb/interjection reading remain eligible.
            if pos in RANK_LEXIQUE_POS and WORD.fullmatch(lemma):
                lemmas.add(lemma)
            frequency = max(float((row[key] or '0').replace(',', '.'))
                            for key in ('freqlemfilms2', 'freqlemlivres'))
            nominal = row['nombre'] in {'s', ''} and (pos == 'NOM' or pos == 'ADJ' and row['genre'] in {'m', ''})
            infinitive = pos == 'VER' and 'inf' in (row['infover'] or '').split(';')
            common = frequency >= min_frequency or bool(frequencies and frequencies.common(word))
            if (word == lemma and WORD.fullmatch(word) and (nominal or infinitive)
                    and 4 <= len(word) <= 16 and common
                    and not any(mark in word for mark in ("'", '’', '-'))):
                targets.add(word)
    return lemmas, targets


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
           min_words=1000, source_url=MODEL_URL, supplemental=None, morphology=None, frequencies=None, progress=None):
    provenance = verify_input(model, expected_sha256)
    if lexique:
        lexique_provenance = verify_input(lexique, lexique_sha256)
        allowed, candidates = read_lexique(lexique, 5 if morphology else min_frequency)
        legacy_candidates = candidates
        if morphology:
            if not supplemental:
                raise ValueError('Le classement lexical nécessite le complément orthographique.')
            canonical, candidates = read_canonical_lexique(lexique, min_frequency, frequencies=frequencies)
    elif targets_file:
        allowed = None
        candidates = {normalize(word) for word in targets_file.read_text('utf-8').splitlines() if word.strip()}
        lexique_provenance = None
    else:
        raise ValueError('Fournir --lexique ou une liste --targets révisée manuellement.')
    if morphology and not lexique:
        raise ValueError('Morphalou nécessite --lexique.')
    if frequencies and not morphology:
        raise ValueError('Les fréquences complémentaires nécessitent le classement des formes de référence.')
    if supplemental and not lexique:
        raise ValueError('Le complément lexical nécessite le socle Lexique pour conserver les mots mystères.')
    if supplemental and supplemental.exclusions.keys() & allowed:
        raise ValueError('Les exclusions du complément ne peuvent pas retirer un mot du socle Lexique.')
    rows, rankable = {}, set()
    seen = 0
    for original, vector in word2vec_rows(model, dimensions):
        seen += 1
        if progress and seen % 200000 == 0:
            progress(f'{seen} entrées lues ; {len(rows)} mots retenus.')
        word = unicodedata.normalize('NFC', original)
        # No automatic case folding of model vocabulary: avoids proper-name collisions.
        if word != word.lower() or not WORD.fullmatch(word) or word in rows:
            continue
        if supplemental and word in supplemental.exclusions:
            continue
        original_accepted = allowed is None or word in allowed or bool(supplemental and supplemental.accepts(word))
        if not original_accepted and not (morphology and len(word) >= 3 and word in morphology.lemmas):
            continue
        norm = float(np.linalg.norm(vector.astype(np.float64)))
        if not np.isfinite(norm) or norm == 0:
            continue
        rows[word] = (vector.astype(np.float64) / norm).astype('<f4')
        if morphology and (word in canonical or word in supplemental.additions or
                           original_accepted and word not in allowed and
                           (word in morphology.lemmas or word not in morphology.forms)):
            rankable.add(word)
    if supplemental and supplemental.additions.keys() - rows.keys():
        missing = ', '.join(sorted(supplemental.additions.keys() - rows.keys()))
        raise ValueError(f'Ajouts manuels absents du modèle ou sans vecteur valide : {missing}.')
    if morphology:
        inflections = {}
        for word in rankable - allowed - morphology.lemmas - supplemental.additions.keys():
            bases = supplemental.inflection_bases(word)
            if bases and bases <= rankable:
                inflections[word] = bases
        # A player must still be able to propose the reference forms. Keep all
        # bases even if a spelling analysis would otherwise remove one of them.
        reference_forms = {base for bases in inflections.values() for base in bases}
        excluded_inflections = inflections.keys() - reference_forms
        rankable.difference_update(excluded_inflections)
        rankable.difference_update(supplemental.ranking_exclusions)
        candidates.difference_update(supplemental.ranking_exclusions)
    words = sorted(rows)
    target_words = sorted(candidates.intersection(rows))
    if morphology and not set(target_words).issubset(rankable):
        raise ValueError('Un mot mystère est absent du classement lexical.')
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
    if morphology:
        write_asset('ranking', encoded([indices[word] for word in sorted(rankable)]), 'json')
    compatibility = None
    baseline_words = words
    if supplemental:
        baseline_words = [word for word in words if word in allowed]
        baseline_indices = {word: index for index, word in enumerate(baseline_words)}
        baseline_vocabulary = encoded(baseline_words)
        baseline_targets = encoded([baseline_indices[word] for word in sorted(legacy_candidates.intersection(baseline_indices))])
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
    if morphology:
        for kind, path in morphology.inputs.items():
            name = {'source': 'morphologySource', 'license': 'morphologyLicense', 'notice': 'morphologyNotice'}[kind]
            write_asset(name, path.read_bytes(), 'csv.gz' if kind == 'source' else 'html' if kind == 'notice' else 'txt')
        write_asset('morphologyModifications', ('Lexicalis, 30 novembre 2026.\n'
            'Source : Morphalou 3.1, ATILF/CNRS et Université de Lorraine, LGPL-LR.\n'
            'CSV remis en forme par Guillaume Pressiat (révision épinglée dans le manifeste).\n'
            'Modifications : sélection de lemmes minuscules NFC possédant un vecteur original ; '
            'classement distinct des propositions, exclusion des flexions connues sans lecture canonique retenue.\n'
            'Les sources, la documentation et la licence sont redistribuées sans modification.\n').encode(), 'txt')
    if frequencies:
        for kind, path in frequencies.inputs.items():
            name = {'source': 'frequencySource', 'license': 'frequencyCodeLicense', 'notice': 'frequencyNotice'}[kind]
            write_asset(name, path.read_bytes(), 'msgpack.gz' if kind == 'source' else 'txt')
    profile = ('canonical-ranking-v2' if morphology else 'lexique383+grammalecte-classique-v1' if supplemental
               else 'lexique383' if lexique else 'orthographic')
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
                      'minimumLemmaFilmFrequency': min_frequency if lexique and not morphology else None,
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
    if morphology:
        manifest['rankedCount'] = len(rankable)
        manifest['acceptedCount'] = len(rankable)
        manifest['inputPolicy'] = 'ranking-v1'
        manifest['morphology'] = morphology.metadata()
        manifest['filtering'].update(
            rankedWords=len(rankable),
            supplementalInflectionsExcluded=len(excluded_inflections),
            rankingLexiqueCategories=sorted(RANK_LEXIQUE_POS),
            playableWords=len(rankable), storedWords=len(words),
            minimumLemmaFrequency=min_frequency, mysteryFrequency='max(freqlemfilms2, freqlemlivres)',
            mysteryCategories=['NOM singulier ou graphie invariable', 'ADJ masculin singulier ou invariant', 'VER infinitif'],
            description='Vecteurs historiques conservés pour la reprise des parties ; '
                        'propositions et classement limités aux lemmes Lexique, ajouts révisés '
                        'et complément hors flexions connues ; '
                        'mystères : noms et adjectifs de référence au singulier ou de graphie invariable, verbes à l’infinitif.',
            rankingPolicy='Lemmes Lexique NOM, ADJ, VER, ADV et ONO, avec conservation des homographes lexicaux, '
                          'et ajouts révisés ; complément orthographique absent des formes Lexique, '
                          'hors flexions Morphalou sans lemme de même graphie et flexions simples uniquement '
                          'générées par Grammalecte à partir de formes admises. Les lemmes Morphalou seuls '
                          'restent stockés sans être automatiquement admis à la saisie ni au classement.')
        for name in ('morphologySource', 'morphologyLicense', 'morphologyNotice', 'morphologyModifications'):
            manifest['assetLicenses'][name] = 'LGPL-LR'
        manifest['assetLicenses']['vocabulary'] = 'CC BY-SA 4.0 ; contributions Morphalou sous LGPL-LR'
        manifest['assetLicenses']['ranking'] = 'CC BY-SA 4.0 ; contributions Morphalou sous LGPL-LR'
    if frequencies:
        manifest['frequencyLexicon'] = frequencies.metadata()
        manifest['filtering'].update(
            mysteryFrequency='max(freqlemfilms2, freqlemlivres) >= minimumLemmaFrequency '
                             'OU zipf_frequency(mot, fr, large) >= minimumZipf',
            minimumZipf=frequencies.minimum_zipf)
        manifest['assetLicenses'].update(frequencySource='CC BY-SA 4.0', frequencyNotice='CC BY-SA 4.0',
                                         frequencyCodeLicense='Apache-2.0')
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
    parser.add_argument('--morphology-directory', type=Path, help='Sources Morphalou 3.1 vérifiées.')
    parser.add_argument('--classic-vocabulary', action='store_true', help='Exporter uniquement le socle Lexique, sans complément.')
    parser.add_argument('--dimensions', type=int, default=500)
    parser.add_argument('--min-frequency', type=float, default=None)
    parser.add_argument('--min-zipf', type=float, default=3.0)
    parser.add_argument('--min-targets', type=int, default=2000)
    parser.add_argument('--min-words', type=int, default=1000)
    args = parser.parse_args()
    if args.classic_vocabulary and (args.supplemental_dictionary or args.lexical_overrides or args.morphology_directory):
        parser.error('--classic-vocabulary est incompatible avec un complément lexical.')
    if not args.lexique and (args.supplemental_dictionary or args.lexical_overrides or args.morphology_directory):
        parser.error('Le complément lexical nécessite --lexique.')
    supplemental = None
    morphology = None
    frequencies = None
    if args.lexique and not args.classic_vocabulary:
        prefix = args.supplemental_dictionary or args.lexique.parent / SPELLING_DIRECTORY / 'fr'
        overrides = args.lexical_overrides or Path(__file__).resolve().parents[1] / 'config/vocabulary-overrides.json'
        supplemental = FrenchLexicon(prefix, overrides)
        morphology = Morphology(args.morphology_directory or args.lexique.parent / MORPHOLOGY_DIRECTORY)
        frequencies = FrenchFrequencies(args.min_zipf)
    manifest = export(args.model, args.output, lexique=args.lexique, targets_file=args.targets,
                      expected_sha256=args.expected_sha256, lexique_sha256=args.lexique_sha256,
                      dimensions=args.dimensions, min_frequency=args.min_frequency if args.min_frequency is not None else 2 if morphology else 5,
                      min_targets=args.min_targets, min_words=args.min_words, source_url=args.source_url,
                      supplemental=supplemental, morphology=morphology, frequencies=frequencies,
                      progress=lambda message: print(message, flush=True))
    print(f"Export {manifest['id']} : {manifest['count']} mots, {manifest['targetCount']} mystères, "
          f"{manifest['dimensions']} dimensions.")


if __name__ == '__main__':
    main()
