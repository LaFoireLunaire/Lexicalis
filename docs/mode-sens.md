# Deux modes de proximité

Le sélecteur au-dessus du panneau propose **Classique**, **Sens (expérimental)** et un affichage [Comparaison](mode-comparaison.md) des deux modèles. Le premier garde les calculs et les températures historiques. Le second combine le même espace frWaC avec des relations lexicales WOLF. Les deux acceptent les **84 700 mêmes propositions** et tirent parmi les **5 006 mêmes mots mystères**.

Chaque mode garde une partie indépendante. Passer à l’autre ne termine ni ne remplace la partie précédente. Le dernier mode choisi est mémorisé ; le Classique est le choix initial. Une ancienne sauvegarde reste dans le Classique, avec son mystère, ses essais, ses indices et sa dernière sélection. Une victoire ou une nouvelle partie dans Sens ne modifie pas le Classique.

## Méthode

Le complément effectue **une étape de lissage lexical**, inspirée du principe du rétroajustement de vecteurs. Il ne prétend pas reproduire l’algorithme itératif complet de rétroajustement. Il conserve l’essentiel du vecteur d’origine et lui ajoute une moyenne pondérée de voisins lexicaux :

```text
b_ij = Float32(0,35 × poids_ij / somme_des_poids_i)
Y_i  = (1 − somme_j b_ij) × X_i + somme_j b_ij × X_j
température(i, cible) = 100 × cosinus(Y_i, Y_cible)
```

Un mot sans voisin garde son vecteur d’origine. Les `X` restent exactement les Float32 originaux. Les coefficients sont enregistrés en Float32 et les normes de `Y` en Float64. Les sommes et les scores sont calculés en double précision ; les égalités et le top 1 000 suivent les règles habituelles. Aucun bonus ajouté aux températures ni arrondi avant classement.

Pour éviter de publier et télécharger une seconde matrice de 162 Mio, le navigateur reconstruit uniquement `Y_cible`, calcule les produits scalaires avec les vecteurs originaux, puis applique la recette creuse à ces produits. Par linéarité, cela donne les cosinus des vecteurs modifiés. Les tests les comparent à une matérialisation explicite de tous les vecteurs sur de petites fixtures.

Relations retenues : synonymes d’un même sens WOLF (poids 1), catégorie par hyperonymie (0,2), adjectifs similaires (0,5) et flexions Lexique non ambiguës d’un lemme relié (0,75). Les relations WOLF sont symétrisées ; un mot garde au plus 32 voisins, avec un ordre déterministe. Une relation dont le cosinus original est inférieur à 0,05 est écartée. Le cap et la pondération limitent notamment l’effet des mots très généraux.

Seuls les littéraux marqués `ManVal*OK` ou appuyés par au moins deux sources dans leur annotation WOLF sont retenus. Les annotations `ManVal*AN` sont écartées. Le code conserve la casse, les accents et les mots effectivement présents dans le vocabulaire du jeu ; il ne crée pas de vecteur pour un terme absent. Il ne renforce pas les relations d’antonymie.

## Couverture et comparaison

L’export du 29 novembre 2026 conserve le Classique `e43c03d27a94564b3a9dc812` et ajoute Sens `9af2edde36a8979c09b91402` :

- **9 841 mots** ont des voisins directs dans la recette ; **2 203 des 5 006 mystères** en ont.
- **27 724 relations orientées**, recette complète et normes : **1 238 212 octets**, soit **1,18 Mio**.
- Tous les autres mots restent jouables. Même un mot sans voisin direct peut changer de score quand le vecteur de la cible est modifié, et son rang peut changer avec les scores des autres mots.

Le [rapport comparatif](references/semantic-mode.json) inclut un échantillon fixé avant la comparaison, ses températures et les premiers voisins. Quelques observations :

