"""Pinned multi-corpus French frequencies for mystery selection only.

Wordfreq never replaces or alters the Word2Vec model. Corpus data and notices
are checked and attributed; the Python dependency is not loaded by the game.
"""
from importlib.metadata import version
import math
from pathlib import Path

from download_data import digest

WORD_FREQ_VERSION = '3.1.1'
WORD_FREQ_SHA256 = '6f16cd80b9b66c5698ed002becea83ae30d0584c3205f1cf01714ad562c00c8b'
WORD_FREQ_NOTICE_SHA256 = 'c9caa6d50dba4f1e848045dabbc5e6b4022a4c6d36b7a66808ee87ef81e67797'
WORD_FREQ_LICENSE_SHA256 = '262b51ebd3e7e29d3e5b82cb1fceefcf0a0db5627f119d4ad85157adfb6e16fe'


class FrenchFrequencies:
    def __init__(self, minimum_zipf=3.0):
        import wordfreq
        if version('wordfreq') != WORD_FREQ_VERSION:
            raise ValueError(f'Utiliser wordfreq {WORD_FREQ_VERSION} pour un export reproductible.')
        if not math.isfinite(minimum_zipf) or not 0 <= minimum_zipf <= 9:
            raise ValueError('Le seuil Zipf doit être compris entre 0 et 9.')
        self.minimum_zipf = minimum_zipf
        self.zipf_frequency = wordfreq.zipf_frequency
        package = Path(wordfreq.__file__).parent
        self.inputs = {
            'source': package / 'data/large_fr.msgpack.gz',
            'license': package.parent / f'wordfreq-{WORD_FREQ_VERSION}.dist-info/LICENSE.txt',
            'notice': Path(__file__).resolve().parents[1] / 'public/assets/licenses/wordfreq-NOTICE.txt',
        }
        expected = {'source': WORD_FREQ_SHA256, 'license': WORD_FREQ_LICENSE_SHA256,
                    'notice': WORD_FREQ_NOTICE_SHA256}
        for kind, path in self.inputs.items():
            if digest(path) != expected[kind]:
                raise ValueError(f'SHA-256 incorrect pour les fréquences complémentaires : {path}.')

    def common(self, word):
        return self.zipf_frequency(word, 'fr', wordlist='large') >= self.minimum_zipf

    def metadata(self):
        return {
            'name': 'wordfreq', 'version': WORD_FREQ_VERSION, 'language': 'fr', 'wordlist': 'large',
            'author': 'Robyn Speer et contributeurs ; auteurs SUBTLEX et corpus cités dans la notice',
            'url': 'https://pypi.org/project/wordfreq/3.1.1/',
            'citation': 'https://doi.org/10.5281/zenodo.7199437',
            'dataLicense': 'CC BY-SA 4.0', 'codeLicense': 'Apache-2.0',
            'minimumZipf': self.minimum_zipf,
            'verification': 'pinned-package-version-and-source-sha256',
            'sha256': {kind: digest(path) for kind, path in self.inputs.items()},
            'usage': 'Critère complémentaire de fréquence des mystères ; aucun effet sur les vecteurs ou les rangs.',
        }
