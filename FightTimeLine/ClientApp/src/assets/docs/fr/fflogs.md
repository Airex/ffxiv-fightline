# Importer depuis FFLogs

Importez un pull depuis un rapport [FFLogs](https://www.fflogs.com) pour partir de ce qui s'est vraiment passé : les attaques du boss avec leurs vrais timings, les jobs de votre groupe et toutes les capacités utilisées par chaque joueur.

## Connecter votre compte FFLogs

Fightline lit les rapports et les logs sur FFLogs avec **votre propre compte FFLogs** : aucun compte Fightline n'est nécessaire, et les rapports que votre compte FFLogs peut voir (y compris les rapports privés de votre guilde) peuvent être importés. Au premier import, Fightline vous demande de vous connecter : identifiez-vous sur FFLogs dans la fenêtre qui s'ouvre et autorisez Fightline à lire vos données. L'accès est gardé dans ce navigateur, dans un cookie chiffré que seul le serveur de Fightline peut lire (ni les pages ni les scripts), jusqu'à 30 jours après sa dernière utilisation.

Dans **Réglages → FFLogs**, **Compte FFLogs** indique le compte connecté, et **Déconnecter** l'oublie dans ce navigateur, avec les données FFLogs conservées ici. Pour retirer complètement l'accès à Fightline, supprimez-le sur FFLogs parmi les applications autorisées par votre compte.

Si le rapport n'est pas public sur FFLogs, un plan qui en est issu demande une confirmation avant de partager son lien : voir [Enregistrer, partager et coopérer](#save-share).

## Importer un combat

1. Copiez le lien du rapport depuis FFLogs, par exemple `https://www.fflogs.com/reports/aBcD1234eFgH5678`. Le code de rapport de 16 caractères seul fonctionne aussi.
2. Faites l'une de ces actions :
   - sur la page d'accueil, collez-le dans le champ de recherche et appuyez sur **Enter**, ou collez-le n'importe où sur la page, ou faites-le glisser sur la page ;
   - choisissez **Importer depuis FFLogs** sur la page d'accueil, ou **Menu → FFLogs → Importer** dans un plan, et collez le lien dans la fenêtre.
3. Choisissez le combat dans la liste. Chaque ligne indique le numéro du pull et sa durée, puis *Kill*, ou *Wipe* avec la phase et les PV restants du boss. La liste montre d'abord les kills : choisissez **Tous les pulls** pour voir aussi les wipes. Les pulls de trash ne sont pas listés.

Si FFLogs traite encore un nouveau rapport, la fenêtre l'indique. Cliquez sur **Réessayer** une minute plus tard.

Si le lien désigne déjà un combat (il se termine par quelque chose comme `#fight=12`), ce combat s'ouvre directement.

L'import s'ouvre comme un **nouveau plan** avec son propre lien. Le rapport n'est pas modifié.

## Vos derniers logs

Vos derniers logs sont listés dans la fenêtre d'import une fois FFLogs connecté, et vous pouvez en importer un d'un clic sans chercher le lien. Ce sont ceux du personnage choisi dans **Réglages → FFLogs** parmi les personnages revendiqués sur votre compte FFLogs, ou du nom et du serveur saisis à cet endroit ; sinon, ceux du premier personnage de votre compte.

## Remplacer seulement les attaques du boss

**Menu → FFLogs → Importer les attaques du boss** prend les attaques d'un autre rapport et **remplace** les attaques du boss dans le plan actuel. Votre groupe et ses cooldowns restent en place. Utilisez-le pour récupérer un pull plus propre, ou un pull du même combat fait par un autre groupe.

## Comparer un pull avec le plan

**Menu → FFLogs → Comparer avec un pull** lit un pull d'un rapport et montre comment il a suivi le plan. Rien n'est ajouté au plan : le pull n'est pas enregistré, ni partagé avec ceux qui planifient avec vous, et fermer la comparaison ou recharger la page l'abandonne.

Chaque joueur du pull est associé à un job du plan par job et nom ; un job présent une seule fois dans le plan et dans le pull est associé quel que soit le nom. Chaque utilisation prévue est alors **à l'heure** (dans la fenêtre, 3 s au départ), **en retard** ou **en avance** de combien, ou **manquée**, et chaque utilisation du pull absente du plan est listée aussi. Une utilisation du pull est celle prévue jusqu'à la moitié de son temps de recharge d'écart.

Sur la frise, **Affichage → Comparaison avec un pull** (activé à l'ouverture d'une comparaison, pour cet onglet seulement) trace un trait sur la ligne de la capacité au moment de chaque utilisation du pull : vert à l'heure, orange en retard ou en avance, rouge creux à l'heure prévue si manquée, gris si hors du plan. Survolez un trait pour les heures ; un clic sélectionne l'utilisation prévue. La barre du bas compte les utilisations de chaque sorte, nomme les joueurs non associés, règle la fenêtre (**À l'heure à … s près**, gardée pour la prochaine fois), ouvre la comparaison comme tableau **Comparaison avec un pull** dans un nouvel onglet (pour un plan enregistré), et **Fermer** y met fin.

## Après l'import

- Les attaques importées peuvent être placées d'après les incantations du boss ou d'après les dégâts subis par votre groupe. Basculez entre les deux dans **Filtre → Moment des attaques FFLogs**. Voir [Options Filtre et Affichage](#view-filter).
- Cliquez sur une attaque pour voir les dégâts réellement subis par chaque joueur, sous **Données FFLogs**. Les coups d'une même attaque en moins d'une seconde forment une seule attaque : les coups de chaque joueur sont additionnés, et *hits* indique leur nombre. Ses dégâts sont ce que le joueur le plus touché a subi au total, et les tags *AoE* et *Tank Buster* dépendent du nombre de joueurs touchés.
- **Affichage → Surligner les imports** marque les utilisations de capacités issues du log, pour les distinguer de celles que vous ajoutez.
- Vous pouvez tout modifier, comme dans n'importe quel autre plan.

## Réglages d'import

Dans **Réglages → FFLogs**, vous pouvez régler :

- **Source des attaques du boss** : si les nouveaux imports affichent d'abord les attaques par *Incantation* ou par *Dégâts* ;
- **Ordre après import** : faites glisser les jobs dans l'ordre qu'ils doivent avoir dans les plans importés ;
- **Personnage**, depuis votre compte FFLogs ou par nom et serveur, pour *Vos derniers logs* ;
- **Traduire** : demande à FFLogs les noms des capacités en anglais. Activez-le si le log a été enregistré avec un client du jeu dans une autre langue.

Si un rapport ne se charge pas, voir [FAQ et dépannage](#faq).
