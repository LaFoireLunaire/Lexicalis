# Sources et droits — Lexicalis FFXIV

## Révision 0.23

Les rattachements des races et des peuples utilisent les tables des races, des clans et des sociétés, ainsi que les quêtes, le carnet d’exploration et les notices de donjons. La table des clans identifie les deux entrées Raen et Xaela. [Table des races](https://github.com/xivapi/ffxiv-datamining/blob/5d45773d35a859bf2ea25c20616554cb508bc5ae/csv/fr/Race.csv) · [Table des clans](https://github.com/xivapi/ffxiv-datamining/blob/5d45773d35a859bf2ea25c20616554cb508bc5ae/csv/fr/Tribe.csv) · [Relevé des extensions](https://github.com/LaFoireLunaire/Lexicalis/blob/main/docs/references/ffxiv-extensions.csv)

## Révision 0.22

Les deux appellations françaises du Val d’Aurum proviennent de la fiche du donjon et du nom de son territoire. Les liens de Galuf Baldesion s’appuient sur le Codex et les dialogues de Heavensward. [Nom du donjon](https://github.com/xivapi/ffxiv-datamining/blob/5d45773d35a859bf2ea25c20616554cb508bc5ae/csv/fr/ContentFinderCondition.csv#L7) · [Règles et sources des liens](https://github.com/LaFoireLunaire/Lexicalis/blob/main/scripts/ffxiv_lore.py)

## Révision 0.21

Les nouveaux liens de lore et les appellations s’appuient sur les textes français et anglais du jeu. Les quêtes datent notamment Haldrath, le Quatrième fléau et les Larmes de Lenté. Le Codex, le carnet d’exploration et les notes de Bozja documentent les autres rapprochements. [Règles et références des liens](https://github.com/LaFoireLunaire/Lexicalis/blob/main/scripts/ffxiv_lore.py) · [Relevé des extensions](https://github.com/LaFoireLunaire/Lexicalis/blob/main/docs/references/ffxiv-extensions.csv)

## Révision 0.14

Les variantes d’article sont vérifiées dans les titres d’instance, les noms de lieu et les notices du jeu. L’objectif 6305 de la Tour de Syrcus nomme Amon, dont l’entrée de bestiaire 2821 date de la mise à jour 2.3. [Références des fusions](https://github.com/LaFoireLunaire/Lexicalis/blob/main/scripts/ffxiv_article_aliases.py) · [Objectifs d’instance](https://github.com/xivapi/ffxiv-datamining/blob/5d45773d35a859bf2ea25c20616554cb508bc5ae/csv/fr/InstanceContentTextData.csv#L811) · [Relevé actuel des extensions](https://github.com/LaFoireLunaire/Lexicalis/blob/main/docs/references/ffxiv-extensions.csv)

## Révision 0.13

L’audit des extensions rapproche les tables du jeu et l’historique communautaire des mises à jour à partir des identifiants des entrées. Le relevé inclut les sources retenues et les rattachements qui restent à confirmer. [Relevé de la version 0.13](https://github.com/LaFoireLunaire/Lexicalis/blob/cb0d8d34f848b42e9c81e9b02ed002aed41cfefa/docs/references/ffxiv-extensions.csv) · [Historique des mises à jour](https://github.com/xivapi/ffxiv-datamining-patches/tree/d6397410fa051a8a35827c6b7f97fc59dd00d5e5)

## Révision 0.12

Le rattachement des propositions reprend les références de la révision 0.11. Le champ `Expansion` fournit aussi la période des quêtes de société. Les termes historiques rattachés directement au lexique sont enregistrés dans le script de génération. [Table des sociétés](https://github.com/xivapi/ffxiv-datamining/blob/5d45773d35a859bf2ea25c20616554cb508bc5ae/csv/fr/BeastTribe.csv) · [Rattachements du lexique](https://github.com/LaFoireLunaire/Lexicalis/blob/main/scripts/ffxiv_filters.py)

## Révision 0.11

Les sigles des classes et des jobs proviennent des lignes localisées de la table `ClassJob`. Le tirage par extension s’appuie sur les rattachements des fiches du lexique, les conditions d’accès des contenus, les territoires et les placements du jeu au commit de référence. [Table des classes et jobs](https://github.com/xivapi/ffxiv-datamining/blob/5d45773d35a859bf2ea25c20616554cb508bc5ae/csv/fr/ClassJob.csv) · [Conditions d’accès des contenus](https://github.com/xivapi/ffxiv-datamining/blob/5d45773d35a859bf2ea25c20616554cb508bc5ae/csv/fr/ContentFinderCondition.csv)

## Révision 0.10

Les liens des lieux s’appuient sur les noms et coordonnées du jeu, le carnet d’exploration, les dialogues de quêtes, le Codex et les notes de Bozja au commit de référence. Les appellations anglaises proviennent des mêmes lignes des tables localisées. [Carnet d’exploration](https://github.com/xivapi/ffxiv-datamining/blob/5d45773d35a859bf2ea25c20616554cb508bc5ae/csv/fr/Adventure.csv) · [Quête « Devoir de guérison »](https://github.com/xivapi/ffxiv-datamining/blob/5d45773d35a859bf2ea25c20616554cb508bc5ae/csv/fr/quest/010/JobWhm500_01084.csv) · [Notes de Bozja](https://github.com/xivapi/ffxiv-datamining/blob/5d45773d35a859bf2ea25c20616554cb508bc5ae/csv/fr/MYCWarResultNotebook.csv)

## Révision 0.9

Les ajouts sur Ul’dah utilisent les quêtes françaises, le Codex du jeu et les récits des canalisations sildiennes au commit de référence. Les appellations anglaises s’appuient sur la ligne correspondante du récit. [Quête « L’idée de Nanamo »](https://github.com/xivapi/ffxiv-datamining/blob/5d45773d35a859bf2ea25c20616554cb508bc5ae/csv/fr/quest/029/StmBdb107_02968.csv) · [Récit français](https://github.com/xivapi/ffxiv-datamining/blob/5d45773d35a859bf2ea25c20616554cb508bc5ae/csv/fr/VVDNotebookContents.csv#L15-L18) · [Récit anglais](https://github.com/xivapi/ffxiv-datamining/blob/5d45773d35a859bf2ea25c20616554cb508bc5ae/csv/en/VVDNotebookContents.csv#L15-L17)

## Révision 0.8

Les nouveaux noms et liens du lore s’appuient sur les textes français du jeu au même commit de référence, notamment le Codex, le carnet d’exploration, les récits des donjons à embranchements et les notices de défis. Le paquet public contient le catalogue et les températures calculées. [Exports du jeu au commit de référence](https://github.com/xivapi/ffxiv-datamining/tree/5d45773d35a859bf2ea25c20616554cb508bc5ae/csv/fr)

## Révision 0.7

La révision reprend les profils, les contextes et les provenances de la v0.6. Les corrections s’appuient sur les noms et identifiants localisés, les placements de la table `Level`, les tables de classe et d’action, les recettes et les notices de défis du même commit `xivapi/ffxiv-datamining`. Le paquet public contient le catalogue lexical et les températures calculées. [Exports du jeu au commit de référence](https://github.com/xivapi/ffxiv-datamining/tree/5d45773d35a859bf2ea25c20616554cb508bc5ae)

## Migration 0.6

La v0.6 réutilise les représentations, contextes d’identifiants, vecteurs et provenances de la v0.5. Elle n’a effectué ni nouvelle collecte ni nouvel entraînement. Le manifeste `heritage_v05/MANIFEST.json` fige les fichiers effectivement utilisés.

Les métadonnées des documents hérités sont dans `heritage_v05/sources/documents.jsonl.gz` : URL, titre, langue, famille de source, ligne logique/table, révision et empreinte. Les sources sont les [Archives de Gubal](https://archives-de-gubal.fr/wiki/Bienvenue_sur_le_Wiki_FFXIV-LORE), [Console Games Wiki](https://ffxiv.consolegameswiki.com/wiki/), [Gamer Escape](https://ffxiv.gamerescape.com/), [XIVAPI](https://v2.xivapi.com/), les [exports xivapi/ffxiv-datamining](https://github.com/xivapi/ffxiv-datamining) et les [guides officiels FR](https://fr.finalfantasyxiv.com/jobguide/battle/).

Les décisions éditoriales d’identité utilisent les contenus déjà collectés, notamment les articles et passages du Codex suivants :

- [G’raha Tia](https://ffxiv.consolegameswiki.com/wiki/G%27raha_Tia?oldid=1570400) : nom court, nom complet et titre de l’Exarque.
- [Ysayle](https://ffxiv.consolegameswiki.com/wiki/Ysayle?oldid=1589542) : pseudonyme Lady Iceheart, distinct de la primordiale Shiva.
- [Emet-Selch](https://ffxiv.consolegameswiki.com/wiki/Emet-Selch?oldid=1564550) : nom personnel Hades et titre Emet-Selch.

Les noms/sigles de classes et jobs, noms localisés, races/clans et flexions attestées sont reliés par identifiants de tables du jeu au commit figé dans `heritage_v05/config/versions_sources.json`. Les corrections de types et leurs lignes sources figurent dans `config/regles_entites.json`.

Les sources publiques ne sont pas assimilées à une cession des droits des textes du jeu ou des contributeurs. Le dépôt de données ne déclare pas de licence générale dans ses métadonnées ; les métadonnées MediaWiki de Gubal et Console Games Wiki n’en déclaraient pas non plus. Gamer Escape indiquait Attribution-ShareAlike sans version précise. Les droits et conditions applicables restent ceux des sources et de Square Enix. Aucune licence globale ouverte des corpus n’est inventée.

La livraison ne contient ni articles ni dialogues intégraux, ni images ou caches bruts téléchargés. Elle contient les descriptions du lexique fourni par l’utilisateur, des séquences d’identifiants, représentations transformées, vecteurs, mesures et provenances. Les poids préentraînés E5 ne sont pas inclus ; seuls les vecteurs calculés en v0.5 et leurs agrégations sont réutilisés. Ces précautions ne présument aucune autorisation de republier des caches bruts ni d’utiliser commercialement les contenus sources.

FINAL FANTASY XIV et ses matériels restent associés à SQUARE ENIX et à leurs ayants droit. Lexicalis est un projet non officiel.
