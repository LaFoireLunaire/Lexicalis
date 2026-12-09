"""Merge alternate French titles with a verified shared identity."""

import re
from uuid import NAMESPACE_URL, uuid5

import numpy as np

from ffxiv_filters import title_key


VERSION = '0.14'
CONTEXTS = (
    ('arr', 'BNpcName:2821 (2.3), Tour de Syrcus ContentFinderCondition:102', ('Amon',)),
    ('arr', 'PlaceName:385 (2.0), Observatoire du Coerthas', ('Observatoire',)),
)
DUTIES = (
    ("Amphithéâtre d'Akh Afah", "L'Amphithéâtre d'Akh Afah", '79'),
    ('Arbre du jugement', "L'Arbre du jugement", '77'),
    ('Briseur de marées', 'Le Briseur de marées', '72'),
    ("Chaire de l'Exilée", "La Chaire de l'Exilée", '949'),
    ('Chrysalide', 'La Chrysalide', '84'),
    ('Clyteum', 'Le Clyteum', '1011'),
    ("Couronne de l'Immaculé", "La Couronne de l'Immaculé", '666'),
    ('Cratère des tisons', 'Le Cratère des tisons', '56'),
    ('Crique aux tributs', 'La Crique aux tributs', '243'),
    ('Dédale antique', 'Le Dédale antique', '92'),
    ('Domaine de Shinryu', 'Le domaine de Shinryu', '278'),
    ('Fracture abyssale', 'La Fracture abyssale', '964'),
    ('Monde des Ténèbres', 'Le Monde des Ténèbres', '111'),
    ('Mont du Supplice', 'Le Mont du Supplice', '886'),
    ('Nombril', 'Le Nombril', '57'),
    ('Nuées de Brandons', 'Les Nuées de Brandons', '717'),
    ("Pinacle de l'Éternité", "Le Pinacle de l'Éternité", '995'),
    ('Praetorium', 'Le Praetorium', '16'),
    ("Râle de l'Agonie", "Le Râle de l'Agonie", '687'),
    ('Répons final', 'Le Répons final', '796'),
    ('Sanctuaire du Serment', 'Le Sanctuaire du Serment', '1030'),
    ('Tillac des Cirrus', 'Le Tillac des Cirrus', '781'),
    ('Tour de Syrcus', 'La Tour de Syrcus', '102'),
    ('Trône du Sacrifice', 'Le Trône du Sacrifice', '738'),
    ('Valse du Monarque', 'La Valse du Monarque', '657'),
)
PLACES = (
    ('Aporie', "L'Aporie", '3852'),
    ('Dalriada', 'Le Dalriada', '3682'),
    ('Dauphin noyé', 'Le Dauphin noyé', '715'),
    ('Hoirie recouvrée', "L'Hoirie recouvrée", '4509'),
    ('Macle de Syrcus', 'La Macle de Syrcus', '2982'),
    ('Mémoire vivante', 'La Mémoire vivante', '4510'),
    ('Omphalos', "L'Omphalos", '4031'),
    ('Sables mouvants', 'Les Sables mouvants', '615'),
)
GROUPS = (
    ('Concile', 'Le Concile', 'AkatsukiNoteString', '74', 'Text'),
    ('Héritiers', 'Les Héritiers', 'AkatsukiNoteString', '6', 'Text'),
    ('Les Douze', 'Douze', 'ContentFinderConditionTransient', '962', 'Description'),
    ('Immortels', 'Les Immortels', 'ContentFinderConditionTransient', '15', 'Description'),
)
GRAND_COMPANY_LABELS = (
    ('Ordre des Deux Vipères', "L'Ordre des Deux Vipères"),
    ('Immortels', 'Les Immortels'),
)
CLAN_TABLES = {
    'fr-Tribe': 'cc28c47a27e023cecd6d85d975f81aabc43f15c0f65f7a5dc33eb6456a51c420',
}
CLAN_VARIANTS = (
    ('Raen', 'Ao Ra Raen', '11'),
    ('Xaela', 'Ao Ra Xaela', '12'),
)


def prefer_grand_company_labels(catalogue, audit, norm):
    by_label = {entry['libelle_fr']: entry for entry in catalogue['entities']}
    aliases = {row['normalise']: row['entites'] for row in catalogue['aliases']}
    renamed = {}
    for previous_label, label in GRAND_COMPANY_LABELS:
        entry = by_label[previous_label]
        identifier, spelling = entry['id'], norm(label)
        if spelling not in aliases:
            catalogue['aliases'].append({
                'id': f'lx:nom:{uuid5(NAMESPACE_URL, "lexicalis:ffxiv:" + spelling)}',
                'normalise': spelling,
                'entites': [identifier],
            })
        elif aliases[spelling] != [identifier]:
            raise ValueError(f'Appellation de grande compagnie ambiguë. {label}')

        previous_forms = entry.get('formes_reference_fr', [previous_label])
        entry.update(libelle_fr=label, formes_reference_fr=list(dict.fromkeys([label, *previous_forms])))
        catalogue['previousLabels'].setdefault(identifier, previous_label)
        renamed[identifier] = label

    rows = [(identifier, renamed.get(identifier, label), *fields) for identifier, label, *fields in audit]
    return sorted(rows, key=lambda row: (norm(row[1]), row[2], row[0]))


