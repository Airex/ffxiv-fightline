# Jobs et capacités

## Ajouter des jobs

Cliquez sur **Ajouter un job** et choisissez un job. Les jobs sont listés par rôle (Tank, Soigneur, Mêlée, Distance et Magie), chacun avec son abréviation et son nom. Le panneau reste ouvert : vous pouvez ajouter tout le groupe d'un coup. Le haut du panneau montre les jobs du plan, et un nombre sur un job indique combien de fois il y figure. Vous pouvez ajouter le même job plusieurs fois. Appuyez sur **Esc** ou cliquez en dehors du panneau pour le fermer.

Quand le panneau est ouvert, vous pouvez aussi utiliser le clavier : les flèches passent d'un job à l'autre, taper le début d'une abréviation ou d'un nom (`mbl`, `pal`) mène à son job, et **Enter** l'ajoute. **Ctrl+Z** retire le dernier job.

Chaque job reçoit un groupe de lignes, une par capacité dont il dispose au niveau du combat. Utilisez **Filtre → Niveau du combat** pour planifier du contenu plus ancien ; les jobs n'ont alors que les capacités et les traits de ce niveau.

## Utiliser une capacité

Double-cliquez sur la ligne de la capacité au moment où vous voulez l'utiliser. La barre montre :

- **l'effet** : la partie colorée au début, aussi longue que dure le statut. S'il y a plusieurs statuts, ils sont dessinés les uns par-dessus les autres. Activez **Affichage → Statuts en lignes** pour les dessiner plutôt les uns sous les autres, et **Affichage → Durées colorées** pour les colorer selon leur type.
- **la recharge** : le reste de la barre. Vous ne pouvez pas placer de nouveau la capacité tant qu'elle est en recharge. Les capacités à charges sont gérées pour vous.

Une barre qui a une note porte un petit repère : vous voyez d'un coup d'œil où une note a été laissée.

## La capacité dans le panneau latéral

Cliquez sur une capacité placée pour voir :

