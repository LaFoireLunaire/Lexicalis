"""Build the FFXIV expansion pools and filter job vocabulary."""

from collections import defaultdict
import re

from ffxiv_relations import exclusive_job_categories


FIRST_VERSION = '0.11'
VERSION = '0.12'
JOB_ACTION_VERSION = '0.20'
TABLES = {
    'en-ClassJob': 'da65a1a26fe11951fff4654a2fec1a0702375294a07ae270bbbcaf35cf22d691',
}
EXPANSIONS = (
    ('arr', 'A Realm Reborn', range(1, 31)),
    ('heavensward', 'Heavensward', (31, 32, 33)),
    ('stormblood', 'Stormblood', (34, 35, 36)),
    ('shadowbringers', 'Shadowbringers', (37, 38)),
    ('endwalker', 'Endwalker', (39, 40)),
    ('dawntrail', 'Dawntrail', (41, 42, 43)),
)
VOCABULARY_EXPANSIONS = {
    'arr': (
        'Arc', 'Bouclier', 'Épée', 'Lance', 'Chocobo', 'Mog', 'Cristal', 'Éther', 'Éthérite',
        'Materia', 'Mémoquartz', 'Monture', 'Invocation', 'Primordial', 'Compagnie libre',
        'DPS', 'Soigneur', 'Tank', 'Eau', 'Feu', 'Foudre', 'Glace', 'Terre', 'Vent',
        'Donjon', 'Niveau', 'Quête', 'Raid', 'Récolte', 'Soin', 'Or',
        'Aggro', 'ALÉA', 'Alliance', 'Artisan', 'Classe', 'Disciples de la guerre', 'Disciples de la magie',
        'Disciples de la main', 'Disciples de la terre', 'DPS de mêlée', 'DPS magique à distance',
        'DPS physique à distance', 'Gil', 'Job', 'Téléport', 'Téléportation',
        'Aéronef', 'Alliance éorzéenne', 'Écho', 'Immortels', 'Le Maelstrom', 'Les Douze', 'Magitek',
        'Abîme de Bahamut', 'Ahriman', 'Aldenard', 'Amdapor', 'Arme Ultima', 'Prisme mirage',
        'Allag', 'Empire allagois', 'Héritiers', 'Héritiers de la Septième Aube', 'Bon roi Moggle Mog XII',
        'Bataille de Carteneau', 'Brancharquée', 'Braves du Cristal', 'Camp des Sentes tranquilles',
        'Cartel des Scorpions', "Colisée d'Ul'dah", 'Fondation de Saint-Coinach',
        'Forges de Garlond', 'Fufulupa', 'Lames de cuivre', 'Monétaristes', 'Trouvaille de Saint-Coinach',
    ),
    'heavensward': ('Alexander',),
    'stormblood': ('Ailes rivales', 'Doma', 'Ivalice', 'La Ziggourat', 'Poing de Rhalgr', 'Sixième fléau'),
    # Ishgardian Restoration entries follow their patch 5.x release.
    'shadowbringers': (
        "Cristal d'Azem", 'Arme Émeraude', 'Arme Rubis', 'Arme Saphir', 'Arme Diamant',
        'Éden', 'Ehll Tou', 'Firmament', 'Nagxia', 'Rocasternes', 'Werlyt',
    ),
    'endwalker': (
        'Abyssos', 'Aetherys', 'Akasha', 'Aloalo', 'Anabaseios', 'Canalisations sildiennes',
        'Dynamis', 'Éthérys', 'Glaneurs',
    ),
    'dawntrail': ('Contes du Camelot',),
}

# These entries denote an action despite the type inherited from the old lexicon.
JOB_ACTIONS_WITH_LEGACY_TYPES = {
    'Ferrage': '296', 'Invincible': '30', 'Ninjutsu': '2260',
    'Patience': '4102', 'Pêche au vif': '297', 'Tacticien': '16889',
}
# Old skills and shortened action names from the documented job vocabulary.
LEGACY_JOB_ACTIONS = {
    'Âme ténébreuse', 'Arts ténébreux', 'Assise', 'Astrodynamie', 'Auto-arbalète', 'Ballade',
    'Coup explosif', 'Couperet', 'Danse improvisée', 'Danse standard', 'Danse technique',
    'Déchaînement bestial', 'Délivrance', 'Épine du chaos', 'Éventail', 'Finale radieuse',
    'Invocation de Bahamut', 'Kaiten', 'Libération', 'Méditation', 'Menuet', 'Misère',
    'Nebula supérieure', 'Pas standard', 'Péan', 'Plongeon de haut vol', 'Plongeon du dragon',
    'Poing interdit', 'Requiem', 'Samba', 'Sang du dragon', 'Scie circulaire', 'Super saut',
    'Triple incantation', 'Valse', 'Verbrasier', 'Vermiracle', 'Verpierre', 'VerRésurrection',
}


