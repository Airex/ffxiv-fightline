# Vues en tableau

Un tableau présente le plan comme une liste d'attaques du boss, avec ce que votre groupe fait pour chacune d'elles. Utilisez-le comme antisèche sur un second écran, pour revoir le plan avec votre static, ou pour le publier en capture d'écran.

## Ouvrir un tableau

- **Menu → Ouvrir en tableau** ouvre le tableau dans un nouvel onglet du navigateur. Il reste en direct : les modifications du plan apparaissent dans le tableau, y compris celles faites par d'autres.
- **Menu → Vue tableau** affiche le tableau dans une fenêtre par-dessus le plan. Choisissez le tableau en haut : la fenêtre s'ouvre sur le dernier que vous avez consulté. **Ouvrir dans un nouvel onglet** ouvre le même tableau dans son propre onglet, où vous pouvez le modifier.
- Sur la page d'accueil, l'icône de tableau à côté d'un plan l'ouvre directement sous forme de tableau.
- Sur la page d'accueil, **Nouveau plan en tableau** (touche `G`) commence un nouveau plan dans le tableau **Atténuations avec capacités** : ajoutez les jobs de votre groupe avec **Ajouter un job**, puis les attaques avec **Ajouter une attaque**.

## Les tableaux

| Tableau | Affiche |
| --- | --- |
| **Défense** (*Defensive cooldowns*) | Pour chaque attaque, les cooldowns défensifs actifs de chaque job. |
| **Chronologie** (*Descriptive*) | Chaque attaque avec son temps, ses étiquettes et sa description, comme une frise lisible du combat. |
| **Atténuations** | Pour chaque attaque, l'atténuation totale et les boucliers par joueur. |
| **Atténuations avec capacités** (*Defensive abilities*) | Une ligne par attaque avec son temps, ses dégâts et l'**Atténuation** : l'atténuation et le bouclier les plus faibles parmi les joueurs touchés, et en rouge le nombre de morts. Survolez-la pour voir chaque joueur. Puis une colonne par capacité défensive, groupées par job, où chaque cellule montre la capacité à cette attaque : **vert avec un temps**, utilisée pour l'attaque à ce moment ; **vert clair**, encore active depuis une utilisation antérieure ; **hachuré**, en recharge ; **en pointillés**, prête. Le temps, l'attaque, les dégâts et l'atténuation restent visibles quand vous faites défiler sur le côté. Vous pouvez **modifier le plan ici** : cliquez sur une cellule pour utiliser la capacité ou retirer l'utilisation. |
| **Dégâts subis** | Une ligne par attaque avec son temps, son nom et ses dégâts, puis une colonne par joueur : les dégâts que le joueur subit après atténuation, avant boucliers, et les PV qui lui restent avec leur part des PV max (`90k → 30k 25%`). Un coup mortel est en rouge, avec ☠ et l'excédent. Pour une attaque importée de FFLogs, **Ce pull** en dessous fait de même à partir des dégâts subis par ce joueur dans le pull, et **Logs** montre ce que FFLogs a enregistré. Survolez une cellule pour les détails. Ce sont des estimations, le plan dans le pire des cas, comme dans le panneau latéral de l'attaque. |
| **Utilisation des temps de recharge** | Une ligne par capacité de chaque job avec un temps de recharge : le job, la capacité, ses utilisations dans le plan face à celles qui tiennent du pull à la dernière attaque du boss (chacune dès que le temps de recharge ou une charge le permet), comme *4 sur 6*, et chaque utilisation placée si tard qu'une suivante ne tient plus, comme *Dérive à 01:15, utilisations perdues : 1*. Cliquez sur le job, la capacité ou une dérive pour l'ouvrir. En lecture seule. **Masquer les capacités que le plan n'utilise pas** retire les lignes des capacités inutilisées. |
| **Comparaison avec un pull** | Ouvert depuis la barre d'une comparaison avec un pull (**Tableau**), avec le pull dans son lien : une ligne par utilisation prévue, avec le job, la capacité, l'heure du plan, l'heure du pull et le résultat (*À l'heure*, *En retard de 6 s*, *En avance de 4 s*, *Manquée*, *Non atteinte*), puis une ligne pour chaque utilisation du pull absente du plan (*Hors du plan*). Quand le pull suit la chronologie du boss et a 2 s ou plus d'avance ou de retard sur le plan, une colonne **Shift** (décalage) dit de combien pour chaque utilisation (*11 s d'avance*) ; l'heure du pull reste celle du rapport. Cliquez sur une utilisation pour l'ouvrir. En lecture seule. **Masquer les utilisations à l'heure** retire les lignes à l'heure. |
| **Statistiques du rapport** | Ouvert depuis la barre des statistiques du rapport (**Ouvrir le tableau**), avec le rapport et ses pulls dans son lien : chaque utilisation prévue sur l'ensemble des pulls, ou les attaques dont les joueurs sont morts (voir plus bas). En lecture seule. |
| **Différences entre versions** | Ouvert depuis **Menu → Versions** (**Comparer les deux**) ou depuis la barre d'une comparaison (**Ouvrir la liste**), avec les deux versions dans son lien : une ligne par différence, d'abord les réglages du plan, le groupe et les séquences, puis par moment. **Quoi** est le job, le boss ou le plan, **Élément** la capacité, l'attaque, la phase, la séquence ou le réglage, **Changement** indique *Ajouté*, *Retiré*, *Déplacé* ou *Modifié* et ce qui a changé, et les deux dernières colonnes ce que c'est dans chaque version. En lecture seule. |
| **Aide-mémoire** | Les utilisations d'un joueur dans l'ordre du combat, chacune avec les attaques du boss qu'elle vise (voir plus bas). En lecture seule. |