- son moment, la durée de son effet, son job et la description de la capacité dans le jeu ;
- **Réglages** pour cette utilisation précise. Modifiez-les, puis cliquez sur **Enregistrer**, ou sur **Annuler** pour remettre les réglages enregistrés. Vos modifications sont conservées pendant que vous travaillez sur le plan, jusqu'à ce que vous les enregistriez :
  - **Cible** : la personne sur qui la capacité est utilisée, par exemple la cible d'une atténuation ou d'un bouclier monocible ;
  - **Note** : texte libre pour votre groupe, affiché dans le panneau latéral et dans les [tableaux](#tables) ;
  - **Activée après** : un délai en secondes avant que le statut commence ;
  - **Prend fin après** : les secondes après lesquelles le joueur met fin à l'effet, pour les capacités qui le permettent. Voir [Vérifier l'atténuation](#mitigation) ;
  - **Bouclier**, **Critique**, **Change la cible** et d'autres interrupteurs, pour les capacités dont l'effet en dépend ;
- **Utilisé sur** : pour les capacités lancées sur une seule personne, chaque utilisation de la capacité et sa cible. Cliquez sur l'une d'elles pour la sélectionner ;
- **Attaques couvertes** : les attaques du boss qui tombent pendant que son effet est actif. Cliquez sur l'une d'elles pour la sélectionner ;
- **oGCD couverts** : pour les buffs de dégâts, les oGCD que votre groupe utilise pendant le buff. Cliquez sur l'un d'eux pour le sélectionner.

Les réglages affichés dépendent de la capacité. Survolez le ⓘ à côté d'un réglage pour voir ce qu'il fait.

## La ligne de capacité

Cliquez sur le nom d'une capacité à gauche pour voir son job, son temps de recharge, sa description et :

- **Vue compacte** : dessine la ligne plus fine. Double-cliquer sur le nom fait la même chose.
- **Masquer** : masque la ligne. Vous pouvez la réafficher depuis le panneau du job.
- **Effacer** : supprime toutes les utilisations de cette capacité. Le texte indique combien il y en a.
- **Utilisations** : les moments où la capacité est utilisée. Cliquez sur l'un d'eux pour le sélectionner.

## Le job

Cliquez sur le nom d'un job à gauche pour voir :

- **Vue compacte** : dessine toutes ses lignes plus fines.
- **Changer de job** : donne un autre job au joueur, en une étape à annuler. Un tank peut devenir un autre tank, un soigneur un autre soigneur, et un DPS de mêlée, à distance ou de magie n'importe quel autre DPS.
  - Choisissez le nouveau job : la fenêtre liste chaque capacité que le joueur utilise avec son **équivalent**, la capacité du nouveau job qui en tient lieu, comme *Représailles* pour *Sentinelle* ou *Embrouillement* pour *Restreinte*. Chaque utilisation est reprise sur l'équivalent au même moment, avec sa note.
  - Les équivalents sont une suggestion : choisissez une autre capacité dans la liste, ou **Aucun**. Les capacités de dégâts n'ont pas d'équivalent tant que vous n'en choisissez pas un, sauf si les deux jobs ont la même capacité.
  - Une utilisation qui ne tient pas est laissée de côté : l'équivalent est encore en recharge, n'a plus de charge ou demande une autre capacité avant lui. La fenêtre indique combien il y en a avant de changer quoi que ce soit.
  - Le nom du joueur, les joueurs touchés par les attaques, les cibles des utilisations et la cible du boss restent. Les statistiques sont celles de votre groupe enregistré (voir **Groupes** plus bas) quand le joueur y a des statistiques pour le nouveau job, sinon les valeurs par défaut du niveau du combat.
  - **Annuler** remet l'ancien job avec toutes ses utilisations, y compris celles laissées de côté.
- **Supprimer** : supprime le job et tout ce qu'il utilise.
- **Statistiques** : PV, attribut principal, dégâts de l'arme, détermination, ténacité (tanks seulement), coup critique et coup direct. Cliquez sur **Modifier** pour saisir les valeurs de votre propre équipement. Les PV indiquent quels coups le job encaisse et dimensionnent les boucliers exprimés en part des PV max. Les autres dimensionnent les soins et les boucliers que lance le job, et la fenêtre montre ce que donnent 100 de puissance. Un point marque une statistique différente de la valeur par défaut du rôle, et **Valeurs du rôle** remet les statistiques typiques. Le coup critique fixe la taille des soins critiques (voir [Vérifier l'atténuation](#mitigation)). Le coup direct est conservé avec le plan, mais pas encore utilisé dans les estimations. Chaque job démarre avec les statistiques typiques de son rôle au [niveau du combat](#view-filter) : le BiS actuel au niveau 100, et l'équipement des raids fatals aux niveaux 90, 80 et 70 (50 et 60 utilisent celles du niveau 70). Quand le niveau du combat change, chaque statistique restée à sa valeur par défaut le suit ; celles que vous avez saisies, les PV d'un log et les statistiques d'un set d'équipement ne changent pas. Un job venu d'un import FFLogs reçoit les PV max de son joueur, tirés du log. Les champs acceptent `150000`, `150 000` ou `150k`.
- **Statistiques d'un set d'équipement** : dans la fenêtre des statistiques, cliquez sur **Depuis xivgear** et collez le lien vers un set ou une feuille de [xivgear.app](https://xivgear.app), ou cliquez sur **BiS** pour la feuille BiS actuelle du job, puis choisissez un set. Il remplit les champs ; **Enregistrer** les garde. Sa nourriture est comptée, et son attribut principal et ses PV contiennent les 5 % d'un groupe complet, comme en combat. Le nom du set reste avec les statistiques, avec un lien vers lui ; **Actualiser** reprend ses statistiques, et *modifié* indique qu'une statistique a été changée à la main depuis. Les soigneurs et le Mage noir n'y ont pas de feuille BiS pour le moment : collez un lien. Un set d'un autre niveau que celui du combat peut être choisi, et la fenêtre le signale. Les membres de vos groupes peuvent prendre leurs statistiques de la même façon, sous **Paramètres → Groupes**. xivgear.app est un planificateur d'équipement de la communauté, sans lien avec ce site.
- **Utilisation des temps de recharge** : pour chaque capacité avec un temps de recharge, ses utilisations dans le plan face à celles qui tiennent dans le combat, comme dans le [tableau Utilisation des temps de recharge](#tables). Une dérive sous une capacité est une utilisation placée si tard qu'une suivante ne tient plus : cliquez dessus pour sélectionner l'utilisation.
- **Capacités masquées** : les lignes que vous avez masquées. Cliquez sur l'œil de l'une d'elles pour la réafficher, ou sur **Tout restaurer**.
- **Filtre** : affiche ou masque des types de capacités pour ce job uniquement. Chaque type a trois choix : **Filtre** suit le [Filtre](#view-filter) principal, **Afficher** et **Masquer** décident pour ce job. Le nombre à côté du titre compte les types que le job décide lui-même ; **Réinitialiser** les rend tous au Filtre principal.

Faites glisser le nom d'un job vers le haut ou vers le bas pour changer l'ordre des jobs. Double-cliquez dessus pour réduire le job.

## Les emplacements de rôle

Vous planifiez avant de savoir qui joue quoi ? Ajoutez un **emplacement de rôle** au lieu d'un job : **Tank**, **Soigneur pur**, **Soigneur barrière**, **Mêlée**, **Distance** ou **Magie**. Les emplacements sont en tête des colonnes d'**Ajouter un job**, avec une bordure en pointillés. Un emplacement peut être ajouté plusieurs fois, pour deux tanks par exemple.

Un emplacement est une ligne qui tient lieu de n'importe quel job de son type. Il a :

- **les actions de rôle** communes à tous ses jobs, comme *Rempart* et *Rétorsion* pour un tank ou *Restreinte* pour un DPS de mêlée ;
- **une capacité de substitution** pour chaque type de capacité que tous ses jobs ont. *Défense majeure* tient lieu de *Damnation*, *Garde extrême*, *Vigile ténébreux* et *Grande nébuleuse* ; l'*Atténuation de groupe* d'un DPS à distance tient lieu de *Troubadour*, *Tacticien* et *Samba protectrice*.

Une capacité de substitution **compte comme** la plus faible de son type au niveau du combat, avec le temps de recharge le plus long et la durée la plus courte de son type. Son panneau latéral liste ce dont elle tient lieu et nomme celle comme laquelle elle compte. Un plan qui survit avec des emplacements est donc du côté sûr, quel que soit le job qui vient. « La plus faible » se juge sur le type de dégâts contre lequel une capacité protège le moins : contre l'autre, la capacité d'un autre job peut être plus faible. Deux emplacements dont les capacités de substitution comptent comme la même capacité ne comptent qu'une fois sur un coup, avec l'avertissement de doublon habituel, comme deux joueurs d'un même job.

Quand vous connaissez le job, utilisez **Changer de job** sur l'emplacement : les utilisations de chaque capacité de substitution sont reprises sur la capacité du job. Cela marche aussi dans l'autre sens, d'un job à un emplacement.

- Les emplacements ne sont pas comparés à un [pull](#fflogs) et sont absents des statistiques du rapport : donnez d'abord à l'emplacement le job du joueur.
- Un emplacement n'a pas de set d'équipement. Ses statistiques sont les valeurs par défaut du rôle au niveau du combat, et vous pouvez en saisir d'autres.
- Les groupes enregistrés laissent les emplacements de côté.

## Groupes

Enregistrez les joueurs avec qui vous raidez comme groupe, pour les ajouter à un nouveau plan en un clic, avec leurs noms et statistiques.

- **Enregistrer un groupe** : dans **Ajouter un job**, choisissez **Enregistrer comme nouveau groupe**. Chaque job du plan devient un membre, avec le nom de son joueur et ses statistiques. Après un [import FFLogs](#fflogs), les joueurs viennent avec leurs PV du log. **Mettre à jour « nom »** enregistre les statistiques du plan dans les membres du même nom, et ajoute les joueurs qui manquent au groupe.
- **Ajouter un groupe** : dans **Ajouter un job**, choisissez le groupe et cliquez sur **Ajouter le groupe** pour ajouter tous les membres que le plan n'a pas encore, ou cliquez sur un membre pour n'ajouter que lui. Une coche marque les membres que le plan a : cliquez de nouveau sur l'un d'eux pour le retirer, avec tous ses jobs.
- **Remplacer le groupe** : dans **Ajouter un job**, choisissez le groupe et cliquez sur **Remplacer le groupe** pour en faire le groupe du plan, en une étape à annuler. Un job joué par un membre reste avec ses utilisations et prend le nom et les statistiques du membre (de deux jobs identiques, celui qui porte le nom du membre). Les autres jobs partent avec leurs utilisations, et les membres restants sont ajoutés.
- **Gérer les groupes** : **Paramètres → Groupes**, ou **Gérer** dans Ajouter un job. Renommez ou supprimez un groupe, ajoutez des membres avec un nom et un job, et donnez à chaque membre les statistiques de chaque job qu'il joue. Le job principal est celui sous lequel le membre est ajouté. Une statistique vide prend la valeur du rôle, affichée en gris pour le niveau 100 ; dans un plan d'un autre niveau du combat, elle prend celle de ce niveau.
- **Dans la fenêtre des statistiques** : quand le joueur du job est membre d'un groupe, la fenêtre l'indique. **Utiliser ses statistiques** remplit les champs avec celles du membre, et **Enregistrer aussi ces statistiques pour …** tient le membre à jour.

Les groupes sont conservés dans ce navigateur.

## Les tanks et la cible du boss

La cible du boss compte pour les tankbusters et les atténuations réservées aux tanks. Double-cliquez sur la ligne vide d'un tank pour en faire la première cible du boss. Placez *Provocation* sur l'autre tank pour changer la cible à partir de ce moment. Pour qu'une Provocation ne change pas la cible, désactivez son réglage **Change la cible**.
