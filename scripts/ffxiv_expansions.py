"""Audit the first documented expansion of each FFXIV catalogue entry."""

import csv
import gzip
import json
import re
from collections import defaultdict
from dataclasses import dataclass

from ffxiv_expansion_notes import CONTEXTS
from ffxiv_filters import EXPANSIONS, VOCABULARY_EXPANSIONS, map_expansions, title_key
from ffxiv_relations import checked_source


VERSION = '0.13'
HISTORY_REVISION = 'd6397410fa051a8a35827c6b7f97fc59dd00d5e5'
HISTORY_HASHES = {
    'patchlist': '3db9d7cf7f2f7c682cc88414fb9e5ca5bccf4b41635661fc9c8d32e35c633b48',
    'Action': '55c563594e59e0a5e89c4b9d44120c1fd6a5d3871770e5351f106b195f3ae340',
    'BNpcName': '85757efd56308f6c15d75ae3582f20a6be24533e3f06b0be1b3e807806c602c0',
    'Companion': '8ee4503ce24a0e81a3c6bd3be3c3eabe0ab6baa059912b2c1d36630a8de4dd00',
    'DeepDungeon': '665b20514dd7a707ac471a4018dae40325b14a2a6cc088ce45c0bea272390af0',
    'Emote': '465a212a84944a113d6f72385064877ea2f36e36a22c3be287f4868e7059eeb8',
    'ENpcResident': '4f063f5904ab0632564ddfdd2012860553577d57a3d9f8853f9857859a08525f',
    'EventItem': '00d19e1b163fb05df667d890ba81e08c008d6650ed8bc5be2946a2e66c106f14',
    'GeneralAction': '5eaaed0a1aa4ff0aca133550bd626263e0555ea0dbef79d36c7fd9e3758ccede',
    'GrandCompany': '8d4c9b6ff31ba3066117132595e3081c1e85495d695b2d8be7a6353ee514fdc4',
    'Item': '5ba479b770d6fb16c2d675bffcfaab97417d03930121fc78d5203888355b3bab',
    'Mount': '1a2b17bfce85a4618c162c5938a829260042ef8e930caa8ebaafc3caa9472d96',
    'PlaceName': '3ca35a9591c7625db4a049cb762183043ea4970d1147fb7fc658c82c58a23dc0',
    'PublicContent': '52e2c81a07d56de8acd44601c156fbe840bfe3acb100fcad5f91d23211fb1282',
    'Quest': '83f53be060650162ef33de4d57c42be875dff2767d8b6951ec68aea991395471',
    'Status': '54a85b04f79925736ea912a5fbef085c135317664c8c7e40573424c91b22d855',
    'Trait': 'f5129b19d93ba4da32ed51cdf5981a40c5e3c337b46b3e9000e814f6aa7d44f9',
    'Tribe': '34495c000db39969616f8513851e52807cbd7044d5c7a87f4e777a2fb911cddb',
    'Weather': '0486e4e7b2de1cca1b3b1be26123af54316c86192b83390eda8736c3e9609adc',
}
TABLES = {
    'fr-DeepDungeon': '7d0af8fe14330ba6620161721e6b6d6eac5a00d85611992d5bf11d16d6031904',
    'fr-Emote': '1aa65dd97b7b155c96a6f371c187ec34dcb1ed9e31cc236e87b89da35e1c0154',
    'fr-GeneralAction': 'e8f8e10d6e82f9c7973bf3b6e3fe12bf107d6ef218246245918f24dacfd11be4',
    'fr-PublicContent': 'bbede13f6a454c14dc6dfbe21c3a5fab94e1971c9a7f663dbc7d0a4cc2ea9da8',
    'fr-Quest': '63896fbae0177126be919dae3337acc90bd26a28404fb660a6a415233fc84b87',
    'fr-Race': 'ee7b31fea40b5ed0608bcdb5d65f8819a70e3769ed00c9bb5d1d55fa4bfd458c',
}
SHEETS_BY_TYPE = {
    'action': ('Action', 'Trait', 'GeneralAction', 'Status'),
    'bestiaire': ('BeastTribe', 'BNpcName'),
    'boss': ('BNpcName',),
    'concept': ('GeneralAction', 'Weather'),
    'gameplay': ('GeneralAction', 'Emote', 'PublicContent', 'Weather'),
    'instance': ('DeepDungeon', 'ContentFinderCondition', 'PublicContent'),
    'lieu': ('DeepDungeon', 'PlaceName'),
    'lore': ('Weather',),
    'monnaie': ('Item',),
    'objet': ('Item', 'EventItem', 'Mount', 'Companion'),
    'organisation': ('GrandCompany',),
    'personnage': ('ENpcResident', 'BNpcName'),
    'peuple': ('Race', 'Tribe', 'BeastTribe'),
    'profession': ('ClassJob',),
}
LOCALIZED_NAMES = (
    ('fr', 'ContentFinderCondition', 'Name'), ('fr', 'DeepDungeon', 'Name'),
    ('fr', 'PlaceName', 'Name'), ('en', 'PlaceName', 'Name'),
    ('fr', 'PublicContent', 'Name'), ('fr', 'Race', 'Masculine'),
    ('fr', 'GeneralAction', 'Name'), ('fr', 'Emote', 'Name'),
    ('fr', 'BeastTribe', 'Name'), ('en', 'BeastTribe', 'Name'),
)
NAMED_CONTENT = {'ContentFinderCondition', 'DeepDungeon', 'PlaceName', 'PublicContent'}
LABELS = tuple(label for _, label, _ in EXPANSIONS)
GROUP_INDEX = {slug: i for i, (slug, _, _) in enumerate(EXPANSIONS)}


