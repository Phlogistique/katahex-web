# Notes sur les échelles et leurs définitions

Notes de travail pour les exercices « connecter ou obtenir une échelle » des templates de création d'échelle. Rouge attaque vers le bord du bas, l'échelle va vers la droite sauf mention contraire. Les coordonnées de cases (d2, c3…) sont celles des diagrammes HexWiki de chaque template : la lettre est la colonne, le chiffre compte les lignes depuis le haut du diagramme.

## Vocabulaire

- **Ligne k :** la ligne à distance k du bord de Rouge ; la ligne 1 touche le bord.
- **P (pierre de poussée) :** la dernière pierre de Rouge dans l'échelle, sur la ligne k.
- **B (case de blocage) :** la case juste sous P, en direction de l'échelle, où Bleu bloque normalement.
- **Pousser :** pour Rouge, jouer la case suivante de la même ligne ; pour Bleu, bloquer sur B.
- **Céder (yield) :** Bleu bloque ailleurs et laisse Rouge descendre d'une ligne ; l'échelle continue sur une ligne plus basse.
- **Échelle « en main » (Rouge au trait) :** Rouge peut pousser et sa poussée force Bleu à répondre.
- **Échelle « vivante » (Bleu au trait) :** Rouge vient de pousser et Bleu doit répondre. Deux échelles vivantes en même temps sont impossibles : ce seraient deux menaces de connexion, donc une connexion.

## La définition de Selinger (HexWiki, « Theory of ladder escapes »)

Seule définition rigoureuse trouvée. C'est une page wiki, pas un article relu, écrite surtout par Peter Selinger à partir d'une analyse de Wccanard (2016). J'ai vérifié les théorèmes cités ici dans le texte de la page.

- **Une échelle est un pattern, pas une suite de coups.** L_k est une « pierre d'échelle » rouge sur la ligne k, Bleu au trait, plus des cases qui doivent être vides sous elle et devant elle. La connexion de la pierre au groupe de Rouge est supposée. Les cases derrière ne sont pas exigées : des pierres bleues sur la ligne 1 à gauche sont permises.
- **Cases vides exigées :**
  - ligne 2 : 1 case, sous P à droite ;
  - ligne 3 : le triangle de 3 cases sous P (B et son template II) ;
  - ligne 4 : le triangle de 6 cases sous P ;
  - ligne 5 : le triangle de 10 cases plus 3 cases à sa gauche, soit 13.
  La page montre que remplir une seule de ces cases peut suffire à arrêter l'échelle.
- **Ligne 6 et plus :** il n'existe pas d'échelle au sens habituel. Le « switchback de la ligne 2 à la ligne 6 » empêche Rouge de continuer à pousser, même avec une place vide illimitée.
- **Échappée (ladder escape) :** un pattern P est une échappée de ligne k si, pour tout n ≥ 0, « L_k, puis n colonnes vides de hauteur k, puis P » est une connexion virtuelle (une connexion que Rouge garantit même si Bleu joue en premier) entre la pierre d'échelle et le bord, Bleu au trait. Bleu qui joue devant l'échelle est couvert automatiquement.
- **Tests finis (théorèmes de la page) :**
  - ligne 2 : la distance n = 0 suffit (théorème 1) ;
  - ligne 3 : n = 0 et n = 1, nécessaire et suffisant (théorème 5) ;
  - ligne 4 : n = 0 à 6, nécessaire et suffisant (théorème 8) ; un test plus court, avec les patterns réduits pour les cessions vers les lignes 3 et 2, est suffisant (théorème 6) ;
  - ligne 5 : seulement des tests suffisants (théorèmes 9 et 11). Le lemme 10 montre que la technique de preuve habituelle ne marche pas.
- **« Une échelle plus basse est meilleure » n'est pas toujours vrai :** le lemme 3 montre qu'une échappée de ligne 3 n'échappe aux échelles de ligne 2 qu'à partir de 2 colonnes de distance ; la page donne un contre-exemple à distance 0.

## Templates de création d'échelle

- **Définition HexWiki (informelle) :** « une sorte de template de bord qui garantit que le propriétaire peut soit connecter au bord, soit, à défaut, obtenir une ou plusieurs échelles indiquées ». Les templates garantissent « au moins l'échelle indiquée (ou une meilleure) ».
- **Conventions des diagrammes :**
  - les cases marquées « → » et « ← » doivent être vides ;
  - les cases grises ne font pas partie du template, Bleu peut les occuper ;
  - les pierres marquées « ↑ » sont supposées connectées vers le haut ;
  - deux échelles de la même couleur : Rouge obtient les deux ; de couleurs différentes : Rouge choisit l'une des deux.
- **Indice d'une définition formelle :** dans « Theorems about templates », la preuve du théorème 6 utilise « B crée une échelle de ligne 2 si et seulement si B', avec une pierre rouge sur la case d'échelle, est connecté ». Créer une échelle veut donc dire, implicitement : le template suivi de n'importe quelle échappée est une connexion.
- **Définition proposée (la mienne, pas dans la littérature) :** T est un template de création pour la ligne k si, pour toute échappée P de ligne k et tout n ≥ 0, T + n + P est une connexion virtuelle, Bleu au trait. Elle traite le choix de la ligne, les cessions, le blocage anticipé et Bleu qui joue devant, sans taille de plateau. Il lui manque un test fini, comme ceux de Selinger pour les échappées.

### Templates à deux côtés : trois cas

