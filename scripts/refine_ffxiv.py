"""Recalculate FFXIV from the verified v0.6 archive and pinned game tables."""

import argparse
import hashlib
import json
import sys
import tempfile
from collections import Counter, defaultdict
from pathlib import Path
from types import ModuleType
from uuid import NAMESPACE_URL, uuid5

import numpy as np

from ffxiv_article_aliases import (
    CLAN_TABLES, CONTEXTS as ARTICLE_CONTEXTS, VERSION as ARTICLE_VERSION,
    merge_article_variants, prefer_grand_company_labels, retire_clan_variants,
)
from ffxiv_expansion_notes import GRAND_COMPANY_VERSION, PEOPLES_VERSION, REVISIONS as EXPANSION_REVISIONS
from ffxiv_expansions import (
    HISTORY_HASHES, HISTORY_REVISION, TABLES as AUDIT_TABLES, VERSION as AUDIT_VERSION,
    audit_expansions, load_history, write_audit, write_unassigned,
)
from ffxiv_filters import (
    FIRST_VERSION as FIRST_FILTER_VERSION, JOB_ACTION_VERSION, TABLES as FILTER_TABLES, VERSION as FILTER_VERSION,
    catalogue_expansions, retire_job_abbreviations, retire_job_actions,
)
from ffxiv_lore import REFERENCE_FORMS, RELEASES, add_reference_forms, extend_lore
from ffxiv_relations import (
    CORPUS_CORRECTION_VERSION, EXCLUDED_CORPUS_LINKS, REVISION, TABLES, WEIGHTS,
    clean_legacy_graph, load_tables, official_relations,
)
from prepare_ffxiv import REQUIRED_FILES, load_json, verified_files, write_bundle


ROOT = Path(__file__).resolve().parents[1]
VERSIONS = tuple(sorted({
    '0.7', *RELEASES, FIRST_FILTER_VERSION, FILTER_VERSION, AUDIT_VERSION, ARTICLE_VERSION,
    *EXPANSION_REVISIONS, CORPUS_CORRECTION_VERSION, JOB_ACTION_VERSION,
}, key=lambda version: tuple(map(int, version.split('.')))))
PROFILES = (
    'index.json', 'candidats_mysteres.json', 'couverture_documentaire.json', 'fiches_v04.json',
    'corpus/contextes.jsonl.gz', 'corpus/tfidf.npz', 'graphe_connaissances.jsonl.gz', 'sources/documents.jsonl.gz',
    'modeles/e5_vecteurs.npy', 'modeles/fasttext_vecteurs.npy', 'modeles/node2vec_vecteurs.npy',
    'modeles/word2vec_vecteurs.npy',
)
ENGINE = {
    'commun.py': '717d8311cca453322b2a5d0306b1dd41729d9c953319d7c570c76b1515177d81',
    'moteur.py': 'ce7347ec690a02c56bb32575d86e8d08898baf5255297ab9ee393d0438fd5cb9',
}
IDENTITIES = (
    ('Sahagin', 'Sahuagin', 'BeastTribe', '4'),
    ('Amaurot', 'Amaurote', 'PlaceName', '2985'),
)


def load_engine(files):
    # Pin the two executable files independently of the archive manifest.
    previous = sys.modules.get('commun')
    try:
        for filename, module_name in [('commun.py', 'commun'), ('moteur.py', 'moteur_ffxiv_v06')]:
            path = files[filename]
            code = path.read_bytes()
            if hashlib.sha256(code).hexdigest() != ENGINE[filename]:
                raise ValueError(f'Version du calcul FFXIV non reconnue. {filename}')
            module = ModuleType(module_name)
            module.__file__ = str(path)
            if module_name == 'commun':
                sys.modules[module_name] = module
            exec(compile(code, str(path), 'exec'), vars(module))
        return module
    finally:
        if previous is None:
            sys.modules.pop('commun', None)
        else:
            sys.modules['commun'] = previous