def retire_job_abbreviations(entities, aliases, tables, norm):
    abbreviated = defaultdict(set)
    for entity in entities:
        for ref in entity.get('references_officielles', ()):
            if ref['sheet'] == 'ClassJob':
                for language in ('fr', 'en'):
                    code = tables[f'{language}-ClassJob'][ref['row_id']]['Abbreviation']
                    if code:
                        abbreviated[norm(code)].add(entity['id'])

    active, previous = [], []
    for row in aliases:
        removed = abbreviated.get(row['normalise'], set())
        remaining = [identifier for identifier in row['entites'] if identifier not in removed]
        if remaining != row['entites']:
            previous.append(row)
        if remaining:
            active.append({**row, 'entites': remaining})
    return active, previous


def retire_job_actions(catalogue, entities, tables, legacy_profiles, norm):
    actions = tables['fr-Action']
    categories = exclusive_job_categories(tables)
    jobs = {row_id for row_id, row in tables['fr-ClassJob'].items() if row['Name']}
    job_rows = {row_id for row_id, row in actions.items() if row['Name'] and row['IsRoleAction'] != 'True'
                and (row['ClassJob'] in jobs or row['ClassJobCategory'] in categories)}
    job_names = {norm(actions[row]['Name']) for row in job_rows}
    role_names = {norm(row['Name']) for row in actions.values() if row['Name'] and row['IsRoleAction'] == 'True'}
    spellings = defaultdict(set)
    for alias in catalogue['aliases']:
        if len(alias['entites']) == 1:
            spellings[alias['entites'][0]].add(alias['normalise'])

    retired = set()
    for entity in entities:
        identifier, name = entity['id'], entity['libelle_fr']
        explicit_row = JOB_ACTIONS_WITH_LEGACY_TYPES.get(name)
        if explicit_row:
            if explicit_row not in job_rows or norm(actions[explicit_row]['Name']) != norm(name):
                raise ValueError(f'Action de job FFXIV à vérifier. {name} ({explicit_row})')
            retired.add(identifier)
        elif entity['type'] == 'action':
            names = spellings[identifier] | {norm(name)}
            profile_index = entity.get('indice_reference_v05')
            tags = legacy_profiles[profile_index]['tags_structurels'] if profile_index is not None else ()
            other_senses = any(tag.startswith('type:') and tag != 'type:action' for tag in tags)
            if other_senses or names & role_names:
                continue
            references = {ref['row_id'] for ref in entity.get('references_officielles', ()) if ref['sheet'] == 'Action'}
            if name in LEGACY_JOB_ACTIONS or names & job_names or references & job_rows:
                retired.add(identifier)

    catalogue['retiredJobActions'] = [entry['id'] for entry in catalogue['entities'] if entry['id'] in retired]
    retired_candidates = [identifier for identifier in catalogue['candidates'] if identifier in retired]
    catalogue['previousCandidates'] = list(dict.fromkeys(catalogue['previousCandidates'] + retired_candidates))
    catalogue['candidates'] = [identifier for identifier in catalogue['candidates'] if identifier not in retired]
    for group in catalogue['expansions']:
        for field in ('entries', 'candidates'):
            group[field] = [identifier for identifier in group[field] if identifier not in retired]
    return retired


def title_key(text, norm):
    return re.sub(r"^(?:le |la |les |l')", '', norm(text))


def named_expansions(table, by_row, norm):
    by_name = defaultdict(set)
    for row_id, expansions in by_row.items():
        name = table[row_id]['Name']
        if name:
            by_name[title_key(name, norm)].update(expansions)
    return by_name


