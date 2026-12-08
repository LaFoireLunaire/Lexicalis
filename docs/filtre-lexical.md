# Filtre lexical et rapprochement avec Cémantix

Cette version conserve le modèle `frWac_no_postag_phrase_500_cbow_cut10.bin`, ses 500 dimensions et ses vecteurs normalisés Float32. Elle conserve un ensemble commun pour les propositions acceptées et les mots admissibles au classement, avec une sélection distincte pour les mots mystères. Ces règles décrivent le mode Proximité ; Motus réutilise ses formes de référence.

## Propositions acceptées

Les nouvelles propositions doivent appartenir au vocabulaire de référence du fichier `ranking`. Les pluriels, féminins d’adjectifs et conjugaisons qui en ont été écartés sont maintenant refusés avant l’ajout d’un essai. La dernière proposition valide et la sauvegarde restent inchangées. Les noms féminins comme `frappe` ou `offensive`, les mots de référence terminés par s comme `temps`, et les lectures autonomes révisées comme `jouée` restent admis.

Les anciens vecteurs sont conservés uniquement pour reprendre les parties et afficher les essais historiques. Il n’y a pas de suppression par suffixe, de conversion automatique au singulier ou de remplacement par un autre vecteur.

Une entrée dans `rankingExclusions` écarte une forme du classement, des nouvelles propositions et du tirage. Le navigateur conserve son vecteur pour relire les essais historiques.

Les caractères autorisés, accents et graphies restent inchangés. Les noms propres ne sont pas transformés en minuscules. Les exclusions révisées, notamment `http`, `https`, `nbsp` et `cedex`, restent prioritaires. Le modèle n’est ni remplacé ni modifié pour faire correspondre un exemple Cémantix.

Le fichier `config/vocabulary-overrides.json` ajoute aussi des termes sportifs révisés tels que `scorer`, `dunk`, `jab` et `maul`. Deux homographes sont explicitement reconnus : `jouée`, nom d’architecture identifié par Morphalou, et `tamponnais`, gentilé distinct de la conjugaison de tamponner. Ces ajouts ne deviennent pas automatiquement des mystères.

## Classement et indices

Le fichier `ranking` contient les indices des mots pouvant participer au top 1 000 :

1. Les lemmes de Lexique ayant une lecture NOM, ADJ, VER, ADV ou ONO : noms, adjectifs, verbes, adverbes et onomatopées. Les homographes sont conservés dès qu’une de ces lectures existe, même si d’autres lignes sont grammaticales.
2. Les ajouts manuels révisés.
3. Le complément orthographique absent du socle Lexique. Le filtre y écarte les flexions relevées par Morphalou sans lemme de même graphie, ainsi que certaines formes que Grammalecte reconnaît uniquement comme flexions de graphies admises.

Cette politique conserve les infinitifs, les adverbes et les composés. Elle retire notamment des pluriels, féminins et conjugaisons qui occupaient des places supplémentaires. Les formes non sélectionnées sont refusées à la saisie ; seules leurs lignes déjà enregistrées dans une ancienne partie conservent leur température et peuvent afficher une progression absente.

Les lemmes uniquement grammaticaux, tels que `les`, `sans`, `lui-même` ou `celui-là`, ne sont plus admis par le seul fait que Lexique les donne comme lemmes. `on` et `car` ont aussi une lecture nominale, `mais` une lecture adverbiale et `quoi` des lectures ADJ/ONO : ils restent admis. La règle porte sur les lectures lexicales, sans liste d’exclusion construite à partir d’un top donné.

Les lemmes ajoutés uniquement par Morphalou restent dans le stockage de préparation ; ils ne sont pas automatiquement admis à la saisie ni au classement. L’essai d’une union intégrale des lexiques introduisait des variantes supplémentaires et donnait un résultat moins proche du top « frappe » que la sélection conservatrice. Morphalou sert donc aussi à reconnaître les flexions du complément, plutôt qu’à remplir sans distinction le classement.

Les indices proviennent exactement du même classement, sans dévoiler la réponse. Les calculs de températures restent `100 × cosinus`, avec accumulation en double précision sur les vecteurs Float32 et aucun arrondi avant le tri. L’ordre des égalités reste inchangé.