| Paire | Classique | Sens |
| --- | ---: | ---: |
| voiture / automobile | 46,99 | 75,75 |
| vélo / bicyclette | 69,86 | 88,38 |
| maison / habitation | 38,37 | 61,12 |
| médecin / docteur | 42,94 | 72,16 |
| chien / animal | 50,08 | 48,22 |
| chaud / froid | 75,98 | 75,98 |
| acheter / vendre | 73,74 | 76,01 |

Ces mesures décrivent les changements ; elles ne prouvent pas une meilleure qualité globale. Le rapprochement de certains synonymes est net, certaines catégories régressent et des antonymes restent proches. La couverture est volontairement prudente et incomplète. La polysémie demeure : le mode mélange encore les sens d’un mot, sans choisir un sens en fonction de la proposition. Des traductions WOLF erronées peuvent subsister. Le coefficient de 35 % est un choix de prototype, sans calibration sur des jugements humains. Le retour au Classique reste donc disponible.

## Chargement et sauvegardes

Le Classique conserve son identifiant, son espace, ses trois assets et l’empreinte de son cache existant. Ajouter le mode Sens ne force pas à retélécharger les vecteurs déjà en cache. Dans une même page, les deux modes partagent les vecteurs en mémoire ; le complément est chargé une seule fois lors de la première bascule vers Sens.

Le complément a une entrée IndexedDB séparée, avec validation de son SHA-256 et de sa structure à chaque lecture. Toutes les normes sont recalculées et comparées aux vecteurs partagés avant la première mise en cache ; cette validation complète est réutilisée uniquement pour les mêmes octets vérifiés. Une corruption ne supprime pas le cache classique. Une erreur de chargement permet de choisir Classique, tandis que les deux sauvegardes sont préservées. Le stockage reste facultatif ; s’il est refusé, les deux parties restent séparées en mémoire tant que la page est ouverte.

Clés locales : `lexicalis.save.v1` pour Classique (inchangée), `lexicalis.save.semantic.v1` pour Sens, `lexicalis.mode.v1` pour le choix. Les identifiants d’espace et de données empêchent de reprendre une sauvegarde classique comme si ses scores étaient ceux du mode Sens.

## Sources et reproduction

WOLF (Benoît Sagot, Darja Fišer et contributeurs), version 1.0b4, licence **CeCILL-C**. Le XML provient du [miroir WolfApi épinglé](https://github.com/sufianj/WolfApi/tree/549d10a0275d1b789272d57217a2e378e803e15a), dont le README identifie la source WOLF originale. SHA-256 : `479c8be9a1a8667a57da9887aecca76136631c4223fd744e6713cb40f31fa4ee`. Il s’agit d’une empreinte de la révision épinglée, pas d’un checksum publié par les auteurs de WOLF.

La [licence redistribuée par Open Multilingual Wordnet](https://github.com/omwn/omw-data/tree/406bf83b3c507a3d1f26e88252d5d66893fd36bf/wns/fra) est aussi épinglée et vérifiée. Le site fournit le XML intégral compressé, la licence HTML et le code de transformation ; ces ressources ne font pas partie du chargement du jeu. La licence HTML est convertie d’ISO-8859-1 vers UTF-8 sans modification de ses termes. Les attributions frWaC CC BY 3.0 et Lexique383 CC BY-SA 4.0 restent présentes. Les notices et les empreintes sont dans le manifeste.

```sh
python scripts/download_data.py --only semantic
python scripts/prepare_semantic.py --data public/data
npm test
python -m unittest discover -s tests -p 'test_*.py' -v
npm run test:modes
node scripts/compare-modes.mjs
node scripts/smoke-modes.mjs
```

Les tests d’interface utilisent de petites données synthétiques isolées. La dernière commande utilise les vrais assets et vérifie les trois modes dans Chromium sur ordinateur et en émulation Pixel 7 avec CPU ×4 : scores identiques au moteur Node, sauvegardes indépendantes, victoire, retour au Classique et actualisation sans requête de données après mise en cache. Les temps locaux ne mesurent ni le débit Internet ni un téléphone physique.
