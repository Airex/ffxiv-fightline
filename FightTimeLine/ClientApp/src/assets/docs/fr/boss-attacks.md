# Attaques du boss et phases

## Ajouter et modifier une attaque

Double-cliquez sur un espace vide de la ligne du boss pour ajouter une attaque, ou double-cliquez sur une attaque existante pour la modifier. **+ Attaque** en haut ajoute une attaque 10 secondes après la dernière, puis la sélectionne. Tant que le plan n’a aucune attaque, la ligne du boss indique comment ajouter la première.

Une nouvelle attaque commence dans une petite boîte qui s'ouvre là où vous avez cliqué, avec le temps de cet endroit et le curseur dans le nom :

- La boîte liste les attaques que le plan contient déjà, une fois chacune, avec son type de dégâts, ses cibles, ses dégâts bruts et combien le plan en contient. Tapez quelques lettres pour réduire la liste, choisissez avec **↑** et **↓**, puis appuyez sur **Entrée** ou cliquez sur l'attaque : elle est ajoutée de nouveau au nouveau temps, avec ses étiquettes, sa couleur et sa description. Ses dégâts bruts sont ceux de la dernière avant ce temps.
- Les attaques de même nom qui diffèrent par leur type de dégâts, leurs cibles ou leur source sont listées séparément, pour ajouter la bonne.
- La première attaque listée est celle qui suivait directement l'attaque précédente plus tôt dans le plan, marquée *après …*. Dans une séquence qui se répète, **Entrée** seule ajoute l'attaque suivante.
- Un nom que le plan ne contient pas est listé comme **Nouvelle attaque** : réglez son type de dégâts, ses cibles et ses dégâts bruts, puis appuyez sur **Entrée**. Un nom que le plan contient est aussi proposé comme nouvelle attaque, pour une attaque qui partage son nom avec une autre et en diffère.
- Les séquences du plan, et celles des catalogues cochés, sont listées après les attaques. Choisissez-en une et toute la séquence est ajoutée, sa première attaque au temps de la boîte. Voir *Répéter des attaques et séquences* plus bas.
- **Plus…** (**Ctrl+Entrée**) ouvre la fenêtre de l'attaque avec ce que la boîte contient déjà, pour les étiquettes, la couleur, la description et le reste. L'attaque est ajoutée quand vous l'ajoutez là.
- **Échap**, ou un clic à côté de la boîte, la ferme sans rien ajouter.

Modifier une attaque, et **Plus…**, ouvrent la fenêtre de l'attaque. Son onglet **Attaque** contient (le curseur commence dans le nom) :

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

- Pour une nouvelle attaque, **Nom de l'attaque** liste les attaques du plan comme le fait la boîte. Choisissez-en une, ou tapez son nom et cliquez sur **Remplir d’après celle à …** : la fenêtre en reprend tout sauf le temps. **Annuler**, à côté, rend ce que la fenêtre contenait.
- **Ajouter** (pour une nouvelle attaque) ou **Enregistrer** enregistre cette attaque. **Entrée** dans un champ fait de même. Enregistrer une attaque sans la changer n'ajoute rien à annuler.
- **Enregistrer dans les…** enregistre les modifications pour **toutes les attaques qui portent le même nom** ; chacune garde son propre temps. C'est pratique pour définir les dégâts ou les étiquettes d'une mécanique qui se répète. Le bouton apparaît quand le plan a plus d'une attaque de ce nom, et indique leur nombre.
- Un nom vide, ou un temps qui n'est pas au format `mm:ss`, est marqué en rouge et l'attaque n'est pas enregistrée.