@dataclass(frozen=True)
class Evidence:
    expansion: int
    reference: str
    patch: str = ''

    def description(self):
        return f'{self.reference} ({self.patch})' if self.patch else self.reference


def load_history(directory, download):
    root = f'https://raw.githubusercontent.com/xivapi/ffxiv-datamining-patches/{HISTORY_REVISION}/'
    inputs = {}
    for sheet, digest in HISTORY_HASHES.items():
        filename = f'{sheet}.json'
        url = root + (filename if sheet == 'patchlist' else f'patchdata/{filename}')
        file = checked_source(directory / filename, url, digest, download)
        inputs[sheet] = json.loads(file.read_text(encoding='utf-8'))
    return {entry['ID']: entry for entry in inputs.pop('patchlist')}, inputs


def find_references(entities, aliases, tables, document_path, norm):
    entries = {entry['id']: entry for entry in entities}
    aliases_by_name = {row['normalise']: row['entites'] for row in aliases}
    exact_names = {key: ids[0] for key, ids in aliases_by_name.items() if len(ids) == 1}
    article_names = defaultdict(set)
    for key, ids in aliases_by_name.items():
        article_names[title_key(key, norm)].update(ids)

    exact, registered, owners = defaultdict(set), defaultdict(set), defaultdict(set)
    for entry in entities:
        for ref in entry.get('references_officielles', ()):
            key = ref['sheet'], ref['row_id']
            registered[entry['id']].add(key)
            owners[key].add(entry['id'])

    def add_match(sheet, row_id, text):
        if not text:
            return
        key = norm(text).replace('\u00ad', '')
        if sheet in NAMED_CONTENT:
            without_article = title_key(key, norm)
            ids = [identifier for identifier in article_names[without_article]
                   if sheet in SHEETS_BY_TYPE.get(entries[identifier]['type'], ())]
            if len(ids) > 1:
                # French titles differing only by the initial article share the same dating evidence.
                for identifier in ids:
                    spelling = norm(entries[identifier]['libelle_fr'])
                    if title_key(spelling, norm) == without_article and aliases_by_name.get(spelling) == [identifier]:
                        exact[identifier].add((sheet, row_id))
                return
        else:
            identifier = exact_names.get(key)
            ids = [identifier] if identifier and sheet in SHEETS_BY_TYPE.get(entries[identifier]['type'], ()) else []
        if len(ids) == 1:
            exact[ids[0]].add((sheet, row_id))

    for language, sheet, field in LOCALIZED_NAMES:
        for row_id, row in tables[f'{language}-{sheet}'].items():
            if row_id != '0':
                add_match(sheet, row_id, row[field])

    archive_sheets = {sheet for sheets in SHEETS_BY_TYPE.values() for sheet in sheets}
    with gzip.open(document_path, 'rt', encoding='utf-8') as stream:
        for line in stream:
            row = json.loads(line)
            if row.get('source') == 'datamining' and row.get('sheet') in archive_sheets and row.get('row_id'):
                add_match(row['sheet'], str(row['row_id']), row['title'])

    for identifier, refs in registered.items():
        registered[identifier] = {ref for ref in refs if len(owners[ref]) == 1}
    return registered, exact


