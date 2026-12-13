# Planificateur de rotation

Le planificateur de rotation est une page à part, distincte des plans. Vous construisez la rotation d'un job en mettant ses capacités dans l'ordre, et la page la joue : quand chaque capacité commence, ce qu'elle inflige, quels statuts et quelles jauges elle laisse, et ce qui ne va pas. Il fonctionne au niveau 100 pour les quatre tanks, les six DPS de mêlée et les trois DPS physiques à distance : **Paladin, Guerrier, Chevalier Noir, Pistosabreur, Moine, Chevalier dragon, Ninja, Samouraï, Faucheur, Rôdeur vipère, Barde, Machiniste et Danseur**. Les autres jobs suivront.

Ouvrez-le depuis sa place sur la page d'accueil : **Ouvrir le planificateur** (touche `R`), un job sous **Commencer une rotation**, ou l'une de **Vos rotations**.

## La page

- **Barre du haut.** Le job (un clic sur son icône commence une nouvelle rotation pour un autre job), le nom de la rotation, **Rotations** (celles que vous avez enregistrées), *Annuler*/*Rétablir*, **Optimiser**, **Combat et statistiques**, **Affichage**, le zoom, **Partager** et cette aide.
- **Chiffres.** Le DPS estimé, la puissance par seconde, les mêmes pour l'ouverture et la boucle, votre GCD et le nombre d'avertissements.
- **Piste.** La rotation dans le temps. Les techniques d'arme et les sorts sont sur le rail, les capacités sont placées au-dessus, entre eux. En dessous, des lignes montrent vos statuts, les buffs du groupe, vos jauges et les dégâts.
- **Barre de capacités.** Les capacités du job en trois groupes : techniques d'arme et sorts (GCD), capacités (oGCD), défenses et autres.
- **Panneau latéral.** La capacité sélectionnée, ou la liste des avertissements quand rien n'est sélectionné.

## Construire une rotation

- **Faites glisser** une capacité de la barre sur la piste. Un trait montre où elle ira.
- **Cliquez** sur une capacité de la barre pour l'ajouter après celle qui est sélectionnée, ou à la fin.
- **Après le pull**, c'est l'**ordre** des capacités qui compte. Vous ne réglez pas leurs temps : chacune commence dès que le jeu le permet.
- **Avant le pull**, c'est le **temps** qui compte. Déposez une capacité à gauche de *Pull*, faites-la glisser pour la déplacer, ou sélectionnez-la et saisissez les secondes dans le panneau latéral.
- **Déplacez** une capacité en la faisant glisser. **Retirez-la** avec `Delete`, en la ramenant sur la barre, ou avec **Supprimer** dans le panneau latéral.
- Certaines capacités ont un interrupteur dans le panneau latéral. Pour *Nuit noirissime*, il dit si le bouclier se brise, ce qui donne Arts ténébreux. Pour une technique d'arme qui inflige plus de dos ou de flanc, il dit si elle a touché de ce côté : c'est le cas tant que vous ne le désactivez pas.
- **Partir de l'ouverture habituelle** remplit une rotation vide avec l'ouverture courante du job. Un job qui en a plusieurs (Moine, Ninja, Barde, Machiniste) les liste sous **Partir d'une ouverture**. Une ouverture faite pour un GCD, comme celles du Barde, règle votre vivacité sur la plus basse qui le donne quand vous la choisissez ; vous pouvez la remettre sous **Combat et statistiques**.

## Les règles du jeu

- **Un GCD n'est jamais retardé.** Une capacité n'est intercalée que si son animation est terminée quand la technique d'arme suivante peut commencer. **Deux capacités tiennent donc entre deux GCD**, et un médicament compte pour l'une d'elles. Une troisième est marquée en rouge et laissée de côté, elle ne repousse pas le GCD. *Blocage d'animation*, sous **Combat et statistiques**, règle la durée d'une capacité.
- Tous les GCD ne durent pas 2,5 secondes. Ceux du Moine et du Ninja sont plus courts par un trait, Fûka et Vélocité les raccourcissent tant qu'ils durent, et certaines techniques d'arme ont leur propre durée : les fauchages d'un Faucheur sous Linceul du lémure 1,5 seconde, un ninjutsu avec ses mudrâs 2 à 3. La piste dessine chacune à sa longueur.
- Une capacité en recharge attend, tant qu'elle tient encore avant le prochain GCD. Sinon, elle est marquée et laissée de côté.
- Une technique d'arme à laquelle il manque une jauge ou un statut est marquée et laissée de côté, de même qu'une capacité utilisée sans ce qu'il lui faut.
- Un statut qui prend fin au pull est encore actif pour une action utilisée au pull : Réassemblage 5 secondes avant le pull compte pour la technique d'arme au pull. Pendant le combat, un statut qui prend fin au moment où une action est utilisée est terminé pour elle.
- Les **avertissements** signalent ce qui coûte des dégâts sans être une erreur : une technique d'arme hors de son combo, une jauge qui dépasse son maximum, un statut comme Ténèbres intérieures qui est tombé.
- Cliquez sur un avertissement pour voir la capacité concernée.

Les dégâts sont comptés d'après les infobulles : la puissance de chaque coup, multipliée par ce qu'ajoutent vos statuts et les buffs du groupe. Le **DPS** en fait des dégâts avec vos statistiques. Les coups critiques et directs comptent à leur moyenne, et les attaques automatiques, les dégâts sur la durée et les familiers y sont compris. Les formules sont celles de la communauté, pas celles du jeu : lisez le DPS comme une **estimation**. Il compare bien deux rotations, il ne retombera pas sur un log au chiffre près.

## Ouverture et boucle

Une rotation a une **ouverture**, jouée une fois, et une **boucle**, rejouée jusqu'à la fin du combat.

- Faites glisser le drapeau **Boucle** depuis la fin de la piste sur une capacité : la boucle commence là. Ou sélectionnez une capacité et cliquez sur **Commencer la boucle ici**.
- Les répétitions de la boucle sont dessinées estompées. Ce sont les mêmes capacités : vous les modifiez dans le premier passage.
- Les chiffres du haut donnent l'ouverture et la boucle séparément, avec la durée d'un passage et le nombre de passages.
- Un avertissement venu d'un passage suivant indique lequel. Une boucle qui fonctionne une fois peut ne pas fonctionner la deuxième : une recharge n'est pas terminée, ou la jauge manque.
- Un **médicament** dans la boucle fait exception. Sa recharge est plus longue qu'une boucle : il est pris aux passages où il est prêt et sauté aux autres, sans avertissement.

## Buffs de groupe

Les buffs qui augmentent vos dégâts sont sur la piste, dans les lignes sous **Buffs de groupe**.

- Cliquez sur **+** pour en ajouter un : un buff de dégâts d'un job du groupe, ou **un buff à vous**, dont vous réglez ce qu'il ajoute aux dégâts infligés, au taux de coups critiques et au taux de coups directs, sa durée et sa fréquence.
- **Faites glisser** une barre pour déplacer cette utilisation. La première utilisation les déplace toutes. Une utilisation suivante ne peut qu'être retardée, et celles d'après se déplacent avec elle : un buff utilisé tard revient tard.
- Cliquez sur le nom d'un buff pour changer sa première utilisation, le désactiver ou le supprimer.
- **Combat et statistiques → Buffs de groupe** ajoute d'un coup les buffs de tout un job, aux moments où ils partent d'habitude dans une ouverture.
- Les buffs donnés à un seul joueur, comme ceux du partenaire de danse ou une carte d'astromancien, sont désactivés au départ.

## Combat et statistiques

- **Combat** : sa durée, le nombre d'ennemis touchés par vos attaques, le blocage d'animation et les **temps morts**, quand le boss est non ciblable. Pendant un temps mort, les capacités qui touchent le boss attendent et rien n'inflige de dégâts.
- **Statistiques** : les valeurs de votre fenêtre de personnage. Elles changent l'estimation du DPS et le GCD, pas la rotation qui est la meilleure. *Bonus de groupe* ajoute les 5 % d'un groupe complet.
- **Médicament** : la qualité que vous prenez.

## Optimiser

- **Améliorer** garde votre rotation et essaie de petits changements : une capacité quelques places plus tôt ou plus tard, une capacité de dégâts ou le médicament là où il y a de la place, une technique d'arme à la place d'une autre, une étape inutilisable retirée. Un changement reste quand les dégâts augmentent, et la liste des changements est affichée. Les défenses restent où vous les avez mises. Le tout s'annule en une fois.
- **Remplir** ajoute des capacités après celles qui sont là, jusqu'au temps indiqué pour l'ouverture ou sur la durée indiquée pour la boucle. Il essaie les techniques d'arme du job et leurs weaves, un GCD à la fois, et garde les meilleures lignes. Il place aussi le médicament et n'ajoute jamais de défense.
- Une boucle écrite par Remplir peut sortir plus courte ou plus longue de quelques GCD que demandé. Les dix techniques d'arme d'un Chevalier dragon n'entrent pas un nombre entier de fois dans deux minutes, et une boucle qui finit au milieu d'un combo ne pourrait pas recommencer. Quand rien ne se répète tel quel, Remplir déplace les premiers passages dans l'ouverture et boucle ce qui suit.

Les deux cherchent, ils ne prouvent rien : le résultat est une bonne rotation, pas toujours la meilleure. Ils suivent le combat que vous avez réglé : ajoutez d'abord les buffs du groupe.

## Affichage

**Affichage** active ou désactive des parties de la piste : les noms des capacités, les lignes des statuts, des buffs de groupe, des jauges et des dégâts, l'ombre derrière la rotation quand un buff de groupe est actif, et les répétitions de la boucle. Le choix est gardé dans ce navigateur.

## Enregistrer et partager

- Une rotation est enregistrée dans **ce navigateur** dès sa première modification et figure sous **Rotations**. Elle n'est pas dans votre compte.
- **Partager** copie un lien qui contient toute la rotation. Il s'ouvre pour tout le monde, sans compte. Une rotation ouverte depuis un lien n'est gardée que si vous la modifiez ou cliquez sur **La garder dans mes rotations**.
- **Rotations** permet aussi d'exporter une rotation dans un fichier, d'en importer une, d'en faire une copie et de vider l'ouverture, la boucle ou tout.

## Ce que les modèles laissent de côté

- Une capacité prend 0,5 seconde avant la suivante sauf si vous le changez, un médicament aussi.
- Les statistiques par défaut correspondent à peu près à un équipement de niveau d'objet 790 sans matéria. Saisissez les vôtres.
- **Hasard.** Un effet qui vient par hasard vient ici entier, à son taux moyen : chaque chance s'ajoute à un compte que vous ne voyez pas, et quand le compte atteint un, l'effet a lieu une fois et un en est retiré. Un effet qui vient alors que son statut est actif est perdu, comme dans le jeu. Le chakra du Moine est l'exception : voir Moine.
- **Chevalier Noir.** Nuit noirissime donne Arts ténébreux 2 secondes après son utilisation, si vous dites que le bouclier se brise. Le moment réel dépend du boss. Les coups d'Ombre vivante arrivent 6,8 secondes après son utilisation, puis toutes les 2,2 secondes. Ils prennent le médicament qui était actif à ce moment-là, mais pas Ténèbres intérieures.
- **Paladin.** Les PM ne sont pas comptés : un Paladin n'en manque pas dans une rotation normale, donc rien n'en manque ici.
- **Guerrier.** Tant que Chaos naissant est actif, le jeu affiche Chaos intérieur à la place de Sape-fendeur : Sape-fendeur est alors inutilisable. Chaque Sape-fendeur utilisé sur une charge de Relâchement bestial compte pour Trépidation bestiale : le troisième le permet.
- **Pistosabreur.** Cartouche de sang permet à la jauge de contenir 6 cartouches pendant 30 secondes. Ce qui dépasse 3 à la fin est perdu.
- **Positionnels.** Une technique d'arme touche de son côté tant que son étape ne dit pas qu'elle a manqué. Vrai Nord est dans la barre et ne change rien ici.
- **Votre propre buff de groupe.** Litanie combattante, Fraternité, Dokumori et Cercle arcanique sont des capacités de votre rotation quand vous jouez leur job. Vous les placez vous-même, et elles ne sont pas proposées sous Buffs de groupe.
- **Chevalier dragon.** Les sauts durent plus longtemps que les autres capacités : Grand saut et Piqué du dragon 0,8 seconde, Plongeon céleste 1,6, si bien que Plongeon céleste est intercalé seul.
- **Moine.** En jeu, un chakra s'ouvre par hasard. Ici, une technique d'arme ouvre la part de chakra que donne sa chance de coup critique : la jauge se remplit donc par fractions. Sous Fraternité, le groupe ajoute un demi-chakra par seconde, ce qui correspond à un groupe de huit. Le combat commence avec cinq. Les ouvertures contiennent Glissement de posture avant le pull, dont Tacle du dragon a besoin, et Chakra interdit dès que cinq chakras sont ouverts. Révolution céleste ouvre toujours le Nadi lunaire.
- **Ninja.** Un ninjutsu est une seule étape qui contient ses mudrâs, et la vitesse ne le raccourcit pas. Après ses mudrâs, il prend 0,8 seconde avant l'action suivante, si bien qu'une capacité tient après lui. Les trois ninjutsu de Ten Chi Jin sont des étapes à part. L'ombre de Bunshin inflige ses dégâts avec vos propres buffs.
- **Samouraï.** Mokusô et le Kenki gagné en étant touché sous Tengentsû ne sont pas comptés.
- **Faucheur.** Moisson abondante compte sur les huit degrés d'Offrande à la Mort, six secondes après Cercle arcanique. Semence d'âmes n'a pas de temps d'incantation avant le pull.
- **Rôdeur vipère.** Anneaux de l'effroi lance un GCD de 3 secondes, comme les Anneaux qui suivent.
- **Barde.** Œil de faucon vient sur une technique d'arme sur trois parmi celles qui peuvent le donner, car chacune a 35 % de chances. Un chant donne une Inspiration poétique sur quatre de ses ticks sur cinq, car chacun a 80 % de chances. Un chant tique toutes les 3 secondes depuis son utilisation, 15 fois en ses 45 secondes. Quand Rafale de coups et Œil de faucon sont actifs ensemble, Flèche rayonnante et Morsure de l'ombre consomment Rafale de coups, et Œil de faucon reste. Remplir chante Menuet du Vagabond, Ballade du mage et Péan martial dans cet ordre et dans aucun autre : Ballade du mage 43 secondes après Menuet du Vagabond, Péan martial 86 secondes après lui et le Menuet du Vagabond suivant 120 secondes après lui, chacun à la première place où une capacité tient à partir de là. Vous pouvez placer les chants où vous voulez. Bénédiction martiale met fin à Pacte martial. Remplir utilise Voix de combat, Final radieux et Tir furieux seulement dans les 7,5 secondes après Menuet du Vagabond, Voix de combat et Final radieux d'abord, et Final radieux l'attend même s'il est prêt plus tôt. Une boucle que Remplir écrit pour le Barde dure autant que les chants, ou une technique d'arme de plus. Les ouvertures ajoutent Ton parfait et Tir crève-cœur là où leurs schémas vous les laissent, et le premier Tir crève-cœur de l'Adjusted Standard Opener est utilisé 0,5 seconde avant le pull.
- **Machiniste.** Tir ardent et Arbalète automatique lancent un GCD de 1,5 seconde, que la vitesse ne raccourcit pas. Automate Reine prend toute la Jauge de batterie, et ses coups croissent avec elle en ligne droite, de la puissance de leurs infobulles à 50 jusqu'au double à 100. Elle utilise Coup de poing cinq fois, à partir de 5,6 secondes après l'appel et toutes les 1,5 seconde, puis utilise Marteau piqueur à 13,6 et Collisionneur royal à 16,1 secondes. Ce calendrier vient de la communauté (xivgear.app). Surmultiplication de Reine supprime les Coups de poing encore à venir et avance Marteau piqueur à son utilisation, Collisionneur royal 2,5 secondes après. Flambée inflige ses dégâts avec les buffs et le médicament actifs quand elle prend fin, ou quand Détonateur y met fin, en un coup qui n'est jamais critique ni direct et que la vitesse augmente comme des dégâts sur la durée : c'est ainsi que xivgear.app le compte. Remplir n'utilise pas Lance-flammes, Détonateur ni Surmultiplication de Reine : vous pouvez les placer vous-même. Stabilisateur de canon ne peut pas être placé avant le pull. Avec une boucle de 120 secondes, Remplir perd un peu de Jauge de chaleur, car un passage de deux minutes en remplit environ deux Hypercharges et demie ; une boucle de 240 secondes la garde toute.
- **Danseur.** Une danse est une étape qui contient tous ses pas : Pas classique dure 3,5 secondes et Pas technique 5,5. Une danse avec moins de pas n'est pas modélisée. Un final dure 1,5 seconde et Tillana 2,5, et la vivacité n'en raccourcit aucun ; ces durées sont celles de xivgear.app. Pendant que vous dansez, seuls le final, les capacités défensives et utilitaires et la potion peuvent être utilisés. Sous Fascination, l'équipe ajoute en moyenne 10 points de fascination toutes les 6,25 secondes, 1,6 par seconde ; ce taux est déduit de la simulation du Danseur de xivgear.app et n'est pas vérifié dans le jeu. Ce que gagne votre partenaire de danse n'est pas compté dans vos dégâts. Quand Lancer synchrone et Lancer synchrone : Apothéose sont tous deux actifs, Cascade inversée consomme d'abord Lancer synchrone, et Fontaine en cascade d'abord Lancer asynchrone. Remplir n'utilise Tango endiablé que juste après Final technique quadruplé, et Pas technique, Pas classique et Mouvement final dès qu'ils sont prêts ; une boucle qu'il écrit pour le Danseur est aussi longue que demandé ou d'une technique d'arme de plus. Comme l'équipe remplit aussi la Jauge de fascination, Remplir ne compte pas plus de 50 points comme gardés.
- **Barde et Danseur, boucles plus longues.** Remplir écrit leur boucle pour environ deux minutes. Comme les effets qui viennent par hasard viennent ici à leur taux moyen, un passage plus long ne finit pas comme il a commencé, et une boucle de quatre minutes peut ne pas se répéter : Remplir met alors tout le combat dans l'ouverture.
