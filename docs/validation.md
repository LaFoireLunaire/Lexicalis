# Validation — données réelles et parcours du jeu

> Les corrections issues de la comparaison sur « blessure » sont décrites dans la documentation du filtre. Les sections ci-dessous conservent les mesures des versions précédentes. [Filtre lexical](filtre-lexical.md)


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

## Retour au seul mode Classique — 29 novembre 2026

Le moteur original est conservé avec l’export `e43c03d27a94564b3a9dc812`, ses **84 700 mots**, **5 006 mystères** et les mêmes vecteurs, températures et classements. Les deux variantes expérimentales, leur sélecteur, leurs sources, leurs recettes, leurs scripts, leurs tests dédiés et leur documentation active ont été retirés. Les sources du dictionnaire orthographique utilisé pour élargir le vocabulaire restent nécessaires et sont conservées.

Le chargement nettoie uniquement les préférences, sauvegardes et entrée de cache des anciens modes. La clé `lexicalis.save.v1`, les trois ressources de jeu et l’identité de leur cache ne changent pas. Un scénario dans de vrais Workers et IndexedDB vérifie cette transition depuis un ancien HTML, avec le réseau de vecteurs rendu volontairement invalide : partie et température reprises, zéro téléchargement, empreinte classique inchangée et anciennes données supprimées.

Les **18 tests du moteur**, **22 tests Python**, **38 contrôles d’interface**, **11 contrôles du cache** et **6 parcours de migration** passent. Les vérifications du paquet et des vraies données sont consignées dans le [rapport du retour au Classique](references/classic-only.json).

## Vérifications hors des parcours automatisés

- Un **appareil Android physique**, son clavier, la mémoire disponible, le débit réel et la fluidité.
- L’hébergement statique HTTPS, ses en-têtes CORS et `frame-ancestors`, ainsi que le téléchargement initial volumineux.
- L’intégration au vrai thème de `https://lafoirelunaire.blogspot.com/`, la hauteur de l’iframe et la disponibilité du stockage tiers. Aucune page du blog n’a été modifiée ou publiée ici.
- Une validation de fidélité sur d’autres parties terminées et une révision/enrichissement du vocabulaire pour réduire les exclusions lexicales. Ne pas assimiler l’accord de 39 températures à une identité globale des classements.

La chaîne de préparation documentée reconstruit les données du seul mode Classique. Les originaux et exports restent ignorés par Git et sont réutilisés ou régénérés dans une nouvelle tâche.

## Filtre des formes de référence — 30 novembre 2026

Le [rapport du filtre](references/canonical-filter.json) décrit l’export `729e14c930c1f43a0834957a` : **93 608 propositions**, **60 147 mots admissibles au classement** et **9 526 mystères**. Les 84 700 anciennes propositions et tous leurs vecteurs sont conservés bit pour bit. La sélection des futurs mystères est limitée aux noms singuliers et adjectifs masculins singuliers, avec un seuil de fréquence combinant films et livres.

Le top « frappe » partage 956 mots avec les 1 000 fournis, contre 875 auparavant. Sur une population constante de 1 000 références, l’écart absolu moyen de progression (absence comptée à 0) passe de 56,765 à 23,515. Les 39 températures « virtuel » restent identiques au centième ; l’écart moyen de progression hors réponse passe de 70,816 à 38,974. Aucun filtre officiel ni identité globale du modèle n’est revendiqué.

Validation : 21 tests moteur JavaScript, 24 tests Python, 38 contrôles navigateur sur fixtures, 13 contrôles de cache/intégrité et 6 scénarios de migration. Les vraies données ont été testées sur ordinateur et mobile émulé, puis dans le paquet extrait sous `/Lexicalis/` et une iframe d’origine distincte. Une ancienne partie réelle de format classique avec la réponse « courir », maintenant retirée des nouveaux tirages, est reprise avec son essai, gagnée et restaurée après rechargement. Les crédits Morphalou sont affichés.

L’archive, ses CRC, ses SHA-256 et l’inventaire ont été vérifiés. Le paquet fait 204 481 600 octets, dont 187 216 000 octets de vecteurs. Le Worker ne télécharge que les quatre ressources de jeu, sans le CSV source Morphalou ; il ne redemande aucune de ces ressources après actualisation avec un cache valide. L’émulation mobile et l’iframe locale ne constituent pas un test sur un appareil Android physique ni une mesure du débit Internet du joueur.

## Refus des formes fléchies à la saisie — 30 novembre 2026

