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
- **Supprimer** : supprime le job et tout ce qu'il utilise.
- **Statistiques** : attribut principal, dégâts de l'arme, ténacité, coup critique, détermination, coup direct et PV. Cliquez sur **Modifier** pour saisir les valeurs de votre propre équipement. Elles servent à estimer la taille des boucliers et des soins, et à savoir combien de dégâts le job peut encaisser. Chaque job démarre avec des statistiques typiques de son rôle.
- **Capacités masquées** : les lignes que vous avez masquées. Cliquez sur l'œil de l'une d'elles pour la réafficher, ou sur **Tout restaurer**.
- **Filtre** : affiche ou masque des types de capacités pour ce job uniquement. Chaque type a trois choix : **Filtre** suit le [Filtre](#view-filter) principal, **Afficher** et **Masquer** décident pour ce job. Le nombre à côté du titre compte les types que le job décide lui-même ; **Réinitialiser** les rend tous au Filtre principal.

Faites glisser le nom d'un job vers le haut ou vers le bas pour changer l'ordre des jobs. Double-cliquez dessus pour réduire le job.

## Les tanks et la cible du boss

La cible du boss compte pour les tankbusters et les atténuations réservées aux tanks. Double-cliquez sur la ligne vide d'un tank pour en faire la première cible du boss. Placez *Provocation* sur l'autre tank pour changer la cible à partir de ce moment. Pour qu'une Provocation ne change pas la cible, désactivez son réglage **Change la cible**.