## Aide-mémoire

L'**Aide-mémoire** liste les utilisations d'un joueur dans l'ordre du combat, pour que chaque joueur ne lise que sa part du plan : le moment où appuyer, la capacité (avec l'icône du joueur sur qui elle est lancée, quand elle a une cible) et **For** (pour), les attaques du boss que l'utilisation vise. Toutes les capacités que le joueur a prévues y figurent : défensives, soins et le reste, comme *Provocation* ou un médicament. Les capacités que le niveau du combat n'a pas sont laissées de côté.

- **For** d'une capacité défensive : les attaques qui tombent pendant son effet et touchent les joueurs qu'elle protège, tout le monde pour une défensive de groupe, sinon le joueur sur qui elle est lancée. Pour un soin : les attaques de 5 s avant à 5 s après lui. Les autres capacités n'en ont pas.
- Ouvrez-le depuis le panneau latéral d'un job (**Aide-mémoire**, sur le plan ou dans un tableau), ou comme tout autre tableau : **Menu → Ouvrir en tableau**, **Menu → Vue tableau**, ou l'icône de tableau d'un plan sur la page d'accueil. **Joueur** dans **Options** choisit de qui il liste les utilisations ; il commence par le premier job du groupe.
- Avec une **Phase** choisie dans **Options**, une utilisation est listée quand elle commence dans la phase ou vise une de ses attaques : un bouclier lancé juste avant une phase pour sa première attaque figure dans l'aide-mémoire des deux phases.
- Une utilisation arrêtée à la main (voir [Vérifier l'atténuation](#mitigation)) porte ses secondes après le nom, *Passe d'armes · 5 s* : le joueur sait combien de temps la maintenir.
- **Menu → Image** l'enregistre en PNG. Le titre reprend d'abord le nom du joueur et le nom du plan.

## Checkpoints

Dans un plan avec un [checkpoint](#boss-attacks), un tableau dans l'ordre du combat, l'aide-mémoire compris, a une ligne **Checkpoint** là où le combat reprend, aussi dans son image. Les temps suivants repartent de 0:00 ; **L’horloge repart au checkpoint** dans **Options** le désactive. Un temps que vous modifiez dans sa cellule est le temps depuis le pull.

## Statistiques du rapport

Le tableau **Statistiques du rapport** s'ouvre depuis la barre des statistiques du rapport (voir [Importer depuis FFLogs](#fflogs)). **Afficher** dans **Options** choisit ce qu'il liste :

- **Utilisations** : une ligne par utilisation prévue, avec le job, la capacité, son heure dans le plan, **Pulls** (les pulls qui l'ont atteinte : ils avaient un joueur de son job, et ont fait l'utilisation, ou ont duré jusque-là sans sauter cette partie du combat), combien de fois elle a été **à l'heure**, **en retard**, **en avance** ou **manquée**, et **Avg offset**, l'écart moyen des retards et des avances (*+4 s*). Les utilisations le plus souvent pas à l'heure viennent d'abord, puis par heure ; une utilisation qu'aucun pull n'a atteinte vient en dernier. Cliquez sur une utilisation pour l'ouvrir. **Masquer les utilisations toujours à l'heure** laisse de côté celles à l'heure dans chaque pull qui les a atteintes.
- **Morts** : une ligne par groupe de morts, les plus nombreux d'abord : l'heure (de la première mort du groupe à la dernière), l'attaque qui a tué telle que FFLogs la nomme, les **Deaths** (morts), les **Pulls** où elles ont eu lieu, les **First deaths** (chacune la première de son pull ; les joueurs morts au même instant comptent tous) et les **Players** (joueurs) avec leurs jobs.

Le tableau relit les pulls depuis son lien, à partir de ce que ce navigateur en a gardé quand la page du plan les a lus. Chaque pull est aligné sur la chronologie du boss du plan, sauf si **Suivre la chronologie du boss** est désactivé dans la barre des statistiques.

## Modifier dans un tableau

Dans les tableaux ouverts avec **Ouvrir en tableau**, vous pouvez modifier le plan. Chaque modification va dans le plan et parvient aux autres. **Annuler** et **Rétablir** dans la barre du haut (ou Ctrl+Z et Ctrl+Y) reviennent sur ce que vous avez fait. Sur un téléphone, le tableau est en lecture seule.

**Jobs**

- **Ajouter un job** dans la barre du haut ajoute des jobs ou un groupe enregistré, comme sur le plan.
- Pour retirer un job, survolez son en-tête et cliquez sur **×**, ou cliquez sur l'en-tête et choisissez **Supprimer** dans le panneau latéral. **Annuler** le rétablit.

**Attaques**

- **Ajouter une attaque** dans la barre du haut ajoute une attaque 10 secondes après la dernière, avec la même petite boîte d'ajout que sur le plan.
- **Pastilles d'attaques** dans la barre du haut affiche au-dessus du tableau une bande avec les attaques du plan, une fois chacune. Cliquez sur une pastille pour ajouter cette attaque de nouveau après l'attaque sélectionnée, ou 10 secondes après la dernière si aucune n'est sélectionnée. Pointez une pastille pour marquer les lignes de ses copies, et faites un clic droit dessus pour les modifier ou les colorer toutes à la fois. Ce réglage est gardé dans ce navigateur. Les séquences ont aussi leurs pastilles : un clic ajoute toute la séquence à cet endroit.
- **Plan auto** dans la barre du haut ajoute de l'atténuation jusqu'à ce que chaque coup laisse à chaque joueur plus de PV que voulu, comme sur le plan. Avec une attaque sélectionnée, il peut planifier cette attaque seule.
- Pointez une ligne et cliquez sur **⋯** à son début, ou faites un clic droit sur la ligne, pour ouvrir son menu : **Modifier l'attaque…**, **Insérer une attaque après…**, **Dupliquer l'attaque**, **Répéter l'attaque…**, **Copier l'attaque**, **Coller après cette attaque** et **Supprimer l'attaque**. Les attaques copiées ici peuvent être collées sur le plan, et inversement.
- Double-cliquez sur le temps ou le nom d'une attaque pour le modifier dans sa cellule. Entrée enregistre, Échap annule.
- Cliquez sur une attaque pour la sélectionner. Ensuite **Delete** la supprime, **Enter** la modifie, **Ctrl+C** la copie, **Ctrl+V** colle après elle et **Ctrl+D** la duplique.

**Cooldowns**

- Dans le tableau **Défense**, pointez la cellule d'un job et cliquez sur **+** : la liste montre les défenses de ce job qui peuvent couvrir l'attaque. Celle que vous choisissez est utilisée à un bon moment avant l'attaque.
- Dans le tableau **Dégâts subis**, pointez la cellule d'un joueur et cliquez sur **+** pour ajouter de la même façon une de ses défensives. La ligne montre aussitôt les nouveaux nombres.
- Faites un clic droit sur un cooldown et choisissez **Retirer la compétence**, ou cliquez dessus et appuyez sur **Delete**.
- Faites glisser l'icône d'un cooldown de la ligne d'une attaque vers la ligne d'une autre attaque, dans la colonne du même job. Les lignes où il peut aller deviennent vertes. Quand vous le déposez, le cooldown est déplacé à un bon moment avant cette attaque.
- Dans **Atténuations avec capacités**, cliquez sur une cellule prête pour utiliser la capacité avant l'attaque, ou sur une cellule verte pour retirer l'utilisation. Survolez une cellule pour voir quand la capacité a été utilisée et quand elle est de nouveau prête.

## Le menu d'un tableau

Un tableau ouvert dans son propre onglet a le bouton **Menu** (☰) de la frise, à gauche de la barre du haut. Ses commandes fonctionnent comme dans la frise, pour le tableau :

- **Plan** : **Nouveau** commence un plan vide dans le même tableau. **Charger**, **Enregistrer**, **Exporter** et **Modèles de boss** fonctionnent comme dans la frise. Un plan enregistré en copie s'ouvre dans le même tableau.
- **Tableaux** : **Ouvrir dans la frise** affiche le plan dans la frise, et **Changer de tableau** l'affiche dans un autre tableau, les deux dans le même onglet. **Image** enregistre ou copie le tableau en image (voir plus bas).
- **FFLogs** : **Importer** commence un nouveau plan à partir d'un combat d'un rapport et l'affiche dans le même tableau. **Importer les attaques du boss** remplace les attaques du boss du plan par celles d'un rapport, en une seule étape à annuler : le groupe et ses capacités restent.

Sur un téléphone, le menu n'est pas affiché, comme les autres boutons qui modifient le plan.

## Options

Le bouton **Options** du tableau vous permet de changer ce que le tableau affiche. Les options dépendent du tableau et comprennent :

- **Phase** : n'affiche qu'une phase du plan au lieu du **Combat entier**, ou avec **Hors des phases** ce qui n'est dans aucune. L'option existe dans un plan qui a des [phases](#boss-attacks). L'image et le lien du tableau la suivent, et **Ajouter une attaque** ajoute dans cette phase. Une étiquette dans la barre du haut nomme la phase ; son **×** affiche de nouveau le combat entier. Les temps restent ceux du combat entier. **Utilisation des temps de recharge**, **Statistiques du rapport** et **Différences entre versions** montrent toujours le combat entier ;
- **Jobs Filter** et **Columns Filter** (filtre des jobs, filtre des colonnes) : choisissez les jobs et les colonnes à afficher ;
- **Use Attack Color** (utiliser la couleur de l'attaque) : colore les lignes selon les couleurs des attaques ;
- **Cover Attacks** (couvrir les attaques) : affiche aussi une capacité, estompée, sur chaque attaque suivante que son effet couvre encore ;
- **Show Healing** (afficher les soins) : inclut les capacités de soin. **Healing Detect Range** (plage de détection des soins) règle alors combien de secondes avant et après une attaque un soin compte pour elle ;
- **Filter by Ability** (filtrer par capacité) : les filtres de colonnes listent les noms des capacités, au lieu de *solo* et *party* ;
- **Add Solo Mitigations** (ajouter les atténuations solo) : ajoute les atténuations monocibles aux colonnes ;
- **Masquer les attaques qui ne touchent personne** et **Afficher ce pull et les dégâts des logs**, dans **Dégâts subis** : retirent les lignes des attaques qui ne touchent aucun joueur, et affichent ou masquent les lignes venant de FFLogs.
- **Cell Options** et **Icon Size** (options des cellules, taille des icônes) : affichez les icônes, les noms, les temps et les cibles dans chaque cellule, et choisissez la taille des icônes.

Dans un tableau ouvert dans son propre onglet, cliquez sur un en-tête de colonne ou sur une cellule pour voir ses détails dans le panneau latéral, comme sur la frise.

## Enregistrer le tableau en image

**Menu → Image** crée une image du tableau, à publier là où un lien ne suffit pas, comme dans un chat.

- **Titre** : écrit au-dessus du tableau. Il reprend d'abord le nom du plan ; laissez-le vide pour ne pas en avoir. Quand le tableau ne montre qu'une phase, le titre proposé la nomme aussi.
- **Masquer les attaques sans atténuation ni bouclier** : retire les lignes des attaques pour lesquelles aucun joueur touché n'a d'atténuation ni de bouclier.
- **Enregistrer en PNG** télécharge l'image. **Copier** la place dans le presse-papiers, pour la coller directement dans un chat ; les navigateurs qui ne savent pas copier d'images n'affichent pas ce bouton.

L'image montre le tableau tel qu'il est à l'écran : mêmes colonnes, mêmes filtres et mêmes options. Le tableau y est entier, avec toutes ses lignes, même celles qu'il faudrait faire défiler. Les boutons d'édition n'y figurent pas.
