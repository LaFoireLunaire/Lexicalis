# Validation — données réelles et parcours de jeu

## État initial — 26 novembre 2026

Le jeu est opérationnel dans l’environnement cloud avec le **modèle original demandé**, sans substitution, réduction de dimensions ou quantification :

- **61 091 mots jouables**, **5 006 mots mystères**, **500 dimensions Float32**.
- Export reproductible : `972a8d09039d8c3879abe870`.
- Vecteurs : **122 182 000 octets**, soit **116,52 Mio**, avant compression de transport.
- Chargement, propositions, températures négatives, sauvegarde/reprise, victoire et consultation des 1 000 voisins vérifiés dans Chromium sur ordinateur et en émulation Pixel 7.

Le serveur de développement a été relancé après la publication de l’environnement. Les téléchargements qui étaient refusés en 403 fonctionnent maintenant. Le script complet d’installation (dépendances, téléchargement vérifié et export) a été exécuté puis a réutilisé les fichiers valides. Plusieurs exports ont produit le même identifiant. Les fichiers d’assets sont publiés atomiquement et le manifeste en dernier.

## Origine et intégrité

Modèle : `frWac_no_postag_phrase_500_cbow_cut10.bin`, Jean-Philippe Fauconnier, French Word Embeddings (2015), CC BY 3.0. Téléchargement depuis l’URL HTTPS indiquée par l’auteur, **1 081 991 entrées** dans le binaire d’origine.

- MD5 publié par l’auteur et vérifié : `14da334ef867fec69a086cd6b4805609`.
- SHA-256 du fichier reçu : `8ec240bf8270138f5bb29232cf93e3f44060a42cacec57b702dbe2dbf67d7976`.
- Lexique383 : MD5 vérifié contre ses métadonnées officielles sur HTTPS ; SHA-256 `637ba37a767a66679c48371d673ece50cbf541b49a4e40e598963d4f3fbce52b`.
- Chaque asset exporté possède un SHA-256 vérifié par le navigateur, ainsi qu’un contrôle des tailles, des index et des normes.

Les attributions CC BY 3.0 et CC BY-SA 4.0 sont affichées dans le jeu et conservées dans le manifeste. Les originaux et les exports volumineux sont ignorés par Git ; `public/data/` est à conserver dans le snapshot de l’environnement ou à régénérer après un clone.

## Comparaison avec la capture Cémantix « virtuel »

Sur les **39 propositions entièrement visibles** fournies par le propriétaire, le calcul `100 × cosinus` sur les vecteurs originaux reproduit **39 températures sur 39 exactement au centième**. Aucun mot n’est absent du modèle original. L’écart maximal entre le score brut et la valeur arrondie affichée sur la capture est de 0,004953 °C.

Exemples :

| Proposition | Capture | Calcul brut, arrondi au centième |
| --- | ---: | ---: |
| virtuel | 100,00 | 100,00 |
| ordinateur | 39,53 | 39,53 |
| avatar | 36,02 | 36,02 |
| univers | 35,34 | 35,34 |
| jeu | 33,09 | 33,09 |

Le [rapport complet du modèle original](references/virtuel-original-model.json) est produit par `scripts/compare_source_model.py`. Il compare les températures **avant tout filtrage**. Cet accord appuie expérimentalement le choix du modèle et de la formule sur cet échantillon ; il ne constitue pas une confirmation officielle ni une preuve couvrant tous les mots.

### Différences du vocabulaire jouable

Le [rapport de l’export filtré](references/virtuel-filtered-vocabulary.json) distingue :

- **36 paires comparables**, aucun écart de température au-delà de la tolérance de 0,011 °C.
- **3 mots exclus par Lexique383** : `multijoueur`, `cyborg`, `customisation`. Ils existent dans le modèle original mais ne sont pas acceptés dans cet export.
- **35 rangs non triviaux différents**. Le mot mystère conserve 1 000. Exemple : « ordinateur » conserve 39,53 °C, mais sa progression vaut **986** dans Lexicalis contre **984** dans Cémantix.

Ces écarts de rang sont attendus avec un vocabulaire différent et restent visibles dans le rapport. Aucune conversion arbitraire de la température ou correction destinée à reproduire artificiellement les rangs de la capture n’est appliquée. Le comparateur de l’export retourne **1**, conformément à ces différences connues ; ce contrôle ne doit pas être présenté comme passé intégralement.

## Tests et mesures

