# Options Filtre et Affichage

Les deux menus ne changent que ce que vous voyez, jamais le plan lui-même. Vos choix sont mémorisés pour chaque plan dans ce navigateur, et un plan enregistré garde le filtre et l'affichage avec lesquels il a été enregistré.

## Filtre

Quand le filtre masque quelque chose, le bouton **Filtre** affiche un nombre : combien de types de capacités, d'étiquettes, de sources et de types de dégâts sont désactivés. Le haut du panneau indique la même chose, et **Tout afficher** fait tout revenir.

### Types de capacités

Affichez ou masquez les lignes de capacités par type. Les types sont regroupés sous **Défense**, **Dégâts**, **Soins** et **Autres**. La case d'un groupe active ou désactive tout le groupe, et **Tout** et **Aucun** tous les types.

**Afficher les inutilisées** affiche aussi les capacités qui ne sont utilisées nulle part dans le plan. Désactivez-la pour garder le plan court et n'afficher que ce qui est utilisé.

Pour régler cela pour un seul job, utilisez le filtre propre au job. Voir [Jobs et capacités](#party).

### Attaques du boss

- **Étiquettes** : n'affiche que les attaques qui portent les étiquettes sélectionnées. **Autres** désigne les attaques sans étiquette.
- **Source** : n'affiche que les attaques des ennemis sélectionnés. Elle est proposée quand les attaques du plan nomment leur ennemi. **Autres** désigne les attaques sans ennemi.
- **Type de dégâts** : affiche ou masque les attaques magiques, physiques et non aspectées.
- **Moment des attaques FFLogs** : pour les combats importés, les attaques du boss sont placées soit d'après les incantations du boss (**Incantation**), soit d'après les dégâts subis par votre groupe (**Dégâts**). Basculez entre les deux. Les attaques [Pinned](#boss-attacks) (épinglées) sont affichées dans les deux cas. Il est proposé quand le plan contient des attaques importées. La valeur par défaut se règle dans **Réglages → Import FFLogs**.

### Niveau du combat

Planifiez au niveau 50, 60, 70, 80, 90 ou 100. Les jobs n'ont alors que les capacités et les traits de ce niveau : vous pouvez ainsi planifier du contenu plus ancien tel qu'il se joue aujourd'hui avec la synchronisation de niveau. Les statistiques des jobs restées à leur valeur par défaut suivent aussi le niveau, voir [Jobs et capacités](#party).

### Préréglages

Un préréglage enregistre l'apparence du plan : le filtre, les options d'affichage et, pour chaque job, ses lignes masquées, ses lignes compactes et l'ordre de ses lignes. Utilisez les préréglages pour passer, par exemple, d'une disposition « tanks uniquement » ou « soigneurs uniquement » au plan complet.

- Cliquez sur **Nouveau**, tapez un nom et cliquez sur **Enregistrer** pour garder l'apparence actuelle du plan comme préréglage.
- Sélectionnez un préréglage dans la liste pour l'appliquer : son filtre, ses options d'affichage et les lignes de chaque job.
- Ce que vous changez ensuite ne modifie pas le préréglage. Cliquez sur **Mettre à jour** pour enregistrer l'apparence actuelle du plan dans le préréglage sélectionné.
- **Attacher au plan** enregistre le préréglage sélectionné dans le plan lui-même, pour que tous ceux qui ouvrent le plan puissent l'utiliser.
- **Gérer** ouvre **Réglages → Préréglages**, où vous renommez et supprimez les préréglages.

Les préréglages sont conservés dans ce navigateur.

Quand vous sélectionnez un préréglage, `?preset=<name>` est ajouté au lien de la page. Un plan enregistré ouvert avec ce lien démarre avec le préréglage appliqué, si le préréglage est attaché au plan ou enregistré dans ce navigateur.

## Affichage

Chaque option a une petite image de ce qu'elle dessine. L'image est en couleur tant que l'option est activée.

| Option | Ce qu'elle affiche |
| --- | --- |
| **Vue compacte** | Dessine toutes les lignes de capacités plus fines, pour en faire tenir davantage à l'écran. |
| **Groupe en haut** | Fait commencer les lignes du groupe juste sous la ligne du boss. Sans cette option, quand les lignes ne remplissent pas la frise, elles se placent en bas près de l’échelle de temps et l’espace vide reste entre la ligne du boss et le groupe ; avec elle, l’espace vide passe en bas. Désactivée au départ. |
| **L’horloge repart au checkpoint** | Après un [checkpoint](#boss-attacks), l'échelle de temps, les infobulles, les panneaux latéraux et les avertissements montrent le temps depuis le checkpoint, comme le minuteur du jeu. Sans cette option, les temps sont comptés depuis le pull. Les temps que vous tapez sont toujours comptés depuis le pull. Elle ne change rien dans un plan sans checkpoint. Un tableau a son propre réglage, dans **Options**. Activée au départ. |
| **Attaques du boss verticales** | Écrit les noms des attaques du boss à la verticale, ce qui aide quand beaucoup d'attaques sont proches les unes des autres. |
| **Couleurs des attaques** | Ce que montre le point devant le nom d’une attaque du boss : **Type de dégâts** (rouge pour physique, bleu pour magique, comme avant), **Cibles** (toute l’équipe, ciblée ou package, voir [Attaques du boss et phases](#boss-attacks)) ou **Aucune**. Les couleurs se règlent dans **Réglages → Couleurs**. Type de dégâts au départ. |
| **Pastilles d'attaques** | Une bande au-dessus de la ligne du boss avec les attaques du plan en pastilles, une fois chacune. Cliquez sur une pastille, puis double-cliquez sur la ligne du boss pour ajouter cette attaque de nouveau ; faites un clic droit dessus pour sélectionner, modifier ou colorer toutes ses copies. Voir [Attaques du boss et phases](#boss-attacks). Désactivée au départ. |
| **Phases dans la zone du groupe** | Dessine les bandes de phase aussi derrière les lignes du groupe, pas seulement sur la ligne du boss. |
| **Carte thermique des buffs de dégâts** | Ombre le fond là où des buffs de dégâts de groupe sont actifs. Là où plusieurs se chevauchent, l'ombre est plus foncée : vous voyez où vos buffs s'alignent. |
| **Courbe de mitigation** | Une ligne sous les attaques du boss : la mitigation de chaque joueur au fil du temps, une ligne pour les dégâts physiques et une pour les magiques, avec en dessous les boucliers en part des PV. Elle prend le joueur le moins protégé, si bien que le cooldown personnel d'un tank ne la relève pas. La ligne du type de dégâts de la prochaine attaque est tracée en fort. Chaque attaque avec des dégâts est un pic : pâle jusqu'à ses dégâts bruts, plein jusqu'à ce que la mitigation laisse. Survolez un tronçon ou un pic pour ses chiffres. La zone du boss s'agrandit de la ligne. Désactivé au départ. |
| **Carte de disponibilité des capacités** | Marque sur chaque ligne de capacité les moments où la capacité est prête à être utilisée. |
| **Attaques oGCD en points** | Dessine les oGCD de dégâts qui ne laissent aucun statut sous forme de points plutôt que de barres. |
| **Durées colorées** | Colore la partie effet de chaque barre selon son type (bouclier, atténuation, buff…). Vous pouvez choisir les couleurs dans **Réglages → Couleurs**. |
| **Statuts en lignes** | Quand une capacité donne plusieurs statuts, dessine chacun sur sa propre ligne à l'intérieur de la barre. |
| **Marquer les utilisations arrêtées à la main** | Une ligne sur la barre là où l'effet d'une utilisation est arrêté à la main, voir [Vérifier l'atténuation](#mitigation). Rien ne s'affiche tant qu'aucune utilisation n'est arrêtée à la main. Activé au départ. |
| **Surligner les imports** | Marque les utilisations de capacités issues d'un import FFLogs, pour les distinguer de celles que vous avez ajoutées. |
| **Barres de PV** | À chaque coup, une petite barre sur la ligne de chaque joueur touché : les PV restants en vert, les PV manquants en gris (en rouge si le coup tue), le bouclier restant en orange depuis le bord gauche, et les dégâts subis au-dessus. Toutes les barres ont la même largeur, chaque partie est donc une part des PV max de ce joueur. Les coups de la même seconde forment une seule barre. Survolez une barre pour voir les nombres. Sur téléphone, chaque barre est un point : vert si le joueur survit, rouge s'il meurt. Cliquez sur une barre pour marquer que le joueur n’est pas soigné avant le coup (voir [Vérifier l'atténuation](#mitigation)). Désactivé au départ. |
| **Coups limites** | Entoure en ambre la barre de PV d'un coup qu'un joueur survit avec peu de PV : moins que la part réglée dans **Réglages → Nouveaux plans → Avertissements** (10 % au départ). Sur téléphone, le point est ambre. Les mêmes coups sont listés dans les avertissements. Désactivé au départ. |
| **Attaques mortelles** | Entoure en rouge, sur la frise et dans les tableaux, chaque attaque du boss qui tue au moins un joueur, et nomme les morts dans son infobulle. Ce sont les morts de la liste des avertissements. Activé au départ. |
| **Comparaison avec un pull** | Tant que le plan est comparé avec un pull FFLogs (**Menu → FFLogs → Comparer avec un pull**), un trait sur la ligne de chaque capacité au moment de chaque utilisation du pull : vert à l'heure, orange en retard ou en avance, rouge creux à l'heure prévue si manquée, gris creux à l'heure prévue si non atteinte, gris si hors du plan. Quand le pull suit la chronologie du boss, un trait est aussi loin de l'utilisation prévue que le pull était en retard ou en avance face au boss. Ouvrir une comparaison l'active pour cet onglet seulement. Désactivé au départ. |
| **Statistiques du rapport** | Tant que le plan est comparé à l'ensemble des pulls d'un rapport (**Menu → FFLogs → Statistiques du rapport**), un trait sur la ligne de chaque capacité à chaque utilisation prévue qu'un pull a atteinte : vert si elle était à l'heure dans chaque pull, orange si elle ne l'était pas dans certains, rouge si elle ne l'était pas dans la plupart ; et un trait rouge foncé sur la ligne du boss où des joueurs sont morts, sur la chronologie du plan quand les pulls suivent celle du boss. Ouvrir les statistiques l'active pour cet onglet seulement. Désactivé au départ. |
| **Différences entre versions** | Tant qu'une version est comparée au plan (**Menu → Versions → Comparer**), un trait sur la ligne de chaque capacité : creux et en pointillés là où une utilisation déplacée était dans la version, creux là où une utilisation retirée était, plein là où une utilisation a été ajoutée ; sur la ligne du boss de même pour les attaques, avec un trait orange plein sur une attaque modifiée. Lancer une comparaison l'active pour cet onglet seulement. Désactivé au départ. |
| **Défenses non disponibles** | Liste, dans le panneau latéral d'une attaque, les défenses qui ne peuvent pas la couvrir, et pourquoi. Activée par défaut. |

Les six premières sont sous **Disposition**, les quatre suivantes sous **Derrière les lignes**, les onze suivantes sous **Barres des capacités** et la dernière sous **Panneau latéral**.

Le filtre et l'affichage par défaut des nouveaux plans se règlent dans **Réglages → Nouveaux plans**.
