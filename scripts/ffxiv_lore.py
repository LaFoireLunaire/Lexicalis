"""Extend the FFXIV catalogue with lore entries from the pinned game texts."""

from uuid import NAMESPACE_URL, uuid5

import numpy as np


LORE_TABLES = {
    'fr-AkatsukiNoteString': '13cbbf828c587c0a713ee69f1e6adba18f76a2be99aee3869b3e312aba8d757d',
    'fr-Adventure': 'c08e6a7173e2d59d979ba8c05d696afab7cb357f29809f18fce8961b230465f4',
    'fr-VVDNotebookContents': 'df8ce2d0f1a3ac45fcd72bbd60a958a4e5ee29955e56ff83cbadc13207c93c45',
}
ULDAH_TABLES = {
    'en-VVDNotebookContents': '4cb1b60d10542d611b3df84290677c9bc227851f1d7171cf34c75f3e1ebb66a0',
    'fr-quest/016/HeaVna203_01601': '53a53fff3d0fe23ae7ca8a98e4a9774506701860d836555bde1ba88e7fe3e339',
    'fr-quest/029/StmBdb107_02968': '60ab54fb2936eebe33fabd2ecf3672f440a5b38898b49faebd3f02c8abe8d3c4',
    'fr-quest/029/StmBdb108_02969': '8f4c2ce413f6038db7977752d53aaddbfe6717df11d5f4b6a33caeb6837e4c74',
}

# Direct centidegrees and the weight the existing engine uses for propagation.
WEIGHTS = {'principal': (9200, .82), 'direct': (8400, .74), 'contexte': (7200, .58)}

ENTRIES = {
    'braves-du-cristal': {
        'name': 'Braves du Cristal',
        'type': 'organisation',
        'aliases': ('Les Braves du Cristal',),
        'links': (
            ('Alphinaud', 'principal', 'AkatsukiNoteString:81'),
            ('Héritiers de la Septième Aube', 'direct', 'AkatsukiNoteString:7', 'AkatsukiNoteString:81'),
            ("Ul'dah", 'contexte', 'AkatsukiNoteString:81'),
        ),
    },
    'fondation-de-saint-coinach': {
        'name': 'Fondation de Saint-Coinach',
        'type': 'organisation',
        'aliases': ('La Fondation de Saint-Coinach', 'Fondation de Saint Coinach', 'La Fondation de Saint Coinach'),
        'links': (
            ('Tour de cristal', 'principal', 'Adventure:2162765'),
            ("G'raha Tia", 'direct', 'AkatsukiNoteString:18'),
            ('Mor Dhona', 'contexte', 'Adventure:2162765'),
        ),
    },
    'bataille-de-carteneau': {
        'name': 'Bataille de Carteneau',
        'type': 'lore',
        'aliases': ('La bataille de Carteneau',),
        'links': (
            ('Louisoix', 'principal', 'AkatsukiNoteString:26'),
            ('Carteneau', 'principal', 'AkatsukiNoteString:26', 'ContentFinderConditionTransient:127'),
            ('Plaine de Carteneau', 'principal', 'ContentFinderConditionTransient:127'),
            ('Septième fléau', 'direct', 'AkatsukiNoteString:26', 'ContentFinderConditionTransient:127'),
            ('Dalamud', 'direct', 'ContentFinderConditionTransient:95'),
            ('Bahamut', 'direct', 'ContentFinderConditionTransient:95'),
        ),
    },
    'sixieme-fleau': {
        'name': 'Sixième fléau',
        'type': 'lore',
        'aliases': ('Le sixième fléau', '6e fléau'),
        'links': (
            ('Guerre de la Magie', 'principal', 'Adventure:2162843'),
            ('Mhach', 'direct', 'Adventure:2162843'),
            ('Amdapor', 'direct', 'Adventure:2162843'),
            ('Sharlayan', 'contexte', 'AkatsukiNoteString:54'),
        ),
    },
    'poing-de-rhalgr': {
        'name': 'Poing de Rhalgr',
        'type': 'organisation',
        'aliases': ('Le Poing de Rhalgr',),
        'links': (
            ('Rhalgr', 'principal', 'Adventure:2162832', 'Adventure:2162875'),
            ('Moine', 'principal', 'Adventure:2162832'),
            ('Temple du Poing', 'direct', 'Adventure:2162844'),
            ('Le Temple du Poing', 'direct', 'Adventure:2162844', 'ContentFinderConditionTransient:236'),
        ),
    },
    'glaneurs': {
        'name': 'Glaneurs',
        'type': 'organisation',
        'aliases': ('Les Glaneurs', 'glaneur', 'glaneuse'),
        'links': (
            ('Erenville', 'principal', 'AkatsukiNoteString:165'),
            ('Sharlayan', 'direct', 'AkatsukiNoteString:165'),
            ('Noumène', 'direct', 'Adventure:2162940'),
        ),
    },
    'contes-du-camelot': {
        'name': 'Contes du Camelot',
        'type': 'objet',
        'aliases': ('Les Contes du Camelot',),
        'links': (
            ('Corvos', 'principal', 'VVDNotebookContents:37', 'ContentFinderConditionTransient:1066'),
            ('Noumène', 'direct', 'VVDNotebookContents:37'),
            ('Ilsabard', 'contexte', 'VVDNotebookContents:37'),
            ('Glaneurs', 'contexte', 'ContentFinderConditionTransient:1066'),
        ),
    },
    'cristal-d-azem': {
        'name': "Cristal d'Azem",
        'type': 'objet',
        'aliases': ("Le cristal d'Azem",),
        'links': (
            ('Azem', 'principal', 'AkatsukiNoteString:72', 'AkatsukiNoteString:74'),
            ('Emet-Selch', 'principal', 'AkatsukiNoteString:74'),
            ('Cristal de mémoire', 'direct', 'AkatsukiNoteString:74'),
            ('Concile des Quatorze', 'contexte', 'AkatsukiNoteString:74'),
        ),
    },
}