def first(evidence):
    # Within an expansion, prefer a dated record and then its earliest patch.
    return min(evidence, key=lambda e: (e.expansion, not e.patch,
                                       tuple(map(int, re.findall(r'\d+', e.patch))), e.patch, e.reference), default=None)


def audit_expansions(entities, candidates, aliases, tables, history, legacy_profiles, previous_groups,
                     relation_proofs, document_path, norm, *, extra_contexts=()):
    patches, patch_rows = history
    registered, exact = find_references(entities, aliases, tables, document_path, norm)
    by_label = {entry['libelle_fr']: entry['id'] for entry in entities}
    sites, zones, _ = map_expansions(tables)
    territories = tables['fr-TerritoryType']
    job_period = {str(row): i for i, (_, _, rows) in enumerate(EXPANSIONS) for row in rows}
    official_period = {
        'ClassJob': job_period,
        'ContentFinderCondition': {
            row: max(int(data['RequiredExVersion']), int(territories.get(data.get('TerritoryType'), {}).get('ExVersion', 0)))
            for row, data in tables['fr-ContentFinderCondition'].items()
        },
        'BeastTribe': {row: int(data['Expansion']) for row, data in tables['fr-BeastTribe'].items() if data['Name']},
        'Race': {row: int(data['ExPac']) for row, data in tables['fr-Race'].items() if data['Masculine']},
    }

    def dated(sheet, row):
        patch = patches.get(patch_rows.get(sheet, {}).get(row))
        if patch and 0 <= patch['ExVersion'] < len(EXPANSIONS):
            return Evidence(patch['ExVersion'], f'{sheet}:{row}', patch['Version'])
        return None

    def reference(sheet, row):
        if sheet in official_period and row in official_period[sheet]:
            expansion = official_period[sheet][row]
            return Evidence(expansion, f'{sheet}:{row}') if 0 <= expansion < len(EXPANSIONS) else None
        record = dated(sheet, row)
        if record and sheet in {'Action', 'Trait'}:
            job = tables[f'fr-{sheet}'].get(row, {}).get('ClassJob')
            if job in job_period and record.expansion < job_period[job]:
                return None
        return record

    def playable_place(rows):
        # A name may be reserved in the files well before players can reach the location.
        periods = {period for row in rows for period in sites.get(row, ())}
        if not periods:
            periods = {period for row in rows for period in zones.get(row, ())}
        periods = {period for period in periods if 0 <= period < len(EXPANSIONS)}
        if periods:
            return Evidence(min(periods), 'Territoires de ' + ', '.join(f'PlaceName:{row}' for row in sorted(rows)))
        return None

    duties_by_boss = defaultdict(list)
    for relation in relation_proofs:
        if relation['relation'] != 'boss_instance':
            continue
        for duty, boss in ((relation['a'], relation['b']), (relation['b'], relation['a'])):
            for sheet, row in registered[by_label[duty]]:
                if sheet == 'ContentFinderCondition' and (proof := reference(sheet, row)):
                    duties_by_boss[by_label[boss]].append(proof)

    quests_by_issuer = defaultdict(list)
    for row_id, quest in tables['fr-Quest'].items():
        issuer = quest['IssuerStart']
        if issuer not in {'', '0'} and quest['Name'] and (proof := dated('Quest', row_id)):
            quests_by_issuer[issuer].append(proof)

    contextual = {norm(label): Evidence(i, 'Nom de l’extension') for i, (_, label, _) in enumerate(EXPANSIONS)}
    for slug, names in VOCABULARY_EXPANSIONS.items():
        for name in names:
            contextual[norm(name)] = Evidence(GROUP_INDEX[slug], 'Notice du lexique et sources du jeu')
    for slug, source, names in (*CONTEXTS, *extra_contexts):
        for name in names:
            contextual[norm(name)] = Evidence(GROUP_INDEX[slug], source)

    previous = defaultdict(list)
    for group in previous_groups:
        for identifier in group['entries']:
            previous[identifier].append(group['label'])

    rows = []
    pools = [[] for _ in EXPANSIONS]
    target_ids = set(candidates)
    for entry in entities:
        identifier, name, kind = (entry[key] for key in ('id', 'libelle_fr', 'type'))
        direct, matched = registered[identifier], exact[identifier]
        proof = contextual.get(norm(name))
        method = 'Contexte vérifié' if proof else ''
        possible = []

        if not proof and kind == 'boss' and (records := duties_by_boss.get(identifier)):
            proof, method = first(records), 'Instance associée'

        if not proof:
            for sheet in SHEETS_BY_TYPE.get(kind, ()):
                direct_rows = {row for source, row in direct if source == sheet}
                matched_rows = {row for source, row in matched if source == sheet}
                found = [record for row in direct_rows | matched_rows if (record := reference(sheet, row))]
                if sheet == 'ENpcResident':
                    found.extend(proof for row in direct_rows | matched_rows for proof in quests_by_issuer.get(row, ()))
                if sheet == 'PlaceName':
                    location = playable_place(direct_rows | matched_rows)
                    if location and (not found or first(found).expansion < location.expansion):
                        proof, method = location, 'Territoire du jeu'
                        break
                if not found:
                    continue
                periods = {record.expansion for record in found}
                if not direct_rows and len(periods) > 1 and sheet in NAMED_CONTENT | {'Item', 'EventItem'}:
                    possible.extend(found)
                    continue
                proof = first(found)
                method = 'Table du jeu' if sheet in official_period else 'Historique des mises à jour'
                break

        if not proof and (records := duties_by_boss.get(identifier)):
            proof, method = first(records), 'Instance associée'

        if proof:
            pools[proof.expansion].append(identifier)
        profile_index = entry.get('indice_reference_v05')
        tags = legacy_profiles[profile_index]['tags_structurels'] if profile_index is not None else ()
        hints = [tag.split(':', 1)[1] for tag in tags if tag.startswith('extension:')]
        rows.append((identifier, name, kind, ' / '.join(previous[identifier]), LABELS[proof.expansion] if proof else '',
                     method or ('Plusieurs rattachements possibles' if possible else 'Rattachement à confirmer'),
                     proof.description() if proof else ' / '.join(r.description() for r in sorted(set(possible), key=lambda r: r.reference)),
                     ' / '.join(hints)))

    groups = [{'id': slug, 'label': label, 'candidates': [i for i in pool if i in target_ids], 'entries': pool}
              for (slug, label, _), pool in zip(EXPANSIONS, pools, strict=True)]
    return groups, sorted(rows, key=lambda row: (norm(row[1]), row[2], row[0]))


def write_audit(file, rows):
    with file.open('w', newline='', encoding='utf-8-sig') as stream:
        writer = csv.writer(stream, lineterminator='\n')
        writer.writerow(('Identifiant', 'Entrée', 'Type', 'Extension v0.12', 'Extension auditée', 'Statut', 'Preuve', 'Étiquettes historiques'))
        writer.writerows(rows)


def write_unassigned(file, rows):
    with file.open('w', newline='', encoding='utf-8-sig') as stream:
        writer = csv.writer(stream, lineterminator='\n')
        writer.writerow(('Entrée', 'Type'))
        writer.writerows((row[1], row[2]) for row in rows if not row[4])
