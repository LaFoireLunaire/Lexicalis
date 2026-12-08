# Références Cémantix fournies par le propriétaire

`cemantix-virtuel.csv` transcrit les **39 lignes entièrement visibles** d’une capture de partie terminée fournie dans la conversation le 26 novembre 2026. Le mot trouvé est **virtuel**. La date de l’édition de Cémantix n’est pas confirmée par la capture du jeu.

La première colonne numérique de la capture est le numéro d’essai ; elle n’est pas utilisée dans la comparaison. Les températures affichées à deux décimales sont transcrites avec un point décimal dans le CSV. La progression est le nombre à droite de la température. La ligne « carte », partiellement coupée en bas de l’image, est volontairement omise.

Ces valeurs sont des observations fournies par l’utilisateur, pas des résultats calculés par Lexicalis. Elles ne servent ni à inventer des scores ni à ajuster arbitrairement le moteur. Aucun serveur de Cémantix n’a été interrogé pour les obtenir.

Après export des **vraies données vérifiées**, depuis la racine du dépôt et avec `.venv` activé :

```sh
python scripts/compare_temperatures.py \
  --manifest public/data/manifest.json \
  --references docs/references/cemantix-virtuel.csv
```

La comparaison avec le modèle original vérifié a maintenant été exécutée : **39 paires comparées, aucun mot manquant, 39 températures identiques au centième**. Voir `virtuel-original-model.json`. La plus grande différence entre le cosinus brut et la valeur affichée sur la capture est 0,004953 °C, compatible avec l’arrondi à deux décimales.

Le rapport historique `virtuel-filtered-vocabulary.json` distingue l’export initial de 61 091 mots : 36 paires comparables, 3 mots exclus par Lexique383 (`multijoueur`, `cyborg`, `customisation`), aucun écart de température au-delà de la tolérance et 35 rangs différents. Par exemple, `ordinateur` vaut 39,53 °C dans les deux versions, mais sa progression valait 986 dans cet export Lexicalis contre 984 sur la capture. Ne pas modifier les scores pour masquer cette différence. Les rangs sont sensibles au filtrage du vocabulaire ; les écarts de température sont un indice plus direct pour l’hypothèse du modèle. Un accord sur cette seule partie, même avec ses 39 propositions, ne prouverait pas une identité officielle ou globale avec Cémantix.

`vector-cache.json` conserve les contrôles du cache IndexedDB du 27 novembre 2026 : dix scénarios sur fixtures, les 34 contrôles d’interface, deux parcours avec les vraies données et le test du paquet dans une iframe sur un autre site local. Les mesures distinguent le premier chargement de l’actualisation avec cache. Elles proviennent de Chromium sur la machine cloud, sans mesure de débit Internet ni appareil Android physique ; les empreintes des deux modules du chargeur identifient le code mesuré.

`vocabulary-expansion.json` conserve les contrôles du 28 novembre 2026 : passage de 61 091 à 84 700 propositions, 5 006 mystères inchangés, comparaison bit pour bit de tous les anciens vecteurs et validation des 39 paires sur le nouveau vocabulaire. Les anciens trois mots manquants sont désormais présents. Les températures sont identiques au centième et les 38 rangs non triviaux restent différents de Cémantix. Le rapport inclut la provenance du correcteur, ses empreintes, les exemples acceptés/refusés, les contrôles de migration et les mesures locales du nouveau paquet.

`classic-only.json` conserve les contrôles du retour au seul mode Classique du 29 novembre 2026 : identité et ressources inchangées, suppression des variantes et nettoyage de leurs données de navigateur avec conservation de la partie classique et de son cache.

## Top 1 000 « frappe » — 30 novembre 2026

`cemantix-frappe.txt` transcrit exactement les 1 000 mots distincts fournis par le propriétaire, réponse comprise, dans leur ordre. La date et le numéro de la partie ne sont pas confirmés. Le fichier ne fournit pas de températures serveur. Son SHA-256 est `63b77649896c08b1668bd932a17450d8ecab7afd7724c171a4a3abfc842bb44b`. Il sert uniquement à la comparaison hors ligne, jamais à générer les vecteurs, les rangs ou une liste blanche. Les résultats du filtre publié sont conservés dans `canonical-filter.json` et expliqués dans [le document du filtre](../filtre-lexical.md).

## Historique de mots mystères — 30 novembre 2026

`cemantix-mysteries.txt` transcrit les 101 mots distincts fournis par le propriétaire, `frappe` compris. Présentée comme les 100 derniers mots, la liste regroupe `frappe` et `casque` dans sa première cellule. Aucune date d’édition n’est déduite de son ordre. Elle comporte notamment 12 infinitifs, des homographes lexicalisés et des graphies invariables. Elle sert à mesurer la couverture du tirage après préparation, jamais de liste blanche. Le rapport figure dans `mystery-calibration.json`.

## Top 1 000 « piège » — analyse du 1er décembre 2026

