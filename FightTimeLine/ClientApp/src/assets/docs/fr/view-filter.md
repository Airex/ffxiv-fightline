# Options Filtre et Affichage

Les deux menus ne changent que ce que vous voyez, jamais le plan lui-même. Vos choix sont mémorisés pour chaque plan dans ce navigateur, et un plan enregistré garde le filtre et l'affichage avec lesquels il a été enregistré.

## Filtre

### Types de capacités

Affichez ou masquez les lignes de capacités par type : défense monocible et de groupe, buffs de dégâts, dégâts oGCD, soins et buffs de soins, utilitaires et inimitié. La case du haut les active ou les désactive toutes.

**Afficher les inutilisées** affiche aussi les capacités qui ne sont utilisées nulle part dans le plan. Désactivez-la pour garder le plan court et n'afficher que ce qui est utilisé.

Pour régler cela pour un seul job, utilisez le filtre propre au job. Voir [Jobs et capacités](#party).

### Attaques du boss

- **Étiquettes des attaques** : n'affiche que les attaques qui portent les étiquettes sélectionnées.
- **Source des attaques du boss** : n'affiche que les attaques des ennemis sélectionnés, dans les combats qui en comptent plusieurs.
- **Type de dégâts des attaques** : affiche ou masque les attaques magiques, physiques et non aspectées.
- **Source des attaques FFLogs** : pour les combats importés, les attaques du boss sont placées soit d'après les incantations du boss (**Incantation**), soit d'après les dégâts subis par votre groupe (**Dégâts**). Basculez entre les deux. Les attaques [Pinned](#boss-attacks) (épinglées) sont affichées dans les deux cas. La valeur par défaut se règle dans **Réglages → FFLogs**.

### Niveau du combat

Planifiez au niveau 50, 60, 70, 80, 90 ou 100. Les jobs n'ont alors que les capacités et les traits de ce niveau : vous pouvez ainsi planifier du contenu plus ancien tel qu'il se joue aujourd'hui avec la synchronisation de niveau.

### Préréglages

Un préréglage enregistre l'apparence du plan : le filtre, les options d'affichage et, pour chaque job, ses lignes masquées, ses lignes compactes et l'ordre de ses lignes. Utilisez les préréglages pour passer, par exemple, d'une disposition « tanks uniquement » ou « soigneurs uniquement » au plan complet.

- Tapez un nom dans le champ en bas de la liste et cliquez sur **Enregistrer**. Pour modifier un préréglage, sélectionnez-le, puis cliquez sur **Mettre à jour**.
- Sélectionnez un préréglage pour l'appliquer.
- **Attach preset to timeline** (attacher le préréglage à la frise) enregistre le préréglage sélectionné dans le plan lui-même, pour que tous ceux qui ouvrent le plan puissent l'utiliser.

Les préréglages sont conservés dans ce navigateur. Supprimez-les dans **Réglages → Préréglages**.

Quand vous sélectionnez un préréglage, `?preset=<name>` est ajouté au lien de la page. Un plan enregistré ouvert avec ce lien démarre avec le préréglage appliqué, si le préréglage est attaché au plan ou enregistré dans ce navigateur.

## Affichage

| Option | Ce qu'elle affiche |
| --- | --- |
| **Phases dans la zone du groupe** | Dessine les bandes de phase aussi derrière les lignes du groupe, pas seulement sur la ligne du boss. |
| **Carte thermique des buffs de dégâts** | Ombre le fond là où des buffs de dégâts de groupe sont actifs. Là où plusieurs se chevauchent, l'ombre est plus foncée : vous voyez où vos buffs s'alignent. |
| **Attaques oGCD en points** | Dessine les oGCD de dégâts qui ne laissent aucun statut sous forme de points plutôt que de barres. |
| **Attaques du boss verticales** | Écrit les noms des attaques du boss à la verticale, ce qui aide quand beaucoup d'attaques sont proches les unes des autres. |
| **Vue compacte** | Dessine toutes les lignes de capacités plus fines, pour en faire tenir davantage à l'écran. |
| **Surligner les imports** | Marque les utilisations de capacités issues d'un import FFLogs, pour les distinguer de celles que vous avez ajoutées. |
| **Carte de disponibilité des capacités** | Marque sur chaque ligne de capacité les moments où la capacité est prête à être utilisée. |
| **Durées colorées** | Colore la partie effet de chaque barre selon son type (bouclier, atténuation, buff…). Vous pouvez choisir les couleurs dans **Réglages → Couleurs**. |
| **Statuts en lignes** | Quand une capacité donne plusieurs statuts, dessine chacun sur sa propre ligne à l'intérieur de la barre. |

Le filtre et l'affichage par défaut des nouveaux plans se règlent dans **Réglages → Général**.
