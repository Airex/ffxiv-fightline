# Vérifier l'atténuation

Cliquez sur une attaque du boss pour voir dans le panneau latéral à quel point votre groupe est couvert contre elle.

## Atténuations

Un tableau avec une ligne par joueur touché par l'attaque :

- **Atténuation** : la réduction totale des dégâts apportée par tous les effets actifs quand l'attaque tombe ;
- **Bouclier** : les boucliers sur ce joueur, en part de ses PV ;
- **Hausse PV** : les PV max supplémentaires apportés par des effets, s'il y en a.

Qui est touché se règle sous **Cibles**, dans la fenêtre de l’attaque ou en haut de son panneau latéral : tout le monde, les joueurs choisis, ou un package partagé par les joueurs choisis. Voir [Attaques du boss et phases](#boss-attacks).

Sous le tableau, **Warnings** (avertissements) liste les problèmes de cette attaque :

| Avertissement | Signification |
| --- | --- |
| *attack damage is not set* | Saisissez les **Dégâts bruts** de l'attaque pour obtenir les vérifications de PV. |
| *hp is not set* | Le joueur n'a pas de PV dans ses statistiques. Voir [Jobs et capacités](#party). |
| *Death. Overkill: …* | Avec cette atténuation et ces boucliers, le joueur ne survit pas. Les nombres indiquent de combien. En dessous, dans les avertissements et dans le panneau latéral de l'attaque, **Survivrait avec** liste jusqu'à trois défensifs libres à l'attaque qui garderaient chacun seul le joueur en vie, celui qui le sauve avec le moins de marge en premier, pour garder les gros temps de recharge pour les coups plus durs. Un clic le place, sur le joueur quand il se lance sur quelqu'un d'autre. Les PV restants sont une estimation. |
| *Close call: …% HP left* | Le joueur survit, avec moins de PV que la part réglée dans **Réglages → Nouveaux plans → Avertissements** (10 % au départ). Les coups varient de quelques pour cent en jeu : c'est une mort évitée de peu. |
| *Wasted: no hit on anyone it protects* | Un indice, listé seulement après avoir activé **Atténuation gaspillée** en haut des avertissements (pour tous les plans). Tant que l'utilisation dure, aucune attaque du boss ne touche quelqu'un qu'elle protège. |
| *Wasted: shield ends with …% left* | Un indice, comme ci-dessus, avec **Boucliers conservés entre les coups** activé : plus de la moitié des boucliers de l'utilisation reste quand ils prennent fin. |
| *Maybe not needed: all it covers survive without it* | Un indice, comme ci-dessus : sans cette utilisation, tous ceux qu'elle couvre survivent à chaque coup couvert avec plus de PV que la part des coups limites (10 % quand ils sont désactivés). Chaque utilisation est essayée seule, donc deux qui se chevauchent peuvent apparaître toutes les deux. Une utilisation peut quand même servir pour un coup plus tard, des dégâts qui varient ou une erreur. |
| *Duplicate mitigation* | Le même effet est utilisé deux fois sur la même cible et ne se cumule pas. |
| *Cant use on self* | La capacité ne peut être utilisée que sur quelqu'un d'autre, mais sa cible est le joueur qui l'utilise. |
| *No effect: the boss cannot be targeted* | Rétorsion, Restreinte, Embrouillement ou Brise-arme est utilisée pour une attaque marquée **Boss non ciblable**, où elle n'a aucun effet. |
| *No charge left* | Une capacité à charges, comme Oblation, est utilisée plus souvent que ses charges ne le permettent. |
| *Only within … after …* | Une capacité de suite est utilisée sans sa capacité d'origine dans la fenêtre précédente : Caresse divine dans les 30 s après Tempérance, Signe sol dans les 30 s après Adepte de la neutralité, Dictame dans les 22 s après Invocation Séraphin, tant que Séraphin est là. |
| *Already used after …* | Une deuxième Caresse divine ou un deuxième Signe sol après la même Tempérance ou le même Adepte de la neutralité, qui n'en permet qu'un. |

Les nombres sont des estimations calculées à partir des statistiques des jobs et des valeurs connues des capacités. Vérifiez-les sur un vrai pull avant de vous y fier.

## Dégâts subis

Sous **Atténuations**, **Dégâts subis** montre pour chaque joueur touché :

- **Dégâts** : les dégâts de l'attaque après atténuation, avant boucliers ;
- **PV restants** : ce que le coup laisse, boucliers consommés d'abord, et leur part des PV max. Un coup mortel est en rouge, avec l'excédent. Survolez-le pour voir les PV max du joueur ;
- **Logs**, pour une attaque importée de FFLogs : les dégâts enregistrés par FFLogs pour le joueur, après atténuation, avant boucliers.

La ligne d'un joueur est le plan, dans le pire des cas : pour une attaque importée, ses dégâts sont ceux du joueur le plus touché. En dessous, **Ce pull** fait le même calcul à partir des dégâts subis par ce joueur dans le pull importé, pour comparer. Les avertissements, les barres de PV et les contours rouges utilisent toujours la ligne du plan. Un joueur sans PV affiche —.

## Boucliers sur plusieurs coups

**Calcul → Boucliers conservés entre les coups**, dans la barre du haut, décide comment un bouclier compte quand plusieurs attaques tombent pendant qu'il est actif.

- **Activé** : chaque coup use les boucliers des joueurs touchés des dégâts qui restent après atténuation, et le coup suivant ne compte que ce qu'il en reste. Le bouclier qui expire le premier est usé en premier, et un bouclier épuisé disparaît. **Bouclier** indique ce qui reste au moment du coup.
- **Désactivé** : chaque bouclier compte en entier à chaque coup.

Le réglage est enregistré avec le plan : tous ceux qui l'ouvrent ou planifient avec vous voient les mêmes morts. Les nouveaux plans démarrent avec le réglage activé. Les plans enregistrés avant son existence s'ouvrent avec le réglage désactivé, pour que leurs avertissements ne changent pas.

## Boucliers de l'érudit et du sage

Un bouclier qui vient d'un soin est une part de ce soin : il grandit avec les statistiques du soigneur et avec les bonus de soin.

- **Spreadlo** : placez Stratagème du déploiement de l'érudit après un Traité du réconfort, tant que son bouclier est actif (30 s). Le groupe reçoit le même bouclier, de Stratagème du déploiement jusqu'à la fin de celui du Traité du réconfort. Le plan l'étend à chaque joueur pour les coups après Stratagème du déploiement.
- **Critlo** : un Traité du réconfort critique (ou Manifestation, sous Séraphisme) donne un bouclier plus grand, et un second de même taille, sur sa cible seulement. Stratagème du déploiement étend le premier, pas le second. Activez **Critique** dans le panneau latéral du Traité du réconfort.
- **Récitation** : le premier Traité du réconfort, Manifestation, Traité de la concentration, Traité de la persévérance ou Traité de l'excogitation après elle est critique de lui-même. Son interrupteur **Critique** est activé et ne peut pas être changé.
- **Sage** : une Diagnosis eucrasique critique donne un bouclier plus grand, et un second de même taille. Choisissez sa **Cible** et activez **Critique** dans son panneau latéral.
- La taille d'un soin critique dépend de la statistique **Coup critique** du soigneur, dans **Soins et boucliers** des statistiques du job. Une valeur sous la base du niveau compte comme la base : un soin critique vaut alors 1,4 fois un soin normal.

## PV sur plusieurs coups

Par défaut, chaque coup part des PV pleins, comme si les soigneurs remettaient tout le monde au maximum entre deux. Quand un joueur n’est pas soigné avant un coup, marquez-le : ce coup part alors des PV que le coup précédent du joueur a laissés, et une mort montre où les PV s’épuisent.

- Avec **Affichage → Barres de PV**, cliquez sur la barre d’un joueur pour marquer le coup, et cliquez à nouveau pour retirer la marque. Ctrl+clic marque le coup pour tous ceux qu’il atteint. Une petite chaîne relie une barre marquée à la précédente.
- Dans le panneau latéral de l’attaque, le bouton chaîne à côté de chaque joueur dans **Atténuations** fait de même, y compris sans les barres.

Les marques sont gardées avec l’attaque dans le plan et comptent que les barres soient affichées ou non. Les modèles de boss sont enregistrés sans elles.

Là où une chaîne de coups marqués se termine, le coup suivant repart des PV pleins : les soigneurs doivent d’abord rendre ce que la chaîne a pris. Le panneau latéral de cette attaque l’indique sous **Soins nécessaires** : les PV à soigner de chaque joueur et le temps depuis le dernier coup de la chaîne, et pour l’équipe le total et les soins par seconde qu’il faut. Un joueur que la chaîne tue a d’abord besoin d’une résurrection. FTL ne modélise pas les soins : c’est l’écart à combler, pas une comparaison avec ce que vos soigneurs peuvent faire. Tout est une estimation : les coups varient de quelques pour cent, et les cumuls de vulnérabilité ne sont pas comptés.

## Défenses actives

Les cooldowns actifs pendant l'attaque, regroupés par job, avec le moment où chacun est utilisé. Une flèche et une icône indiquent sur qui une capacité monocible est utilisée. Cliquez sur une capacité pour la sélectionner sur la frise.

## Défenses disponibles

Les cooldowns qui **ne sont pas en recharge** à ce moment et qui pourraient encore être utilisés. Cliquez sur l'un d'eux pour le placer à un bon moment avant l'attaque.

**Solo** et **Groupe** au-dessus de chaque liste affichent les capacités monocibles et les capacités de groupe. Désactivez l'un ou l'autre pour raccourcir la liste.

## Non disponibles

Les défenses qui ne peuvent pas couvrir cette attaque, grisées, chacune avec la raison : en recharge et prête à une heure donnée, plus de charge, ou une recharge partagée avec une autre capacité (comme Intuition fougueuse et Exaltation naissante). **Solo** et **Groupe** de *Défenses disponibles* filtrent aussi cette liste. Désactivez-la avec **Affichage → Défenses non disponibles**.

## Tous les avertissements d'un coup

Quand le plan contient au moins un avertissement, un bouton rouge ⚠ apparaît en haut à droite. Cliquez dessus pour lister tous les avertissements du combat, dans l'ordre chronologique. Cliquez sur un avertissement qui concerne une attaque ou une capacité pour la sélectionner.

En haut, **Santé du plan** résume le plan : **Morts**, **Coups limites** et, avec **Atténuation gaspillée** activée, **Utilisations gaspillées**. Cliquez sur un nombre pour n'afficher que ces avertissements ; cliquez à nouveau, ou sur **Tout afficher**, pour tous les afficher. **Moins de la moitié** compte les capacités que le plan utilise, mais moins de la moitié des fois que leur temps de recharge le permet (les capacités jamais utilisées ne comptent pas) ; un clic ouvre le tableau **Utilisation des temps de recharge**. **Coup le plus dur** nomme l'attaque qui laisse à un joueur la plus petite part de ses PV max, une mort d'abord, et de qui il s'agit ; un clic sélectionne l'attaque. Repliez le résumé par son titre : il reste replié.

## Voir les trous sur la frise

- **Affichage → Carte de disponibilité des capacités** marque, sur chaque ligne de capacité, les moments où la capacité est prête à être utilisée.
- **Affichage → Carte thermique des buffs de dégâts** colore le fond là où les buffs de dégâts du groupe se chevauchent.
