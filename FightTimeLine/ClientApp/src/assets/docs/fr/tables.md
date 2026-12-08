# Vues en tableau

Un tableau présente le plan comme une liste d'attaques du boss, avec ce que votre groupe fait pour chacune d'elles. Utilisez-le comme antisèche sur un second écran, pour revoir le plan avec votre static, ou pour le publier en capture d'écran.

## Ouvrir un tableau

- **Menu → Ouvrir en tableau** ouvre le tableau dans un nouvel onglet du navigateur. Il reste en direct : les modifications du plan apparaissent dans le tableau, y compris celles faites par d'autres.
- **Menu → Vue tableau** affiche le tableau dans une fenêtre par-dessus le plan. Choisissez le modèle en haut.
- Sur la page d'accueil, l'icône de tableau à côté d'un plan l'ouvre directement sous forme de tableau.

## Les tableaux

| Tableau | Affiche |
| --- | --- |
| **Défense** (*Defensive cooldowns*) | Pour chaque attaque, les cooldowns défensifs actifs de chaque job. |
| **Chronologie** (*Descriptive*) | Chaque attaque avec son temps, ses étiquettes et sa description, comme une frise lisible du combat. |
| **Atténuations** | Pour chaque attaque, l'atténuation totale et les boucliers par joueur. |
| **Atténuations avec capacités** (*Defensive abilities*) | Une colonne par capacité défensive, avec une case à cocher par attaque. Vous pouvez **modifier le plan ici** : cochez une case pour utiliser la capacité sur cette attaque, ou décochez-la pour retirer l'utilisation. Une case que vous ne pouvez pas cocher signifie que la capacité est en recharge à ce moment. |

## Modifier dans un tableau

Dans les tableaux ouverts avec **Ouvrir en tableau**, vous pouvez aussi déplacer des cooldowns :

- Faites glisser l'icône d'une capacité de la ligne d'une attaque vers la ligne d'une autre attaque, dans la colonne du même job. Les lignes où elle peut aller deviennent vertes.
- Quand vous la déposez, la capacité est déplacée à un bon moment avant cette attaque.

Toutes les modifications vont dans le plan et peuvent y être annulées.

## Options

Le bouton **Options** du tableau vous permet de changer ce que le tableau affiche. Les options dépendent du tableau et comprennent :

- **Jobs Filter** et **Columns Filter** (filtre des jobs, filtre des colonnes) : choisissez les jobs et les colonnes à afficher ;
- **Use Attack Color** (utiliser la couleur de l'attaque) : colore les lignes selon les couleurs des attaques ;
- **Cover Attacks** (couvrir les attaques) : affiche aussi une capacité, estompée, sur chaque attaque suivante que son effet couvre encore ;
- **Show Healing** (afficher les soins) : inclut les capacités de soin. **Healing Detect Range** (plage de détection des soins) règle alors combien de secondes avant et après une attaque un soin compte pour elle ;
- **Filter by Ability** (filtrer par capacité) : les filtres de colonnes listent les noms des capacités, au lieu de *solo* et *party* ;
- **Add Solo Mitigations** (ajouter les atténuations solo) : ajoute les atténuations monocibles aux colonnes ;
- **Cell Options** et **Icon Size** (options des cellules, taille des icônes) : affichez les icônes, les noms, les temps et les cibles dans chaque cellule, et choisissez la taille des icônes.

Dans un tableau ouvert dans son propre onglet, cliquez sur un en-tête de colonne ou sur une cellule pour voir ses détails dans le panneau latéral, comme sur la frise.
