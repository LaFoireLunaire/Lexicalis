"""Read factual links from the pinned French FFXIV data tables."""

import csv
import gzip
import json
import re
import tempfile
from collections import defaultdict
from pathlib import Path
from urllib.request import urlopen

from build_site import sha256_file


REVISION = '5d45773d35a859bf2ea25c20616554cb508bc5ae'
CORPUS_CORRECTION_VERSION = '0.17'
# The English name of Action:139 is Holy. Adventure:2162762 uses Holy See
# alongside the Coerthas central highlands, which created this legacy match.
EXCLUDED_CORPUS_LINKS = (('Miracle', 'Hautes terres du Coerthas central'),)
TABLES = {
    'fr-ClassJob': '86c2d72e5b04161e44aac8513beb566c0ac6a3c6814267d3f8442604934d8c90',
    'fr-ClassJobCategory': '58f748fa35e1cd9ca5c67f994ad73ed76442edaa3d178491cdf68b3119ac04c7',
    'fr-Action': 'd0c3cc88545b6217cd3109bd0cc2b9bbc9d25f6b5143b0a33c7f41f2dde7b976',
    'fr-Trait': '848945f71ebde80389ad71be76e334038176d39ba7f3e63a3a02f9a471acc453',
    'en-Trait': '65f763cb667fada2d4aef49bc0551376819fda0aa968660a2b218e3cb70c2b91',
    'fr-Recipe': 'ca25e38e1fed24ae4b1d1befeb50998715dc72c7d70d62026f549aa401661c27',
    'fr-Level': '96213540b15c4d850d49adb34b4f2cebef34e297d81ca4f49ed8a6d105c38425',
    'fr-TerritoryType': '47adcb76ebe86ea87393a943c06bec18282c49771331a2365f829e057dc7f813',
    'fr-Map': '758afc0be55bcf020376fdbd8f135db435583b1840d477c3b3eb5651c34e396a',
    'fr-PlaceName': 'ab00d90e2bc3e847c419d64d65cc283dfc8ee4ff0a6a520ed4ded78039a07bbd',
    'en-PlaceName': '99bccbf52017878380337211f19925beb72ce85968ca44391615bdc28d9a262e',
    'fr-ContentFinderCondition': 'fe7a3b4f3835fe791086fc1e8a370b152b62784be5de8163ce4e3310a61b8bf9',
    'fr-ContentFinderConditionTransient': '8c6c9acec7244426ceb51ea658f9e66a9a2b9893abfe8c48644c5bab3cf06894',
    'fr-InstanceContent': '74c49fcd00ab77010ca076fb4d3464c4b963fe28b4fbd97d8ad00a853dbe8e57',
    'fr-InstanceContentTextData': '8349e9126345de8284308cdacbb806a70ca69fe62dc95dcad696d9f9dbb57207',
    'fr-ENpcResident': 'd1b865a1f73ff9dc92462926533de85b6dbd34957585cfb5b405c06aa44f5b2c',
    'fr-BeastTribe': 'dfdcc0b5b4d2aa28217bb726a878e12d212654b0ceadde7d26d487603a1a226b',
    'en-BeastTribe': 'b0442dbdf01f521277e27d19de8fbd7bac07719884308ff225cedc26aef95104',
}

# Each pair has a direct score and a separate weight for propagation.
WEIGHTS = {
    'classe_job': (.92, .85), 'action_job': (.87, .78), 'boss_instance': (.92, .82),
    'contenu_lieu': (.86, .76), 'recette_ingredient': (.75, .52),
    'placement_pnj': (.55, 0), 'placements_pnj': (.65, .60),
}

# The duty descriptions also name allies and past adversaries. These are the
# opponents verified in the French text of the corresponding duty.
TRIAL_OPPONENTS = {
    '56': 'Ifrit', '57': 'Titan', '58': 'Garuda', '74': 'Chimère dhorme', '75': 'Hydre',
    '76': 'Gilgamesh', '84': 'Nabriales', '85': 'Gilgamesh', '243': 'Susano', '263': 'Lakshmi',
    '278': 'Shinryu', '474': 'Rathalos', '657': 'Titania', '781': 'Arme Diamant', '790': 'Hydaelyn',
    '802': 'Zordiarche', '944': 'Asura', '964': 'Zeromus', '1043': 'Arkveld Gardien',
    '1076': 'Glasya-Labolas',
}
ELEMENTAL_INGREDIENTS = {str(i) for i in range(20)}


