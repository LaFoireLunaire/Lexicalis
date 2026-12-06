import gzip
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from build_site import sha256_file
from ffxiv_relations import clean_legacy_graph, load_tables


class FfxivRelationsTests(unittest.TestCase):
    def test_reads_the_first_row_of_a_headerless_quest_table(self):
        key = 'fr-quest/001/Exemple_00101'
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / (key + '.csv')
            path.parent.mkdir(parents=True)
            path.write_text('0,TEXT_EXEMPLE_00,"Bonjour, aventurière."\n', encoding='utf-8')
            tables = load_tables(root, checksums={key: sha256_file(path)})
        self.assertEqual(tables[key]['0']['Text'], 'Bonjour, aventurière.')

    def test_map_only_edges_are_removed_and_independent_evidence_survives(self):
        location = {'type': 'pnj_localisation', 'signal': .66}
        paragraph = {'type': 'paragraphe', 'signal': .33}
        entries = [
            {'a': 0, 'b': 1, 'poids': .66, 'types': ['pnj_localisation'], 'preuves': [location]},
            {'a': 0, 'b': 2, 'poids': .66, 'types': ['pnj_localisation', 'paragraphe'],
             'preuves': [location, paragraph]},
            {'a': 1, 'b': 2, 'poids': .87, 'types': ['action_job'], 'preuves': []},
        ]
        with tempfile.TemporaryDirectory() as directory:
            origin = Path(directory) / 'before.gz'
            updated = Path(directory) / 'after.gz'
            with gzip.open(origin, 'wt', encoding='utf-8') as stream:
                for entry in entries:
                    stream.write(json.dumps(entry) + '\n')
            counts = clean_legacy_graph(origin, updated)
            with gzip.open(updated, 'rt', encoding='utf-8') as stream:
                result = [json.loads(line) for line in stream]
        self.assertEqual(counts, {'legacyPlacementsReviewed': 2, 'legacyPlacementsWithoutOtherEvidence': 1})
        self.assertEqual(result, [
            {'a': 0, 'b': 2, 'poids': .33, 'types': ['paragraphe'], 'preuves': [paragraph]},
            entries[2],
        ])