def map_expansions(tables):
    territories = tables['fr-TerritoryType']
    maps = tables['fr-Map']
    places = tables['fr-PlaceName']
    sites, zones, placements = defaultdict(set), defaultdict(set), defaultdict(set)
    for territory in territories.values():
        # Housing districts and interiors can report the base expansion in any city.
        if territory['TerritoryIntendedUse'] in {'13', '14'}:
            continue
        expansion = int(territory['ExVersion'])
        if territory['PlaceName'] in places and territory['PlaceName'] != '0':
            sites[territory['PlaceName']].add(expansion)
        for field in ('PlaceNameZone', 'PlaceNameRegion'):
            if territory[field] in places and territory[field] != '0':
                zones[territory[field]].add(expansion)

    for row in tables['fr-Level'].values():
        if row['Type'] != '8':
            continue
        current_map = maps.get(row['Map'])
        territory = territories.get(row['Territory'])
        if (territory and current_map and current_map['TerritoryType'] == row['Territory']
                and territory['TerritoryIntendedUse'] not in {'13', '14'}
                and any(float(row[axis]) != 0 for axis in ('X', 'Y', 'Z'))):
            placements[row['Object']].add(int(territory['ExVersion']))
    return sites, zones, placements


def catalogue_expansions(entities, candidates, tables, legacy_profiles, proofs, norm, *, include_vocabulary=False):
    by_id = {entity['id']: entity for entity in entities}
    by_label = {entity['libelle_fr']: entity for entity in entities}
    expansion_tags = {f'extension:{norm(label)}': i for i, (_, label, _) in enumerate(EXPANSIONS)}
    documented = {}
    if include_vocabulary:
        for i, (identifier, label, _) in enumerate(EXPANSIONS):
            for name in (label, *VOCABULARY_EXPANSIONS.get(identifier, ())):
                documented[name] = i
    jobs = {str(row): (i,) for i, (_, _, rows) in enumerate(EXPANSIONS) for row in rows}
    duties = tables['fr-ContentFinderCondition']
    duty_versions = {row: {int(data['RequiredExVersion'])} for row, data in duties.items()}
    tribes = tables['fr-BeastTribe']
    tribe_versions = {row: {int(data['Expansion'])} for row, data in tribes.items() if data['Name']}
    tribe_names = named_expansions(tribes, tribe_versions, norm)
    for key, expansions in named_expansions(tables['en-BeastTribe'], tribe_versions, norm).items():
        tribe_names[key].update(expansions)
    sites, zones, placements = map_expansions(tables)
    duty_names = named_expansions(duties, duty_versions, norm)
    site_names = named_expansions(tables['fr-PlaceName'], sites, norm)

    def references(entity, sheet, versions):
        return {expansion for ref in entity.get('references_officielles', ())
                if ref['sheet'] == sheet for expansion in versions.get(ref['row_id'], ())}

    bosses = defaultdict(set)
    for proof in proofs:
        if proof['relation'] == 'boss_instance':
            for name, opponent in ((proof['a'], proof['b']), (proof['b'], proof['a'])):
                bosses[opponent].update(references(by_label[name], 'ContentFinderCondition', duty_versions))

    pools = [[] for _ in EXPANSIONS]
    target_ids = set(candidates)
    for identifier in by_id if include_vocabulary else candidates:
        entity = by_id[identifier]
        label = entity['libelle_fr']
        if label in documented:
            pools[documented[label]].append(identifier)
            continue
        key = title_key(label, norm)
        official = (
            references(entity, 'ClassJob', jobs),
            references(entity, 'ContentFinderCondition', duty_versions),
            bosses[label],
            references(entity, 'PlaceName', sites),
            duty_names[key] if entity['type'] == 'instance' else set(),
            site_names[key] if entity['type'] == 'lieu' else set(),
            references(entity, 'PlaceName', zones),
        )
        if include_vocabulary:
            official += (
                references(entity, 'BeastTribe', tribe_versions),
                tribe_names[key] if entity['type'] in {'bestiaire', 'peuple'} else set(),
            )
        recorded = next((matches for matches in official if matches), set())
        if recorded:
            expansions = (min(recorded),)
        else:
            profile_index = entity.get('indice_reference_v05')
            structural_tags = legacy_profiles[profile_index]['tags_structurels'] if profile_index is not None else ()
            tags = {expansion_tags[tag] for tag in structural_tags if tag in expansion_tags}
            npc_versions = references(entity, 'ENpcResident', placements)
            expansions = (tags & npc_versions) or tags or ((min(npc_versions),) if npc_versions else ())
        for expansion in sorted(expansions):
            if 0 <= expansion < len(pools):
                pools[expansion].append(identifier)

    groups = []
    for (identifier, label, _), pool in zip(EXPANSIONS, pools, strict=True):
        if pool:
            group = {'id': identifier, 'label': label, 'candidates': [i for i in pool if i in target_ids]}
            if include_vocabulary:
                group['entries'] = pool
            groups.append(group)
    return groups