La politique `ranking-v1` admet désormais uniquement les **60 147 formes de référence** retenues pour le classement. Les **93 608 vecteurs** restent stockés pour reprendre les historiques ; les fichiers, leurs SHA-256, l’identifiant de données et la version du validateur restent identiques. La sélection des 9 526 mystères et les rangs ne changent pas. Les nombres de propositions acceptées dans les rapports précédents décrivent l’ancienne politique.

Le [rapport de saisie stricte](references/strict-forms.json) confirme le refus de `tirs`, `attaquants`, `surpuissante`, `douchez` et `étoiles` sans essai, sélection ou sauvegarde modifiés. `frappe`, `offensive`, `temps`, `jouée`, `courir`, `frapper` et `offensivement` restent admis. Une ancienne ligne contenant une forme refusée reste visible après reprise et actualisation, mais ne peut pas être proposée de nouveau.

Vérifications : 24 tests moteur, 24 tests Python, 14 contrôles de cache et 6 scénarios de migration. La transition des seules métadonnées de saisie conserve le cache sans requête de données. Le test navigateur avec les vraies données vérifie le message natif de refus, l’historique, les compteurs, la sauvegarde, l’acceptation de `attaquant` et l’actualisation sans retéléchargement. L’archive, l’extraction sous `/Lexicalis/`, les profils ordinateur/mobile émulé et l’iframe d’origine distincte ont également passé leurs contrôles.

## Ajustement sur l’historique des réponses — 30 novembre 2026

Le [rapport de calibration](references/mystery-calibration.json) compare la liste de 101 réponses transmise par le propriétaire à l’export `cf54af6148419d77a5d01e4f`. Les 101 étaient admises à la saisie ; seulement 79 pouvaient être tirées. Les 22 réintégrations comprennent 12 infinitifs, trois graphies invariables (`palais`, `confus`, `acquis`) et sept mots sous le seuil livres/films.

Les infinitifs sont désormais retenus comme candidats, les champs de nombre vides sont pris en compte pour les lemmes nominaux/adjectivaux de référence et les fréquences françaises multi-corpus de wordfreq 3.1.1 complètent Lexique. La règle générale garde le seuil livres/films à 2 et accepte aussi Zipf ≥ 3. Aucun historique de réponses n’est lu par le générateur. La couverture passe de **79/101 à 101/101**, avec **16 143 candidats** contre 9 526. Les 9 526 anciens candidats sont conservés. Le modèle, les fichiers de vocabulaire, de classement et de vecteurs sont inchangés ; les formes fléchies restent refusées.

Validation : 24 tests moteur, 25 tests Python, 38 contrôles navigateur, 15 contrôles de cache et 6 scénarios de migration. Des tirages réels contrôlés de `recruter`, `palais`, `confus`, `acquis`, `sémantique` et `stabilisation` ont été trouvés, tandis que `recrute` est refusé sans essai. La migration réelle depuis la version précédente conserve la partie et ne télécharge que la liste de mystères de 95 Ko, sans les vecteurs de 187 Mo. Les lectures réutilisées sont contrôlées par SHA-256 ; une liste corrompue ne détruit ni le cache précédent ni la sauvegarde.

Le paquet de 206 028 557 octets, les CRC et SHA-256 de son archive, l’inventaire, l’extraction sous `/Lexicalis/`, les profils ordinateur/mobile émulé et l’iframe d’origine distincte ont passé leurs contrôles. Les sources et attributions de wordfreq sont publiées, mais restent hors du chargement du jeu. Ces références ne permettent pas d’identifier exactement le filtre de Cémantix.

## Validation sur les voisins de « piège » — 1er décembre 2026

Le [rapport de comparaison](references/piege-filter.json) conserve la nouvelle référence de 1 000 mots et les mesures avant/après sur « piège », « frappe » et « virtuel ». Le modèle original contient les 1 000 mots fournis et reproduit leur ordre relatif, sans identité officielle revendiquée avec Cémantix.

Les lemmes Lexique uniquement grammaticaux sont écartés ; les homographes ayant une lecture NOM, ADJ, VER, ADV ou ONO restent admis. Trois entrées autonomes vérifiées sont ajoutées : `psychologisant`, `gadgétisation` et `décadrage`. Les formes fléchies restent refusées. L’export `db4c4853823f052f0ca28c0d` contient **59 890 propositions acceptées**, les mêmes **93 608 vecteurs** et les mêmes **16 143 mystères**. Les 101 réponses historiques restent tirables.