- **Rouge obtient les deux échelles :** Bleu au trait ; pour tout coup bleu, Rouge connecte, ou se retrouve au trait avec une échelle en main de chaque côté. En pratique, Bleu doit répondre à une échelle vivante d'un côté ; après sa réponse, Rouge peut continuer ce côté ou commencer l'autre. Un seul exercice.
- **Rouge choisit le côté :** pour chaque côté séparément, Rouge force une connexion ou une échelle vivante de ce côté. Deux preuves, deux exercices.
- **Bleu choisit le côté :** Rouge force une connexion ou une échelle vivante d'un côté, sans choisir lequel. Une preuve. HexWiki n'a pas de convention de dessin pour ce cas.

## Ce que les essais sur le catalogue ont montré

Essais faits dans une copie de travail, rien n'est dans le dépôt. Le catalogue a 27 templates de création.

- **« Définition 22 » (la nôtre, statique) :** Bleu au trait ; P rouge dans la colonne fléchée, sur la ligne j, joint aux terminaux ; B vide ; Rouge jouant B connecterait par le template de la ligne j − 1 posé sur B (template II, ziggurat, IV1a, V1a), droit ou miroir, sans pierre bleue dans son porteur ; la même condition pour chaque poussée suivante, sur un plateau vide au-delà de la colonne fléchée.
- **Correction nécessaire :** P doit pouvoir être joint virtuellement aux terminaux, par des templates dont le porteur évite les cases de l'échelle. Sinon Bleu joue B avant que Rouge ait fermé son pont.
- **Résultat :** 22 templates prouvés, 4 échouent (4th-row-a, 4th-row-e, 5th-row-a, 5th-row-f), 6th-row-c indécis (31 cases vides, budget dépassé). Pour les templates à deux côtés, les preuves faites sont plus faibles que ce que HexWiki affirme : chaque côté séparément quand HexWiki dit « les deux », l'union quand HexWiki dit « Rouge choisit » (6th-row a, b, d).
- **5th-row-f, limite du solveur :** les deux pierres ↑ sont des buts séparés, et une pierre jointe à « c1 ou e1 » par deux cases différentes n'est pas vue comme jointe. Avec les deux pierres réunies (une pierre rouge en d1), tout passe. Correctif : traiter les pierres ↑ comme un seul groupe.
- **Blocage anticipé (4th-row-a contre d3, et cas semblables dans 4th-row-e et 5th-row-a) :** Bleu joue B avant que Rouge pousse. Rouge pousse quand même (d2), sa poussée force Bleu par l'autre case sous elle (c3 vers le bord), et l'échelle de ligne 3 continue une colonne plus loin, hors du diagramme (e2, f2…). Au sens de Selinger, d2 n'est pas une échelle (d3 est dans le triangle) ; Rouge obtient L3 en e2. Le solveur ne le voit pas car il ne laisse pas Rouge jouer hors du diagramme. L'extension « menace arrière à la première poussée » fait passer 4th-row-a.
- **Poussée pas encore jointe (4th-row-e contre d3, 5th-row-a contre f4, d5, e5, f5) :** Rouge gagne par une double menace, la menace d'échelle plus la reconnexion de P. Une vérification position par position ne le voit pas. Pour 5th-row-a, cause supposée, non vérifiée.
- **4th-row-e contre b4, erreur probable du catalogue :** aucune réponse rouge dans toutes les variantes essayées (plateau élargi de 1 à 4 colonnes, flèches déplacées, menace arrière, III1b et IV1d comme menaces).
- **Bleu qui bloque ailleurs que sur B est une cession :** exemple 4th-row-a, Bleu c2, Rouge d1, Bleu e3 ; Rouge joue e2 et obtient une échelle de ligne 3 (avec 2 ou 3 colonnes de plus, le solveur trouve que e2 gagne). J'avais d'abord cru à un trou de la définition ; c'était un plateau élargi trop étroit.
- **Plateau élargi :** élargir le diagramme de quelques colonnes vides et y déplacer les flèches répare certains cas et en casse d'autres, selon la largeur choisie. La largeur fait partie de la question posée, ce qui rend ce test peu fiable.

## Autres sources

- **Go (Crâşmaru et Tromp, « Ladders are PSPACE-complete », 2000) :** une échelle est un jeu restreint où l'attaquant ne joue que des coups qui menacent de capturer immédiatement. Transposé au Hex : Rouge ne joue que des coups qui menacent de connecter immédiatement. C'est plus étroit que Selinger, qui permet aussi les sauts et les pivots.
- **Benzene (programme de l'université de l'Alberta) :** précalcule les échelles comme « début, colonnes vides, fin », pour chaque taille de plateau. Version finie de L_k + n + P.
- **Informelles seulement :** Anshelevich (connexions virtuelles hiérarchiques), Henderson (thèse 2010), van Rijswijck (mémoire 2000), Seymour (« Hex: A Strategy Guide »), pages HexWiki « Ladder », « Ladder handling », « Ladder escape ».
- **Non lues :** Browne, « Hex Strategy » (chapitre 7 sur les échelles) ; Hayward et Toft, « Hex: The Full Story ».

## Questions ouvertes

- Choisir entre la définition proposée ci-dessus (connexion avec toute échappée) et une version statique : forcer une connexion ou une instance de L_j pour une ligne fléchée j, avec le triangle vide et le droit pour Rouge de pousser juste hors du diagramme.
- Trouver un test fini pour la définition proposée.
- Comparer nos preuves d'échappées (`escapeOf` dans `ladders.ts`) aux tests finis de Selinger.
- Switchbacks et foldbacks : marquer à la main les cases « échelle récupérée » ou ignorer ces exercices (question 12, sans réponse).
