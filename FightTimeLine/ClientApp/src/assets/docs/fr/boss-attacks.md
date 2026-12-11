# Attaques du boss et phases

## Ajouter et modifier une attaque

Double-cliquez sur un espace vide de la ligne du boss pour ajouter une attaque, ou double-cliquez sur une attaque existante pour la modifier. **+ Attaque** en haut ajoute une attaque 10 secondes après la dernière, puis la sélectionne. Tant que le plan n’a aucune attaque, la ligne du boss indique comment ajouter la première. L'onglet **Attaque** de la fenêtre contient (le curseur commence dans le nom) :

| Champ | Signification |
| --- | --- |
| **Nom de l'attaque** | Affiché sur la frise. Les attaques qui portent le même nom sont listées dans *Similaires*. |
| **Type de dégâts** | *Physique*, *Magique* ou *Non aspecté*. Une atténuation qui ne fonctionne que sur un type n'est comptée que pour ce type. |
| **Cibles** | Qui l’attaque touche. **Toute l’équipe** : tout le monde subit tous les dégâts. **Ciblée** : chaque joueur choisi subit tous les dégâts. **Package** : les joueurs choisis se partagent les dégâts à parts égales. Choisissez des joueurs ou des groupes : **Cible du boss** (le tank que le boss cible quand l’attaque frappe, *Provocation* comprise), **Tanks**, **Soigneurs** et **DPS**. Un modèle de boss garde les groupes mais pas les joueurs, qui appartiennent au plan. Une attaque sans personne de choisi ne touche personne et figure dans les avertissements (le bouton rouge ⚠), comme une attaque sur la cible du boss quand le boss n’en a pas. |
| **Boss non ciblable** | Cochez-la pour une attaque que le boss lance alors qu'il ne peut pas être ciblé, comme pendant une phase intermédiaire. Rétorsion, Restreinte, Embrouillement et Brise-arme n'ont alors aucun effet contre elle, et leur utilisation pour elle est signalée par un avertissement. |
| **Temps** | `mm:ss` depuis le pull ; `m:ss` ou un nombre de secondes marche aussi. Faites tourner la molette de la souris au-dessus du champ pour le changer de 1 seconde. Maintenez **Shift** pour le changer de 10 secondes, ou **Ctrl** pour le changer de 1 minute. |
| **Couleur** | Colore l'attaque sur la frise et dans les tableaux. Le cercle barré retire la couleur. |
| **Étiquettes** | Des étiquettes par lesquelles vous pouvez filtrer. Tapez l'étiquette de votre choix. Qui l’attaque touche se règle sous **Cibles**. Dans les plans d’avant **Cibles**, les étiquettes **Tank Buster**, **Share Damage** et **AoE** en décident encore tant que vous ne changez pas **Cibles**, et elles restent accordées avec lui pour les anciennes versions du site. |
| **Source de l'attaque** | L'ennemi qui l'utilise, pour les combats à plusieurs ennemis. |
| **Dégâts bruts** | Les dégâts avant atténuation. Nécessaires pour les avertissements de mort et les valeurs de PV. Saisissez-les sous la forme `120000`, `120 000`, `300k` ou `1,5k`. |
| **Description** | Des notes pour votre groupe, affichées dans le panneau latéral et dans les tableaux. |

- **Ajouter** (pour une nouvelle attaque) ou **Enregistrer** enregistre cette attaque. **Entrée** dans un champ fait de même. Enregistrer une attaque sans la changer n'ajoute rien à annuler.
- **Enregistrer dans les…** enregistre les modifications pour **toutes les attaques qui portent le même nom** ; chacune garde son propre temps. C'est pratique pour définir les dégâts ou les étiquettes d'une mécanique qui se répète. Le bouton apparaît quand le plan a plus d'une attaque de ce nom, et indique leur nombre.
- Un nom vide, ou un temps qui n'est pas au format `mm:ss`, est marqué en rouge et l'attaque n'est pas enregistrée.

Les onglets **Synchro FFLogs** et **Phases** servent aux [modèles de boss](#templates) et sont expliqués là-bas.

## L'attaque dans le panneau latéral

Cliquez sur une attaque pour voir :

- son moment, son type, ses étiquettes, sa source, ses dégâts bruts et sa description, avec un bouton ✎ pour la modifier ;
- **Épingler** (le bouton en forme d'épingle, uniquement pour les attaques importées) : une attaque importée depuis FFLogs provient soit des incantations du boss, soit des dégâts subis par votre groupe, et le Filtre n'affiche que l'une des deux (voir [Options Filtre et Affichage](#view-filter)). Une attaque épinglée est affichée quel que soit votre choix ;
- **Copier** : copie l'attaque et active l'outil *Copier-coller*. Double-cliquez sur la ligne du boss pour la coller à ce moment, puis cliquez sur **Terminé**.
- l'atténuation pour cette attaque, expliquée dans [Vérifier l'atténuation](#mitigation) ;
- **Similaires** : toutes les attaques qui portent le même nom. Cliquez sur un temps pour y aller, ou sur **Tout sélectionner** pour les sélectionner toutes.
- **Données FFLogs** : les dégâts réels subis par chaque joueur, pour les combats importés.

## Plusieurs attaques à la fois

Sélectionnez plusieurs attaques avec **Ctrl**+clic, ou avec *Tout sélectionner* dans *Similaires*. Le panneau latéral affiche alors :

- **Distance** : le temps de la première attaque sélectionnée à la dernière. Sélectionnez-en deux pour mesurer l'écart entre elles ;
- **Copier** et **Supprimer** pour toutes ;
- **Définir la couleur** : cliquez sur une couleur pour les colorer toutes d'un coup, ou sur le cercle barré pour leur retirer leur couleur ;
- **Sélection** : les attaques sélectionnées, dans l'ordre chronologique. Cliquez sur l'une d'elles pour ne sélectionner qu'elle.

Pour dupliquer toute une séquence, sélectionnez-la, cliquez sur **Copier**, puis double-cliquez sur la ligne du boss là où la copie doit commencer. Les attaques gardent leur espacement.

## Phases

Les phases marquent des parties du combat, comme les temps morts, les intermissions ou les adds. Elles apparaissent sous forme de bandes colorées sur la ligne du boss.

1. Choisissez **Outils → Phases**.
2. Double-cliquez sur la ligne du boss là où la phase commence, puis là où elle se termine. La barre du haut indique lequel des deux elle attend.
3. Cliquez sur **Terminé** dans la barre du haut, ou appuyez sur **Esc**, pour terminer.

Cliquez sur une phase pour lui donner un **Commentaire** (son nom : appuyez sur **Enter** ou cliquez sur **Enregistrer**) et une **couleur**, ou pour la **Supprimer**. **+** après les couleurs permet de choisir n'importe quelle autre couleur. Si des phases se chevauchent, un clic à cet endroit les liste toutes : choisissez-en une. Activez **Affichage → Phases dans la zone du groupe** pour voir aussi les bandes derrière les lignes de votre groupe.