Le top « piège » partage **990 mots** avec la référence, contre 985 auparavant ; les 1 000 mots fournis sont acceptés. L’écart absolu moyen de progression, calculé sur les 1 000 références avec absence à 0, passe de **6,325 à 3,761**. Les positions exactement identiques restent au nombre de 166. Sur « frappe », les mots communs passent de 956 à 957 et l’écart de 23,515 à 23,022. Sur « virtuel », les 39 températures restent identiques au centième et l’écart de progression hors réponse passe de 38,974 à 37,421.

Validation : **24 tests moteur**, **26 tests Python**, **38 contrôles navigateur**, **15 contrôles de cache** et **6 scénarios de migration** passent. La transition avec les vraies données dans un Worker Chromium et IndexedDB natif ne télécharge que le nouveau classement de **352 455 octets** ; les vecteurs de **187 216 000 octets** sont réutilisés. La partie et la dernière proposition `les` restent présentes ; soumettre de nouveau cette entrée refusée ne modifie ni les essais ni la sauvegarde. Les trois nouveaux mots et les homographes `on`, `car`, `mais`, `quoi` sont admis. L’actualisation suivante ne télécharge aucune ressource de données.

Le paquet de **206 027 641 octets**, les CRC et SHA-256 de son archive, l’inventaire, l’extraction sous `/Lexicalis/`, les parcours réels sur ordinateur/mobile émulé et l’iframe d’origine distincte ont passé leurs contrôles. Le filtre ne lit pas les références pour fabriquer ses rangs. Les mots lexicaux supplémentaires sont conservés et les écarts restants sont documentés.

## Progression du chargement et champ mobile — 1er décembre 2026

Le [rapport de saisie et chargement](references/input-experience.json) conserve les contrôles du nouveau champ. Une barre sous le champ et un libellé affichent l’avancement de l’étape en cours : octets du téléchargement ou du cache, intégrité des fichiers, puis nombre de vecteurs vérifiés. Le champ reste désactivé jusqu’à validation complète. Les tailles du manifeste et les octets décodés servent au calcul, même sans Content-Length ou avec compression HTTP. Les étapes sans mesure disponible restent indéterminées ; une erreur masque la barre et permet une nouvelle tentative.

Le champ de recherche désactive le remplissage et la correction automatiques et demande une touche d’envoi au clavier. Ces attributs ne donnent pas au site le contrôle des boutons natifs de Chrome ni de ceux du clavier Android.

Sur mobile, un tap place le champ à environ 12 px du haut visible. Le déplacement tient compte du VisualViewport et se réajuste lors des redimensionnements du clavier. Un espace temporaire permet l’alignement même sur une page courte. Le zoom est respecté, sans imposer de défilement continu. Les envois par Entrée et par tap sur Proposer conservent le défilement de la liste ; le clavier ne s’ouvre pas automatiquement à l’arrivée sur mobile.

Les **10 nouveaux contrôles** couvrent les flux partiels, la compression, le mode sans API de flux, les téléchargements tronqués ou trop grands, les nouvelles tentatives, le cache et son intégrité, les attributs du champ, l’alignement tactile, les redimensionnements, le décalage visible simulé, le zoom et une iframe plein écran d’une autre origine. Les **24 tests moteur**, **26 tests Python**, **38 contrôles d’interface**, **15 contrôles de cache** et **6 scénarios de migration** passent également.

Une transition réelle depuis le code `5810559` conserve intégralement la sauvegarde et la dernière proposition, avec **zéro requête de données** : les 187 216 000 octets de vecteurs sont réutilisés. Un ancien HTML recevant les nouveaux scripts reste jouable. L’identifiant `db4c4853823f052f0ca28c0d`, les données et la version du validateur de cache restent inchangés.

Le paquet de **206 035 250 octets**, son archive, son inventaire, les parcours avec les vraies données sur ordinateur/mobile émulé, le sous-chemin `/Lexicalis/` et l’iframe d’origine distincte passent leurs contrôles. Le mobile est émulé et les décalages de VisualViewport sont simulés ; aucun clavier Android physique ni barre native de Chrome n’ont été observés ici.

## Nouvelle progression des indices — 1er décembre 2026

L’indice vise désormais `min(999, p + 100, p + (1000 - p) / 2)`, où `p` est la meilleure progression atteinte, anciens indices compris, ou zéro sans mot dans le top. Le nombre d’indices utilisés n’intervient plus. La cible fractionnaire n’est pas arrondie : le voisin inédit le plus proche est retenu, avec l’ordre du vocabulaire pour départager les égalités. La réponse reste exclue ; les indices ne comptent pas comme essais et les sauvegardes sont conservées.

