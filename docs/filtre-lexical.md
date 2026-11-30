# Filtre lexical et rapprochement avec Cémantix

Cette version conserve le modèle `frWac_no_postag_phrase_500_cbow_cut10.bin`, ses 500 dimensions et ses vecteurs normalisés Float32. Elle distingue trois ensembles : les propositions acceptées, les voisins classés et les mots mystères. Il reste un seul mode de jeu.

## Propositions acceptées

Le socle Lexique et les propositions déjà validées par Grammalecte sont conservés. Les formes comme les pluriels et conjugaisons gardent leur température et peuvent être proposées. Les lemmes minuscules de Morphalou 3.1, de trois caractères ou plus et possédant un vecteur original valide, élargissent le vocabulaire.

Les caractères autorisés, accents et graphies restent inchangés. Les noms propres ne sont pas transformés en minuscules. Les exclusions révisées, notamment `http`, `https`, `nbsp` et `cedex`, restent prioritaires. Le modèle n’est ni remplacé ni modifié pour faire correspondre un exemple Cémantix.

Le fichier `config/vocabulary-overrides.json` ajoute aussi des termes sportifs révisés tels que `scorer`, `dunk`, `jab` et `maul`. Deux homographes sont explicitement reconnus : `jouée`, nom d’architecture identifié par Morphalou, et `tamponnais`, gentilé distinct de la conjugaison de tamponner. Ces ajouts ne deviennent pas automatiquement des mystères.

## Classement et indices

Le fichier `ranking` contient les indices des mots pouvant participer au top 1 000 :

1. Les lemmes de Lexique, toutes catégories grammaticales confondues.
2. Les ajouts manuels révisés.
3. Le complément orthographique absent du socle Lexique, sauf si Morphalou le connaît uniquement comme forme fléchie sans lemme de même graphie.

Cette politique conserve les infinitifs, les adverbes et les composés. Elle retire notamment des pluriels, féminins et conjugaisons qui occupaient des places supplémentaires. Lorsqu’une forme reste acceptée mais n’est pas sélectionnée pour le classement, elle conserve sa température et n’affiche pas de progression.

Les lemmes ajoutés uniquement par Morphalou élargissent les propositions ; ils n’intègrent pas tous automatiquement le classement. L’essai d’une union intégrale des lexiques introduisait des variantes supplémentaires et donnait un résultat moins proche du top « frappe » que la sélection conservatrice. Morphalou sert donc aussi à reconnaître les flexions du complément, plutôt qu’à remplir sans distinction le classement.

Les indices proviennent exactement du même classement, sans dévoiler la réponse. Les calculs de températures restent `100 × cosinus`, avec accumulation en double précision sur les vecteurs Float32 et aucun arrondi avant le tri. L’ordre des égalités reste inchangé.

## Nouveaux mots mystères

La sélection s’appuie sur les lignes de Lexique remplissant toutes ces conditions :

- Nom singulier, ou adjectif masculin singulier ou invariant.
- Graphie égale au lemme, de 4 à 16 caractères, sans apostrophe ni trait d’union.
- `max(freqlemfilms2, freqlemlivres) >= 2`.
- Présence dans le vocabulaire et dans le classement exportés.

Une réponse peut être un nom féminin, comme `frappe`. Les verbes et adverbes restent des voisins et des propositions, mais ne sont plus tirés comme nouveaux mystères. Le seuil utilise à la fois les films et les livres : `virtuel`, exclu par l’ancien seuil films ≥ 5, peut désormais être choisi.

Ce seuil est un choix explicite de Lexicalis pour varier les réponses courantes. La ressource officielle Cémantix ne publie pas son propre seuil de fréquence.

## Sauvegardes et cache

Les sauvegardes du même espace vectoriel sont reprises par les noms des mots. Les essais, indices et dernière ligne sont conservés ; les rangs sont recalculés. Un ancien mot mystère qui sort de la nouvelle sélection reste jouable jusqu’au terme de sa partie, avec la progression 1 000. Il ne revient pas dans les nouveaux tirages.

Le navigateur vérifie également les tailles, SHA-256, indices, doublons et appartenance des mystères au classement. La liste `ranking` fait partie du cache IndexedDB et de son empreinte. Une mise à jour nécessite un premier téléchargement des données correspondantes ; les actualisations suivantes réutilisent le cache validé. Les trois ressources historiques restent lisibles pour les anciennes fixtures et les déploiements compatibles.

## Sources reproductibles

Morphalou 3.1 provient du CSV remis en forme dans `GuillaumePressiat/lemmatisr`, révision `d60ff950b8129b3f17c6bfc054d6d8a3b4c030ce`. Son SHA-256 est `0fad4fb3ad0418d60f94787251692144ebd6071f5032ee98bde72636e445da6e`. Les fichiers de documentation et de licence sont également épinglés et vérifiés.

La ressource est attribuée à l’ATILF, au CNRS et à l’Université de Lorraine sous LGPL-LR. Le CSV compressé original du miroir, sa documentation, sa licence et la notice des transformations sont distribués séparément dans le site, avec les références dans le manifeste. Ils ne sont pas chargés pendant le jeu. Les contributions de Lexique conservent leur attribution CC BY-SA 4.0 et celles de Grammalecte leur notice MPL 2.0.

## Références et limites

Les résultats et contrôles sont enregistrés dans [canonical-filter.json](references/canonical-filter.json).

Export `729e14c930c1f43a0834957a` : **93 608 propositions**, **60 147 formes retenues pour le classement**, **9 526 mystères**. Les 84 700 anciennes propositions sont conservées et tous leurs vecteurs sont identiques bit pour bit.

| Mesure | Avant | Après |
| --- | ---: | ---: |
| Mots acceptés de la liste « frappe » | 957 / 1 000 | 983 / 1 000 |
| Mots communs avec le top « frappe » | 875 / 1 000 | 956 / 1 000 |
| Écart moyen absolu de progression sur les 1 000 mots « frappe », absence comptée à 0 | 56,765 | 23,515 |
| Écart moyen absolu de progression sur les 38 propositions hors réponse de « virtuel » | 70,816 | 38,974 |
| Températures « virtuel » identiques au centième | 39 / 39 | 39 / 39 |

Les 956 mots communs ne signifient pas 956 rangs identiques : seulement 29 positions correspondent exactement sur cette liste. La préparation ne lit pas les références Cémantix et ne force aucun score.

La référence « frappe » contient les 1 000 mots fournis par le propriétaire pour une partie terminée. Le modèle original reproduit leur ordre relatif, mais les ensembles retenus pour les classements diffèrent encore. Le fichier de référence est lu uniquement par le comparateur ; il n’intervient jamais dans la préparation des filtres ou des vecteurs.

La référence « virtuel » contient 39 températures et progressions transcrites d’une capture plus ancienne. Les températures sont contrôlées au centième ; les écarts de progression restent rapportés. Ces deux références ne suffisent pas à identifier le filtre privé de Cémantix ni à prouver une identité globale des modèles.
