"""Lexical-source policy and reproducible sparse model; tiny fixtures only."""
import gzip
import hashlib
import json
from pathlib import Path
import struct
import sys
import tempfile
import unittest

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from prepare_semantic import lexical_graph, prepare, recipe_bytes, reliable


class SemanticTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.wolf = self.root / 'wolf.xml'
        self.wolf.write_text('''<WN>
          <SYNSET><ID>cat</ID><SYNONYM><LITERAL lnote="ManVal2012OK">chat</LITERAL>
          <LITERAL lnote="2/2:fr.csen,enwiki">félin</LITERAL><LITERAL lnote="ManVal2012AN">chaton</LITERAL>
          <LITERAL>bruit</LITERAL></SYNONYM><ILR type="hypernym">animal</ILR><ILR type="near_antonym">dog</ILR></SYNSET>
          <SYNSET><ID>animal</ID><SYNONYM><LITERAL lnote="ManValOK">animal</LITERAL></SYNONYM></SYNSET>
          <SYNSET><ID>dog</ID><SYNONYM><LITERAL lnote="ManValOK">chien</LITERAL></SYNONYM></SYNSET>
          </WN>''', encoding='utf-8')
        self.lexique = self.root / 'lexique.tsv'
        self.lexique.write_text('ortho\tlemme\tcgram\nchats\tchat\tNOM\nambigu\tchat\tNOM\nambigu\tchien\tNOM\n', encoding='utf-8')
        self.license = self.root / 'license.html'
        self.license.write_text('<html>TEST-ONLY license</html>')
        self.words = ['chat', 'félin', 'animal', 'chien', 'chats', 'ambigu', 'chaton', 'bruit']
        self.matrix = np.asarray([[1, 0], [0.8, 0.6], [0.6, 0.8], [0, 1], [1, 0], [0.6, 0.8], [1, 0], [0, 1]], dtype='<f4')

    def test_only_reviewed_or_multisource_senses_and_selected_relations_are_used(self):
        for note in ['ManVal2012OK', 'ManVal2008OK;0/1:enwiktionary', '3/2:source']:
            self.assertTrue(reliable(note))
        for note in ['', '0/1:source', '3/2:source;ManVal2012AN']:
            self.assertFalse(reliable(note))
        graph, coverage = lexical_graph(self.wolf, self.lexique, self.words)
        self.assertEqual(graph[0][1], 1)
        self.assertEqual(graph[0][2], 0.2)
        self.assertEqual(graph[4][0], 0.75)
        for excluded in [3, 5, 6, 7]:
            self.assertNotIn(excluded, graph)
        self.assertEqual(coverage['reviewedPlayableLemmas'], 4)

    def test_recipe_is_repeatable_and_does_not_mutate_original_vectors(self):
        graph, _ = lexical_graph(self.wolf, self.lexique, self.words)
        before = self.matrix.tobytes()
        first, coverage = recipe_bytes(graph, self.matrix)
        self.assertEqual(recipe_bytes(graph, self.matrix)[0], first)
        self.assertEqual(self.matrix.tobytes(), before)
        self.assertGreater(coverage['directedEdges'], 0)
        self.assertEqual(struct.unpack('<4sIII', first[:16]), (b'LXS1', 8, coverage['directedEdges'], 2))
        # Strongly opposing vectors cannot be linked by a noisy lexical edge.
        opposite = np.asarray([[1, 0], [-1, 0]], dtype='<f4')
        _, rejected = recipe_bytes({0: {1: 1}, 1: {0: 1}}, opposite)
        self.assertEqual(rejected['directedEdges'], 0)
        with self.assertRaises(ValueError):
            recipe_bytes(graph, self.matrix, mix=0.6)

    def test_optional_export_keeps_classic_identity_assets_and_targets_and_publishes_source(self):
        data = self.root / 'data'; data.mkdir()
        assets = {'vocabulary': json.dumps(self.words).encode(), 'targets': b'[0]', 'vectors': self.matrix.tobytes()}
        manifest = {'id': 'CLASSIC-TEST-ONLY', 'spaceId': 'a' * 24, 'dimensions': 2,
                    'lexique': {'sha256': hashlib.sha256(self.lexique.read_bytes()).hexdigest()},
                    'files': {}, 'assetLicenses': {}}
        for name, content in assets.items():
            (data / name).write_bytes(content)
            manifest['files'][name] = {'url': name, 'sha256': hashlib.sha256(content).hexdigest(), 'bytes': len(content)}
        (data / 'manifest.json').write_text(json.dumps(manifest))
        self.lexique.with_name(self.lexique.name + '.provenance.json').write_text(json.dumps({'sha256': manifest['lexique']['sha256']}))
        source = {'name': 'TEST-ONLY WOLF', 'files': {key: {'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
                  for key, path in [('xml', self.wolf), ('license', self.license)]}}
        first = prepare(data, self.wolf, self.lexique, self.license, source=source)
        published = json.loads((data / 'manifest.json').read_text())
        self.assertEqual(published['id'], manifest['id'])
        self.assertEqual(published['spaceId'], manifest['spaceId'])
        for name, content in assets.items():
            self.assertEqual((data / name).read_bytes(), content)
            self.assertEqual(published['files'][name], manifest['files'][name])
        self.assertEqual(gzip.decompress((data / published['files']['wolfSource']['url']).read_bytes()), self.wolf.read_bytes())
        self.assertEqual(prepare(data, self.wolf, self.lexique, self.license, source=source), first)
        self.wolf.write_text('<WN>corruption</WN>')
        before = (data / 'manifest.json').read_bytes()
        with self.assertRaisesRegex(ValueError, 'SHA-256'):
            prepare(data, self.wolf, self.lexique, self.license, source=source)
        self.assertEqual((data / 'manifest.json').read_bytes(), before)


if __name__ == '__main__':
    unittest.main()