def checked_source(path, url, digest, download):
    if not path.exists() and download:
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = None
        try:
            with urlopen(url, timeout=60) as response, tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
                temporary = Path(stream.name)
                stream.write(response.read())
            if sha256_file(temporary) != digest:
                raise ValueError(f'Intégrité incorrecte pour {path.name}.')
            temporary.replace(path)
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)
    if not path.is_file() or sha256_file(path) != digest:
        raise ValueError(f'Source FFXIV manquante ou altérée. {path}')
    return path


def load_tables(directory, download=False, *, checksums=TABLES):
    directory.mkdir(parents=True, exist_ok=True)
    tables = {}
    for key, digest in checksums.items():
        language, sheet = key.split('-', 1)
        url = f'https://raw.githubusercontent.com/xivapi/ffxiv-datamining/{REVISION}/csv/{language}/{sheet}.csv'
        path = checked_source(directory / (key + '.csv'), url, digest, download)
        with path.open(encoding='utf-8-sig', newline='') as stream:
            fieldnames = ('#', 'Id', 'Text') if sheet.startswith('quest/') else None
            tables[key] = {row['#']: row for row in csv.DictReader(stream, fieldnames=fieldnames)}
    return tables


def clean_legacy_graph(source, destination, *, excluded_corpus_pairs=()):
    counts = defaultdict(int)
    # Textual evidence survives removal of a map field that was used as placement evidence.
    contextual = {'phrase': .46, 'paragraphe': .36, 'quête': .32, 'hyperlien': .30, 'sujet_passage': .50}
    with gzip.open(source, 'rt', encoding='utf-8') as incoming, gzip.open(destination, 'wt', encoding='utf-8') as outgoing:
        for line in incoming:
            row = json.loads(line)
            if ((row['a'], row['b']) in excluded_corpus_pairs and row.get('origine') == 'corpus'
                    and set(row['types']).issubset(contextual)):
                counts['ambiguousCorpusRelationsRemoved'] += 1
                continue
            if 'pnj_localisation' not in row.get('types', []):
                outgoing.write(line)
                continue
            counts['legacyPlacementsReviewed'] += 1
            types = set(row['types']) - {'pnj_localisation'}
            proofs = [item for item in row.get('preuves', []) if item['type'] in types]
            if not proofs:
                counts['legacyPlacementsWithoutOtherEvidence'] += 1
                continue
            weights = [min(item['signal'], contextual.get(item['type'], 1)) for item in proofs]
            row.update(types=sorted({item['type'] for item in proofs}), preuves=proofs,
                       poids=min(row['poids'], max(weights)))
            outgoing.write(json.dumps(row, ensure_ascii=False) + '\n')
    return dict(counts)


def exclusive_job_categories(tables):
    jobs = tables['fr-ClassJob']
    exclusive = {}
    for row_id, category in tables['fr-ClassJobCategory'].items():
        members = [i for i, row in jobs.items() if category.get(row['Abbreviation']) == 'True']
        if len(members) == 1 or (len(members) == 2 and any(
                jobs[i]['ClassJobParent'] != i and jobs[i]['ClassJobParent'] in members for i in members)):
            exclusive[row_id] = members
    return exclusive


