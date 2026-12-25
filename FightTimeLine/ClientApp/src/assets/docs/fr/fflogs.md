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

Vos derniers logs sont listés dans la fenêtre d'import une fois FFLogs connecté, et vous pouvez en importer un d'un clic sans chercher le lien. Ce sont ceux du premier personnage revendiqué sur votre compte FFLogs ; si le compte en a plusieurs, choisissez-en un autre dans **Réglages → FFLogs**.

## Remplacer seulement les attaques du boss

**Menu → FFLogs → Importer les attaques du boss** prend les attaques d'un autre rapport et **remplace** les attaques du boss dans le plan actuel. Votre groupe et ses cooldowns restent en place. Utilisez-le pour récupérer un pull plus propre, ou un pull du même combat fait par un autre groupe.

## Comparer un pull avec le plan

**Menu → FFLogs → Comparer avec un pull** lit un pull d'un rapport et montre comment il a suivi le plan. Rien n'est ajouté au plan : le pull n'est pas enregistré, ni partagé avec ceux qui planifient avec vous, et fermer la comparaison ou recharger la page l'abandonne.

Chaque joueur du pull est associé à un job du plan par job et nom ; un job présent une seule fois dans le plan et dans le pull est associé quel que soit le nom. Chaque utilisation prévue est alors **à l'heure** (dans la fenêtre, 3 s au départ), **en retard** ou **en avance** de combien, **manquée** ou **non atteinte**, et chaque utilisation du pull absente du plan est listée aussi. Une utilisation du pull est celle prévue jusqu'à la moitié de son temps de recharge d'écart. **Non atteinte** est une utilisation prévue que le pull n'a pas faite parce qu'il n'est jamais arrivé là : il s'est terminé avant l'heure prévue et la fenêtre « à l'heure » qui suit, ou a sauté cette partie du combat. Elle ne compte pas comme manquée. Une utilisation que le pull a faite est toujours à l'heure, en retard ou en avance.

Dans beaucoup de combats, les attaques du boss arrivent plus tôt ou plus tard d'un pull à l'autre : le groupe termine une phase plus vite, ou les adds durent plus longtemps. Le pull est donc d'abord **aligné** sur la chronologie du boss du plan : les incantations du boss dans le pull sont associées à celles du plan par nom et par ordre, et chaque portion du pull est décalée d'autant qu'elle a d'avance ou de retard sur le plan. Une utilisation faite au bon moment face au boss est alors à l'heure, quoi que dise l'horloge. Là où le pull prend encore de l'avance, la partie du plan qu'il a laissée de côté est sautée : une utilisation prévue dedans est comparée au moment où le pull l'a sautée. Il faut pour cela que le plan ait des attaques du boss placées d'après les incantations de FFLogs, avec les noms du rapport ; celles que le Filtre masque comptent aussi. Sans elles, ou si trop peu correspondent, le pull est comparé à l'horloge. **Suivre la chronologie du boss** dans la barre l'active ou le désactive, et ce choix est gardé pour la prochaine fois.