def refine_names(entities, aliases, tables, norm):
    old_labels = {e['id']: e['libelle_fr'] for e in entities}
    entities_by_label = {e['libelle_fr']: e for e in entities}
    by_alias = {row['normalise']: row for row in aliases}
    merged = {}
    identity_proofs = []
    for english_name, french_name, sheet, row_id in IDENTITIES:
        previous, current = entities_by_label[english_name], entities_by_label[french_name]
        names = {language: tables[f'{language}-{sheet}'][row_id]['Name'] for language in ('fr', 'en')}
        pair = {previous['id'], current['id']}
        if (previous['libelle_fr_confirme'] or not current['libelle_fr_confirme']
                or not pair <= set(by_alias[norm(english_name)]['entites'])
                or norm(names['en']) != norm(english_name)
                or {'sheet': sheet, 'row_id': row_id} not in current['references_officielles']):
            raise ValueError(f'Justification de fusion FFXIV incompatible. {english_name}')
        merged[previous['id']] = current['id']
        identity_proofs.append({'from': english_name, 'to': french_name, 'sheet': sheet, 'row': row_id, 'names': names})
        for key in ('indices_historiques', 'appellations_historiques', 'references_officielles'):
            for value in previous[key]:
                if value not in current[key]:
                    current[key].append(value)

    remaining = [e for e in entities if e['id'] not in merged]
    french = defaultdict(lambda: defaultdict(set))
    for alias in aliases:
        alias['entites'] = list(dict.fromkeys(merged.get(i, i) for i in alias['entites']))
        if len(alias['entites']) == 1:
            for form in alias['formes']:
                if form['langue'] == 'fr' and form['type'] == 'officiel':
                    identifier = merged.get(form['entite_id'], form['entite_id'])
                    french[identifier][alias['normalise']].add(form['texte'])

    # Exact localized trait rows recover some English ability names absent from the
    # original Action alignments. Skip a spelling that already belongs to another entity.
    traits = defaultdict(list)
    for row_id, row in tables['en-Trait'].items():
        localized = tables['fr-Trait'].get(row_id)
        if row['Name'] and localized and localized['Name'] and int(row['ClassJob']) > 0:
            traits[norm(row['Name'])].append((row_id, localized['Name']))

    labels = []
    for entry in remaining:
        identifier = entry['id']
        if entry['libelle_fr_confirme']:
            continue
        candidates = french[identifier]
        if entry['type'] == 'action' and not candidates:
            rows = traits[norm(entry['libelle_fr'])]
            if len(rows) == 1:
                row_id, name = rows[0]
                key = norm(name)
                if key not in by_alias or by_alias[key]['entites'] == [identifier]:
                    entry['references_officielles'].append({'sheet': 'Trait', 'row_id': row_id})
                    if key not in by_alias:
                        alias = {'id': f'lx:nom:{uuid5(NAMESPACE_URL, "lexicalis:ffxiv:" + key)}',
                                 'normalise': key, 'entites': [identifier]}
                        aliases.append(alias)
                        by_alias[key] = alias
                    candidates[key].add(name)
        if len(candidates) == 1:
            name = sorted(next(iter(candidates.values())))[0]
            # Use sentence case for display while preserving the choice of spelling.
            name = name[:1].upper() + name[1:]
            labels.append({'from': entry['libelle_fr'], 'to': name})
            entry.update(libelle_fr=name, libelle_fr_confirme=True, origine_libelle='localisation_fr')

    current_by_id = {e['id']: e for e in remaining}
    past_names = {identifier: label for identifier, label in old_labels.items()
                  if label != current_by_id[merged.get(identifier, identifier)]['libelle_fr']}
    return remaining, merged, past_names, {'canonicalLabels': labels, 'mergedIdentities': identity_proofs}


