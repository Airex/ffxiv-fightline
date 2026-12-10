# Importer depuis FFLogs

Importez un pull depuis un rapport [FFLogs](https://www.fflogs.com) pour partir de ce qui s'est vraiment passé : les attaques du boss avec leurs vrais timings, les jobs de votre groupe et toutes les capacités utilisées par chaque joueur.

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

Saisissez le nom et le serveur de votre personnage dans **Réglages → FFLogs**. La fenêtre d'import liste alors vos derniers combats enregistrés, et vous pouvez en importer un d'un clic sans chercher le lien.

## Remplacer seulement les attaques du boss

**Menu → FFLogs → Importer les attaques du boss** prend les attaques d'un autre rapport et **remplace** les attaques du boss dans le plan actuel. Votre groupe et ses cooldowns restent en place. Utilisez-le pour récupérer un pull plus propre, ou un pull du même combat fait par un autre groupe.

## Après l'import

- Les attaques importées peuvent être placées d'après les incantations du boss ou d'après les dégâts subis par votre groupe. Basculez entre les deux dans **Filtre → Moment des attaques FFLogs**. Voir [Options Filtre et Affichage](#view-filter).
- Cliquez sur une attaque pour voir les dégâts réellement subis par chaque joueur, sous **Données FFLogs**. Les coups d'une même attaque en moins d'une seconde forment une seule attaque : les coups de chaque joueur sont additionnés, et *hits* indique leur nombre. Ses dégâts sont ce que le joueur le plus touché a subi au total, et les tags *AoE* et *Tank Buster* dépendent du nombre de joueurs touchés.
- **Affichage → Surligner les imports** marque les utilisations de capacités issues du log, pour les distinguer de celles que vous ajoutez.
- Vous pouvez tout modifier, comme dans n'importe quel autre plan.

## Réglages d'import

Dans **Réglages → FFLogs**, vous pouvez régler :

- **Source des attaques du boss** : si les nouveaux imports affichent d'abord les attaques par *Incantation* ou par *Dégâts* ;
- **Ordre après import** : faites glisser les jobs dans l'ordre qu'ils doivent avoir dans les plans importés ;
- **Personnage** et serveur, pour *Vos derniers logs* ;
- **Traduire** : demande à FFLogs les noms des capacités en anglais. Activez-le si le log a été enregistré avec un client du jeu dans une autre langue.

Si un rapport ne se charge pas, voir [FAQ et dépannage](#faq).
