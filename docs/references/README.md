# Références Cémantix fournies par le propriétaire

`comparison-mode.json` conserve la validation du troisième mode Comparaison : scores et rangs des deux modèles sur la même cible, copie initiale sans modifier les parties sources, sauvegardes et cache, affichage mobile et iframe. Aucun modèle ni vocabulaire supplémentaire n’est créé. Voir le [fonctionnement du mode Comparaison](../mode-comparaison.md).

`semantic-mode.json` décrit le prototype Sens du 29 novembre 2026, ses 21 paires choisies avant calcul, ses premiers voisins, sa couverture, les contrôles des deux sauvegardes et les mesures réelles locales. Il compare deux variantes de Lexicalis ; ce n’est pas une nouvelle référence Cémantix ni un benchmark humain de qualité sémantique. Voir la [méthode et les limites](../mode-sens.md).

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