ULDAH_ENTRIES = {
    'cartel-des-scorpions': {
        'name': 'Cartel des Scorpions',
        'type': 'organisation',
        'aliases': ('Le Cartel des Scorpions',),
        'english_aliases': ('VVDNotebookContents:5', ('The Syndicate', 'Syndicate')),
        'links': (
            ("Ul'dah", 'principal', 'quest/029/StmBdb107_02968:54', 'quest/029/StmBdb107_02968:62'),
            ('Godbert', 'principal', 'quest/029/StmBdb107_02968:66', 'quest/029/StmBdb107_02968:83'),
            ('Dulala', 'principal', 'quest/016/HeaVna203_01601:6'),
            ('Nanamo Ul Namo', 'direct', 'quest/029/StmBdb107_02968:66', 'quest/029/StmBdb107_02968:83'),
        ),
    },
    'monetaristes': {
        'name': 'Monétaristes',
        'type': 'organisation',
        'aliases': ('Les Monétaristes', 'monétariste'),
        'english_aliases': ('VVDNotebookContents:5', ('Monetarists', 'The Monetarists')),
        'links': (
            ('Cartel des Scorpions', 'direct', 'VVDNotebookContents:5'),
            ('Lolorito', 'principal', 'quest/029/StmBdb108_02969:60', 'quest/029/StmBdb108_02969:61'),
            ('Braves du Cristal', 'direct', 'AkatsukiNoteString:7'),
            ('Nanamo Ul Namo', 'direct', 'AkatsukiNoteString:7', 'quest/029/StmBdb108_02969:61'),
            ("Ul'dah", 'contexte', 'AkatsukiNoteString:7'),
        ),
    },
}

RELEASES = {
    '0.8': (LORE_TABLES, ENTRIES),
    '0.9': (ULDAH_TABLES, ULDAH_ENTRIES),
}
VERSION = next(reversed(RELEASES))


def source_text(tables, reference, language='fr'):
    sheet, row = reference.split(':', 1)
    return ' '.join(tables[f'{language}-{sheet}'][row].values()).replace('\u00ad', '')


def entry_spellings(entry, tables, norm):
    forms = [entry['name'], *entry['aliases']]
    if 'english_aliases' in entry:
        reference, translations = entry['english_aliases']
        text = norm(source_text(tables, reference, 'en'))
        for translation in translations:
            if norm(translation) not in text:
                raise ValueError(f'Appellation FFXIV absente de la source anglaise. {translation}')
        forms.extend(translations)
    return forms


def extend_lore(engine, entities, aliases, matrix, walk, tables, entries):
    new_entities = [
        {'id': f'lx:ffxiv:{uuid5(NAMESPACE_URL, "lexicalis:ffxiv:lore:" + key)}',
         'libelle_fr': entry['name'], 'type': entry['type'], 'libelle_fr_confirme': True,
         'appellations_historiques': entry_spellings(entry, tables, engine.norm)}
        for key, entry in entries.items()
    ]
    expanded = entities + new_entities
    labels = [entry['libelle_fr'] for entry in expanded]
    positions = {label: index for index, label in enumerate(labels)}
    previous_size = len(entities)
    graph = np.zeros((len(expanded), len(expanded)), dtype=walk.dtype)
    graph[:previous_size, :previous_size] = walk
    known_spellings = {alias['normalise'] for alias in aliases}
    new_aliases, proofs, direct_scores = [], [], {}

    for entity, entry in zip(new_entities, entries.values(), strict=True):
        name = entity['libelle_fr']
        for form in entity['appellations_historiques']:
            spelling = engine.norm(form)
            if spelling in known_spellings:
                raise ValueError(f'Appellation de lore FFXIV déjà utilisée. {form}')
            known_spellings.add(spelling)
            new_aliases.append({
                'id': f'lx:nom:{uuid5(NAMESPACE_URL, "lexicalis:ffxiv:" + spelling)}',
                'normalise': spelling, 'entites': [entity['id']],
            })

        source_texts = []
        i = positions[name]
        for neighbor, strength, *sources in entry['links']:
            j = positions[neighbor]
            pair = tuple(sorted((i, j)))
            if i == j or pair in direct_scores:
                raise ValueError(f'Relation de lore FFXIV en double. {name} / {neighbor}')
            source_texts.extend(source_text(tables, source) for source in sources)
            score, diffusion = WEIGHTS[strength]
            graph[i, j] = graph[j, i] = diffusion
            direct_scores[pair] = score
            proofs.append({'a': name, 'b': neighbor, 'relation': f'lore_{strength}', 'sources': sources})
        if engine.norm(name) not in engine.norm(' '.join(source_texts)):
            raise ValueError(f'Libellé de lore FFXIV absent des sources. {name}')

    # Keep the scored legacy block and use graph propagation only on the added rows.
    temperatures = np.zeros(graph.shape, dtype=matrix.dtype)
    temperatures[:previous_size, :previous_size] = matrix
    derived = engine.diffuse(graph, expanded)[previous_size:, :]
    temperatures[previous_size:, :] = np.rint(derived * 100).astype(matrix.dtype)
    temperatures[:, previous_size:] = temperatures[previous_size:, :].T
    for (i, j), score in direct_scores.items():
        temperatures[i, j] = temperatures[j, i] = score
    np.fill_diagonal(temperatures, 10000)
    return new_entities, new_aliases, temperatures, graph, proofs