- **13 tests JavaScript** du moteur passent : classement non arrondi, égalités déterministes, cosinus, accents, saisies, doublons, indices, tirage, sauvegardes et fins de partie.
- **10 tests Python** passent : export/reprise et réparation des assets corrompus, normalisation, binaire/gzip, filtrage, intégrité, modèles tronqués, comparateurs du modèle original et de l’export, références vides.
- **34 contrôles Chromium sur fixtures** passent : Worker, intégrité, parcours, largeurs de 320 à 1 024 px, CORS, iframe et stockage indisponible. Les données synthétiques restent exclusivement dans les tests. Les nouveaux contrôles vérifient aussi le récapitulatif, les erreurs/doublons, la reprise, le défilement avec 80 propositions, le classement fixe par température malgré une ancienne préférence chronologique, l’interpolation effective de la barre, l’absence de répétition des anciennes animations et la réduction des mouvements. Les lignes du dernier mot et de la liste partagent les mêmes quatre cellules et dimensions ; la validation native, la densité de 8 px par cellule et le résultat de victoire raccourci sont aussi contrôlés.
- **Deux parcours sur données réelles** passent : ordinateur et émulation Pixel 7 avec ralentissement CPU ×4 demandé à Chromium. Chaque parcours charge les vrais assets, propose quatre mots, reprend la partie après actualisation et trouve le mystère ; les 1 000 voisins et l’absence de dépassement horizontal sont vérifiés. Le mot contrôlé du test est « abandonner », appartenant au véritable ensemble des mystères.

Les [mesures enregistrées](references/real-runtime.json) sont indicatives, réalisées sur le serveur local de cette machine cloud :

| Mesure | Résultat |
| --- | ---: |
| Préparation d’une partie, moteur Node | 142 ms |
| Réponse d’une proposition, moteur Node | 0,41 ms |
| RSS du processus Node après chargement | 175,77 Mio |
| Page prête, navigateur ordinateur | 2 582 ms |
| Page prête, navigateur mobile émulé | 3 178 ms |
| Dernière proposition, aller-retour interface ordinateur | 102 ms |
| Dernière proposition, aller-retour interface mobile émulée | 140 ms |

Le test a aussi relevé un intervalle maximal de la boucle principale de 174 ms sur ordinateur et 383 ms en émulation mobile, pendant le chargement et le parcours. Ce n’est pas une mesure de fréquence d’images ni une garantie de fluidité. La mémoire Node inclut le processus entier et ne représente pas la mémoire d’un navigateur Android. Le débit local ne représente pas un téléchargement Internet de 116,52 Mio.

Les scripts reproductibles sont `scripts/benchmark.mjs`, `scripts/smoke-real-data.mjs`, `scripts/compare_source_model.py` et `scripts/compare_temperatures.py`. Les rapports de référence sont conservés dans ce dossier ; les captures des tests sont dans `test-results/`.

## Cache après actualisation (27 novembre 2026)

Le chargeur conserve désormais les trois ressources validées dans IndexedDB. À l’ouverture suivante, il recontrôle le manifeste en ligne puis lit la copie locale si son identité correspond, en vérifiant encore ses tailles et SHA-256. Le contrôle complet des normes est réutilisé uniquement pour les mêmes octets déjà validés, avec la même version du validateur. Les vecteurs et les calculs restent inchangés.

Le [rapport du cache](references/vector-cache.json) conserve les contrôles et les mesures du paquet réellement construit, avec les **61 091 vecteurs**. Les durées incluent l’activation du champ de saisie ; le premier chargement inclut aussi l’écriture du cache.

| Parcours local | Premier chargement | Actualisation avec cache | Requêtes de données à l’actualisation |
| --- | ---: | ---: | ---: |
| Ordinateur Chromium | 2 117 ms | 846 ms | 0 |
| Pixel 7 émulé, CPU ×4 | 1 856 ms | 985 ms | 0 |

Dans les deux parcours, le manifeste est redemandé, les **122 182 000 octets de vecteurs** ne sont plus demandés au réseau, les quatre propositions sont restaurées et les températures sont conservées. La victoire et les 1 000 voisins passent toujours. Ces mesures sont indicatives, sur serveur local cloud ; elles ne représentent ni le débit Internet ni un téléphone physique.

- **10 contrôles du cache** passent dans de vrais Workers Chromium avec IndexedDB natif et cache HTTP désactivé : premier chargement, reprise sans téléchargement, réparation après corruption, changement de version, changement de hash avec identifiant conservé, validateur obsolète, stockage refusé, quota insuffisant, ressource réseau corrompue et vecteur non normalisé malgré un SHA-256 valide.
- **34 contrôles d’interface** passent toujours, sur fixtures synthétiques exclusivement.
- Le paquet et toutes ses empreintes sont vérifiés. Son intégration dans une iframe sur un **autre site local** reprend la partie après actualisation, recontrôle le manifeste et ne demande aucune des trois ressources de données. Les styles isolés et le remplissage de la fenêtre sont aussi vérifiés.

