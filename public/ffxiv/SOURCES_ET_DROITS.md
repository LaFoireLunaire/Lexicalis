# Sources et droits — migration 0.6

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
