# Modèles de boss

Un modèle de boss est une frise préparée d'un combat : les attaques du boss avec leurs noms, temps, types, étiquettes et dégâts, et les phases du combat. Les modèles sont partagés : un modèle créé par un joueur peut être utilisé par tout le monde.

## Utiliser un modèle

Ouvrez **Modèles de boss** sur la page d'accueil, ou **Menu → Modèles de boss** dans un plan.

1. Cherchez le boss ou sa zone, ou ouvrez une zone dans la liste et choisissez un boss. Les zones les plus récentes sont en haut.
2. Les modèles de ce boss sont listés : d'abord celui qu'utilise votre plan, puis les vôtres, puis les plus récemment mis à jour. Chacun indique qui l'a créé et quand il a été mis à jour. Tapez dans **Rechercher un modèle** pour réduire la liste par nom ou par auteur.
3. Le premier modèle est affiché en aperçu en dessous : ses attaques et ses phases sur une frise, avec leur nombre et le moment de la dernière attaque. Cliquez sur un autre modèle pour en voir l'aperçu.
4. Cliquez sur **Charger**.

- Depuis la **page d'accueil**, *Charger* démarre un nouveau plan à partir du modèle.
- Dans un **plan**, la fenêtre s'ouvre sur le boss du modèle du plan, mais vous pouvez charger un modèle de n'importe quel boss. *Charger* **remplace** les attaques du boss et les phases du plan par celles du modèle. Votre groupe et ses cooldowns restent en place. Vous pouvez l'annuler avec **Ctrl+Z**.

## Modèles et imports FFLogs

Si le plan a été [importé depuis FFLogs](#fflogs), charger un modèle récupère de nouveau les attaques du boss depuis le log et aligne le modèle sur elles. Chaque pull est un peu différent, par exemple quand le groupe pousse une phase plus tôt. Le modèle suit ce qui s'est passé dans votre pull partout où ses attaques ont des règles de **Synchro FFLogs** (voir ci-dessous). Utilisez cela pour obtenir les noms, les étiquettes et les dégâts du modèle par-dessus les vrais timings de votre pull.

## Enregistrer un modèle

Ouvrez **Menu → Modèles de boss** dans un plan. La barre en haut de la fenêtre indique quel modèle le plan utilise et contient les boutons :

- **Enregistrer** enregistre les attaques du boss et les phases actuelles du plan dans le modèle que le plan utilise. Le bouton n'est présent que si ce modèle est le vôtre.
- **Enregistrer comme nouveau** crée un nouveau modèle pour le boss ouvert dans la fenêtre : choisissez donc d'abord le boss. Le nom du modèle vous est demandé : il commence par le nom du boss, avec un numéro si vous avez déjà un modèle de ce nom, et la fenêtre vous prévient quand vous tapez un nom que vous utilisez déjà. Elle indique ce qui est enregistré, les attaques du boss et les phases du plan, et reste ouverte jusqu'à ce que le modèle soit enregistré : si l'enregistrement échoue, vous pouvez réessayer sans retaper le nom. Tout le monde peut trouver et charger votre modèle ; vous seul pouvez l'écraser ou le supprimer.

Vous devez être connecté pour enregistrer un modèle ; la barre vous le signale quand vous ne l'êtes pas. Vous pouvez supprimer vos propres modèles avec l'icône de corbeille dans la liste. Un modèle supprimé ne peut pas être récupéré.

## Faire suivre le log à un modèle

Ces options se trouvent dans les onglets **Synchro FFLogs** et **Phases** d'une attaque du boss (double-cliquez sur l'attaque). Elles ne comptent que quand le modèle est chargé par-dessus un import FFLogs. Un point sur **Synchro FFLogs** indique que l'attaque a une règle, et un nombre sur **Phases** combien de phases lui sont liées.

### Synchro FFLogs

Ici, vous décrivez le moment d'un log qui correspond à cette attaque. Quand un modèle est chargé, un événement du log qui remplit la règle marque l'endroit où cette attaque a vraiment eu lieu. Les attaques suivantes sont décalées d'autant, et les attaques que le pull a sautées sont laissées de côté.

Faites en sorte que la règle ne corresponde qu'à **un seul** événement, par exemple avec une condition *Nombre* comme « la 2e incantation de ce nom ». Chaque événement qui correspond décale de nouveau la frise.

- Cliquez sur **Ajouter une règle** pour commencer. La première condition cherche le nom de l'attaque elle-même.
- **Toutes** ou **Une** en haut d'un groupe indique si chaque condition doit être remplie ou si une seule suffit. **Condition** ajoute une condition, et **Groupe** ajoute un groupe à l'intérieur, pour combiner les deux, comme « Nom et (Nombre ou Temps) ». **×** retire une condition ou un groupe.
- Chaque condition vérifie une chose sur un événement du log :
  - **Nom** : le nom de la capacité dans le log. Les noms des attaques du plan sont proposés pendant la saisie ;
  - **Nombre** : combien de fois une capacité de ce nom a eu lieu jusque-là, celle-ci comprise, comparé avec `<`, `≤`, `=`, `≠`, `≥` ou `>` ;
  - **Événement** : s'il s'agit d'un *Lancement* ou de *Dégâts* ;
  - **Temps** : le moment où l'événement a eu lieu, comparé avec un temps ;
  - **PV du boss** : les PV du boss en pourcentage, comparés avec un nombre. Seuls certains événements d'un log contiennent les PV du boss.
- **Décalage** déplace le moment trouvé, pour les cas où l'attaque tombe quelques secondes après l'événement que vous pouvez détecter. Avec un moins, l'attaque tombe avant l'événement.
- **Règle** affiche toute la règle sur une ligne pour que vous puissiez la vérifier. **Supprimer la règle** la retire : l'attaque garde alors son temps.

Une condition qui ne peut jamais correspondre, comme une condition sans nom, est marquée en rouge à l'enregistrement, et la fenêtre affiche cet onglet jusqu'à ce que vous la corrigiez ou la retiriez. Les groupes vides sont laissés de côté à l'enregistrement.

### Phases

Relie une phase à cette attaque, pour que la phase se déplace avec elle. Les phases du plan sont listées avec leur temps et leur commentaire :

- **Phase qui se décale avec cette attaque** : le début et la fin de la phase se déplacent avec cette attaque ;
- **Phase dont la fin se décale avec cette attaque** : seule la fin se déplace, pour une phase qui commence avant l'attaque.

Une phase liée que le plan n'a plus est listée comme telle : videz le champ pour retirer le lien.