Commandes : `npm run test:cache`, `npm run test:browser`, puis construction du paquet et `node scripts/test-release.mjs CHEMIN_DU_PAQUET`. Le cache reste facultatif et peut être supprimé ou refusé par le navigateur, notamment en iframe ; le jeu revient alors au chargement réseau. Le premier téléchargement reste nécessaire et le manifeste continue d’être consulté en ligne.

## Élargissement du vocabulaire (28 novembre 2026)

Le [rapport de l’élargissement](references/vocabulary-expansion.json) décrit l’export `e43c03d27a94564b3a9dc812` : **84 700 propositions**, dont **23 609 supplémentaires**, et **les mêmes 5 006 mots mystères**. Le modèle frWaC original, ses 500 dimensions et ses vecteurs Float32 sont conservés.

Le socle Lexique383 reste intégralement accepté. Les propositions supplémentaires sont validées avec le dictionnaire français classique Grammalecte 7.5 et Spylls 0.1.7, ou avec une correction manuelle justifiée. Les sources `.aff`, `.dic` et leur notice proviennent de la révision `836d7c2032167880e639a1fe522748733e528c2d` de `wooorm/dictionaries` et sont contrôlées par SHA-256. Les règles excluent les variantes de casse, la décomposition automatique des composés, les élisions productives et les nouvelles entrées de moins de trois caractères. Les ajouts et exclusions explicites sont dans `config/vocabulary-overrides.json`.

Contrôles sur les vraies données :

- Les **61 091 anciens vecteurs sont identiques bit pour bit** après réindexation. Tous les anciens mots restent présents.
- La liste ordonnée des **5 006 mystères est inchangée**. Les nouveaux termes ne deviennent pas des réponses possibles.
- Les 39 propositions de la capture « virtuel » sont maintenant disponibles : **39 températures identiques au centième**, aucun écart au-delà de la tolérance ; les 38 rangs non triviaux restent différents de la capture Cémantix.
- `blog`, `smartphone`, `monojoueur`, `cyborg`, `customisation`, `courriels`, `sushis`, `webcams` et les autres exemples du rapport sont acceptés. `the`, `and`, `etre`, `ecole`, `france`, `google`, `www`, `h` et `qu'il` sont refusés.
- Les vecteurs occupent **169 400 000 octets, soit 161,55 Mio**. Le paquet complet fait environ 174 Mo, sources et notices comprises. Ces sources ne sont pas téléchargées au démarrage du jeu.

Les sauvegardes de l’ancien export sont migrées à l’aide de son vocabulaire historique vérifié. Les nouvelles sauvegardes conservent aussi les noms des mots et un identifiant de l’espace vectoriel ; elles peuvent ainsi suivre une renumérotation sans changer de cible ni renuméroter les essais. Une ressource historique corrompue ou incohérente bloque la reprise et préserve la sauvegarde ; un nouvel essai réutilise les vecteurs déjà mis en cache. Les scores d’un autre espace vectoriel ne sont pas repris.

Validation : **22 tests Python**, **18 tests du moteur**, **38 contrôles d’interface**, **10 contrôles du cache** et **6 parcours de migration dans de vrais Workers et IndexedDB** passent. Le paquet, toutes ses empreintes et son intégration sur un autre site local sont vérifiés. Les deux parcours sur les vraies données passent aussi :

| Parcours local | Premier chargement | Actualisation avec cache | Requêtes de données après actualisation |
| --- | ---: | ---: | ---: |
| Ordinateur Chromium | 2 079 ms | 858 ms | 0 |
| Pixel 7 émulé, CPU ×4 | 2 524 ms | 1 017 ms | 0 |

Les mesures proviennent du serveur local cloud, sans mesure de débit Internet ni appareil physique. Ce filtre ne constitue pas une révision humaine exhaustive : certaines flexions rares et certains homographes de noms propres peuvent rester jouables. Les données du correcteur et sa notice sont publiées séparément sous MPL 2.0 ; les crédits et la licence complète sont accessibles depuis le pied de page.

## Deux modes — 29 novembre 2026

Le mode **Classique** garde l’export `e43c03d27a94564b3a9dc812`, les mêmes vecteurs, températures, mots jouables et mystères. Le mode **Sens (expérimental)** ajoute l’identité `9af2edde36a8979c09b91402`. Il effectue une étape de lissage avec WOLF et les flexions non ambiguës de Lexique, sur les mêmes vecteurs partagés. Sa recette de **1 238 212 octets** relie directement **9 841 mots**, dont **2 203 des 5 006 mystères**. Les [règles et limites](mode-sens.md) et le [rapport comparatif](references/semantic-mode.json) sont conservés dans le dépôt.