Les **27 tests moteur**, **26 tests Python** et **39 contrôles navigateur** passent. Les cas du moteur vérifient notamment 0 → 100, 620 → 720, 799 → 899, 800 → 900, 900 → 950, 980 → 990 et 998 → 999, les deux issues possibles d’une égalité autour de 900,5, une suite d’indices après restauration et le comportement après 999. Le navigateur vérifie 100 → 200 → 300 avec une actualisation intermédiaire. Le paquet, ses empreintes, les parcours réels sur ordinateur/mobile émulé et l’iframe d’origine distincte sont validés. L’identifiant des données `db4c4853823f052f0ca28c0d`, les vecteurs et leur cache ne changent pas.

## Ajout du mode Motus — 1er décembre 2026

Le [rapport Motus](references/motus.json) conserve les règles et les contrôles du second mode. La grille possède six lignes et de 6 à 10 colonnes, avec la première lettre révélée. Les propositions ont la longueur de la réponse ; accents et casse sont ignorés, avec Œ=OE et Æ=AE. Les lettres bien placées sont réservées avant d’attribuer les occurrences mal placées : aucune lettre n’est marquée présente plus souvent qu’elle n’existe dans la réponse. Les états sont indiqués par les couleurs, la forme ronde pour les lettres mal placées et des libellés accessibles.

Les mêmes listes vérifiées donnent **11 313 mystères** et **34 539 propositions normalisées** pour Motus. Ce mode charge seulement vocabulaire, mystères et classement, soit **1 600 952 octets**, sans les **187 216 000 octets** de vecteurs. Il réutilise les listes du cache Proximité après contrôle des tailles et SHA-256, sans lire le Blob de vecteurs, puis conserve son propre cache. Les deux pages sont reliées dans l’interface et possèdent des sauvegardes distinctes ; le moteur de proximité, sa règle d’indices et les fichiers de données restent inchangés.

Validation : **40 tests JavaScript**, **27 tests Python**, **39 contrôles navigateur Proximité**, **10 contrôles de saisie**, **15 contrôles de cache**, **6 scénarios de migration** et **12 parcours Motus** passent. Ces derniers couvrent les doublons, les flexions refusées, les accents, les lettres répétées, la victoire, la défaite au sixième essai, l’abandon confirmé, les sauvegardes, les changements de mode, la corruption des listes, un classement invalide malgré son SHA-256, le stockage refusé et une grille de dix lettres sans débordement à 320–1024 px.

## Corrections lexicales ciblées — 2 décembre 2026

Le [rapport complet](references/repression-filter.json) conserve la nouvelle référence « répression », ses comparaisons avant/après et les justifications lexicales des quatorze ajouts. La préparation complète produit l’export `60678a38ab2ffae116ba99aa` : **59 904 mots acceptés**, avec les mêmes **93 608 vecteurs** et **16 143 mystères**. Seuls le classement et la source des corrections lexicales changent parmi les fichiers du manifeste ; les fichiers de vocabulaire, de vecteurs, de mystères et de compatibilité restent identiques par taille et SHA-256. Aucun mot déjà accepté n’est retiré.

La référence « répression » passe de **978 à 992 mots acceptés**. Les tops partagent toujours **949 mots**, dont **25 positions identiques** ; l’écart absolu moyen de progression sur les 1 000 mots, absence du top comptée à 0, passe de **20,830 à 20,466**. Les comparaisons sur « piège », « frappe » et « virtuel » restent identiques, dont les **39 températures au centième** de « virtuel ». Les **101 mystères historiques** restent tirables.

Les **40 tests JavaScript** et **27 tests Python** passent. Un contrôle des vraies données dans Chromium, avec Dedicated Worker, IndexedDB natif et cache HTTP désactivé, confirme une unique requête de classement de **352 535 octets** lors de la migration et aucun retéléchargement des vecteurs. La partie Proximité, une ancienne tentative désormais refusée, la dernière proposition et la partie Motus sont conservées. Les quatorze ajouts sont soumis et acceptés ; treize exemples de pluriels, féminins et conjugaisons restent refusés sans essai ni sauvegarde modifiés. Le rechargement suivant ne demande aucun fichier de données hors manifeste.