## Nouveaux mots mystères

La sélection s’appuie sur les lignes de Lexique remplissant toutes ces conditions :

- Nom singulier ou de graphie invariable ; adjectif masculin singulier ou invariant ; verbe à l’infinitif explicitement identifié par Lexique.
- Graphie égale au lemme, de 4 à 16 caractères, sans apostrophe ni trait d’union.
- `max(freqlemfilms2, freqlemlivres) >= 2`, ou fréquence wordfreq française large de Zipf ≥ 3 (environ une occurrence par million).
- Présence dans le vocabulaire et dans le classement exportés.

Une réponse peut être un nom féminin, comme `frappe`. Les verbes à l’infinitif peuvent être tirés. Les conjugaisons restent refusées à la saisie ; les adverbes restent des voisins et des propositions, sans être ajoutés aux nouveaux mystères. Le seuil utilise à la fois les films et les livres : `virtuel`, exclu par l’ancien seuil films ≥ 5, peut désormais être choisi.

Ces seuils sont des choix explicites de Lexicalis pour varier les réponses courantes et couvrir les usages techniques et web. La fréquence multi-corpus complète les livres et films sans abaisser globalement leur seuil. Les champs de nombre vides de Lexique sont admis pour les lemmes de référence, ce qui inclut notamment `palais`, `confus` et `acquis` ; les lignes explicitement plurielles restent exclues. La ressource officielle Cémantix ne publie pas son propre seuil de fréquence.

## Sauvegardes et cache

Les sauvegardes du même espace vectoriel sont reprises par les noms des mots. Les essais, indices et dernière ligne sont conservés ; les rangs sont recalculés. Une ancienne forme exclue reste visible dans l’historique, mais ne peut plus être soumise à nouveau. Un ancien mot mystère qui sort de la nouvelle sélection reste jouable jusqu’au terme de sa partie, avec la progression 1 000. Il ne revient pas dans les nouveaux tirages.

Le navigateur vérifie également les tailles, SHA-256, indices, doublons et appartenance des mystères au classement. La liste `ranking` fait partie du cache IndexedDB et de son empreinte. Le passage à la saisie stricte conserve les fichiers, leurs empreintes et la version du validateur : les vecteurs déjà en cache sont réutilisés. Une mise à jour ultérieure ne télécharge que les fichiers modifiés : les blobs antérieurs dont les tailles et SHA-256 correspondent sont réutilisés et le nouvel ensemble est validé avant remplacement atomique du cache. Un échec de mise à jour préserve l’ancien cache et la sauvegarde. Les trois ressources historiques restent lisibles pour les anciennes fixtures et les déploiements compatibles.

## Sources reproductibles

Morphalou 3.1 provient du CSV remis en forme dans `GuillaumePressiat/lemmatisr`, révision `d60ff950b8129b3f17c6bfc054d6d8a3b4c030ce`. Son SHA-256 est `0fad4fb3ad0418d60f94787251692144ebd6071f5032ee98bde72636e445da6e`. Les fichiers de documentation et de licence sont également épinglés et vérifiés.

La ressource est attribuée à l’ATILF, au CNRS et à l’Université de Lorraine sous LGPL-LR. Le CSV compressé original du miroir, sa documentation, sa licence et la notice des transformations sont distribués séparément dans le site, avec les références dans le manifeste. Ils ne sont pas chargés pendant le jeu. Les contributions de Lexique conservent leur attribution CC BY-SA 4.0 et celles de Grammalecte leur notice MPL 2.0.

## Références et limites

La préparation et la comparaison des classements sont enregistrées dans [canonical-filter.json](references/canonical-filter.json). Ce rapport précède le refus à la saisie ; ses nombres de mots acceptés décrivent l’ancienne politique. Les contrôles de saisie stricte sont dans [strict-forms.json](references/strict-forms.json).

Export historique de la saisie stricte `729e14c930c1f43a0834957a` : **60 147 mots acceptés et retenus pour le classement**, **93 608 vecteurs stockés**, **9 526 mystères**. Les anciens vecteurs restent identiques bit pour bit pour la reprise des parties. Le champ `acceptedCount` indique le nombre de propositions autorisées ; `count` décrit le stockage.

