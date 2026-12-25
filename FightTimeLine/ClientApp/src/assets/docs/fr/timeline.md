# Travailler avec la frise

Le plan a deux parties qui défilent toujours ensemble : la **ligne du boss** en haut et la **zone du groupe** en dessous. Faites glisser le séparateur entre les deux pour donner plus de place à l'une ou à l'autre.

## Se déplacer

| Faites ceci | Pour |
| --- | --- |
| Molette de la souris | Avancer et reculer dans le temps |
| Maintenez le bouton gauche de la souris sur un espace vide et faites glisser | Avancer et reculer dans le temps |
| **Ctrl** + molette de la souris | Zoomer et dézoomer (de 3 à 30 minutes à l'écran) |
| Bouton Actualiser (⟳, en haut à droite) | Redessiner la frise si elle s'affiche mal |

Le temps est affiché sous la forme `minutes:seconds` (minutes:secondes) depuis le pull. La frise va de 30 secondes avant le pull jusqu'à 30 minutes après.

## Ajouter des éléments

| Double-cliquez sur… | Pour… |
| --- | --- |
| un espace vide de la **ligne du boss** | ajouter une attaque du boss à ce moment |
| une **ligne de capacité** | utiliser cette capacité à ce moment |
| une **attaque du boss** | modifier l'attaque |
| la ligne vide d'un **job de tank** | faire de ce tank la première cible du boss |

## Sélectionner

- Cliquez sur un élément pour le sélectionner. Ses détails s'ouvrent dans le [panneau latéral](#mitigation).
- Maintenez **Ctrl** et cliquez pour sélectionner plusieurs éléments. Quand plusieurs attaques ou capacités sont sélectionnées, le panneau latéral propose des actions pour toutes à la fois.
- Cliquez sur le nom d'un job ou d'une capacité à gauche pour voir ses options.

Le panneau latéral affiche ce qui est sélectionné. Fermez-le avec **×** ou **Esc**, ou cliquez sur un endroit vide de la frise. Faites glisser son bord gauche pour l'élargir : il garde cette largeur. Cliquez sur le titre d'une partie, comme *Atténuations*, pour la replier ; elle reste repliée pour l'élément suivant.

## Déplacer et supprimer

- **Faites glisser** un élément sélectionné pour changer son moment. Si plusieurs éléments sont sélectionnés, ils se déplacent ensemble.
- Appuyez sur **←** ou **→** pour déplacer la sélection de 1 seconde. Maintenez **Ctrl** pour la déplacer de 10 secondes. Gardez la touche enfoncée pour continuer à la déplacer.
- Une capacité ne peut pas être déplacée à un moment où elle est encore en recharge. Le déplacement est refusé.
- **Faites glisser la fin de l'effet** d'une capacité que le joueur peut arrêter plus tôt, comme *Passe d'armes*, pour dire après combien de secondes il prend fin. Voir [Vérifier l'atténuation](#mitigation).
- Appuyez sur **Delete** pour supprimer les éléments sélectionnés.
- **Ctrl+Z** annule et **Ctrl+Y** rétablit. Vous pouvez aussi utiliser les boutons *Annuler* et *Rétablir*. Ils n'annulent que vos propres modifications, pas celles des personnes qui modifient le plan avec vous.

## Organiser les lignes

- Faites glisser le nom d'un job vers le haut ou vers le bas pour changer l'ordre des jobs. Faites glisser le nom d'une capacité pour réordonner les capacités de son job.
- Double-cliquez sur le **nom d'un job** pour réduire le job à moins de lignes, et double-cliquez de nouveau pour le développer.
- Double-cliquez sur le **nom d'une capacité** pour passer cette ligne en vue compacte.

## Outils

Le panneau **Outils** liste les outils et dit à quoi sert chacun. Un outil fait passer la frise dans un mode spécial. Tant qu'un outil est actif, son nom et la prochaine étape s'affichent dans la barre du haut à la place du bouton **Outils**. Cliquez sur **Terminé** ou appuyez sur **Esc** pour désactiver l'outil.

- **Phases.** Double-cliquez sur la ligne du boss une fois là où une phase commence et une fois là où elle se termine. Voir [Attaques du boss et phases](#boss-attacks).
- **Copier-coller.** Double-cliquez sur la ligne du boss pour coller à ce moment les attaques du boss copiées. Il peut être activé dès que des attaques du boss sont copiées.
- **Palette d'attaques.** Affiche les attaques du plan dans le panneau latéral. Cliquez-y sur une attaque pour activer l'outil **Tampon** : chaque double-clic sur la ligne du boss ajoute alors cette attaque à ce moment. Voir [Attaques du boss et phases](#boss-attacks). Une séquence se place de la même façon.