def recalculate(engine, files, entities, mapping, tables, *, excluded_corpus_pairs=()):
    with tempfile.TemporaryDirectory(prefix='lexicalis-ffxiv-') as name:
        work = Path(name)
        engine.P = work
        engine.H = work / 'heritage_v05'
        for subdir in ('corpus', 'modeles'):
            (work / subdir).mkdir()
        for relative in PROFILES:
            path = engine.H / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            if relative == 'graphe_connaissances.jsonl.gz':
                graph_report = clean_legacy_graph(files[f'heritage_v05/{relative}'], path,
                                                  excluded_corpus_pairs=excluded_corpus_pairs)
            else:
                path.symlink_to(files[f'heritage_v05/{relative}'])

        coverage = engine.coverage(entities, mapping)
        tfidf = engine.project_profiles(entities, mapping, coverage)
        ppmi, _ = engine.project_contexts(mapping, len(entities))
        if excluded_corpus_pairs:
            for a, b in excluded_corpus_pairs:
                i, j = mapping[a], mapping[b]
                ppmi[i, j] = ppmi[j, i] = 0
            ppmi.eliminate_zeros()
        direct, walk, _, _ = engine.project_graph(entities, mapping)
        positions = {e['id']: i for i, e in enumerate(entities)}
        facts = official_relations(entities, tables, engine.norm)
        strengthened = Counter()
        for a, b, kind in sorted(facts):
            i, j = positions[a], positions[b]
            weight, diffusion = WEIGHTS[kind]
            if weight > direct[i, j] + 1e-6:
                strengthened[kind] += 1
            direct[i, j] = direct[j, i] = max(weight, direct[i, j])
            walk[i, j] = walk[j, i] = max(diffusion, walk[i, j])
        print('Recalcul des températures FFXIV…', flush=True)
        matrix = engine.scores(entities, mapping, direct, walk, tfidf, ppmi)[0]

    names = {e['id']: e['libelle_fr'] for e in entities}
    report = {
        **graph_report,
        'verifiedRelations': dict(sorted(Counter(kind for a, b, kind in facts).items())),
        'strengthenedRelations': dict(sorted(strengthened.items())),
    }
    proofs = [{'a': names[a], 'b': names[b], 'relation': kind, 'sources': sorted(facts[a, b, kind])}
              for a, b, kind in sorted(facts)]
    return matrix, coverage, report, proofs, walk