| Mesure | Avant | Après |
| --- | ---: | ---: |
| Mots acceptés de la liste « frappe » | 957 / 1 000 | 983 / 1 000 |
| Mots communs avec le top « frappe » | 875 / 1 000 | 956 / 1 000 |
| Écart moyen absolu de progression sur les 1 000 mots « frappe », absence comptée à 0 | 56,765 | 23,515 |
| Écart moyen absolu de progression sur les 38 propositions hors réponse de « virtuel » | 70,816 | 38,974 |
| Températures « virtuel » identiques au centième | 39 / 39 | 39 / 39 |

Les 956 mots communs ne signifient pas 956 rangs identiques : seulement 29 positions correspondent exactement sur cette liste. La préparation ne lit pas les références Cémantix et ne force aucun score.

La référence « frappe » contient les 1 000 mots fournis par le propriétaire pour une partie terminée. Le modèle original reproduit leur ordre relatif, mais les ensembles retenus pour les classements diffèrent encore. Le fichier de référence est lu uniquement par le comparateur ; il n’intervient jamais dans la préparation des filtres ou des vecteurs.

La référence « virtuel » contient 39 températures et progressions transcrites d’une capture plus ancienne. Les températures sont contrôlées au centième ; les écarts de progression restent rapportés. Ces références ne suffisent pas à identifier le filtre privé de Cémantix ni à prouver une identité globale des modèles.

## Historique de mots mystères fourni le 30 novembre 2026

La liste fournie contient 101 mots distincts en incluant `frappe`. L’ancienne sélection n’en retenait que 79, bien que les 101 soient déjà admis à la saisie. Elle omettait 12 infinitifs, trois graphies invariables au champ de nombre vide et sept termes sous le seuil films/livres. Elle contredit donc une lecture restrictive des règles publiées de Cémantix comme limitant les réponses aux seuls noms et adjectifs.

La sélection est corrigée avec les catégories et fréquences ci-dessus, sans importer cet historique dans le générateur. L’historique sert uniquement au comparateur [compare_mysteries.py](../scripts/compare_mysteries.py). La fréquence complémentaire provient du fichier français large de wordfreq 3.1.1, SHA-256 `6f16cd80b9b66c5698ed002becea83ae30d0584c3205f1cf01714ad562c00c8b`. Les attributions complètes et le fichier source original sont inclus dans le paquet et le manifeste ; le navigateur ne les télécharge pas pendant une partie.

L’export de cette étape est `cf54af6148419d77a5d01e4f` : **16 143 réponses possibles**, avec les mêmes **60 147 mots admis** et les mêmes vecteurs/classements que l’étape précédente. Les **101 mots de référence** sont tirables, contre 79 auparavant. Les 9 526 anciens candidats restent tous tirables. Le [rapport détaillé](references/mystery-calibration.json) donne les 22 réintégrations et leurs raisons. Il ne prouve pas une identité avec le filtre officiel.

La mise à jour des vraies données a été testée dans un Worker avec IndexedDB natif et cache HTTP désactivé : une seule liste de **95 000 octets** téléchargée, aucun retéléchargement des **187 216 000 octets** de vecteurs, sauvegarde et dernière proposition conservées. Les contrôles de taille et SHA-256 s’appliquent aux ressources réutilisées ; les normes sont vérifiées avant de valider la nouvelle entrée. Un fichier nouveau corrompu laisse l’ancien cache et la sauvegarde intacts.

## Validation sur « piège » — 1er décembre 2026

Le [rapport détaillé](references/piege-filter.json) compare la nouvelle liste fournie aux vraies données avant et après ajustement. Les 1 000 mots sont présents dans le modèle original vérifié, qui reproduit exactement leur ordre relatif. Cela ne signifie pas que son top 1 000 brut est identique : le vocabulaire admissible doit encore être filtré.

La règle de catégories Lexique ci-dessus retire 260 lemmes uniquement grammaticaux du classement et de la saisie. Trois lectures autonomes révisées sont ajoutées : `psychologisant`, adjectif présent directement dans Grammalecte 7.5, distinct de `psychologiser` ; `gadgétisation` et `décadrage`, noms répertoriés comme lemmes par Morphalou 3.1. Cet ajout ne réadmet pas globalement les participes ni les formes fléchies.