def official_relations(entities, tables, norm):
    references = defaultdict(set)
    for entity in entities:
        for reference in entity['references_officielles']:
            references[reference['sheet'], reference['row_id']].add(entity['id'])
    unique = {key: next(iter(ids)) for key, ids in references.items() if len(ids) == 1}
    pair_proofs = defaultdict(set)

    def entity(sheet, row_id):
        return unique.get((sheet, row_id))

    def add(a, b, kind, source):
        if a and b and a != b:
            pair_proofs[tuple(sorted((a, b))) + (kind,)].add(source)

    jobs = tables['fr-ClassJob']
    for row_id, row in jobs.items():
        add(entity('ClassJob', row_id), entity('ClassJob', row['ClassJobParent']), 'classe_job', f'ClassJob:{row_id}')
    job_categories = exclusive_job_categories(tables)
    for sheet in ('Action', 'Trait'):
        for row_id, row in tables[f'fr-{sheet}'].items():
            action = entity(sheet, row_id)
            if not action:
                continue
            job = entity('ClassJob', row['ClassJob'])
            if job:
                add(action, job, 'action_job', f'{sheet}:{row_id}')
            elif row['ClassJob'] in {'-1', '0'}:
                category = row['ClassJobCategory']
                for member in job_categories.get(category, []):
                    add(action, entity('ClassJob', member), 'action_job', f'{sheet}:{row_id}/ClassJobCategory:{category}')

    for row_id, row in tables['fr-Recipe'].items():
        result = entity('Item', row['ItemResult'])
        if not result:
            continue
        for slot in range(8):
            ingredient = row[f'Ingredient[{slot}]']
            # Elemental shards, crystals and clusters are shared across entire professions.
            if ingredient not in ELEMENTAL_INGREDIENTS:
                add(result, entity('Item', ingredient), 'recette_ingredient', f'Recipe:{row_id}/{slot}')

    territories = tables['fr-TerritoryType']
    maps = tables['fr-Map']
    placements = defaultdict(dict)
    for row_id, row in tables['fr-Level'].items():
        if row['Type'] != '8' or row['Object'] not in tables['fr-ENpcResident']:
            continue
        npc = entity('ENpcResident', row['Object'])
        territory = territories.get(row['Territory'])
        current_map = maps.get(row['Map'])
        if not npc or not territory or not current_map or current_map['TerritoryType'] != row['Territory']:
            continue
        place = entity('PlaceName', territory['PlaceName'])
        if place and npc != place and any(float(row[axis]) != 0 for axis in ('X', 'Y', 'Z')):
            placements[npc, place][row['Object']] = row_id
    for (npc, place), locations in placements.items():
        kind = 'placements_pnj' if len(locations) > 1 else 'placement_pnj'
        for row_id in locations.values():
            add(npc, place, kind, f'Level:{row_id}')

    # A duty's territory is explicit, even when the duty and its setting share a name.
    duties = tables['fr-ContentFinderCondition']
    for row_id, row in duties.items():
        if territory := territories.get(row['TerritoryType']):
            add(entity('ContentFinderCondition', row_id), entity('PlaceName', territory['PlaceName']),
                'contenu_lieu', f'ContentFinderCondition:{row_id}/TerritoryType:{row["TerritoryType"]}')

    names = defaultdict(set)
    for entry in entities:
        if entry['type'] in {'boss', 'bestiaire'} and entry['libelle_fr_confirme']:
            names[norm(entry['libelle_fr'])].add(entry['id'])
    by_label = {entry['libelle_fr']: entry['id'] for entry in entities}
    for row_id, opponent in TRIAL_OPPONENTS.items():
        duty = entity('ContentFinderCondition', row_id)
        description = norm(tables['fr-ContentFinderConditionTransient'][row_id]['Description']).replace('\u00ad', '')
        if duties[row_id]['ContentType'] != '4' or not re.search(rf'(?<![\w-]){re.escape(norm(opponent))}(?![\w-])', description):
            raise ValueError(f'Adversaire incompatible avec le texte du défi {row_id}.')
        add(duty, by_label[opponent], 'boss_instance', f'ContentFinderConditionTransient:{row_id}')

    objective = re.compile(r'^(?:vaincre|terrasser|abattre) (.+?)\s*[.!]?$', re.IGNORECASE)
    objective_texts = tables['fr-InstanceContentTextData']
    for row_id, row in tables['fr-InstanceContent'].items():
        duty = entity('ContentFinderCondition', row['ContentFinderCondition'])
        start, end = (int(row[key]) for key in ('InstanceContentTextDataObjectiveStart', 'InstanceContentTextDataObjectiveEnd'))
        if not duty or not 0 < start <= end <= start + 40:
            continue
        for point in range(start, end + 1):
            match = objective.fullmatch(norm(objective_texts.get(str(point), {}).get('Text', '')))
            if not match:
                continue
            name = match[1]
            candidates = names.get(name) or names.get(re.sub(r"^(?:le |la |l')", '', name), set())
            if len(candidates) == 1:
                add(duty, next(iter(candidates)), 'boss_instance', f'InstanceContent:{row_id}/Objectif:{point}')
    return pair_proofs
