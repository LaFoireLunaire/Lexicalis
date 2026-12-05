# Lexicalis — La Foire Lunaire

Lexicalis propose trois modes français à parties illimitées, Proximité, Motus et FFXIV. Le jeu fonctionne dans le navigateur et s’intègre à Blogger par iframe. [La Foire Lunaire](https://lafoirelunaire.blogspot.com/)

**Mode Proximité.** Le jeu conserve le modèle frWaC original à 500 dimensions Float32. Le classement et les indices utilisent les formes de référence que le jeu accepte en proposition. Les flexions écartées sont refusées sans compter d’essai. Le tirage choisit parmi les noms et adjectifs de référence au singulier ou invariables et les verbes à l’infinitif courants. La version préparée compte **59 583 mots acceptés**, **93 608 vecteurs conservés pour la reprise des parties** et **16 143 mystères**. Les fichiers volumineux sont générés dans `public/data/` et ignorés par Git. [Règles du filtre et comparaison sur six références](docs/filtre-lexical.md)

Le [cahier des charges initial](docs/specification.md) est conservé dans le dépôt. Motus a été ajouté à la demande du propriétaire le 1er décembre 2026 ; les défis quotidiens et le multijoueur ne sont pas implémentés.

La barre de modes ouvre **Proximité**, **Motus** (`motus.html`) et **FFXIV** (`ffxiv/`). Chaque mode possède sa sauvegarde.

## Motus

Six propositions permettent de trouver un mot de **6 à 10 lettres**, avec la première lettre révélée dans une grille de six lignes. Le mot proposé doit avoir la même longueur et appartenir aux formes de référence de Lexicalis. Les mots inconnus, de longueur incorrecte ou déjà proposés ne coûtent aucun essai. Les accents et la casse sont ignorés ; `œ` devient `OE`, `æ` devient `AE`.

Un carré rouge indique une lettre bien placée, un cercle jaune une lettre mal placée, une case bleue une lettre absente ou proposée en trop. Le moteur réserve d’abord les correspondances exactes puis distribue les occurrences restantes : les lettres répétées ne sont pas signalées plus souvent qu’elles n’existent dans la réponse. Les états sont aussi décrits pour les lecteurs d’écran.

La sélection courante contient **11 313 mystères** et **34 383 propositions normalisées**. Motus charge le vocabulaire, les mystères et le classement du même export, soit environ **1,60 Mo**. Ces listes peuvent être reprises depuis le cache Proximité après contrôle des tailles et SHA-256. Elles sont aussi conservées sous une clé de cache distincte. Un échec de stockage laisse le mode jouable.

La clé `lexicalis.save.motus.v1` garde la partie de lettres et `lexicalis.save.v1` garde celle de Proximité. Après victoire, six erreurs ou abandon confirmé, une nouvelle grille peut être lancée.

## FFXIV

L’onglet reprend la v0.6 fournie avec **3 122 entités**, **4 219 appellations reconnues** et **885 mystères possibles**. Le jeu demande un choix de sens pour les homonymes. Une autre appellation du mystère atteint 99,99 °C et seul le libellé français de référence atteint 100 °C. L’explorateur affiche 20, 50 ou 100 voisins distincts. La comparaison de deux appellations montre leur score, celui de la v0.5 et les liens vers leurs sources quand elles sont disponibles.

La partie FFXIV utilise `lexicalis.save.ffxiv.v1`. Le navigateur charge son lexique et la matrice v0.6 à l’ouverture de l’onglet, puis les données de la v0.5 et les références documentaires à la demande. Les fichiers prêts pour la publication sont dans `public/ffxiv/`. [Sources et droits du lexique FFXIV](public/ffxiv/SOURCES_ET_DROITS.md)

Pour régénérer les données à partir de l’archive FFXIV décompressée, utiliser `python scripts/prepare_ffxiv.py --source /chemin/vers/lexicalis_ffxiv_v06`. Le script vérifie les empreintes des fichiers utilisés et extrait les données nécessaires au navigateur. Le paquet Pages vérifie ensuite le manifeste du mode avant de le publier.

## Développement

Prérequis : Python 3.11+, NumPy 2.3.5 et Spylls 0.1.7 et wordfreq 3.1.1 pour la préparation ; Node 22+ et npm pour les tests seulement. Le correcteur orthographique reste un outil de préparation : l’application publiée ne le télécharge pas, n’a aucune dépendance npm et n’a pas besoin d’étape de compilation.

Depuis la racine du dépôt :

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
npm ci
npm start
```

Si `pip` ou `venv` ne sont pas disponibles mais `uv` l’est, utiliser à la place :

```sh
uv venv .venv --python python3
uv pip install --python .venv/bin/python -r requirements.txt
. .venv/bin/activate
npm ci
npm start
```

Dans l’environnement cloud préparé, les données sont déjà exportées dans `public/data/`. Le serveur sert `public/` sur le port 3000. `python scripts/serve.py --port 3001` permet de changer le port. Pour jouer, préparer d’abord les données ci-dessous. Ne pas ouvrir directement `index.html` en `file://` : les modules, le Worker et les contrôles d’intégrité demandent un serveur HTTP local ou HTTPS.

## Récupérer et préparer le vrai modèle

La priorité est exclusivement `frWac_no_postag_phrase_500_cbow_cut10.bin` de Jean-Philippe Fauconnier. Aucun remplacement par FastText, Wikipédia ou un autre espace vectoriel n’est prévu. Garder les 500 dimensions et la précision Float32.

Après activation de `.venv`, depuis la racine :

```sh
python scripts/download_data.py --directory .cache/sources
python scripts/prepare_data.py \
  --model .cache/sources/frWac_no_postag_phrase_500_cbow_cut10.bin \
  --lexique .cache/sources/Lexique383.tsv \
  --output public/data
```

Prévoir environ 2 Go pour le modèle original, plus l’export et la mémoire nécessaire au filtrage. Le téléchargement conserve la vérification TLS et compare le modèle et Lexique au MD5 publié par leur source HTTPS ; un SHA-256 local est ensuite conservé dans un fichier de provenance. Le dictionnaire français classique Grammalecte 7.5 est récupéré depuis une révision GitHub épinglée, avec des SHA-256 fixes pour ses fichiers `.aff`, `.dic` et sa notice. Un fichier déjà valide est réutilisé. Les fichiers partiels sont supprimés après échec.

Avec `--lexique`, la préparation utilise Grammalecte 7.5, les corrections de `config/vocabulary-overrides.json` et Morphalou 3.1 dans `.cache/sources/morphalou-3.1`. Les options `--supplemental-dictionary`, `--lexical-overrides` et `--morphology-directory` permettent d’indiquer leurs chemins. `--classic-vocabulary` reproduit le socle historique Lexique seul pour audit (anciens mystères, fréquence films ≥ 5). `download_data.py --only morphology` récupère uniquement les sources Morphalou. Elles sont téléchargées depuis une révision GitHub épinglée du miroir lemmatisr, avec contrôle SHA-256. Le filtrage complet peut prendre plusieurs minutes sur CPU.

Les serveurs à autoriser dans les paramètres réseau sont `embeddings.net`, `www.lexique.org` (et `lexique.org` si redirection). La consultation des sources utilise aussi `fauconnier.github.io`, `gitea.augustin64.fr` et `static.certitudes.org`. `raw.githubusercontent.com` est nécessaire pour les métadonnées officielles de Lexique. Ces domaines sont désormais autorisés dans la configuration publiée et les téléchargements réels ont réussi après son activation.

Si le téléchargement cloud reste impossible, exécuter ces commandes **sur un ordinateur ayant accès aux sources**, puis transférer le dossier exporté `public/data/` vers l’hébergement statique ou vers ce checkout. Les originaux, les exports, les dépendances et les résultats de test sont ignorés par Git. Ne pas committer plusieurs gigaoctets dans ce dépôt.

### Version filtrée proposée par cemantix-cli

La [release du projet indépendant](https://gitea.augustin64.fr/augustin64/cemantix-cli/releases) peut fournir `selected_word2vec_model_500.bin.gz`. Son contenu, sa provenance et son empreinte **n’ont pas été vérifiés ici**. Pas de téléchargement automatique d’une URL ou d’un hash devinés. Après vérification de la release et obtention d’un SHA-256 fiable :

```sh
python scripts/prepare_data.py \
  --model /chemin/selected_word2vec_model_500.bin.gz \
  --expected-sha256 EMPREINTE_SHA256_VERIFIEE \
  --source-url URL_HTTPS_EXACTE_DE_LA_RELEASE \
  --lexique .cache/sources/Lexique383.tsv \
  --output public/data
```

Ne pas considérer un hash calculé uniquement sur le téléchargement comme une preuve indépendante de son origine. Le filtre peut modifier les voisins classés, même s’il préserve les vecteurs retenus. Un autre modèle requiert l’accord du propriétaire du projet.

## Vocabulaire et format

- Le vocabulaire accepté correspond au fichier `ranking` : lemmes Lexique NOM, ADJ, VER, ADV et ONO, ajouts révisés et complément retenu après examen des flexions Morphalou. Les entrées uniquement grammaticales sont écartées ; les homographes ayant aussi une lecture lexicale, comme `car` ou `mais`, restent admis. Les formes exclues du classement sont également refusées à la saisie. Les noms féminins et les graphies possédant une lecture autonome retenue restent admis.
- Les ressources de préparation conservent les vecteurs des anciennes propositions pour restaurer les sauvegardes. Morphalou repère les flexions du complément orthographique. Grammalecte permet aussi d’écarter certaines formes qu’il ne reconnaît que comme des pluriels, des accords ou des formes verbales dérivées de graphies admises.
- Les propositions supplémentaires gardent leur casse française exacte dans le modèle, les accents et la normalisation NFC. Elles comportent au moins trois caractères, sauf ajout manuel explicite. Le correcteur accepte les flexions et pluriels, mais ne découpe pas les composés et ne produit pas de nouvelles expressions par élision. Les exclusions explicites retirent notamment les fragments Web et certaines abréviations. Les formes françaises homographes de noms propres peuvent néanmoins subsister ; ce filtrage ne détermine pas le sens dominant du mot dans le corpus.
- `config/vocabulary-overrides.json` conserve les ajouts et exclusions avec leur justification. Un ajout sans vecteur valide est refusé, de même qu’une exclusion qui retirerait un mot du socle Lexique. Les ajouts comprennent notamment `blog`, `smartphone`, `monojoueur`, `cyborg`, `customisation`, `scorer`, `dunk`, `jab` et les lectures adjectivales autonomes de `qualifiant` et `structurant`.
- Les nouveaux mystères sont choisis **séparément** parmi les noms singuliers, adjectifs masculins singuliers ou invariants et verbes à l’infinitif de Lexique, de 4 à 16 lettres sans apostrophe ni trait d’union. Le critère de fréquence est `max(freqlemfilms2, freqlemlivres) >= 2` OU `wordfreq.zipf_frequency(mot, fr, large) >= 3` (ajustables par `--min-frequency` et `--min-zipf`). « virtuel » devient ainsi éligible. Les infinitifs peuvent aussi être tirés ; les adverbes restent des propositions et des voisins possibles. Le script exige au moins 2 000 mystères et 1 000 propositions, sans abaissement silencieux des seuils.
- Pour une curation manuelle, `--targets liste.txt` remplace Lexique comme source des mystères et conserve le vocabulaire du modèle passant le seul filtre orthographique. Cette variante nécessite une révision des noms propres/artefacts et des droits sur la liste. Elle ne prétend pas utiliser Lexique.
- Chaque vecteur est normalisé avec une norme Float64, puis stocké en Float32 little endian. `manifest.json` référence les fichiers binaires/JSON nommés par hash, leur taille, leur SHA-256, les sources et les transformations. Publier les assets **avant** le manifeste.
- Le navigateur vérifie les hashes, la taille, les 500 dimensions, les index et les normes avant la première utilisation des données. Une copie validée est conservée dans IndexedDB pour les ouvertures suivantes ; ses hashes sont à nouveau vérifiés à chaque lecture. Lors d’une mise à jour, les ressources inchangées sont réutilisées individuellement après contrôle de taille et de SHA-256 ; une nouvelle liste de mystères ne force pas le téléchargement des vecteurs. Les vecteurs restent en Float32, sans quantification.

## Moteur et sauvegarde

`100 × cosinus` est calculé comme produit scalaire des vecteurs normalisés, avec accumulation JavaScript en double précision. Les températures sont affichées à deux décimales ; les scores bruts servent au tri. Le mot mystère vaut exactement 100 et reçoit la progression 1 000. Les 999 voisins suivants, choisis dans le fichier `ranking` du manifeste, reçoivent 999 à 1. Les mots admis hors du top 1 000 n’ont pas de progression. Les anciennes variantes présentes dans une sauvegarde gardent leur température originale, mais une nouvelle proposition de cette forme est refusée. Les indices sont issus du même classement. En cas d’égalité exacte : mystère d’abord, puis index du vocabulaire trié par points de code Unicode.

Le tirage aléatoire utilise `crypto.getRandomValues` avec rejet pour éviter le biais du modulo. Les propositions inconnues et déjà découvertes ne comptent pas. Un indice dévoile un voisin inédit en visant `min(999, p + 100, p + (1000 - p) / 2)`, où `p` est la meilleure progression actuelle, indices compris, ou zéro si aucun mot découvert ne figure dans le top. Le nombre d’indices déjà utilisés n’intervient pas. Le mot disponible le plus proche du rang visé est choisi, sans arrondir la cible au préalable ; une égalité conserve l’ordre du vocabulaire. Par exemple : 0 → 100, 620 → 720, 800 → 900, 900 → 950, 980 → 990 et 998 → 999. Une fois 999 découvert, les indices restants ne peuvent plus améliorer ce rang. Ils ne dévoilent jamais le mystère et ne comptent pas comme essais.

`localStorage` conserve l’identifiant des données et de l’espace vectoriel, le mystère, les entrées, l’issue et la dernière ligne consultée. Les nouvelles sauvegardes retiennent aussi les noms des mots pour supporter une renumérotation du vocabulaire. L’ancienne base de 61 091 mots est reprise grâce à un fichier historique dont le SHA-256 est contrôlé ; il n’est téléchargé que pour cette migration. La cible, les essais, les indices et la ligne sélectionnée sont conservés, tandis que les rangs sont recalculés. Un ancien mystère retiré de la nouvelle liste de tirage reste jouable jusqu’à la fin de sa partie, avec sa progression 1 000. Les nouvelles parties utilisent la nouvelle sélection. Une autre source vectorielle ou une sauvegarde invalide peut provoquer une nouvelle partie. Si le stockage est refusé, la partie reste jouable avec un avertissement. En iframe, sa disponibilité dépend du navigateur et de ses règles de stockage tiers. Le mystère est présent côté client : ce jeu sans compte n’a pas de protection anti-triche.

## Chargement et cache local

Au premier chargement, le Worker télécharge et valide les quatre ressources du dictionnaire (vocabulaire, mystères, vecteurs et classement), puis enregistre une copie dans IndexedDB sous forme de Blobs. Lors d’une actualisation, il recontrôle le petit manifeste sur le serveur et réutilise cette copie si la version est identique : les vecteurs ne sont plus redemandés au réseau. Le cache est indépendant du cache HTTP. Le vocabulaire historique est chargé uniquement lors de la reprise d’une ancienne sauvegarde. Les sources et notices du correcteur sont publiées séparément ; elles ne font pas partie du chargement des vecteurs.

L’identité du cache inclut l’URL du manifeste, l’identifiant du jeu, son format, les tailles et les SHA-256 des ressources, ainsi que la version du validateur. Chaque lecture locale contrôle à nouveau les tailles, les hashes et la structure des listes. Le parcours complet des normes est réutilisé uniquement pour les octets identiques déjà validés. Une mise à jour remplace atomiquement la copie précédente après validation de toutes les ressources. Les blobs de l’ancienne version sont réutilisés seulement s’ils correspondent exactement aux tailles et SHA-256 attendus. Un échec conserve l’ancien cache et la sauvegarde. Une copie endommagée est retéléchargée et validée intégralement. Les calculs de scores et de rangs restent inchangés.

Ce cache est facultatif : refus du stockage, quota insuffisant ou suppression par le navigateur entraînent un chargement réseau normal. Il dépend du navigateur et du contexte de l’iframe ; une ouverture directe du jeu peut utiliser un autre espace de stockage que l’intégration Blogger. Le manifeste reste consulté en ligne à chaque ouverture. Voir les [mesures et contrôles du cache](docs/validation.md#cache-après-actualisation-27-novembre-2026).

## Lisibilité et retour des propositions

Le jeu utilise un panneau unique : le bouton « Obtenir un indice » est placé près des compteurs, au-dessus de la saisie. Le panneau latéral et le texte d’accueil de la liste vide ont été retirés. En cours de partie, le bouton du haut propose « Abandonner la partie », avec confirmation ; après une victoire ou un abandon, il est remplacé par « Nouvelle partie ». Sur mobile, les nombres des compteurs mesurent 20 px et leurs libellés 13 px, contre 28 px et 16 px sur ordinateur.

Le tableau utilise une police de 16 px sur ordinateur et 15 px sur mobile, avec des en-têtes abrégés sur les petits écrans. Ses lignes ont 8 px de marge intérieure verticale. Sous le champ, la dernière proposition acceptée est affichée sur **une seule ligne identique à celle de la liste**, avec les mêmes colonnes : numéro, mot, température et progression, ou un tiret hors du top 1 000. Les indices y portent la même marque que dans la liste.

La liste est toujours classée du plus chaud au plus froid ; le choix de tri et le titre « Vos explorations » ont été retirés. Les anciennes préférences de tri sont ignorées, sans perdre la partie sauvegardée. Une nouvelle proposition conserve la position de défilement ; une nouvelle partie la remet en haut. Pour un nouveau mot du top 1 000, seules ses barres se remplissent en 650 ms. La reprise n’anime pas les anciennes barres et la préférence de réduction des mouvements est respectée.

Le bloc de messages `#feedback` et la boussole ont été retirés. Les mots inconnus sont signalés par la validation native du champ, sans compter d’essai ni remplacer le dernier mot valide. Retaper un mot déjà découvert réaffiche sa ligne sous le champ, avec son numéro d’origine, sa température et sa progression ; les compteurs, l’ordre de la liste et le défilement sont conservés. La barre ne rejoue pas son animation pour un doublon. Les indices conservent leur marque et la ligne sélectionnée est retrouvée après actualisation. Une barre au bas du champ indique la progression du chargement et des vérifications ; en cas d’échec, elle disparaît et un bouton permet de réessayer. La victoire affiche le mot et les nombres d’essais et d’indices.

## Chargement et saisie sur mobile

La barre intégrée au champ indique la progression de l’étape affichée : octets reçus ou relus en cache, intégrité des fichiers, puis nombre de vecteurs vérifiés. Chaque étape mesurable va de 0 à 100 % ; les étapes sans mesure disponible utilisent une barre d’attente. Le pourcentage du téléchargement utilise les tailles du manifeste et les octets décodés, y compris si le serveur compresse la réponse ou ne fournit pas de Content-Length. Les contrôles d’intégrité et les règles de validation restent inchangés. Le cache existant reste compatible, sans nouveau téléchargement des vecteurs.

Le champ est déclaré comme une recherche, avec `autocomplete="off"` sur le formulaire et le champ, correction automatique désactivée et touche d’envoi du clavier. Ces indications limitent les propositions de données personnelles ; un site ne peut pas forcer Chrome ou le clavier Android à masquer leur propre barre d’outils.

Sur un appareil à pointeur tactile, le champ remonte à environ 12 px du haut de la zone visible lorsqu’on le touche. L’alignement tient compte du VisualViewport et se réajuste lors des redimensionnements associés au clavier. Un espace temporaire permet aussi de positionner le champ sur les pages courtes. Aucun défilement continu n’est imposé, le zoom est respecté et le défilement interne de la liste reste indépendant. Le clavier ne s’ouvre pas automatiquement à l’arrivée sur mobile.

## Vérifications

```sh
npm test
npm run test:python
npm run test:browser
npm run test:input
npm run test:motus
npm run test:cache
npm run test:upgrade
```

Pour les tests navigateur, installer Chromium ou fournir `CHROMIUM_PATH=/chemin/vers/chromium`. Dans l’environnement cloud actuel, il est présent à `/usr/bin/chromium`. Sur une autre machine, les navigateurs Playwright peuvent être installés selon sa documentation, puis leur chemin passé dans cette variable.

Les commandes ci-dessus utilisent des **vecteurs mathématiques synthétiques exclusivement dans les tests**, jamais dans le jeu. Les tests navigateur démarrent et arrêtent leur serveur temporaire. Ils vérifient le Worker, les hashes, les erreurs de chargement, les saisies, les indices, la sauvegarde/reprise, la victoire, l’abandon confirmé, le classement fixe, les largeurs 320/360/390/768/1024 px, une émulation Pixel 7, le stockage indisponible et un manifeste externe avec CORS. Le test de cache emploie le véritable IndexedDB dans le Worker, avec le cache HTTP désactivé : actualisation sans requête de données, corruption, nouvelles versions, refus de stockage et quota insuffisant. Le test de mise à jour couvre la migration des anciens indices, les sauvegardes par noms, les fichiers historiques corrompus ou incompatibles et la conservation du cache après un échec de migration. Rapports et captures : `test-results/`.

Avec les vraies données exportées :

```sh
node scripts/benchmark.mjs public/data/manifest.json
npm run test:real
python scripts/compare_source_model.py \
  --model .cache/sources/frWac_no_postag_phrase_500_cbow_cut10.bin \
  --references docs/references/cemantix-virtuel.csv
python scripts/compare_temperatures.py --references docs/references/cemantix-virtuel.csv
python scripts/compare_rankings.py --target frappe --reference docs/references/cemantix-frappe.txt
python scripts/compare_rankings.py --target répression --reference docs/references/cemantix-repression.txt
python scripts/compare_rankings.py --target apte --reference docs/references/cemantix-apte.txt
python scripts/compare_mysteries.py --reference docs/references/cemantix-mysteries.txt
```

La capture fournie par le propriétaire pour le mot **virtuel** a été transcrite en [39 paires de référence](docs/references/cemantix-virtuel.csv), avec [leur provenance](docs/references/README.md). Le [rapport sur le modèle original](docs/references/virtuel-original-model.json) reproduit les **39 températures au centième**. Le [rapport historique du socle Lexique](docs/references/virtuel-filtered-vocabulary.json) ne comparait que 36 mots, avec trois exclusions. Le [rapport historique de l’élargissement](docs/references/vocabulary-expansion.json) comparait les 39 paires, sans écart de température au-delà de la tolérance ; les 38 rangs non triviaux diffèrent. Le comparateur retourne toujours **1** pour ces écarts de classement, et non un succès global.

Pour ajouter d’autres références, le CSV doit contenir de **vrais résultats déjà connus de parties terminées**, avec les colonnes `target,guess,temperature,progression` (progression facultative ; décimales avec point). Le comparateur refuse un fichier vide et ne fait aucune requête vers Cémantix. Il signale les écarts de température au-delà de 0,011 °C et les différences de rang. Un rang différent peut résulter du vocabulaire filtré. Ne pas interroger massivement Cémantix pour constituer ces références.

Consulter [l’état des validations et les limites](docs/validation.md). Le test `npm run test:real` nécessite le serveur de développement en marche et les vraies données ; il vérifie le chargement, quatre propositions, la reprise et la victoire sur ordinateur et en émulation Pixel 7. La taille des vecteurs est indiquée dans le manifeste : prévoir ce téléchargement initial avant hébergement. Les mesures du modèle réel sont consignées dans les résultats ; les performances sur un appareil Android physique et sur une connexion mobile restent à mesurer. Aucun résultat sur des fixtures ne prouve la qualité sémantique ou l’équivalence à Cémantix.

## Publier et intégrer à Blogger

La préparation GitHub Pages et le bloc Blogger sont disponibles : suivre [le guide de mise en ligne](docs/deploiement.md). Chaque mise à jour de `main` déclenche automatiquement les vérifications, la construction et la publication ; une relance manuelle reste disponible dans Actions. Les autres branches ne publient pas le site. Les vecteurs sont générés dans un artefact, sans ajouter les données volumineuses à Git. Une archive autonome est produite par `npm run build:site` et vérifiée par `npm run test:release`.

Le logo de l’en-tête est le PNG original fourni par le propriétaire, conservé dans `public/assets/lexicalis-logo-8e25aff2.png` et inclus dans le site publié. Il mesure 240 px de large sur ordinateur et 120 px sur mobile, avec ses proportions conservées (2 170 × 725 pixels à l’origine).

1. Préparer puis héberger le contenu complet de `public/` sur un hébergement statique **HTTPS**. Aucune compilation n’est nécessaire. Utiliser un hébergement adapté à la taille du binaire, à sa bande passante et à ses conditions de service.
2. Même origine recommandée pour l’application et ses données. Pour des données sur un autre domaine, définir `window.LEXICALIS_CONFIG.manifestUrl` dans `public/config.js` et autoriser l’origine de **l’application** par CORS sur le manifeste **et tous les assets**. Configurer les types MIME JSON, JavaScript et binaire. HTTPS est nécessaire à Web Crypto en production.
3. Autoriser l’affichage de l’application en iframe : pas de `X-Frame-Options: DENY/SAMEORIGIN`, et une directive CSP `frame-ancestors` autorisant `https://lafoirelunaire.blogspot.com` (ou son domaine personnalisé si cela change). Cette directive doit être un en-tête HTTP de l’hébergement du jeu, pas une balise meta dans Blogger. Les scripts et le Worker restent servis depuis l’origine de l’application.
4. Adapter l’URL de [docs/blogger.html](docs/blogger.html), puis coller le bloc dans une page Blogger en mode HTML. Les styles sont isolés par l’iframe. Le bloc complet donne au jeu toute la fenêtre sur cette page ; le contenu défile dans l’iframe, sans dépassement horizontal. Pour une page existante, remplacer intégralement l’ancien bloc iframe par le nouveau contenu de `docs/blogger.html` (style, iframe et script). Aucune clé secrète ne doit figurer dans `config.js`.
5. Vérifier sur le vrai blog et sur un appareil Android : hauteur, saisie/clavier, CORS, reprise après actualisation et éventuelles restrictions du thème. L’intégration sur votre compte Blogger n’a pas été réalisée ici ; aucune publication n’a été faite.

## Sources et droits des données

- [Jean-Philippe Fauconnier — French Word Embeddings (2015)](https://fauconnier.github.io/#data), modèle frWaC CBOW 500 dimensions, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). [Page source consultée sur GitHub](https://github.com/fauconnier/fauconnier.github.io/blob/master/index.html), modèle et licence explicitement indiqués. [MD5 de l’éditeur](https://embeddings.net/embeddings/md5sum.txt).
- [Lexique383](https://www.lexique.org/), Boris New, Christophe Pallier et collaborateurs. La [notice de Lexique383 dans OpenLexicon](https://github.com/chrplr/openlexicon/blob/master/datasets-info/Lexique383/README-Lexique.md) indique **CC BY-SA 4.0** ; les [métadonnées officielles](https://github.com/chrplr/openlexicon/blob/master/datasets-info/_json/Lexique383.json) donnent l’URL et le MD5. Les listes dérivées de ce filtrage sont redistribuées sous cette licence ; conserver les attributions et transformations du manifeste. Référence : New, Pallier, Brysbaert & Ferrand (2004), *Lexique 2: A New French Lexical Database*, Behavior Research Methods, Instruments, & Computers 36(3), 516–524. Voir la notice pour les autres contributeurs et publications.
- [Grammalecte — dictionnaire français classique 7.5](https://grammalecte.net/), Olivier R. et contributeurs, **MPL 2.0**. Les fichiers sont épinglés à la révision `836d7c2032167880e639a1fe522748733e528c2d` de [wooorm/dictionaries](https://github.com/wooorm/dictionaries/tree/836d7c2032167880e639a1fe522748733e528c2d/dictionaries/fr), avec vérification SHA-256. Le correcteur Spylls 0.1.7, également sous MPL 2.0, sert uniquement à la préparation. Les sources originales du dictionnaire et leur notice sont incluses séparément dans le paquet ; le pied de page renvoie à la licence complète et aux contributeurs.
- [FAQ de Cémantix](https://static.certitudes.org/html/cemantix-faq) et [cemantix-cli](https://gitea.augustin64.fr/augustin64/cemantix-cli) : sources du cahier des charges. La FAQ consultée confirme le principe Word2Vec sans identifier précisément ce modèle ; cemantix-cli et sa release filtrée ne sont pas utilisés dans cet export. La correspondance mesurée sur une partie ne constitue pas une confirmation officielle du modèle.

- [Morphalou 3.1](https://hdl.handle.net/11403/morphalou/v3.1), ATILF — CNRS et Université de Lorraine, **LGPL-LR**. Le CSV remis en forme par Guillaume Pressiat provient du [miroir lemmatisr à révision épinglée](https://github.com/GuillaumePressiat/lemmatisr/tree/d60ff950b8129b3f17c6bfc054d6d8a3b4c030ce). Le paquet publie le CSV compressé, la documentation, la licence et une notice des transformations, référencés par hash dans le manifeste. Le moteur ne télécharge pas ces sources pendant une partie.

Les crédits sont visibles dans le jeu ; la mention Lexique s’affiche lorsque les données chargées déclarent son utilisation. Les métadonnées de chaque export précisent ses sources exactes. La préparation n’effectue ni réduction de dimensions, ni quantification.

Les fréquences complémentaires françaises proviennent de **wordfreq 3.1.1** (Robyn Speer et contributeurs), données **CC BY-SA 4.0**, code **Apache 2.0**. La source `large_fr.msgpack.gz` et ses attributions sont vérifiées par SHA-256 et incluses séparément dans le paquet. Les auteurs SUBTLEX, OpenSubtitles, Google Books et les autres corpus sont crédités dans la [notice complète](public/assets/licenses/wordfreq-NOTICE.txt). Cette dépendance sert uniquement au choix des mystères ; elle ne remplace ni les vecteurs ni le moteur de proximité.