def merge_article_variants(catalogue, matrix, audit, tables, norm):
    entries = catalogue['entities']
    by_label = {entry['libelle_fr']: entry for entry in entries}
    by_spelling = {alias['normalise']: alias['entites'] for alias in catalogue['aliases']}
    indices = {entry['id']: index for index, entry in enumerate(entries)}
    audited = {row[0]: row for row in audit}
    replacements = {}
    proofs = []

    verified = [(name, variant, 'ContentFinderCondition', row, 'Name') for name, variant, row in DUTIES]
    verified.extend((name, variant, 'PlaceName', row, 'Name') for name, variant, row in PLACES)
    verified.extend(GROUPS)
    for label, variant, sheet, row, field in verified:
        canonical, alternate = by_label[label], by_label[variant]
        current_id, old_id = canonical['id'], alternate['id']
        key = title_key(label, norm)
        witness = norm(tables[f'fr-{sheet}'][row][field]).replace('\u00ad', '')
        if (key != title_key(variant, norm) or norm(label) == norm(variant)
                or not canonical['libelle_fr_confirme'] or not alternate['libelle_fr_confirme']
                or by_spelling.get(norm(label)) != [current_id] or by_spelling.get(norm(variant)) != [old_id]
                or audited[current_id][4] != audited[old_id][4]
                or not re.search(rf"(?<!\w){re.escape(key)}(?!\w)", witness)):
            raise ValueError(f'Fusion FFXIV à vérifier. {label} / {variant} ({sheet}:{row}).')

        canonical['formes_reference_fr'] = [label, variant]
        replacements[old_id] = current_id
        catalogue['previousLabels'][old_id] = variant
        proofs.append({'from': variant, 'to': label, 'sheet': sheet, 'row': row})
        # Retain links contributed by either spelling and preserve all other scores.
        keep_index, old_index = indices[current_id], indices[old_id]
        scores = np.maximum(matrix[keep_index], matrix[old_index])
        matrix[keep_index] = scores
        matrix[:, keep_index] = scores

    matrix, audit = merge_entries(catalogue, matrix, audit, replacements)
    return matrix, audit, proofs


def retire_clan_variants(catalogue, matrix, audit, tables, norm):
    by_label = {entry['libelle_fr']: entry for entry in catalogue['entities']}
    by_spelling = {alias['normalise']: alias['entites'] for alias in catalogue['aliases']}
    replacements = {}
    archived_spellings = set()
    proofs = []
    for label, variant, row in CLAN_VARIANTS:
        canonical, alternate = by_label[label], by_label[variant]
        current_id, old_id = canonical['id'], alternate['id']
        spelling = norm(variant)
        if (tables['fr-Tribe'][row]['Masculine'] != label or canonical['type'] != 'peuple'
                or alternate['type'] != 'peuple' or by_spelling.get(spelling) != [old_id]
                or by_spelling.get(norm(label)) != [current_id]):
            raise ValueError(f'Fusion de clan FFXIV à vérifier. {variant} ({row}).')
        replacements[old_id] = current_id
        archived_spellings.add(spelling)
        catalogue['previousLabels'][old_id] = variant
        proofs.append({'from': variant, 'to': label, 'sheet': 'Tribe', 'row': row})

    aliases = catalogue['aliases']
    catalogue['previousAliases'].extend(alias for alias in aliases if alias['normalise'] in archived_spellings)
    catalogue['aliases'] = [alias for alias in aliases if alias['normalise'] not in archived_spellings]
    matrix, audit = merge_entries(catalogue, matrix, audit, replacements)
    return matrix, audit, proofs


def merge_entries(catalogue, matrix, audit, replacements):
    def remap(identifiers):
        return list(dict.fromkeys(replacements.get(identifier, identifier) for identifier in identifiers))

    entries = catalogue['entities']
    keep = [index for index, entry in enumerate(entries) if entry['id'] not in replacements]
    catalogue['entities'] = [entries[index] for index in keep]
    catalogue['candidates'] = remap(catalogue['candidates'])
    catalogue['previousCandidates'] = remap(catalogue['previousCandidates'])
    catalogue['redirects'] = {old: replacements.get(current, current) for old, current in catalogue['redirects'].items()}
    catalogue['redirects'].update(replacements)
    for alias in (*catalogue['aliases'], *catalogue['previousAliases']):
        alias['entites'] = remap(alias['entites'])
    for group in catalogue['expansions']:
        group['entries'] = remap(group['entries'])
        group['candidates'] = remap(group['candidates'])

    return matrix[np.ix_(keep, keep)], [row for row in audit if row[0] not in replacements]