Les onglets **Synchro FFLogs** et **Phases** servent aux [modèles de boss](#templates) et sont expliqués là-bas.

## L'attaque dans le panneau latéral

Cliquez sur une attaque pour voir :

- son moment, son type, ses étiquettes, sa source, ses dégâts bruts et sa description, avec un bouton ✎ pour la modifier ;
- **Épingler** (le bouton en forme d'épingle, uniquement pour les attaques importées) : une attaque importée depuis FFLogs provient soit des incantations du boss, soit des dégâts subis par votre groupe, et le Filtre n'affiche que l'une des deux (voir [Options Filtre et Affichage](#view-filter)). Une attaque épinglée est affichée quel que soit votre choix ;
- **Copier** : copie l'attaque et active l'outil *Copier-coller*. Double-cliquez sur la ligne du boss pour la coller à ce moment, puis cliquez sur **Terminé**.
- **Répéter…** : ajoute l'attaque de nouveau plus tard dans le combat, plusieurs fois ou une fois. Voir *Répéter des attaques et séquences* plus bas.
- l'atténuation pour cette attaque, expliquée dans [Vérifier l'atténuation](#mitigation) ;
- **Similaires** : toutes les attaques qui portent le même nom. Cliquez sur un temps pour y aller, ou sur **Tout sélectionner** pour les sélectionner toutes.
- **Données FFLogs** : les dégâts réels subis par chaque joueur, pour les combats importés.

## Plusieurs attaques à la fois

Sélectionnez plusieurs attaques avec **Ctrl**+clic, ou avec *Tout sélectionner* dans *Similaires*. Le panneau latéral affiche alors :

- **Distance** : le temps de la première attaque sélectionnée à la dernière. Sélectionnez-en deux pour mesurer l'écart entre elles ;
- **Copier**, **Répéter…**, **Enregistrer comme séquence…** et **Supprimer** pour toutes ;
- **Définir la couleur** : cliquez sur une couleur pour les colorer toutes d'un coup, ou sur le cercle barré pour leur retirer leur couleur ;
- **Sélection** : les attaques sélectionnées, dans l'ordre chronologique. Cliquez sur l'une d'elles pour ne sélectionner qu'elle.

Pour copier une suite d'attaques une fois, sélectionnez-les, cliquez sur **Copier**, puis double-cliquez sur la ligne du boss là où la copie doit commencer. Les attaques gardent leur espacement. Pour les ajouter de nouveau plusieurs fois, ou les garder sous un nom, voir la section suivante.

## Répéter des attaques et séquences

**Répéter…**, dans le panneau latéral d'une attaque ou de plusieurs attaques sélectionnées, les ajoute de nouveau plus tard dans le combat en gardant leur espacement :

- **Plusieurs fois, à intervalles réguliers** : indiquez le temps du début d'un passage au début du suivant, sous la forme `1:10` ou `70`, et combien de fois. Quand la première attaque est déjà venue plus tôt dans le plan, l'écart entre les deux est proposé.
- **Une fois, à un moment donné** : indiquez le temps de la première attaque.

Avant que vous cliquiez sur **Répéter**, la fenêtre dit combien d'attaques elle ajoute et quand chaque passage commence. Une attaque que le plan contient déjà à cette seconde n'est pas ajoutée de nouveau, et rien n'est ajouté après 59:59. Les copies sont ensuite sélectionnées, et elles forment une seule étape à annuler. Elles reprennent le type de dégâts, les cibles, les dégâts bruts, les étiquettes, la couleur et la description de l'attaque, pas sa règle de synchronisation FFLogs.

Une **séquence** est une suite nommée d'attaques avec leur espacement, pour une partie du combat qui revient : Limit Cut, une phase d'adds.

- Sélectionnez les attaques et cliquez sur **Enregistrer comme séquence…** dans le panneau latéral. Nommez-la et cliquez sur **Enregistrer**. Les attaques elles-mêmes restent telles quelles.
- Une séquence est gardée avec le plan : tous ceux qui ouvrent le plan l'ont. Un plan a chaque nom une seule fois : enregistrer sous un nom déjà pris remplace cette séquence, et la fenêtre le dit.
- Pour la placer, cliquez dessus sous **Séquences** dans la palette d'attaques, ou sur sa pastille, puis double-cliquez sur la ligne du boss : toute la séquence est ajoutée avec sa première attaque à cet endroit, en une seule étape à annuler. La petite boîte d'ajout liste aussi les séquences.
- **⋯** dans sa ligne de la palette, ou un clic droit sur sa pastille, propose **Modifier…** et **Supprimer**. **Modifier…** ouvre la séquence : renommez-la, tapez un autre temps pour une attaque (les temps comptent à partir de la première attaque), modifiez une attaque avec **✎**, retirez-en une avec **×**, ou cliquez sur **Ajouter une attaque**.
- Modifier ou supprimer une séquence ne change pas les attaques déjà placées à partir d'elle.

## Catalogues d'attaques

Un catalogue est un ensemble nommé des attaques d'un boss, gardé sur le site à part de tout plan : ce qu'est chaque attaque (type de dégâts, cibles, dégâts bruts, étiquettes, couleur, description), sans ses temps. Cochez un catalogue et ses attaques sont proposées dans la petite boîte d'ajout et sous **Nom de l'attaque** dans la fenêtre de l'attaque, après celles du plan, marquées du nom du catalogue. Un nouveau plan pour un boss commence alors avec les attaques du boss à une touche **Entrée** près.

Ouvrez **☰ → Catalogues d’attaques** :

- Les catalogues sont rangés par boss. Un plan créé depuis un rapport FFLogs ou un modèle de boss connaît son boss ; un autre plan vous demande de le choisir une fois, et s'en souvient. **Changer**, à côté du nom du boss, en choisit un autre quand le premier n'était pas le bon.
- La liste montre vos catalogues pour le boss et les catalogues publics de tous. **Cochez** ceux à proposer. Le choix est gardé dans ce navigateur et vaut pour tous vos plans de ce boss ; vous pouvez en cocher jusqu'à 8.
- **Nouveau catalogue depuis ce plan** prend les attaques du plan, une fois chacune. Les attaques de même nom qui diffèrent par leur type de dégâts, leurs cibles ou leur source restent séparées. Les groupes comme **Tanks** ou **Cible du boss** sont gardés ; vos joueurs ne le sont pas, car ils appartiennent au plan. Nommez-le et cliquez sur **Enregistrer**. Il faut être connecté.
- Un catalogue commence **Privé** : vous seul le voyez. Décochez **Privé** pour le lister pour tout le monde, avec votre nom d'utilisateur. Publier des attaques venant d'un rapport FFLogs privé demande d'abord confirmation.
- Dans votre propre catalogue, vous pouvez le renommer, modifier une attaque avec **✎**, ajouter une **Nouvelle attaque** qui n'est dans aucun plan, retirer des attaques avec **×**, ajouter les attaques du plan ouvert qui lui manquent, et le supprimer. Une attaque s'ouvre dans la fenêtre de l'attaque, sans temps et avec les groupes seulement sous **Cibles**. Rien n'est gardé tant que vous n'avez pas cliqué sur **Enregistrer**.
- Un catalogue contient aussi des **séquences** (voir *Répéter des attaques et séquences* plus haut). **Nouveau catalogue depuis ce plan** prend les séquences du plan, sans vos joueurs. Dans votre propre catalogue, **Nouvelle séquence** en crée une, **✎** en modifie une, **×** en retire une, et un bouton ajoute les séquences du plan ouvert qui lui manquent. Les séquences d'un catalogue coché sont proposées dans la palette d'attaques, en pastilles et dans la petite boîte d'ajout, avec le nom du catalogue. **Garder une copie dans le plan**, sous **⋯** dans la palette, en fait une séquence du plan, pour la modifier.
- Le catalogue de quelqu'un d'autre ne peut pas être modifié. **Enregistrer une copie** en fait le vôtre, privé, à modifier à votre guise.

Supprimer votre compte supprime aussi vos catalogues, y compris les publics.

## La palette d'attaques et les pastilles d'attaques

Quand un combat répète ses attaques, la palette les ajoute de nouveau sans la petite boîte d'ajout : choisissez une attaque une fois, puis double-cliquez sur la ligne du boss là où elle tombe.

Ouvrez-la avec **Outils → Palette d'attaques**. Elle s'affiche dans le panneau latéral et y reste : sélectionnez quelque chose et le panneau l'affiche, fermez-le et la palette revient. **×** sur la palette, ou de nouveau **Outils → Palette d'attaques**, la masque.

- **Dans ce plan** liste les attaques du plan par nom, une fois chacune, avec combien le plan en contient. **Des catalogues** liste les attaques des catalogues cochés que le plan n'a pas encore. À partir de neuf attaques, une ligne de recherche réduit les deux listes.
- **Séquences** liste les séquences du plan, puis celles des catalogues cochés. Une séquence s'arme et se place comme une attaque : toute la suite, sa première attaque là où vous double-cliquez.
- Cliquez sur une attaque pour activer l'outil **Tampon**. La barre du haut nomme l'attaque, et chaque double-clic sur la ligne du boss l'ajoute à ce moment, avec ses étiquettes, sa couleur et sa description. Ses dégâts bruts sont ceux de la dernière avant ce temps. Cliquez sur une autre attaque pour tamponner celle-là, ou sur la même pour arrêter. **Terminé** et **Esc** arrêtent aussi.
- Pointez une attaque du plan pour entourer toutes ses copies sur la frise.
- Faites un clic droit sur une attaque du plan, ou cliquez sur **⋯** dans sa ligne, pour agir sur toutes ses copies à la fois. **Sélectionner…** les sélectionne toutes. **Modifier…** ouvre la fenêtre de l'attaque sur la dernière copie, sans temps : ce que vous enregistrez va dans chaque copie, dégâts bruts compris, et chaque copie garde son temps. Une couleur en dessous colore toutes les copies, et le cercle barré leur retire leur couleur. Chacune de ces actions est une seule étape à annuler.

**Pastilles d'attaques** sous **Affichage** dessine les mêmes attaques en une bande de pastilles au-dessus de la ligne du boss, pour ajouter des attaques pendant que le panneau latéral affiche autre chose. L'option est désactivée au départ. Une pastille fait ce que fait une ligne de la palette : cliquez dessus pour tamponner l'attaque, pointez-la pour entourer ses copies, faites un clic droit pour toutes ses copies. Les pastilles de même nom disent aussi qui l'attaque touche et sa source. Les séquences ont aussi leurs pastilles, après les attaques.

## Phases

Les phases marquent des parties du combat, comme les temps morts, les intermissions ou les adds. Elles apparaissent sous forme de bandes colorées sur la ligne du boss.

1. Choisissez **Outils → Phases**.
2. Double-cliquez sur la ligne du boss là où la phase commence, puis là où elle se termine. La barre du haut indique lequel des deux elle attend.
3. Cliquez sur **Terminé** dans la barre du haut, ou appuyez sur **Esc**, pour terminer.

Cliquez sur une phase pour lui donner un **Commentaire** (son nom : appuyez sur **Enter** ou cliquez sur **Enregistrer**) et une **couleur**, ou pour la **Supprimer**. **+** après les couleurs permet de choisir n'importe quelle autre couleur. Si des phases se chevauchent, un clic à cet endroit les liste toutes : choisissez-en une. Activez **Affichage → Phases dans la zone du groupe** pour voir aussi les bandes derrière les lignes de votre groupe.

### Checkpoints

Certains combats reprennent au milieu : dans *Dragonsong's Reprise*, une fois le premier boss (le « door boss ») vaincu, le combat repart d'un **checkpoint**, et la plupart des pulls commencent ensuite là. Cliquez sur la phase qui se termine à cet endroit et activez **Checkpoint à la fin de cette phase**. Le checkpoint est le moment où la phase se termine, tracé comme une ligne à travers toutes les lignes ; déplacer la fin de la phase le déplace. Il est enregistré avec le plan et avec un modèle de boss.

À un checkpoint :

- **Les temps de recharge sont réinitialisés**, et les capacités à charges les ont toutes. Une utilisation juste avant le checkpoint n'en empêche pas une après, et la barre d'une utilisation s'arrête là. **Le médicament garde son temps de recharge.**
- **Les statuts prennent fin**, sur le groupe comme sur le boss : une défensive d'avant le checkpoint ne compte pas pour un coup d'après, et une capacité de suite a besoin que sa capacité d'origine soit utilisée après lui aussi.
- **Tout le monde a tous ses PV**, sans bouclier d'avant, même si le premier coup est marqué comme non soigné avant.

Les avertissements, le **Plan auto**, **Utilisation des temps de recharge** et les tableaux en tiennent compte.

Le minuteur du jeu y repart de 0:00, et les temps du plan aussi : 0:20 après un checkpoint s'affiche 0:20. **Affichage → L’horloge repart au checkpoint** le désactive, et tous les temps sont alors comptés depuis le pull. **Un temps que vous tapez est toujours le temps depuis le pull** ; à côté du champ s'affiche le temps depuis le checkpoint.