def refine(source, table_directory, output, report_path, download=False, *, version=VERSIONS[-1]):
    paths = verified_files(source.resolve(), (*REQUIRED_FILES, *ENGINE, *(f'heritage_v05/{name}' for name in PROFILES)))
    engine = load_engine(paths)
    index = load_json(paths['index.json'])
    entities = load_json(paths['entites.json'])['entites']
    if index['version'] != '0.6' or index['entites'] != [entry['id'] for entry in entities]:
        raise ValueError('Archive FFXIV 0.6 incompatible.')
    aliases = load_json(paths['appellations.json'])['appellations']
    legacy_entry_limit = sum(len(row['entites']) for row in aliases)
    old_candidates = load_json(paths['candidats_mysteres.json'])['entites']
    migration = load_json(paths['migration_v05.json'])
    print('Vérification des tables du jeu…', flush=True)
    version_index = VERSIONS.index(version)
    applied_versions = VERSIONS[:version_index + 1]
    lore_releases = [RELEASES[revision] for revision in applied_versions if revision in RELEASES]
    checksums = TABLES.copy()
    for sources, _ in lore_releases:
        checksums.update(sources)
    has_articles = version_index >= VERSIONS.index(ARTICLE_VERSION)
    has_audit = version_index >= VERSIONS.index(AUDIT_VERSION)
    has_filters = version_index >= VERSIONS.index(FIRST_FILTER_VERSION)
    if has_filters:
        checksums.update(FILTER_TABLES)
    if has_audit:
        checksums.update(AUDIT_TABLES)
    if PEOPLES_VERSION in applied_versions:
        checksums.update(CLAN_TABLES)
    tables = load_tables(table_directory, download, checksums=checksums)
    history = load_history(table_directory / 'patches', download) if has_audit else None
    entities, merged, past_names, names_report = refine_names(entities, aliases, tables, engine.norm)
    positions = {entry['id']: i for i, entry in enumerate(entities)}
    mapping = np.array([positions[merged.get(i, i)] for i in migration['entites']], dtype=np.int32)
    redirects = {old: merged.get(current, current) for old, current in migration['redirections_identifiants'].items()}
    redirects.update(merged)

    matrix, coverage, report, proofs, walk = recalculate(engine, paths, entities, mapping, tables)
    old_words = load_json(paths['heritage_v05/index.json'])['termes']
    if version_index >= VERSIONS.index(CORPUS_CORRECTION_VERSION):
        old_positions = {label: i for i, label in enumerate(old_words)}
        excluded_corpus_pairs = {tuple(sorted((old_positions[a], old_positions[b]))) for a, b in EXCLUDED_CORPUS_LINKS}
        corrected, _, correction_report, _, _ = recalculate(
            engine, paths, entities, mapping, tables, excluded_corpus_pairs=excluded_corpus_pairs,
        )
        # Only publish the reviewed pairs. Changing graph traversal can affect unrelated neighbors.
        for a, b in excluded_corpus_pairs:
            i, j = mapping[a], mapping[b]
            matrix[i, j] = matrix[j, i] = corrected[i, j]
        report['ambiguousCorpusRelationsRemoved'] = correction_report['ambiguousCorpusRelationsRemoved']
    offered = set(load_json(paths['heritage_v05/candidats_mysteres.json']))
    eligible = {int(mapping[i]) for i, word in enumerate(old_words) if word in offered}
    candidates = [e['id'] for i, e in enumerate(entities) if i in eligible and e['libelle_fr_confirme']
                  and coverage[i]['documents'] >= 3 and np.count_nonzero(matrix[i] >= 5000) >= 6
                  and np.count_nonzero(matrix[i] >= 8000) >= 2]
    if not candidates or not np.array_equal(matrix, matrix.T) or not np.all(matrix.diagonal() == 10000):
        raise ValueError('Matrice ou sélection de mystères FFXIV incompatible.')
    retired = sorted({merged.get(i, i) for i in old_candidates} - set(candidates))
    if lore_releases:
        print('Calcul des liens du lore FFXIV…', flush=True)
        previous_entity_count = len(entities)
        previous_relation_count = len(proofs)
        for _, entries in lore_releases:
            new_entities, new_aliases, matrix, walk, lore_proofs = extend_lore(
                engine, entities, aliases, matrix, walk, tables, entries)
            entities.extend(new_entities)
            aliases.extend(new_aliases)
            proofs.extend(lore_proofs)
        report['loreEntries'] = len(entities) - previous_entity_count
        report['loreRelations'] = len(proofs) - previous_relation_count

    filter_data = {}
    if has_filters:
        legacy_entry_limit = max(legacy_entry_limit, sum(len(row['entites']) for row in aliases))
        aliases, previous_aliases = retire_job_abbreviations(entities, aliases, tables, engine.norm)
        legacy_profiles = load_json(paths['heritage_v05/fiches_v04.json'])
        expansions = catalogue_expansions(entities, candidates, tables, legacy_profiles, proofs, engine.norm,
                                          include_vocabulary=version != FIRST_FILTER_VERSION)
        if has_audit:
            contexts = list(ARTICLE_CONTEXTS) if has_articles else []
            for revision in applied_versions:
                contexts.extend(EXPANSION_REVISIONS.get(revision, ()))
            expansions, audit_rows = audit_expansions(entities, candidates, aliases, tables, history, legacy_profiles,
                                                       expansions, proofs, paths['heritage_v05/sources/documents.jsonl.gz'],
                                                       engine.norm, extra_contexts=contexts)
        filter_data = {'expansions': expansions,
                       'previousAliases': [{key: row[key] for key in ('id', 'normalise', 'entites')}
                                           for row in previous_aliases]}

    catalogue = {
        'entities': [{key: entry[key] for key in ('id', 'libelle_fr', 'type', 'libelle_fr_confirme')}
                     for entry in entities],
        'aliases': [{key: row[key] for key in ('id', 'normalise', 'entites')} for row in aliases],
        'candidates': candidates, 'redirects': redirects,
        'previousLabels': past_names, 'previousEntryLimit': legacy_entry_limit, 'previousCandidates': retired,
        **filter_data,
    }
    if has_articles:
        matrix, audit_rows, report['articleMerges'] = merge_article_variants(catalogue, matrix, audit_rows, tables, engine.norm)
    if version_index >= VERSIONS.index(GRAND_COMPANY_VERSION):
        audit_rows = prefer_grand_company_labels(catalogue, audit_rows, engine.norm)
    if PEOPLES_VERSION in applied_versions:
        matrix, audit_rows, report['clanMerges'] = retire_clan_variants(catalogue, matrix, audit_rows, tables, engine.norm)
    if version_index >= VERSIONS.index(JOB_ACTION_VERSION):
        retired_actions = retire_job_actions(catalogue, entities, tables, legacy_profiles, engine.norm)
        audit_rows = [row for row in audit_rows if row[0] not in retired_actions]
        report['retiredJobActions'] = len(retired_actions)
    for revision in applied_versions:
        for label, forms, reference in REFERENCE_FORMS.get(revision, ()):
            add_reference_forms(catalogue, tables, engine.norm, label, forms, reference)
    if has_filters:
        expansions = catalogue['expansions']
        report['retiredJobAbbreviations'] = len(previous_aliases)
        report['expansionMysteries'] = {group['id']: len(group['candidates']) for group in expansions}
        report['classifiedMysteries'] = len({identifier for group in expansions for identifier in group['candidates']})
        if version != FIRST_FILTER_VERSION:
            report['classifiedEntries'] = len({identifier for group in expansions for identifier in group['entries']})
    if has_audit:
        report.update(expansionHistory={'source': HISTORY_REVISION, 'hashes': HISTORY_HASHES},
                      expansionAudit=dict(Counter(row[5] for row in audit_rows)))

    values = matrix[np.triu_indices(len(matrix), 1)].astype('<u2').tobytes()
    manifest = write_bundle(output, version, catalogue, values)
    entities, candidates, retired = (catalogue[key] for key in ('entities', 'candidates', 'previousCandidates'))
    original_candidates = {catalogue['redirects'].get(i, i) for i in old_candidates}
    result = {'source': REVISION, 'tableHashes': checksums, 'version': manifest['version'],
              'entityCount': len(entities), 'confirmedFrenchLabels': sum(e['libelle_fr_confirme'] for e in entities),
              'candidateCount': len(candidates), 'oldCandidateCount': len(old_candidates),
              'newCandidates': len(set(candidates) - original_candidates),
              'retiredCandidatesRestorable': len(retired), 'data': manifest,
              **names_report, **report}
    report_path.parent.mkdir(parents=True, exist_ok=True)
    if has_audit:
        write_audit(report_path.with_name('ffxiv-extensions.csv'), audit_rows)
        write_unassigned(report_path.with_name('ffxiv-rattachements-a-confirmer.csv'), audit_rows)
    report_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    report_path.with_name('ffxiv-relations-verifiees.json').write_text(
        json.dumps(proofs, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({key: value for key, value in result.items() if key != 'canonicalLabels'}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', required=True, type=Path)
    parser.add_argument('--tables', type=Path, default=ROOT / '.cache/ffxiv-tables')
    parser.add_argument('--download-tables', action='store_true')
    parser.add_argument('--version', choices=VERSIONS, default=VERSIONS[-1])
    parser.add_argument('--output', type=Path, default=ROOT / 'public/ffxiv/data')
    parser.add_argument('--report', type=Path, default=ROOT / 'test-results/ffxiv-refinement.json')
    args = parser.parse_args()
    refine(args.source, args.tables, args.output, args.report, args.download_tables, version=args.version)
