"""Validate additional model words against a pinned French dictionary.

Only preparation uses Spylls/Hunspell. Runtime still receives original Word2Vec
vectors. Compound splitting and case folding are deliberately disabled: arbitrary
hyphenated fragments and lowercased proper names are not accepted as new words.
"""
import json
from io import StringIO
from pathlib import Path
import re
import unicodedata

from download_data import SPELLING_SOURCE, digest

WORD = re.compile(r"[a-zàâäæçéèêëîïôöœùûüÿ]+(?:[-'’][a-zàâäæçéèêëîïôöœùûüÿ]+)*\Z")
# Flags in the pinned Grammalecte dictionary for regular plurals, gender and
# number agreement, and regular first-group verb forms, respectively.
SIMPLE_INFLECTION_FLAGS = frozenset({'S.', 'F.', 'a0'})


class FrenchLexicon:
    def __init__(self, prefix, overrides=None, *, source=SPELLING_SOURCE):
        from spylls.hunspell import Dictionary
        from spylls.hunspell import readers
        from spylls.hunspell.readers.file_reader import BaseReader

        self.source = source
        self.prefix = Path(prefix)
        self.inputs = {}
        for kind in ('aff', 'dic'):
            path = self.prefix.with_suffix('.' + kind)
            expected = source['files'][kind]['sha256']
            if not re.fullmatch('[a-f0-9]{64}', expected) or digest(path) != expected:
                raise ValueError(f'SHA-256 incorrect pour le dictionnaire complémentaire : {path}.')
            self.inputs[kind] = path
        if 'notice' in source['files']:
            notice = self.prefix.parent / 'NOTICE.txt'
            if digest(notice) != source['files']['notice']['sha256']:
                raise ValueError('SHA-256 incorrect pour la notice du dictionnaire complémentaire.')
            self.inputs['notice'] = notice
        self.additions, self.exclusions, self.ranking_exclusions = {}, {}, {}
        self.overrides_sha256 = None
        self.overrides_path = Path(overrides) if overrides else None
        if overrides:
            self.overrides_sha256 = digest(overrides)
            data = json.loads(Path(overrides).read_text('utf-8'))
            if data.get('schemaVersion') != 1:
                raise ValueError('Version des corrections lexicales incompatible.')
            seen = set()
            for key, attribute in (('additions', 'additions'), ('exclusions', 'exclusions'),
                                   ('rankingExclusions', 'ranking_exclusions')):
                values = data.get(key, {})
                if not isinstance(values, dict) or any(
                    not isinstance(word, str) or not WORD.fullmatch(word) or
                    word != unicodedata.normalize('NFC', word) or
                    not isinstance(reason, str) or not reason.strip()
                    for word, reason in values.items()
                ):
                    raise ValueError(f'Corrections lexicales invalides : {key}.')
                if seen.intersection(values):
                    raise ValueError('Un mot ne peut figurer que dans une liste de corrections lexicales.')
                seen.update(values)
                setattr(self, attribute, values)
        class Utf8Reader(BaseReader):
            def reset_encoding(self, encoding):
                if encoding.lower().replace('-', '') != 'utf8':
                    raise ValueError('Le complément lexical doit être encodé en UTF-8.')

        # The pinned dictionary is UTF-8. Explicitly owned streams avoid leaking
        # file handles when Spylls processes its SET encoding directive.
        with StringIO(self.inputs['aff'].read_text('utf-8-sig')) as stream:
            aff, context = readers.read_aff(Utf8Reader(stream))
        with StringIO(self.inputs['dic'].read_text('utf-8-sig')) as stream:
            dic = readers.read_dic(Utf8Reader(stream), aff=aff, context=context)
        self.dictionary = Dictionary(aff, dic)

    def accepts(self, word):
        if not WORD.fullmatch(word) or word != unicodedata.normalize('NFC', word) or word in self.exclusions:
            return False
        if word in self.additions:
            return True
        return next(self._spelling_forms(word), None) is not None

    def _spelling_forms(self, word, *, exact_spelling=False):
        if len(word) < 3:
            return
        checker = self.dictionary
        if checker.aff.FORBIDDENWORD and checker.dic.has_flag(word, checker.aff.FORBIDDENWORD, for_all=True):
            return
        converted = checker.aff.ICONV(word) if checker.aff.ICONV else word
        if exact_spelling and converted != word:
            return
        # Inflections remain enabled. Elision/productive clitic rules must not
        # turn phrases such as "qu'il" into new standalone game concepts.
        for form in checker.lookuper.good_forms(converted, capitalization=False, compound_forms=False):
            if form.stem != form.stem.lower():
                continue
            if any(mark in converted and mark not in form.stem for mark in ("'", '-')):
                continue
            yield form

    def inflection_bases(self, word):
        """Return the bases when every spelling analysis is a simple inflection."""
        bases = set()
        for form in self._spelling_forms(word, exact_spelling=True):
            if (form.stem == word or not form.suffix or form.suffix.flag not in SIMPLE_INFLECTION_FLAGS
                    or len(form.all_affixes()) != 1):
                # Preserve direct dictionary entries and ambiguous analyses.
                return set()
            bases.add(form.stem)
        return bases

    def metadata(self):
        return {key: value for key, value in self.source.items() if key != 'files'} | {
            'verification': 'pinned-revision-sha256-over-https',
            'sha256': {kind: digest(path) for kind, path in self.inputs.items()},
            'overridesSha256': self.overrides_sha256,
            'compoundSplitting': False, 'caseFolding': False,
            'minimumSupplementLength': 3, 'productiveElisions': False,
            'usage': 'Validation des propositions issues du modèle ; aucun nouveau mot mystère.',
            'manualAdditions': sorted(self.additions), 'manualExclusions': sorted(self.exclusions),
            'manualRankingExclusions': sorted(self.ranking_exclusions),
        }
