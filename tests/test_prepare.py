"""Synthetic vectors are test fixtures only; never shipped as game data."""
import gzip
import csv
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from prepare_data import export, word2vec_rows, read_lexique, read_canonical_lexique
from download_data import download, digest
from lexical_filter import FrenchLexicon
from compare_temperatures import compare
from compare_source_model import compare_source
from morphology import Morphology
from frequency_filter import FrenchFrequencies


class PreparationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.model = self.root / 'test-only.bin'
        rows = [('étoile', [3, 4, 0]), ('lune', [1, 0, 0]), ('Étoile', [0, 1, 0]),
                ('artefact_123', [0, 1, 0]), ('zéro', [0, 0, 0]), ('nan', [float('nan'), 0, 1]),
                ('e\u0301toile', [0, 0, 1]), ('école', [0, 1, 0])]
        self.model.write_bytes(f'{len(rows)} 3\n'.encode() + b'\n'.join(
            word.encode() + b' ' + np.array(vector, dtype='<f4').tobytes() for word, vector in rows))
        self.targets = self.root / 'targets.txt'
        self.targets.write_text('étoile\nlune\nécole\n', encoding='utf-8')

    def prepare(self, **kwargs):
        return export(self.model, self.root / 'output', targets_file=self.targets,
                      expected_sha256=digest(self.model), dimensions=3, min_targets=1, min_words=1, **kwargs)

    def test_export_integrity_normalization_order_and_reproducibility(self):
        manifest = self.prepare()
        output = self.root / 'output'
        words = json.loads((output / manifest['files']['vocabulary']['url']).read_text('utf-8'))
        self.assertEqual(words, ['lune', 'école', 'étoile'])
        self.assertEqual(manifest['targetCount'], 3)
        matrix = np.fromfile(output / manifest['files']['vectors']['url'], dtype='<f4').reshape(-1, 3)
        np.testing.assert_allclose(np.linalg.norm(matrix, axis=1), 1, atol=1e-7)
        np.testing.assert_allclose(matrix[2], [.6, .8, 0], atol=1e-7)
        for record in manifest['files'].values():
            data = (output / record['url']).read_bytes()
            self.assertEqual(record['bytes'], len(data))
            self.assertEqual(record['sha256'], hashlib.sha256(data).hexdigest())
        self.assertEqual(self.prepare(), manifest)
        asset = output / manifest['files']['vectors']['url']
        asset.write_bytes(b'corrupted-cached-output')
        self.assertEqual(self.prepare(), manifest)
        self.assertEqual(digest(asset), manifest['files']['vectors']['sha256'])
        self.assertEqual(manifest['source']['verification'], 'supplied-sha256')

    def test_model_must_have_valid_checksum(self):
        with self.assertRaisesRegex(ValueError, 'SHA-256 incorrect'):
            export(self.model, self.root / 'output', targets_file=self.targets, expected_sha256='0' * 64)
        with self.assertRaisesRegex(ValueError, 'source fiable'):
            export(self.model, self.root / 'output', targets_file=self.targets)

    def test_truncated_and_incompatible_model_rejected(self):
        with self.assertRaisesRegex(ValueError, 'incompatible'):
            list(word2vec_rows(self.model, 500))
        self.model.write_bytes(self.model.read_bytes()[:-2])
        with self.assertRaisesRegex(ValueError, 'tronqué'):
            list(word2vec_rows(self.model, 3))

    def test_gzip_is_equivalent(self):
        zipped = self.root / 'model.bin.gz'
        zipped.write_bytes(gzip.compress(self.model.read_bytes()))
        plain, compressed = list(word2vec_rows(self.model, 3)), list(word2vec_rows(zipped, 3))
        self.assertEqual([x[0] for x in plain], [x[0] for x in compressed])
        for a, b in zip(plain, compressed):
            np.testing.assert_equal(a[1], b[1])

    def test_minimum_counts_fail_instead_of_silently_shrinking_game(self):
        with self.assertRaisesRegex(ValueError, 'Vocabulaire insuffisant'):
            export(self.model, self.root / 'output', targets_file=self.targets,
                   expected_sha256=digest(self.model), dimensions=3)

    def test_playable_forms_are_broader_than_common_mystery_lemmas(self):
        lexique = self.root / 'Lexique383.tsv'
        lexique.write_text('ortho\tlemme\tcgram\tfreqlemfilms2\n'
                           'étoile\tétoile\tNOM\t15\n'
                           'étoiles\tétoile\tNOM\t15\n'
                           'rare\trare\tADJ\t0.1\n'
                           'Paris\tParis\tNPR\t100\n', encoding='utf-8')
        playable, targets = read_lexique(lexique, 5)
        self.assertEqual(playable, {'étoile', 'étoiles', 'rare'})
        self.assertEqual(targets, {'étoile'})

    def test_supplement_expands_guesses_preserves_vectors_and_keeps_the_same_mysteries(self):
        rows = [('étoile', [3, 4, 0]), ('lune', [1, 0, 0]), ('blog', [0, 1, 0]),
                ('blogs', [0, 0, 1]), ('monojoueur', [1, 1, 1]), ('France', [1, 0, 0]),
                ('france', [1, 0, 0]), ('the', [1, 0, 0]), ('etre', [1, 0, 0])]
        self.model.write_bytes(f'{len(rows)} 3\n'.encode() + b'\n'.join(
            word.encode() + b' ' + np.array(vector, dtype='<f4').tobytes() for word, vector in rows))
        lexique = self.root / 'lexique.tsv'
        lexique.write_text('ortho\tlemme\tcgram\tfreqlemfilms2\nétoile\tétoile\tNOM\t15\nlune\tlune\tNOM\t15\n')
        prefix = self.root / 'fr'
        prefix.with_suffix('.aff').write_text('SET UTF-8\nSFX S Y 1\nSFX S 0 s [^s]\n')
        prefix.with_suffix('.dic').write_text('2\nblog/S\nFrance\n')
        source = {'name': 'TEST-ONLY', 'files': {kind: {'sha256': digest(prefix.with_suffix('.' + kind))}
                                               for kind in ('aff', 'dic')}}
        overrides = self.root / 'overrides.json'
        overrides.write_text(json.dumps({'schemaVersion': 1, 'additions': {'monojoueur': 'Reviewed test word.'}, 'exclusions': {}}))
        supplement = FrenchLexicon(prefix, overrides, source=source)
        options = dict(lexique=lexique, lexique_sha256=digest(lexique), expected_sha256=digest(self.model),
                       dimensions=3, min_targets=1, min_words=1)
        old_root, new_root = self.root / 'classic', self.root / 'expanded'
        old = export(self.model, old_root, **options)
        new = export(self.model, new_root, supplemental=supplement, **options)
        old_words = json.loads((old_root / old['files']['vocabulary']['url']).read_text())
        new_words = json.loads((new_root / new['files']['vocabulary']['url']).read_text())
        self.assertEqual(new_words, ['blog', 'blogs', 'lune', 'monojoueur', 'étoile'])
        old_targets = json.loads((old_root / old['files']['targets']['url']).read_text())
        new_targets = json.loads((new_root / new['files']['targets']['url']).read_text())
        self.assertEqual([old_words[i] for i in old_targets], [new_words[i] for i in new_targets])
        old_vectors = np.fromfile(old_root / old['files']['vectors']['url'], dtype='<f4').reshape(-1, 3)
        new_vectors = np.fromfile(new_root / new['files']['vectors']['url'], dtype='<f4').reshape(-1, 3)
        for index, word in enumerate(old_words):
            np.testing.assert_array_equal(old_vectors[index], new_vectors[new_words.index(word)])
        self.assertEqual(old['spaceId'], new['spaceId'])
        self.assertEqual(new['compatibility']['fromDataId'], old['id'])
        self.assertEqual(json.loads((new_root / new['files']['legacyVocabulary']['url']).read_text()), old_words)
        self.assertEqual(new['filtering']['additionalPlayableWords'], 3)
        self.assertNotIn(new_words.index('monojoueur'), new_targets)
        self.assertEqual(new, export(self.model, new_root, supplemental=supplement, **options))
        overrides.write_text(json.dumps({'schemaVersion': 1, 'additions': {'absent': 'Missing model vector.'}, 'exclusions': {}}))
        with self.assertRaisesRegex(ValueError, 'absents du modèle'):
            export(self.model, new_root, supplemental=FrenchLexicon(prefix, overrides, source=source), **options)

    def test_sha256_source_downloads_reject_corruption_and_record_the_revision(self):
        import io
        content = b'pinned-dictionary-source'
        path = self.root / 'dictionary.dic'
        with patch('download_data.urllib.request.urlopen', return_value=io.BytesIO(content)):
            download('https://example.test/dictionary', path, hashlib.sha256(content).hexdigest(),
                     'https://example.test/pinned-revision', algorithm='sha256', revision='test-revision')
        record = json.loads(path.with_name(path.name + '.provenance.json').read_text())
        self.assertEqual(record['revision'], 'test-revision')
        self.assertEqual(record['verification'], 'pinned-revision-sha256-over-https')
        path.unlink()
        with patch('download_data.urllib.request.urlopen', return_value=io.BytesIO(b'corrupted')):
            with self.assertRaisesRegex(ValueError, 'SHA256'):
                download('https://example.test/dictionary', path, hashlib.sha256(content).hexdigest(),
                         'https://example.test/pinned-revision', algorithm='sha256')
        self.assertFalse(path.exists())
        self.assertFalse(path.with_name(path.name + '.part').exists())

    def test_reference_comparison_uses_known_cosines_and_ranks(self):
        self.prepare()
        references = self.root / 'references.csv'
        references.write_text('target,guess,temperature,progression\n'
                              'étoile,étoile,100,1000\n'
                              'étoile,lune,60,998\n'
                              'lune,étoile,60,999\n', encoding='utf-8')
        report = compare(self.root / 'output' / 'manifest.json', references)
        self.assertEqual(report['pairs'], 3)
        self.assertEqual(report['mismatches'], [])
        references.write_text('target,guess,temperature,progression\n'
                              'étoile,lune,70,999\n'
                              'étoile,absent,40,10\n', encoding='utf-8')
        report = compare(self.root / 'output' / 'manifest.json', references)
        self.assertEqual(len(report['mismatches']), 2)
        self.assertEqual(report['comparedPairs'], 1)
        self.assertEqual(report['missingPairs'], 1)
        self.assertEqual(report['temperatureMismatches'], 1)
        self.assertEqual(report['progressionMismatches'], 1)
        self.assertEqual(report['missingWords'], ['absent'])

    def test_original_model_comparison_does_not_depend_on_export_filter(self):
        references = self.root / 'source-references.csv'
        references.write_text('target,guess,temperature\n'
                              'étoile,lune,60\n'
                              'lune,étoile,60\n'
                              'étoile,étoile,100\n', encoding='utf-8')
        report = compare_source(self.model, references, digest(self.model), dimensions=3)
        self.assertEqual(report['comparedPairs'], 3)
        self.assertEqual(report['temperatureMismatches'], [])
        self.assertEqual(report['sameTwoDecimals'], 3)
        references.write_text('target,guess,temperature\n'
                              'étoile,lune,80\n'
                              'étoile,absent,40\n', encoding='utf-8')
        report = compare_source(self.model, references, digest(self.model), dimensions=3)
        self.assertEqual(len(report['temperatureMismatches']), 1)
        self.assertEqual(report['missing'], [{'target': 'étoile', 'guess': 'absent'}])

    def test_empty_reference_file_is_not_a_validation(self):
        self.prepare()
        references = self.root / 'references.csv'
        references.write_text('target,guess,temperature\n')
        with self.assertRaisesRegex(ValueError, 'Aucune paire'):
            compare(self.root / 'output' / 'manifest.json', references)

    def test_downloader_reuses_verified_files_and_rejects_corruption(self):
        path = self.root / 'download.bin'
        path.write_bytes(b'trusted-source')
        with patch('download_data.urllib.request.urlopen') as network:
            download('https://example.test/model', path, digest(path, 'md5'), 'https://example.test/sums')
            network.assert_not_called()
        self.assertEqual(json.loads(path.with_name(path.name + '.provenance.json').read_text())['sha256'], digest(path))
        import io
        with patch('download_data.urllib.request.urlopen', return_value=io.BytesIO(b'corrupt')):
            with self.assertRaisesRegex(ValueError, 'MD5'):
                download('https://example.test/model', self.root / 'bad.bin', '0' * 32, 'https://example.test/sums')
        self.assertFalse((self.root / 'bad.bin').exists())
        self.assertFalse((self.root / 'bad.bin.part').exists())

    def test_mysteries_include_invariant_spellings_infinitives_and_complementary_frequency(self):
        path = self.root / 'canonical.tsv'
        path.write_text('ortho\tlemme\tcgram\tgenre\tnombre\tfreqlemfilms2\tfreqlemlivres\tinfover\n'
                        'frappe\tfrappe\tNOM\tf\ts\t10\t10\n'
                        'virtuel\tvirtuel\tADJ\tm\ts\t2.78\t2.16\n'
                        'livre\tlivre\tNOM\tm\ts\t0.1\t3\n'
                        'gens\tgens\tNOM\tm\tp\t100\t100\n'
                        'femme\tfemme\tNOM\tf\ts\t100\t100\n'
                        'féminine\tféminine\tADJ\tf\ts\t100\t100\n'
                        'courir\tcourir\tVER\t\t\t100\t100\tinf;\n'
                        'couraient\tcourir\tVER\t\t\t100\t100\tind:imp:3p;\n'
                        'palais\tpalais\tNOM\tm\t\t10\t10\n'
                        'confus\tconfus\tADJ\tm\t\t10\t10\n'
                        'acquis\tacquis\tADJ\tm\t\t10\t10\n'
                        'technique\ttechnique\tNOM\tf\ts\t0.1\t0.1\n'
                        'jamais\tjamais\tADV\t\t\t100\t100\n'
                        'rares\trare\tADJ\t\tp\t0.1\t0.1\n')
        lemmas, targets = read_canonical_lexique(path, 2)
        self.assertEqual(targets, {'frappe', 'virtuel', 'livre', 'femme', 'courir', 'palais', 'confus', 'acquis'})
        self.assertTrue({'courir', 'jamais', 'rare'}.issubset(lemmas))
        class Frequencies:
            def common(self, word):
                return word == 'technique'
        _, supplemented = read_canonical_lexique(path, 2, frequencies=Frequencies())
        self.assertEqual(supplemented, targets | {'technique'})

    def test_ranking_excludes_pure_function_lemmas_but_keeps_lexical_homographs(self):
        path = self.root / 'homographs.tsv'
        rows = [('les', 'ART:def'), ('les', 'PRO:per'), ('sans', 'PRE'),
                ('celui-là', 'PRO:dem'), ('lui-même', 'PRO:per'),
                ('on', 'PRO:per'), ('on', 'NOM'), ('car', 'CON'), ('car', 'NOM'),
                ('mais', 'CON'), ('mais', 'ADV'), ('quoi', 'PRO:int'), ('quoi', 'ONO'),
                ('étoile', 'NOM')]
        with path.open('w', encoding='utf-8', newline='') as stream:
            writer = csv.writer(stream, delimiter='\t')
            writer.writerow(['ortho', 'lemme', 'cgram', 'genre', 'nombre',
                             'freqlemfilms2', 'freqlemlivres', 'infover'])
            for word, pos in rows:
                writer.writerow([word, word, pos, '', '', '10', '10', ''])
        lemmas, targets = read_canonical_lexique(path, 2)
        self.assertEqual(lemmas, {'on', 'car', 'mais', 'quoi', 'étoile'})
        self.assertEqual(targets, {'étoile'})
        # Index-only saves still use the original, broader Lexique vocabulary.
        historical, _ = read_lexique(path, 5)
        self.assertEqual(historical, {word for word, _ in rows})

    def test_pinned_multicorpus_frequencies_handle_technical_words_without_changing_the_vectors(self):
        frequencies = FrenchFrequencies()
        self.assertTrue(frequencies.common('sémantique'))
        self.assertTrue(frequencies.common('stabilisation'))
        self.assertFalse(frequencies.common('zzlexicalisfictionzz'))
        self.assertEqual(frequencies.metadata()['version'], '3.1.1')
        self.assertEqual(frequencies.metadata()['dataLicense'], 'CC BY-SA 4.0')
        with patch('frequency_filter.version', return_value='unverified'):
            with self.assertRaisesRegex(ValueError, 'reproductible'):
                FrenchFrequencies()

    def test_morphology_preserves_guesses_but_separates_lemmas_ranking_and_new_mysteries(self):
        source_rows = [('étoile', [3, 4, 0]), ('étoiles', [3, 4, 0]), ('courir', [1, 0, 0]),
                       ('virtuel', [0, 1, 0]), ('virtuelle', [0, 1, 0]), ('blog', [0, 0, 1]),
                       ('blogs', [0, 0, 1]), ('nouveau', [1, 1, 0]), ('http', [1, 0, 1]),
                       ('sitographie', [1, 0, 1]), ('sitographies', [1, 0, 1]), ('sticker', [0, 1, 0]),
                       ('stickers', [0, 1, 0]), ('podcaster', [0, 1, 1]), ('podcastez', [0, 1, 1]),
                       ('référent', [1, 0, 1]), ('référente', [1, 0, 1]), ('vlogs', [1, 1, 0]),
                       ('label', [1, 0, 0]), ('labels', [1, 0, 0]), ('sédaté', [0, 0, 1]),
                       ('orange', [1, 1, 0]), ('podcasté', [0, 1, 1]), ('préremplir', [1, 0, 1]),
                       ('prérempli', [1, 0, 1]), ('préremplie', [1, 0, 1])]
        self.model.write_bytes(f'{len(source_rows)} 3\n'.encode() + b'\n'.join(
            w.encode() + b' ' + np.array(v, dtype='<f4').tobytes() for w, v in source_rows))
        lexique = self.root / 'canonical.tsv'
        lexique.write_text('ortho\tlemme\tcgram\tgenre\tnombre\tfreqlemfilms2\tfreqlemlivres\tinfover\n'
                           'étoile\tétoile\tNOM\tf\ts\t15\t15\n'
                           'étoiles\tétoile\tNOM\tf\tp\t15\t15\n'
                           'courir\tcourir\tVER\t\t\t15\t15\tinf;\n'
                           'virtuel\tvirtuel\tADJ\tm\ts\t2.78\t2.16\n'
                           'virtuelle\tvirtuel\tADJ\tf\ts\t2.78\t2.16\n'
                           'orange\torange\tNOM\tf\ts\t15\t15\n')
        prefix = self.root / 'fr'
        prefix.with_suffix('.aff').write_text('SET UTF-8\nFLAG long\n'
            'SFX S. Y 1\nSFX S. 0 s [^s]\nSFX F. Y 1\nSFX F. 0 e [^e]t\nSFX a0 Y 1\nSFX a0 er ez er\n'
            'SFX p+ Y 3\nSFX p+ er é er\nSFX p+ ir i ir\nSFX p+ ir ie ir\n')
        prefix.with_suffix('.dic').write_text(
            '11\nblog/S.\nsitographie/S.\nsticker/S.\npodcaster/a0p+\nréférent/F.\nvlog/S.\n'
            'label/S.\nlabels\nvirtuel\nsédater/p+\npréremplir/p+\n')
        spelling_source = {'name': 'TEST-ONLY', 'files': {kind: {'sha256': digest(prefix.with_suffix('.' + kind))}
                                                       for kind in ('aff', 'dic')}}
        morphology_path = self.root / 'morphology'
        morphology_path.mkdir()
        source = morphology_path / 'test.csv.gz'
        with gzip.open(source, 'wt') as stream:
            writer = csv.writer(stream)
            writer.writerow(['forme_lemmatise', 'forme_flechie', 'CATÉGORIE'])
            writer.writerows([['blog', 'blogs', 'Nom commun'], ['nouveau', 'nouveaux', 'Adjectif qualificatif'],
                              ['stickers', 'stickers', 'Nom commun'],
                              ['Paris', 'Paris', 'Nom propre'], ['http', 'http', 'Nom commun']])
        for name in ['license.txt', 'notice.html']:
            (morphology_path / name).write_text('TEST FIXTURE ONLY')
        morphology_source = {'name': 'TEST-ONLY', 'files': {kind: {'remote': name, 'sha256': digest(morphology_path / name)}
                            for kind, name in [('source', 'test.csv.gz'), ('license', 'license.txt'), ('notice', 'notice.html')]}}
        morphology = Morphology(morphology_path, source=morphology_source)
        self.assertNotIn('Paris', morphology.lemmas)
        self.assertIn('blogs', morphology.forms)
        overrides = self.root / 'overrides.json'
        corrections = {'schemaVersion': 1, 'additions': {'référente': 'Lecture nominale.',
                                                       'prérempli': 'Lecture adjectivale.'},
                       'exclusions': {'http': 'Fragment Web.'}}
        options = dict(lexique=lexique, lexique_sha256=digest(lexique), expected_sha256=digest(self.model),
                       dimensions=3, min_frequency=2, min_words=1, min_targets=1, morphology=morphology)
        overrides.write_text(json.dumps(corrections))
        before = export(self.model, self.root / 'before', **options,
                        supplemental=FrenchLexicon(prefix, overrides, source=spelling_source))
        corrections['rankingExclusions'] = {'sédaté': 'Participe passé.', 'orange': 'Exclusion de test du tirage.'}
        overrides.write_text(json.dumps(corrections))
        manifest = export(self.model, self.root / 'canonical-output', **options,
                          supplemental=FrenchLexicon(prefix, overrides, source=spelling_source))
        output = self.root / 'canonical-output'
        def read(name):
            return json.loads((output / manifest['files'][name]['url']).read_text())
        words = read('vocabulary')
        self.assertEqual(set(words), {w for w, v in source_rows} - {'http'})
        self.assertEqual({words[i] for i in read('ranking')}, {'blog', 'courir', 'virtuel', 'étoile',
                         'sitographie', 'sticker', 'stickers', 'podcaster', 'référent', 'référente',
                         'vlogs', 'label', 'labels', 'préremplir', 'prérempli'})
        self.assertEqual({words[i] for i in read('targets')}, {'virtuel', 'étoile', 'courir'})
        self.assertEqual(manifest['rankedCount'], 15)
        self.assertEqual(manifest['acceptedCount'], 15)
        self.assertEqual(before['acceptedCount'], manifest['acceptedCount'] + 2)
        self.assertEqual(before['targetCount'], manifest['targetCount'] + 1)
        for name in ('vocabulary', 'vectors', 'legacyVocabulary'):
            self.assertEqual(manifest['files'][name], before['files'][name])
        self.assertEqual(manifest['inputPolicy'], 'ranking-v1')
        self.assertEqual(manifest['filtering']['playableWords'], 15)
        self.assertEqual(manifest['filtering']['supplementalInflectionsExcluded'], 4)
        # Original vectors remain for historical rows, including refused forms.
        vectors = np.fromfile(output / manifest['files']['vectors']['url'], dtype='<f4').reshape(-1, 3)
        np.testing.assert_array_equal(vectors[words.index('étoile')], vectors[words.index('étoiles')])
        np.testing.assert_array_equal(vectors[words.index('sitographie')], vectors[words.index('sitographies')])


if __name__ == '__main__':
    unittest.main()