L’export courant `db4c4853823f052f0ca28c0d` contient **59 890 mots acceptés**, avec les mêmes **93 608 vecteurs** et **16 143 mystères**. Les 101 réponses historiques restent tirables. Le vocabulaire physique, les vecteurs, les mystères et le fichier de migration restent identiques bit pour bit.

| Mesure | Avant cet ajustement | Après |
| --- | ---: | ---: |
| Mots acceptés de la liste « piège » | 997 / 1 000 | 1 000 / 1 000 |
| Mots communs avec le top « piège » | 985 / 1 000 | 990 / 1 000 |
| Positions exactement identiques sur « piège » | 166 | 166 |
| Écart absolu moyen de progression sur les 1 000 mots « piège », absence à 0 | 6,325 | 3,761 |
| Mots communs avec le top « frappe » | 956 / 1 000 | 957 / 1 000 |
| Écart absolu moyen de progression sur les 1 000 mots « frappe », absence à 0 | 23,515 | 23,022 |
| Écart absolu moyen de progression sur les 38 propositions hors réponse de « virtuel » | 38,974 | 37,421 |
| Températures « virtuel » identiques au centième | 39 / 39 | 39 / 39 |

Les 990 mots communs ne sont donc pas 990 positions identiques. Les écarts restants sont conservés dans le rapport. Des mots tels que `corps-à-corps`, `téléporteur` ou `assertivité` restent admis : leur absence de la référence ne suffit pas à justifier leur exclusion. Trois références ne permettent toujours pas d’identifier exactement le filtre privé de Cémantix.

La transition réelle depuis l’export précédent ne télécharge que le nouveau classement de **352 455 octets**. Les vecteurs restent en cache, la partie et la dernière proposition sont conservées. Une ancienne ligne `les` reste visible après migration ; une nouvelle saisie de cette forme est refusée sans modifier la sauvegarde.

## Corrections ciblées sur « répression » — 2 décembre 2026

La nouvelle [référence de 1 000 mots](references/cemantix-repression.txt) est comparée dans [repression-filter.json](references/repression-filter.json). Tous les mots sont présents dans le modèle original vérifié, dans le même ordre relatif au sein de cette liste. Aucune température serveur n’est fournie ; cet accord ne prouve pas une identité officielle du modèle ni du filtre.

Quatorze lectures autonomes sont ajoutées explicitement dans `config/vocabulary-overrides.json` : `antiautoritaire`, `antigrève`, `armatole`, `atimie`, `blanquiste`, `guesdiste`, `laïciste`, `mapuche`, `marxisation`, `prédélinquant`, `régnicole`, `réitérant`, `stigmatisant` et `victimation`. Toutes possèdent une entrée de nom commun ou d’adjectif dans Morphalou 3.1. `réitérant` et `stigmatisant` sont également des adjectifs directement inscrits dans Grammalecte 7.5, distincts de leur seule lecture de participe présent. L’ajout de leur graphie de référence ne réadmet pas automatiquement les pluriels, féminins ni conjugaisons.

La préparation complète accepte désormais **59 904 mots**, avec les mêmes **93 608 vecteurs** et **16 143 mystères**. Les quatorze vecteurs étaient déjà présents pour la préparation ou les reprises ; aucun vecteur n’a été ajouté ou recalculé différemment. Le vocabulaire physique, les mystères et les fichiers de migration restent identiques. Les ajouts n’étendent pas la sélection des nouveaux mystères.

| Mesure sur « répression » | Avant | Après |
| --- | ---: | ---: |
| Mots de référence acceptés | 978 / 1 000 | 992 / 1 000 |
| Mots communs entre les tops 1 000 | 949 | 949 |
| Positions exactement identiques | 25 | 25 |
| Écart absolu moyen de progression, absence du top comptée à 0 | 20,830 | 20,466 |

L’admission s’améliore sans augmenter l’intersection des tops : les nouveaux voisins en font sortir d’autres, dans une liste de taille fixe. Les résultats des références « piège », « frappe » et « virtuel » restent identiques à ceux de l’étape précédente, dont les 39 températures au centième pour « virtuel ». Les 101 mystères historiques restent tirables.