La chaîne de préparation utilisée par l’environnement et GitHub Pages a été exécutée entièrement : source WOLF et licence épinglées et vérifiées, export classique inchangé, puis complément reproductible. Le mode classique reste le choix initial, et une sauvegarde distincte est conservée pour chaque mode.

Les **23 tests du moteur** et **25 tests Python** passent. Les nouveaux contrôles comparent le calcul creux aux cosinus des vecteurs modifiés explicitement, vérifient toutes les normes contre les vecteurs originaux avant la mise en cache, l’isolation des identités, la sélection des relations et la conservation des assets classiques. Les **38 contrôles d’interface**, **10 contrôles du cache** et **6 scénarios de reprise du vocabulaire** passent toujours.

Les **10 parcours dédiés aux modes**, dans de vrais Workers et IndexedDB, vérifient les bascules, les deux sauvegardes, les essais, les indices, la dernière ligne, la victoire, le cache du complément, la réparation d’une corruption, le retour au Classique après une erreur, le stockage refusé et un ancien HTML encore en cache. Le sélecteur n’entraîne pas de débordement à 320, 390 et 1 440 px.

Sur les vraies données, ordinateur et mobile émulé reproduisent les scores du moteur Node, reprennent les deux parties et permettent une victoire dans Sens sans modifier Classique. Une actualisation du mode Sens redemande le manifeste, mais ne redemande ni les vecteurs ni le complément après mise en cache. Les mesures locales consignées dans le rapport comprennent le contrôle initial complet des normes ; elles ne représentent ni un téléphone physique ni un téléchargement Internet.

Les 21 paires comparatives montrent des améliorations sur certains synonymes et des limites persistantes : « voiture / automobile » passe de 46,99 à 75,75, « chien / animal » passe de 50,08 à 48,22 et « chaud / froid » reste à 75,98. Cet échantillon descriptif ne prouve pas une meilleure qualité globale et ne constitue pas une nouvelle référence Cémantix.

## Mode Comparaison — 29 novembre 2026

Le troisième mode affiche les températures et progressions des deux modèles pour le même mystère et un seul historique. Son premier accès copie la partie ouverte sans modifier la source ; il conserve ensuite sa propre sauvegarde. Les données Classique `e43c03d27a94564b3a9dc812` et Sens `9af2edde36a8979c09b91402` restent inchangées. Aucun nouveau vecteur ni complément n’est nécessaire. Voir le [fonctionnement](mode-comparaison.md) et le [rapport de validation](references/comparison-mode.json).

Les **29 tests du moteur**, **25 tests Python**, **38 contrôles d’interface**, **10 contrôles du cache**, **6 scénarios de migration** et **19 parcours dédiés aux modes** passent. Les nouveaux contrôles couvrent la copie depuis Classique ou Sens, les états terminés, les doublons, les indices communs, les trois sauvegardes, le chargement défaillant avec copie conservée pour Réessayer, la réduction des mouvements, le défilement sur un long historique, les températures négatives et les largeurs de 320 à 1 440 px.

Les parcours sur les vrais assets, sur ordinateur et mobile émulé, retrouvent les deux températures et rangs du moteur Node pour la même proposition. Ils reprennent le troisième mode après actualisation et gagnent sans modifier les sources, puis consultent ses deux listes de 1 000 voisins. Les bascules et actualisations n’ajoutent aucune requête de vecteurs ni de recette lorsque les caches sont disponibles. Le paquet complet, son inventaire et ses empreintes passent ; l’iframe sur un autre site local confirme les mêmes résultats et les trois sauvegardes indépendantes.

## Vérifications hors des parcours automatisés

- Un **appareil Android physique**, son clavier, la mémoire disponible, le débit réel et la fluidité.
- L’hébergement statique HTTPS, ses en-têtes CORS et `frame-ancestors`, ainsi que le téléchargement initial volumineux.
- L’intégration au vrai thème de `https://lafoirelunaire.blogspot.com/`, la hauteur de l’iframe et la disponibilité du stockage tiers. Aucune page du blog n’a été modifiée ou publiée ici.
- Une validation de fidélité sur d’autres parties terminées et une révision/enrichissement du vocabulaire pour réduire les exclusions lexicales. Ne pas assimiler l’accord de 39 températures à une identité globale des classements.

La commande de préparation actuelle reconstruit les deux modes. Les originaux et exports restent ignorés par Git ; une nouvelle tâche doit réutiliser les données de l’environnement ou exécuter la chaîne de préparation documentée.
