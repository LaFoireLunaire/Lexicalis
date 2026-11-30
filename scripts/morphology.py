"""Read pinned Morphalou lemmas separately from their inflected forms.

Morphalou is a linguistic resource, not a spelling generator. Never lowercase
proper names or invent spellings by removing a suffix or an accent.
"""
import csv
import gzip
from pathlib import Path
import unicodedata

from download_data import MORPHOLOGY_SOURCE, digest
from lexical_filter import WORD


class Morphology:
    def __init__(self, directory, *, source=MORPHOLOGY_SOURCE):
        self.source = source
        self.inputs = {}
        for kind, record in source['files'].items():
            path = Path(directory) / record['remote']
            if digest(path) != record['sha256']:
                raise ValueError(f'SHA-256 incorrect pour Morphalou : {path}.')
            self.inputs[kind] = path
        self.lemmas, self.forms = set(), set()
        with gzip.open(self.inputs['source'], 'rt', encoding='utf-8-sig', newline='') as stream:
            reader = csv.DictReader(stream)
            if not {'forme_lemmatise', 'forme_flechie', 'CATÉGORIE'}.issubset(reader.fieldnames or []):
                raise ValueError('Colonnes Morphalou manquantes.')
            for row in reader:
                category = row['CATÉGORIE'].lower()
                if category.startswith(('nom propre', 'abréviation')):
                    continue
                lemma = unicodedata.normalize('NFC', row['forme_lemmatise'])
                form = unicodedata.normalize('NFC', row['forme_flechie'])
                if WORD.fullmatch(lemma):
                    self.lemmas.add(lemma)
                if WORD.fullmatch(form):
                    self.forms.add(form)

    def metadata(self):
        return {key: value for key, value in self.source.items() if key != 'files'} | {
            'verification': 'pinned-revision-sha256-over-https',
            'sha256': {kind: digest(path) for kind, path in self.inputs.items()},
            'lowercaseLemmas': len(self.lemmas), 'lowercaseForms': len(self.forms),
        }
