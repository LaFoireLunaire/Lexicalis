import gzip
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from build_site import sha256_file
from compare_ffxiv import normalize
from ffxiv_expansions import audit_expansions
from ffxiv_filters import EXPANSIONS
from ffxiv_relations import clean_legacy_graph, load_tables


class FfxivRelationsTests(unittest.TestCase):
    def test_expansion_audit_uses_the_debut_and_leaves_unsupported_tags_unclassified(self):
        names = {
            'eureka': ('Eurêka', 'lieu'), 'pilier': ('Pilier des Cieux', 'instance'),
            'palais': ('Palais des morts', 'instance'), 'totorak': ('Mille Gueules de Toto-Rak', 'instance'),
            'port': ('Port fictif', 'lieu'), 'quay': ('Quai fictif', 'instance'),
            'unverified': ('Entrée incertaine', 'lore'),
        }
        entities = [{'id': identifier, 'libelle_fr': name, 'type': kind} for identifier, (name, kind) in names.items()]
        entities[-1]['indice_reference_v05'] = 0
        aliases = [{'normalise': normalize(name), 'entites': [identifier]} for identifier, (name, _) in names.items()]
        tables = {name: {} for name in (
            'fr-Action', 'fr-BeastTribe', 'en-BeastTribe', 'fr-Emote', 'fr-GeneralAction', 'fr-Map',
            'fr-PlaceName', 'en-PlaceName', 'fr-PublicContent', 'fr-Quest', 'fr-Race', 'fr-TerritoryType', 'fr-Level',
        )}
        tables['fr-ContentFinderCondition'] = {
            '1': {'Name': 'les Mille Gueules de Toto-Rak', 'RequiredExVersion': '0'},
            '10': {'Name': 'le Quai fictif', 'RequiredExVersion': '0', 'TerritoryType': '300'},
        }
        tables['fr-DeepDungeon'] = {'1': {'Name': 'Palais des morts'}}
        tables['fr-PlaceName'] = {'80': {'Name': 'Port fictif'}}
        tables['fr-TerritoryType'] = {'300': {'ExVersion': '2', 'PlaceName': '80', 'PlaceNameZone': '0',
                                             'PlaceNameRegion': '0', 'TerritoryIntendedUse': '1'}}
        history = ({2: {'ExVersion': 0, 'Version': '2.0'}, 27: {'ExVersion': 1, 'Version': '3.3'}},
                   {'DeepDungeon': {'1': 27}, 'PlaceName': {'80': 2}})
        previous = [{'id': 'dawntrail', 'label': 'Dawntrail', 'entries': ['palais', 'pilier', 'unverified']}]
        profiles = [{'tags_structurels': ['extension:dawntrail']}]
        with tempfile.TemporaryDirectory() as directory:
            documents = Path(directory) / 'documents.jsonl.gz'
            with gzip.open(documents, 'wt', encoding='utf-8'):
                pass
            groups, audit = audit_expansions(entities, ['palais', 'pilier'], aliases, tables, history, profiles,
                                             previous, [], documents, normalize)
        self.assertEqual([group['id'] for group in groups], [slug for slug, _, _ in EXPANSIONS])
        self.assertEqual([g['entries'] for g in groups[:3]], [['totorak'], ['palais'], ['eureka', 'pilier', 'port', 'quay']])
        self.assertEqual([g['candidates'] for g in groups[:3]], [[], ['palais'], ['pilier']])
        self.assertEqual(groups[-1]['entries'], [])
        rejected = next(row for row in audit if row[0] == 'unverified')
        self.assertEqual(rejected[3:], ('Dawntrail', '', 'Rattachement à confirmer', '', 'dawntrail'))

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
