# Modèles de boss

Un modèle de boss est une frise préparée d'un combat : les attaques du boss avec leurs noms, temps, types, étiquettes et dégâts, et les phases du combat. Les modèles sont partagés : un modèle créé par un joueur peut être utilisé par tout le monde.

## Utiliser un modèle

Ouvrez **Modèles de boss** sur la page d'accueil, ou **Menu → Modèles de boss** dans un plan.

1. Cherchez le boss, ou parcourez la liste des zones et choisissez une rencontre.
2. Les modèles de cette rencontre sont listés. Tapez dans **Rechercher un modèle** pour réduire la liste.
3. Cliquez sur un modèle pour afficher l'aperçu de ses attaques en dessous.
4. Cliquez sur **Charger**.

- Depuis la **page d'accueil**, *Charger* démarre un nouveau plan à partir du modèle.
- Dans un **plan**, *Charger* **remplace** les attaques du boss et les phases du plan par celles du modèle. Votre groupe et ses cooldowns restent en place. Vous pouvez l'annuler avec **Ctrl+Z**.

## Modèles et imports FFLogs

Si le plan a été [importé depuis FFLogs](#fflogs), charger un modèle récupère de nouveau les attaques du boss depuis le log et aligne le modèle sur elles. Chaque pull est un peu différent, par exemple quand le groupe pousse une phase plus tôt. Le modèle suit ce qui s'est passé dans votre pull partout où ses attaques ont des règles de **Synchronisation FFLogs** (voir ci-dessous). Utilisez cela pour obtenir les noms, les étiquettes et les dégâts du modèle par-dessus les vrais timings de votre pull.

## Enregistrer un modèle

Ouvrez **Menu → Modèles de boss** dans un plan, choisissez la rencontre, puis :

- **Enregistrer** enregistre les attaques du boss et les phases actuelles du plan dans le modèle depuis lequel il a été chargé, si ce modèle est le vôtre. Si le plan n'a pas encore de modèle, cela en crée un nouveau.
- **Enregistrer comme nouveau** crée toujours un nouveau modèle. Son nom vous est demandé.

Vous devez être connecté pour enregistrer un modèle. Les boutons sont rouges quand vous ne l'êtes pas. Vous pouvez supprimer vos propres modèles avec l'icône de corbeille dans la liste.

## Faire suivre le log à un modèle

Ces options se trouvent dans les onglets **Synchronisation FFLogs** et **Synchronisation des phases** d'une attaque du boss (double-cliquez sur l'attaque). Elles ne comptent que quand le modèle est chargé par-dessus un import FFLogs.

### Synchronisation FFLogs

Ici, vous décrivez le moment d'un log qui correspond à cette attaque. Quand un modèle est chargé, un événement du log qui remplit la règle marque l'endroit où cette attaque a vraiment eu lieu. Les attaques suivantes sont décalées d'autant, et les attaques que le pull a sautées sont laissées de côté.

Faites en sorte que la règle ne corresponde qu'à **un seul** événement, par exemple avec une condition *Count* comme « la 2e incantation de ce nom ». Chaque événement qui correspond décale de nouveau la frise.

- Construisez la règle sous forme d'arbre. Sélectionnez un groupe et utilisez **+** pour ajouter un groupe **AND** (et), un groupe **OR** (ou) ou une **Condition**. Utilisez **−** pour retirer le nœud sélectionné.
- Chaque condition vérifie une chose sur un événement du log :
  - **Type** : le genre d'événement, comme une incantation ou des dégâts ;
  - **Name** (nom) : le nom de la capacité dans le log ;
  - **Count** (nombre) : combien de fois une capacité d'un nom donné a eu lieu jusque-là, comparé avec `<`, `<=`, `>`, `>=`, `==` ou `<>` ;
  - **Time** (temps) : le moment où l'événement a eu lieu, comparé avec un temps ;
  - **HP** (PV) : les PV du boss en pourcentage, comparés avec un nombre.
- **Offset** (décalage) déplace le moment trouvé, pour les cas où l'attaque tombe quelques secondes après l'événement que vous pouvez détecter.

La règle sous forme de texte est affichée au-dessus des champs pour que vous puissiez la vérifier.

### Synchronisation des phases

Relie une phase à cette attaque, pour que la phase se déplace avec elle :

- **Phase** : le début et la fin de la phase se déplacent avec cette attaque ;
- **Pre Phase** (pré-phase) : seule la fin de la phase se déplace avec cette attaque.
