# Attaques du boss et phases

## Ajouter et modifier une attaque

Double-cliquez sur un espace vide de la ligne du boss pour ajouter une attaque, ou double-cliquez sur une attaque existante pour la modifier. L'onglet **Général** de la fenêtre contient :

| Champ | Signification |
| --- | --- |
| **Nom de l'attaque** | Affiché sur la frise. Les attaques qui portent le même nom sont listées dans *Similaires*. |
| **Type de dégâts** | *Physique*, *Magique* ou *Non aspecté*. Une atténuation qui ne fonctionne que sur un type n'est comptée que pour ce type. |
| **Temps** | `mm:ss` depuis le pull. Faites tourner la molette de la souris au-dessus du champ pour le changer de 1 seconde. Maintenez **Shift** pour le changer de 10 secondes, ou **Ctrl** pour le changer de 1 minute. |
| **Couleur** | Colore l'attaque sur la frise et dans les tableaux. |
| **Étiquettes** | Des étiquettes par lesquelles vous pouvez filtrer. Tapez l'étiquette de votre choix. Trois étiquettes décident aussi **qui l'attaque touche** quand l'atténuation est calculée : **Tank Buster** touche la cible actuelle du boss, **Share Damage** touche les tanks, et **AoE** touche tout le monde. |
| **Source de l'attaque** | L'ennemi qui l'utilise, pour les combats à plusieurs ennemis. |
| **Dégâts bruts** | Les dégâts avant atténuation. Nécessaires pour les avertissements de mort et les valeurs de PV. |
| **Description** | Des notes pour votre groupe, affichées dans le panneau latéral et dans les tableaux. |

- **OK** enregistre cette attaque.
- **OK pour tous** enregistre les modifications pour **toutes les attaques qui portent le même nom**. C'est pratique pour définir les dégâts ou les étiquettes d'une mécanique qui se répète.

Les onglets **Synchronisation FFLogs** et **Synchronisation des phases** servent aux [modèles de boss](#templates) et sont expliqués là-bas.

## L'attaque dans le panneau latéral

Cliquez sur une attaque pour voir :

- son moment, son type, ses étiquettes, sa source et sa description, avec un bouton ✎ pour la modifier ;
- **Pinned** (épinglée) : une attaque importée depuis FFLogs provient soit des incantations du boss, soit des dégâts subis par votre groupe, et le Filtre n'affiche que l'une des deux (voir [Options Filtre et Affichage](#view-filter)). Une attaque épinglée est affichée quel que soit votre choix ;
- **Copier** : copie l'attaque et active l'outil *Copier-coller*. Double-cliquez sur la ligne du boss pour la coller à ce moment, puis cliquez sur **Terminé**.
- l'atténuation pour cette attaque, expliquée dans [Vérifier l'atténuation](#mitigation) ;
- **Similaires** : toutes les attaques qui portent le même nom. Cliquez sur un temps pour y aller, ou sur **Tout sélectionner** pour les sélectionner toutes.
- **Données FFLogs** : les dégâts réels subis par chaque joueur, pour les combats importés.

## Plusieurs attaques à la fois

Sélectionnez plusieurs attaques avec **Ctrl**+clic, ou avec *Tout sélectionner* dans *Similaires*. Le panneau latéral affiche alors :

- **Distance** : le temps entre les deux premières attaques sélectionnées. Sélectionnez-en exactement deux pour mesurer l'écart entre elles ;
- **Copier** et **Supprimer** pour toutes ;
- **Définir la couleur** pour les colorer toutes d'un coup.

Pour dupliquer toute une séquence, sélectionnez-la, cliquez sur **Copier**, puis double-cliquez sur la ligne du boss là où la copie doit commencer. Les attaques gardent leur espacement.

## Phases

Les phases marquent des parties du combat, comme les temps morts, les intermissions ou les adds. Elles apparaissent sous forme de bandes colorées sur la ligne du boss.

1. Choisissez **Outils → Phases**.
2. Double-cliquez sur la ligne du boss là où la phase commence, puis là où elle se termine. La barre du haut indique lequel des deux elle attend.
3. Cliquez sur **Terminé** dans la barre du haut, ou appuyez sur **Esc**, pour terminer.

Cliquez sur une phase pour lui donner un **Commentaire** (son nom) et une **couleur**, ou pour la **Supprimer**. Si des phases se chevauchent, un clic à cet endroit les liste toutes. Activez **Affichage → Phases dans la zone du groupe** pour voir aussi les bandes derrière les lignes de votre groupe.