Les huit autres mots absents de l’export restent écartés en attendant une révision lexicale indépendante : `françafricain`, `laogai`, `pasdaran`, `partidaire`, `bakufu`, `zaraguina`, `djemaa` et `kémaliste`. Les mots français supplémentaires du top Lexicalis ne sont pas supprimés au seul motif qu’ils manquent à cette référence. Le générateur ne lit toujours aucune référence Cémantix pour établir ses filtres ou ses rangs.

La migration réelle depuis l’export précédent ne télécharge que le nouveau classement de **352 535 octets**. Les **187 216 000 octets** de vecteurs sont réutilisés ; la partie Proximité, sa dernière proposition et la partie Motus restent conservées. Les quatorze ajouts sont acceptés dans le navigateur, tandis que treize exemples de simples flexions restent refusés sans modifier la sauvegarde. Motus réutilise le classement commun : les neuf ajouts normalisés de 6 à 10 lettres portent ses propositions à **34 548**, avec les mêmes **11 313 mystères** et les mêmes règles.

## Corrections ciblées sur « apte » — 3 décembre 2026

La nouvelle [référence de 1 000 mots](references/cemantix-apte.txt) est comparée dans [apte-filter.json](references/apte-filter.json). Tous les mots sont présents dans le modèle original vérifié, dans le même ordre relatif au sein de la liste fournie. Cela ne signifie pas que le top brut du modèle est identique au top Cémantix. Aucune température serveur n’est fournie.

Deux adjectifs de référence sont ajoutés explicitement : `qualifiant` et `structurant`. Grammalecte 7.5 les contient directement (`qualifiant/F.` et `structurant/F.`) et Morphalou 3.1 les identifie comme des lemmes adjectivaux autonomes. Lexique383 les analyse seulement comme participes présents de `qualifier` et `structurer`, ce qui expliquait leur refus. L’ajout de ces lectures adjectivales suit la politique déjà retenue pour `réitérant` et `stigmatisant`, sans admission générale des participes présents ou de leurs flexions.

La préparation complète accepte désormais **59 906 mots**, avec les mêmes **93 608 vecteurs** et **16 143 mystères**. Les deux vecteurs étaient déjà stockés ; le vocabulaire physique, les vecteurs, les listes de mystères et les fichiers de compatibilité restent identiques. Aucun ancien mot accepté n’est retiré.

| Mesure sur « apte » | Avant | Après |
| --- | ---: | ---: |
| Mots de référence acceptés | 998 / 1 000 | 1 000 / 1 000 |
| Mots communs entre les tops 1 000 | 974 | 974 |
| Positions exactement identiques | 131 | 131 |
| Écart absolu moyen de progression, absence du top comptée à 0 | 8,125 | 8,105 |

Les résultats des quatre références précédentes restent identiques, dont les 39 températures au centième de « virtuel ». Les 101 mystères historiques restent tirables. L’admission de tous les mots de la liste ne suffit pas à rendre les classements identiques ; les voisins supplémentaires ne sont pas supprimés au seul motif qu’ils manquent à cette référence.

La migration réelle ne télécharge que le nouveau classement de **352 547 octets**. Les vecteurs restent en cache, la partie Proximité et sa dernière proposition sont conservées, ainsi que la partie Motus. Les deux adjectifs sont acceptés dans le navigateur ; douze exemples de féminins, pluriels et conjugaisons restent refusés sans modifier les essais ni la sauvegarde. Le classement partagé ajoute aussi `qualifiant`, de 10 lettres, aux propositions de Motus : **34 549 propositions normalisées**, avec les mêmes **11 313 mystères** et les mêmes règles.

## Formes de référence révélées par « accueil »

Huit entrées attestées par Morphalou sont admises en proposition et au classement. Il s’agit de `aidant`, `catéchète`, `certifiant`, `déchèterie`, `facilitant`, `médicosocial`, `préinscrire` et `socioéducatif`. Leurs vecteurs figurent déjà dans l’export.

