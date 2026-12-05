"""Small spelling fixtures only; no production dictionary or vector is replaced."""
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from lexical_filter import FrenchLexicon


class LexicalFilterTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.prefix = self.root / 'fr'
        self.prefix.with_suffix('.aff').write_text(
            "SET UTF-8\nFLAG long\nPFX Q' Y 1\nPFX Q' 0 qu' .\n"
            'SFX S. Y 1\nSFX S. 0 s [^s]\n', encoding='utf-8')
        self.prefix.with_suffix('.dic').write_text(
            "8\nblog/S.\ncourriel/S.\nsushi/S.\nwebcam/S.\nFrance\nécole/S.\nil/Q'\naprès-midi\n",
            encoding='utf-8')
        self.source = {'name': 'TEST-ONLY dictionary', 'license': 'TEST-ONLY',
                       'files': {kind: {'sha256': hashlib.sha256(self.prefix.with_suffix('.' + kind).read_bytes()).hexdigest()}
                                 for kind in ('aff', 'dic')}}

    def lexicon(self, additions=None, exclusions=None, ranking_exclusions=None):
        path = self.root / 'overrides.json'
        path.write_text(json.dumps({'schemaVersion': 1, 'additions': additions or {},
                                    'exclusions': exclusions or {}, 'rankingExclusions': ranking_exclusions or {}},
                                   ensure_ascii=False), encoding='utf-8')
        return FrenchLexicon(self.prefix, path, source=self.source)

    def test_inflections_and_listed_compounds_are_allowed_without_guessing_accents_or_case(self):
        lexicon = self.lexicon()
        for word in ['blog', 'blogs', 'courriels', 'sushis', 'webcams', 'écoles', 'après-midi']:
            self.assertTrue(lexicon.accepts(word), word)
        for word in ['the', 'and', 'etre', 'ecole', 'France', 'france', 'blog_123', 'il', "qu'il", 'blog-école']:
            self.assertFalse(lexicon.accepts(word), word)
        self.assertFalse(lexicon.accepts('blog-' * 30 + 'absent'))

    def test_manual_corrections_are_explicit_and_persistent(self):
        lexicon = self.lexicon({'monojoueur': 'Reviewed French game term.'}, {'blog': 'Test exclusion.'},
                               {'webcam': 'Test ranking exclusion.'})
        self.assertTrue(lexicon.accepts('monojoueur'))
        self.assertFalse(lexicon.accepts('blog'))
        self.assertTrue(lexicon.accepts('webcam'))
        self.assertEqual(lexicon.metadata()['manualAdditions'], ['monojoueur'])
        self.assertEqual(lexicon.metadata()['manualExclusions'], ['blog'])
        self.assertEqual(lexicon.metadata()['manualRankingExclusions'], ['webcam'])
        self.assertTrue(lexicon.metadata()['overridesSha256'])

    def test_bad_or_ambiguous_manual_corrections_are_rejected(self):
        for corrections in [({'Blog': 'bad case'},), ({'blog': ''},), ({'two words': 'spaces'},),
                            ({'blog': 'yes'}, {'blog': 'no'}), ({}, {'blog': 'no'}, {'blog': 'omit'}),
                            ({'blog': 'yes'}, {}, {'blog': 'omit'}), ({}, {}, {'Blog': 'bad case'})]:
            with self.assertRaises(ValueError):
                self.lexicon(*corrections)

    def test_dictionary_corruption_is_not_silently_accepted(self):
        self.prefix.with_suffix('.dic').write_text('1\ncorrupted\n')
        with self.assertRaisesRegex(ValueError, 'SHA-256'):
            self.lexicon()


if __name__ == '__main__':
    unittest.main()
