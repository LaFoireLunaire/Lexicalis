"""Build the FFXIV expansion pools and retire class and job abbreviations."""

from collections import defaultdict
import re


VERSION = '0.11'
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


def mystery_expansions(entities, candidates, tables, legacy_profiles, proofs, norm):
    by_id = {entity['id']: entity for entity in entities}
    by_label = {entity['libelle_fr']: entity for entity in entities}
    expansion_tags = {f'extension:{norm(label)}': i for i, (_, label, _) in enumerate(EXPANSIONS)}
    jobs = {str(row): (i,) for i, (_, _, rows) in enumerate(EXPANSIONS) for row in rows}
    duties = tables['fr-ContentFinderCondition']
    duty_versions = {row: {int(data['RequiredExVersion'])} for row, data in duties.items()}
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
    for candidate in candidates:
        entity = by_id[candidate]
        label = entity['libelle_fr']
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
                pools[expansion].append(candidate)

    return [{'id': identifier, 'label': label, 'candidates': pool}
            for (identifier, label, _), pool in zip(EXPANSIONS, pools, strict=True) if pool]