Grammalecte permet de détecter les pluriels, les accords et les formes de verbes réguliers que Morphalou ne connaît pas. Le filtre s’applique aux graphies du seul complément orthographique et exige que chaque analyse les rattache à une forme admise. Une entrée directe, un lemme Morphalou ou une exception validée prime sur ce signal. Six graphies déjà admises sont protégées après relecture de leurs emplois, notamment `ailière`, `référente` et `végane`. Le classement écarte **331 flexions**, dont `podcastez`, `sitographies` et `téléprocédures`.

| Mesure sur les 1 000 mots fournis pour « accueil » | Avant | Après |
| --- | ---: | ---: |
| Mots acceptés | 935 | 943 |
| Mots communs entre les tops 1 000 | 886 | 902 |
| Positions identiques | 73 | 63 |
| Écart absolu moyen de progression, en comptant les absents à 0 | 51,104 | 44,233 |

Le générateur calcule son classement à partir des ressources lexicales et des vecteurs. La liste fournie sert à la comparaison hors ligne. Les tests de reprise chargent le classement de **350 640 octets**, réutilisent les vecteurs en cache et restaurent les anciens essais, y compris les flexions qui sont maintenant écartées à la saisie dans les deux modes.

## Formes de référence révélées par « blessure »

Les formes `auscitain`, `biarrot`, `nigelle`, `noma`, `pathie`, `psore`, `renvoyeur`, `strapping` et `synovectomie` sont admises en proposition et au classement. Morphalou 3.1 les identifie toutes comme des lemmes autonomes. Grammalecte 7.5 contient aussi `nigelle` directement. Il analyse `sédaté` uniquement comme participe passé de `sédater`, dont frWaC ne fournit pas de vecteur. La correction écarte `sédaté` des nouvelles propositions et conserve son vecteur pour retrouver les essais enregistrés.

Le modèle original reproduit l’ordre relatif des 1 000 entrées fournies. La comparaison ci-dessous utilise l’export avant et après correction. [Référence de « blessure »](references/cemantix-blessure.txt)

| Mesure sur « blessure » | Avant | Après |
| --- | ---: | ---: |
| Mots de référence acceptés | 985 | 994 |
| Mots communs entre les tops 1 000 | 985 | 986 |
| Positions identiques | 343 | 151 |
| Écart absolu moyen de progression, en comptant les absents à 0 | 6,867 | 6,607 |

L’export `efdf7ef44ca7304d043bef0e` admet **59 591 formes**. Les fichiers de vocabulaire, des vecteurs et des mystères ont les mêmes tailles et empreintes SHA-256 que ceux de l’export précédent. Le cache réutilise donc les vecteurs et charge le classement mis à jour de **350 686 octets**. Motus utilise également cette liste et compte **34 388 propositions normalisées**.

## Formes de référence révélées par « enregistrement »

Vingt-six lemmes attestés par Morphalou 3.1 entrent dans le vocabulaire jouable, dont `jukebox`, `coarticulation`, `requêter`, `sampleur` et `préampli`. Leurs vecteurs figurent déjà dans l’export.

Le filtre du complément orthographique utilise désormais les règles de participes passés réguliers de Grammalecte 7.5. Il écarte 51 formes reconnues uniquement comme des flexions de verbes jouables, dont `dézippé`, `monitoré` et `réétalonné`. `prérempli` est conservé comme graphie de référence pour l’usage adjectival, par exemple dans « formulaire prérempli ».

| Mesure sur les 999 mots distincts fournis pour « enregistrement » | Avant | Après |
| --- | ---: | ---: |
| Mots de référence acceptés | 956 | 982 |
| Mots communs entre les tops 1 000 | 853 | 861 |
| Positions identiques | 12 | 12 |
| Écart absolu moyen de progression, en comptant les absents à 0 | 70,874 | 66,362 |

`spectroscopie` et `spectroscopique` donnent respectivement 16,14 °C et 23,18 °C face à `enregistrement`. Leurs rangs dans le vocabulaire jouable reflètent les ajouts et retraits autour d’eux. [Référence de « enregistrement »](references/cemantix-enregistrement.txt)

L’export `3a5efa17e51364376eebbcf6` admet **59 566 formes** et **16 143 mystères**. Le nouveau classement pèse **350 531 octets** et réutilise les vecteurs en cache. Motus réutilise ce vocabulaire avec **34 370 propositions normalisées**.