Le nouveau paquet, de **206 067 628 octets** avant compression, passe les vérifications CRC, SHA-256, inventaire et extraction sous `/Lexicalis/`. Les parcours du paquet réel passent sur ordinateur et mobile émulé, ainsi que dans une iframe d’origine distincte, avec reprise du cache et sauvegardes séparées pour les deux modes. Motus conserve ses 11 313 mystères et ses règles ; les neuf ajouts adaptés de 6 à 10 lettres portent son vocabulaire normalisé à 34 548 propositions. Ces contrôles ne constituent pas une mesure sur téléphone physique ni sur la connexion Internet d’un joueur.

## Lectures adjectivales de « qualifiant » et « structurant » — 3 décembre 2026

Le [rapport complet](references/apte-filter.json) conserve la référence « apte », les comparaisons avant/après et les justifications lexicales des deux ajouts. La préparation complète produit l’export `2d0fb4accf10802748868db7` : **59 906 mots acceptés**, avec les mêmes **93 608 vecteurs** et **16 143 mystères**. Les deux graphies existaient déjà dans les vecteurs stockés. Seuls le classement et la source des corrections lexicales changent parmi les fichiers du manifeste ; les fichiers de vocabulaire, de vecteurs, de mystères et de compatibilité restent identiques par taille et SHA-256. Aucun ancien mot accepté n’est retiré.

La référence « apte » passe de **998 à 1 000 mots acceptés**. Les tops partagent toujours **974 mots**, dont **131 positions identiques** ; l’écart absolu moyen de progression sur les 1 000 mots, absence du top comptée à 0, passe de **8,125 à 8,105**. Les comparaisons sur « répression », « piège », « frappe » et « virtuel » restent identiques, dont les 39 températures au centième de « virtuel ». Les 101 mystères historiques restent tirables.

Les **40 tests JavaScript** et **27 tests Python** passent. Un contrôle des vraies données dans Chromium, avec Dedicated Worker, IndexedDB natif et cache HTTP désactivé, confirme une unique requête de classement de **352 547 octets** pendant la migration et aucun retéléchargement des vecteurs. La partie Proximité, sa dernière proposition, une ancienne tentative déjà refusée et la partie Motus sont conservées. Les deux ajouts sont soumis et acceptés ; douze exemples de flexions restent refusés sans essai ni sauvegarde modifiés. Le rechargement suivant ne demande aucun fichier de données hors manifeste.

Le paquet de **206 068 022 octets** avant compression passe les vérifications CRC, SHA-256, inventaire et extraction sous `/Lexicalis/`. Les parcours du paquet réel passent sur ordinateur, mobile émulé et dans une iframe d’origine distincte, avec reprise du cache et sauvegardes séparées. Motus conserve ses 11 313 mystères et ses règles ; `qualifiant`, de 10 lettres, porte son vocabulaire partagé à 34 549 propositions normalisées. Les mesures sur téléphone physique et sur une connexion Internet mobile restent distinctes de ces contrôles locaux.

## Filtrage des flexions du complément orthographique

L’export `5da7df98c3283c4fb7b8819a` accepte **59 583 mots**, avec **93 608 vecteurs** et **16 143 mystères**. Le contrôle par empreintes confirme la réutilisation du vocabulaire stocké, des vecteurs, des mystères et des données de compatibilité. Les six références gardent tous leurs mots auparavant admis, et les 101 mystères historiques restent tirables.

Les **41 tests JavaScript** et les **27 tests Python** passent. Les contrôles dans Chromium soumettent les huit ajouts et plusieurs formes écartées, puis reprennent des sauvegardes de Proximité et Motus contenant `podcastez`. Cet ancien essai reste visible après deux actualisations. Le passage au nouveau classement utilise une seule requête de données de **350 640 octets** grâce au cache IndexedDB. Le paquet passe aussi les contrôles d’intégrité et les parcours sur ordinateur, mobile émulé et dans une iframe d’origine distincte.

Le paquet inclut `motus.html` et ses modules. L’archive, l’inventaire et leurs empreintes sont vérifiés. Avec les vraies données dans une iframe d’origine distincte, Motus reprend les listes Proximité sans aucune requête de données ; une proposition est évaluée, la partie Proximité reste intacte, puis Motus est repris et gagné. Un contexte neuf charge exactement les trois listes, aucun vecteur, puis ne charge plus aucune donnée après actualisation. Les parcours restent des émulations locales, sans validation sur un clavier Android physique ni publication d’un nouveau bloc Blogger.