`cemantix-piege.txt` reprend les **1 000 mots distincts** fournis par le propriétaire pour une partie terminée, de `piège` à `maffieux`, dans leur ordre. Les fins de ligne Windows CRLF sont converties en LF et un saut de ligne final est ajouté ; les mots sont inchangés. Le SHA-256 est `779eccfab727de357229b14844dc343dd1b7d638df22eb4a4783892db81bd4cf`. La date et le numéro de l’édition ne sont pas vérifiés. Aucune température serveur n’est fournie.

Le [rapport de comparaison](piege-filter.json) distingue l’ordre relatif des mots dans le modèle original, l’admission des propositions et l’appartenance au top 1 000 exporté. Il conserve les mesures avant/après sur « piège », « frappe » et « virtuel ». Les trois lectures autonomes ajoutées sont justifiées par les ressources lexicales ; la sélection des lemmes Lexique repose sur leurs catégories, avec conservation des homographes lexicaux. Le générateur ne lit aucune de ces références.

```sh
python scripts/compare_rankings.py \
  --manifest public/data/manifest.json \
  --reference docs/references/cemantix-piege.txt --target piège
```

## Liste de voisins « répression » — 2 décembre 2026

`cemantix-repression.txt` transcrit les **1 000 mots distincts**, réponse comprise, fournis dans la conversation, de `répression` à `violemment`, dans leur ordre. Les espaces et tabulations entourant les mots sont retirés ; un mot par ligne et un saut de ligne final sont conservés. Le SHA-256 est `18bb1bb8dc189e76fae82f80e31cd2150fc0477b75313d67f6a068d42b28c790`. L’édition est présentée par le propriétaire comme celle du jour ; sa date et son numéro ne sont pas vérifiés indépendamment. Aucune température serveur n’est fournie.

Le [rapport de correction](repression-filter.json) distingue l’ordre relatif dans le modèle original, l’admission des propositions et l’appartenance au top 1 000. Les quatorze ajouts ont chacun une lecture autonome attestée dans les ressources lexicales vérifiées. Le modèle et les vecteurs sont conservés ; les simples flexions ne sont pas réadmises par ces ajouts. La préparation ne lit pas cette référence, qui n’est ni une liste blanche ni une liste noire.

```sh
python scripts/compare_rankings.py \
  --reference docs/references/cemantix-repression.txt --target répression
```

## Liste de voisins « apte » — 3 décembre 2026

`cemantix-apte.txt` reprend les **1 000 mots distincts**, réponse comprise, du fichier fourni par le propriétaire dans la conversation, d’`apte` à `sensé`, dans leur ordre. Seules les fins de ligne sont normalisées en LF et un saut de ligne final est ajouté ; les graphies restent inchangées. Le SHA-256 du fichier fourni est `49c5208b23ef5e81d6f90861f2cd7bf69edcce1d26cf3afc9d052da797fe05b7` ; celui de la transcription est `8cf5aec9b6f8bbc4867d524abbff44dd8937564cda6fefb5ea5d237f52cbe776`. Le mot est présenté comme celui du jour ; la date et le numéro de l’édition ne sont pas vérifiés indépendamment. Aucune température serveur n’est fournie.

Le [rapport de correction](apte-filter.json) compare l’ordre relatif dans le modèle original, l’admission des propositions et les tops 1 000. `qualifiant` et `structurant` sont ajoutés pour leur lecture adjectivale autonome, attestée directement dans Grammalecte 7.5 et comme lemme dans Morphalou 3.1. Le générateur ne lit pas cette référence ; les simples flexions ne sont pas automatiquement réadmises.

```sh
python scripts/compare_rankings.py \
  --reference docs/references/cemantix-apte.txt --target apte
```

## Liste de voisins « blessure » — 5 décembre 2026

La liste transcrit les 1 000 entrées fournies par le propriétaire, de `blessure` à `médecin`, dans leur ordre. Les espaces et tabulations autour des mots sont retirés. Le fichier contient un mot par ligne et se termine par un saut de ligne. Son SHA-256 est `7e1dd49a9fe7842ded6756362fa21428ff5671735e63bf2fd7af31be188d5ee9`. Elle sert à la comparaison hors ligne. [Classement fourni pour « blessure »](cemantix-blessure.txt)

```sh
python scripts/compare_rankings.py \
  --reference docs/references/cemantix-blessure.txt --target blessure
```

## Liste de voisins « enregistrement » — 8 décembre 2026

La liste fournie compte 1 000 lignes, dont deux occurrences de `presse-papier`. La transcription conserve la première occurrence et l’ordre des 999 graphies distinctes. La ligne `spectroscopie` figure telle qu’elle a été fournie. Le fichier a pour SHA-256 `3fff3d9115ea332f2291b8c3fac2222ed4f77d9d94553f14758a2e85ec0269a4`. Il sert à la comparaison hors ligne. [Classement fourni pour « enregistrement »](cemantix-enregistrement.txt)

```sh
python scripts/compare_rankings.py \
  --reference docs/references/cemantix-enregistrement.txt --target enregistrement
```