Dans un plan avec un [checkpoint](#boss-attacks), un pull peut commencer au checkpoint au lieu du début du combat. Il est alors comparé au plan à partir de là, et tout ce qui est prévu avant le checkpoint est **Non atteinte**. Une utilisation d'avant un checkpoint n'est jamais comparée à une d'après. Les statistiques du rapport comptent un tel pull de la même façon.

Sur la frise, **Affichage → Comparaison avec un pull** (activé à l'ouverture d'une comparaison, pour cet onglet seulement) trace un trait sur la ligne de la capacité au moment de chaque utilisation du pull : vert à l'heure, orange en retard ou en avance, rouge creux à l'heure prévue si manquée, gris creux à l'heure prévue si non atteinte, gris si hors du plan. Dans un pull aligné, un trait est aussi loin de l'utilisation prévue que le pull était en retard ou en avance face au boss, et une utilisation hors du plan est là où elle tombe sur la chronologie du plan ; l'infobulle donne l'heure dans le rapport, et l'avance ou le retard de cette partie du pull. Survolez un trait pour les heures ; un clic sélectionne l'utilisation prévue. La barre du bas compte les utilisations de chaque sorte, nomme les joueurs non associés, règle la fenêtre (**À l'heure à … s près**, gardée pour la prochaine fois), dit à partir de quand le pull a combien d'avance ou de retard (*à partir de 5:18 11 s d'avance · à partir de 13:19 39 s d'avance* ; les décalages de moins de 2 s ne sont pas listés) ou pourquoi il n'a pas pu être aligné, ouvre la comparaison comme tableau **Comparaison avec un pull** dans un nouvel onglet (pour un plan enregistré), et **Fermer** y met fin.

## Statistiques du rapport

**Menu → FFLogs → Statistiques du rapport** fait le bilan de tous les pulls d'un boss d'un rapport face au plan : quelles utilisations prévues sont le plus souvent en retard ou manquées, et de quelles attaques les joueurs meurent. Choisissez un pull du rapport, ou collez un lien vers l'un d'eux : tous les pulls de son boss sont cochés, kills et wipes. Décochez ceux à laisser de côté, puis **Afficher les statistiques**. Comme pour une comparaison, rien n'est ajouté au plan : les pulls ne sont pas enregistrés, ni partagés avec ceux qui planifient avec vous, et **Fermer** ou recharger la page les abandonne. Ouvrir les statistiques ferme une comparaison avec un pull, et inversement.

Chaque pull est comparé avec le plan comme ci-dessus, et aligné séparément sur la chronologie du boss : la barre dit combien de pulls ont pu l'être, et a la même case, **Suivre la chronologie du boss**. Une utilisation prévue ne compte que dans les pulls qui l'ont **atteinte** : le pull avait un joueur de son job, et a fait l'utilisation, ou a duré jusqu'à son heure et la fenêtre « à l'heure » qui suit sans sauter cette partie du combat. Un wipe à 3:00 ne dit rien d'une utilisation à 6:00. Les morts d'un pull aligné sont prises à leur heure sur la chronologie du plan. Les morts sont regroupées par l'attaque qui a tué, telle que FFLogs la nomme : les morts dues à la même attaque à 5 s ou moins d'écart, dans n'importe lequel des pulls, forment un groupe. Une mort pour laquelle FFLogs ne nomme pas d'attaque va dans un groupe à part, lui aussi par heure.

Sur la frise, **Affichage → Statistiques du rapport** (activé à l'ouverture des statistiques, pour cet onglet seulement) trace un trait sur la ligne de la capacité à chaque utilisation prévue qu'un pull a atteinte : vert quand elle était à l'heure dans chacun, orange quand elle ne l'était pas dans certains, rouge quand elle ne l'était pas dans la plupart (plus de la moitié). Survolez un trait pour les nombres, comme *En retard : 7 pulls sur 10 (moy. +4 s)* ; un clic sélectionne l'utilisation. Sur la ligne du boss, un trait rouge foncé marque chaque groupe de morts : survolez-le pour l'attaque, combien sont morts dans combien de pulls, combien sont morts en premier dans leur pull, et leurs jobs. La barre du bas nomme le rapport et ses pulls, compte les utilisations pas à l'heure et les attaques mortelles, règle la fenêtre (la même que celle de la comparaison), ouvre le tableau **Statistiques du rapport** dans un nouvel onglet (pour un plan enregistré), et **Fermer** y met fin.

FFLogs est interrogé une seule fois pour tous les pulls pas encore lus, et seulement pour les sorts et statuts du groupe, les incantations du boss et les morts, pas pour les coups du boss. Ce qui est lu de chaque pull est gardé dans ce navigateur pendant 10 jours : le tableau, ou les mêmes pulls à nouveau, n'ont rien à relire.

## Après l'import

- Les attaques importées peuvent être placées d'après les incantations du boss ou d'après les dégâts subis par votre groupe. Basculez entre les deux dans **Filtre → Moment des attaques FFLogs**. Voir [Options Filtre et Affichage](#view-filter).
- Cliquez sur une attaque pour voir les dégâts réellement subis par chaque joueur, sous **Données FFLogs**. Les coups d'une même attaque en moins d'une seconde forment une seule attaque : les coups de chaque joueur sont additionnés, et *hits* indique leur nombre. Ses dégâts sont ce que le joueur le plus touché a subi au total, et les tags *AoE* et *Tank Buster* dépendent du nombre de joueurs touchés.
- **Affichage → Surligner les imports** marque les utilisations de capacités issues du log, pour les distinguer de celles que vous ajoutez.
- Vous pouvez tout modifier, comme dans n'importe quel autre plan.

## Réglages d'import

Dans **Réglages → FFLogs**, vous pouvez régler :

- **Source des attaques du boss** : si les nouveaux imports affichent d'abord les attaques par *Incantation* ou par *Dégâts* ;
- **Ordre après import** : faites glisser les jobs dans l'ordre qu'ils doivent avoir dans les plans importés ;
- **Personnage**, si votre compte FFLogs en a plusieurs, pour *Vos derniers logs* ;
- **Traduire** : demande à FFLogs les noms des capacités en anglais. Activez-le si le log a été enregistré avec un client du jeu dans une autre langue.

Si un rapport ne se charge pas, voir [FAQ et dépannage](#faq).
