# Comparer Classique et Sens pendant une partie

Le troisième choix du sélecteur, **Comparaison**, affiche les résultats des deux modèles pour **un seul mot mystère**. Une proposition compte comme un seul essai et reçoit deux températures, deux progressions et deux barres : Classique à gauche, Sens à droite. La dernière proposition sous le champ utilise la même ligne que la liste.

Au premier passage dans ce mode, une **copie de la partie ouverte** est reprise, avec son mystère, ses propositions, ses indices, sa dernière sélection et son état. Cela fonctionne aussi depuis une partie Sens ou une partie déjà terminée. Les parties originales ne sont pas modifiées. Si Comparaison possède déjà une sauvegarde, celle-ci est reprise ; elle n’est pas remplacée à chaque bascule.

La liste est triée par la température brute du **Classique**, avant arrondi. Les nouveaux indices proviennent également de son classement et sont évalués par les deux modèles. Ces choix sont indiqués à côté du sélecteur. Les doublons rappellent la ligne sans ajouter d’essai ni relancer les animations. Les propositions conservent la position de défilement.

Après une victoire ou un abandon, les **deux listes de 1 000 voisins** sont consultables, chacune dans son ordre réel. Sur ordinateur elles sont côte à côte ; sur mobile elles sont présentées l’une sous l’autre. « Nouvelle partie » démarre seulement une nouvelle comparaison ; les deux parties sources restent sauvegardées.

## Données et sauvegarde

Il s’agit d’un affichage des deux modèles existants : aucun troisième espace vectoriel, moyenne des températures ou nouvel entraînement. Les vecteurs et la recette lexicale sont partagés avec Classique et Sens. Si les deux modes ont déjà été chargés, passer à Comparaison ne demande aucune nouvelle ressource de données.

Le contrôleur utilise les deux moteurs inchangés. Le premier gère l’unique historique, les compteurs, les indices et l’issue. Le second calcule ses scores et rangs pour la cible exacte du premier. Le constructeur exige les mêmes mots, dans le même ordre, et le même ensemble de mystères. Une seule cible est tirée lors d’une nouvelle partie.

La clé de sauvegarde est `lexicalis.save.comparison.v1`. Les clés des deux premiers modes restent inchangées. L’identité de comparaison combine leurs identifiants de données et d’espaces, de façon à éviter une reprise silencieuse dans un modèle différent. Les noms des mots sont sauvegardés pour permettre une réindexation compatible.

Une copie initiale ne peut provenir que d’une sauvegarde valide d’un des deux modèles actuels. Une erreur de chargement ne crée pas de sauvegarde vide et conserve la copie en attente pour « Réessayer ». Si le stockage est refusé, les trois parties restent séparées en mémoire tant que la page est ouverte. Les cache et limites du mode Sens restent ceux décrits dans [sa documentation](mode-sens.md).

## Vérification

Le [rapport de validation](references/comparison-mode.json) conserve les identifiants des deux modèles, les scénarios d’interface, les mesures locales sur les vrais assets et les contrôles du paquet et de l’iframe.

```sh
npm test
npm run test:modes
node scripts/compare-modes.mjs
node scripts/smoke-modes.mjs
python scripts/build_site.py --output dist/comparison-release
node scripts/test-release.mjs dist/comparison-release
```

Les tests vérifient les scores et rangs identiques à ceux des modes isolés, la copie initiale depuis Classique ou Sens, les fins de partie, les trois sauvegardes, les doublons, les indices, le défilement, les animations réduites, les largeurs de 320 à 1 440 px, les erreurs et le cache. Les parcours réels utilisent Chromium sur ordinateur et en émulation Pixel 7 avec CPU ×4, ainsi qu’une iframe sur un autre site local. Aucun téléphone physique ni débit Internet n’est mesuré.
