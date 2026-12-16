# Journal des versions

## En préparation

- Dégâts sans cible. Un joueur (ou le MJ) peut lancer ses dégâts sans avoir ciblé de jeton, avec une arme, un objet, un pouvoir ou l'attaque simple, sur les fiches joueur et PNJ. Avant, le jet était refusé avec « Aucune cible selectionnee ».
  - Le dé part dans le chat comme d'habitude. Le message dit « … inflige 4 degats » avec la mention « Sans cible », et rien n'est retiré à personne. Le MJ retire les PV à la main.
  - Munitions, PP et usage unique sont dépensés comme pour une attaque avec cible.
  - La relance marche aussi. Un jet fait sans cible se relance sans cible (nouveau dé dans le chat, mêmes coûts qu'une relance normale).
  - Avec une ou plusieurs cibles, rien ne change.
- Coffre commun du groupe.
  - Un bouton « Coffre commun » (une icône de coffre) apparaît sous le dernier objet, dans l'onglet Équipement des fiches joueur. Il n'existe pas sur les fiches de PNJ.
  - Quand un joueur appuie dessus, le MJ reçoit la question « … veut ouvrir le coffre commun. L'y autorisez-vous ? ». Sans réponse au bout d'une minute, le coffre reste fermé. Le MJ, lui, ouvre le coffre sans question, depuis la fiche de n'importe quel joueur.
  - Le joueur glisse un objet de sa fiche dans la fenêtre pour le ranger, et le reprend avec « Prendre ». Ce qui est rangé dans un objet (« Équipé avec ») part avec lui. La case Monnaie sert à déposer ou reprendre de l'argent.
  - Tout le groupe voit le même coffre. Si deux joueurs l'ont ouvert en même temps, chacun voit tout de suite ce que l'autre range ou prend.
  - Le coffre a 20 places au départ. Seul le MJ change ce nombre, dans la fenêtre du coffre. Coffre plein, l'objet reste sur la fiche avec un message. Sac plein, « Prendre » est grisé.
  - Chaque dépôt et chaque retrait (objet ou monnaie) est écrit dans le chat, visible de tous.
  - Les pouvoirs, les aptitudes et les implants ne vont pas dans le coffre. Les munitions non plus.
  - Le coffre est un PNJ nommé « Coffre commun », créé tout seul à la première ouverture. Les joueurs ne le voient pas dans leur liste d'acteurs. Le supprimer vide le coffre.
- Fouille et échange, implants. Un implant (un pouvoir glissé dans l'équipement) ne se prend plus à la fouille et ne s'échange plus. Un implant rangé dans un objet reste sur le personnage quand l'objet part.
- Le MJ suit en direct les échanges et les fouilles des joueurs.
  - Une fenêtre s'ouvre chez le MJ au début de chaque échange ou fouille. Elle montre ce que chacun propose, ou ce qui reste sur le personnage fouillé et ce qui a été pris. Elle se met à jour toute seule.
  - Elle est en lecture seule, et se ferme d'elle-même à la fin. Si le MJ la ferme, elle ne revient pas pour cet échange ou cette fouille.
- Rechargement. Quand un joueur recharge une arme de sa fiche, le MJ reçoit un message privé « … recharge … (30 / 30 dans l'arme, 10 en réserve) ». Les joueurs ne le voient pas. Rien ne change pour les PNJ.
- Menu de réglage des dégâts animé.
  - Avec + et −, l'ancienne valeur glisse hors du rond et la nouvelle arrive, comme un compteur qui roule. Des étincelles partent du rond, rouges quand on monte, grises quand on descend, et la fenêtre bat légèrement.
  - Le menu chauffe avec la puissance du coup. Une lueur rouge monte derrière chaque ligne et sur le bord de la fenêtre.
  - La puissance se lit par fourchettes. Pour les dés, on prend la moyenne de la formule, arrondie en dessous (1-3, 4-5, 6-8, 9-11, 12-17, 18 et plus). Pour les dégâts bruts et la pénétration, on prend la valeur (0, 1-2, 3-5, 6-9, 10 et plus). Les formules tapées à la main (« 3d4 », « 1d10+1d6 ») marchent aussi.
  - Dans la fourchette la plus haute, le rond bout. Un halo pulse et des braises montent. À 0, le rond est froid et gris.
  - Un + ou un − qui ne peut plus rien changer fait trembler le rond.
  - LANCER verrouille les ronds l'un après l'autre, puis une entaille traverse le bouton et le tache de sang, et le menu se ferme. Fermer le menu pendant l'animation lance quand même le jet, une seule fois.
  - Un réglage « Bloodman : animations du menu de dégâts » (propre à chaque joueur, coché au départ) permet de revenir au menu fixe. Les animations sont aussi coupées sur un ordinateur réglé pour réduire les animations.

## 0.23.1 (10 décembre 2026)

- Case Monnaie des fiches joueur et PNJ, après des retours de joueurs.
  - Le résultat du calcul s'affiche dans la case dès qu'on appuie sur Entrée. Avant, la case gardait « 100-50 » à l'écran alors que 50 était bien enregistré, et les joueurs retapaient.
  - Pendant la frappe d'un calcul, son résultat s'affiche sous la case (« = 50 »), en rouge s'il n'y a pas assez de monnaie.
  - Un calcul qui commence par un signe part du montant actuel. Avec 100, « +50 » donne 150, « -20 » donne 80, « *2 » donne 200 et « /2 » donne 50. Avant, « +50 » remplaçait la monnaie par 50 et « -20 » était refusé.
  - Plus rien n'est enregistré au milieu de la frappe. Avant, une pause après « 100- » affichait une erreur, et une pause après « 2 » enregistrait 2 avant 250.
  - Échap annule et remet l'ancien montant. Une case vidée remet aussi l'ancien montant.
  - Un calcul impossible donne un message clair (« Calcul de monnaie illisible » ou « Pas assez de monnaie »), une seule fois. Le texte reste dans la case pour être corrigé.
  - Une bulle d'aide au survol de la case rappelle les calculs possibles.

## 0.23.0 (9 décembre 2026)

- Fouille d'un personnage.
  - Un joueur fait un clic droit sur le jeton d'un PNJ, ou sur celui du personnage d'un autre joueur, et choisit « Fouiller ». Sur un autre joueur, le menu propose « Échanger » et « Fouiller ».
  - Le MJ reçoit la question « … veut fouiller …. L'y autorisez-vous ? » avec Oui et Non. Un signal apparaît sur le jeton fouillé, sur sa carte, pour qu'il sache lequel. Sans réponse au bout d'une minute, la fouille n'a pas lieu.
  - Si le MJ dit oui, une fenêtre montre au joueur tout ce que le personnage porte, avec ce qui est rangé dedans, et sa monnaie. Il prend un objet avec « Prendre », une partie de la monnaie, ou tout d'un coup avec « Tout prendre ». Il peut vider complètement le personnage.
  - Les objets ne sont pas copiés, ils quittent le personnage fouillé. Pour un PNJ posé sur la carte, seul ce jeton est vidé, le PNJ de la liste des acteurs garde tout son équipement pour la prochaine fois.
  - Les pouvoirs, les aptitudes et les munitions ne se prennent pas.
  - Sac plein : le bouton « Prendre » est grisé. « Tout prendre » prend ce qui tient et prévient pour le reste.
  - Prendre un objet ne coûte pas d'XP voyage.
  - Plusieurs joueurs peuvent fouiller le même corps en même temps. Ils voient la même liste, mise à jour en direct, et le premier qui prend un objet le garde.
  - Quand le joueur ferme la fenêtre, un message dans le chat, visible par tous, dit ce qu'il a pris.
  - Pas de distance à respecter : le MJ refuse si le personnage est trop loin.
  - Sur la fiche d'un objet, le MJ peut cocher « Ne se prend pas à la fouille » (par exemple la morsure ou les griffes d'une créature). Ces objets n'apparaissent pas dans la fouille et « Tout prendre » les laisse sur le corps. Seul le MJ peut changer cette case.
- Fiches joueur et PNJ : le nom a maintenant toute la première ligne et s'affiche en entier (sur deux lignes si la fiche est étroite). Le trèfle, l'âge, l'origine, l'archétype, le vice, le poids, la taille, les rôles (PNJ) et l'XP voyage (joueur) passent sur la ligne juste en dessous.
- Corrections de l'audit du 9 décembre.
  - Avec un MJ et un assistant connectés, c'est toujours le MJ qui reçoit les questions (fouille) et fait tourner les automatismes. L'assistant prend le relais seulement si le MJ n'est pas là.
  - Les PV max d'un boss seul ne changent plus selon la scène que regarde un deuxième MJ ou un assistant.
  - Quand Foundry refuse de poser un état sur un jeton (saignement, mort), l'erreur est écrite dans la console (F12) au lieu de passer inaperçue.
  - Sept messages écrits sans accents (« confirmee », « degats »…) ont retrouvé leurs accents.
  - Du code qui ne servait plus a été retiré (envoi par des messages de chat cachés, ancienne fenêtre de dialogue de Foundry, 62 textes inutilisés).
- Échange d'objets entre joueurs.
  - Un joueur fait un clic droit sur le jeton du personnage d'un autre joueur, n'importe où sur la scène. Un petit menu s'ouvre à côté de la souris, avec le nom du personnage et le bouton « Échanger ». La proposition part quand il clique sur « Échanger ». Un clic ailleurs, la touche Échap ou la molette ferme le menu sans rien envoyer.
  - L'autre joueur reçoit la proposition d'échange et l'accepte ou la refuse. Sans réponse au bout de 30 secondes, la proposition tombe.
  - Une fenêtre d'échange s'ouvre chez les deux joueurs, en haut de l'écran, avec la fiche du personnage derrière. Chacun y glisse les objets de sa fiche qu'il veut donner et peut ajouter de la monnaie. Une croix retire un objet de l'échange.
  - Un objet donné part avec les objets rangés dedans (« Équipé avec »). Un objet rangé dans un autre peut aussi être donné seul. Il arrive alors à part dans le sac de l'autre. Les aptitudes et les pouvoirs ne s'échangent pas.
  - Quand les deux joueurs ont appuyé sur « Échanger », les objets et la monnaie changent de fiche. Si l'un des deux change quoi que ce soit après avoir appuyé, les deux accords tombent et il faut appuyer de nouveau.
  - Si l'un des personnages n'a pas la place de porter ce qu'il reçoit, le bouton est grisé et la fenêtre affiche « Sac plein ».
  - Une somme tapée dans la case Monnaie est envoyée quand on sort de la case. Si on appuie sur « Échanger » juste après l'avoir tapée, le premier appui envoie la somme et il faut appuyer une deuxième fois. L'échange ne part jamais avec l'ancienne somme.
  - Si un joueur ferme la fenêtre au moment précis où les objets changent de fiche, l'échange va quand même au bout et les deux joueurs le voient terminé.
  - Fermer la fenêtre arrête l'échange chez les deux joueurs. Rien ne change de fiche.
  - Un message dans le chat dit qui a donné quoi.
  - Recevoir un objet par un échange ne coûte pas d'XP voyage.
  - Un MJ doit être connecté pour qu'un échange ait lieu. Il n'a rien à valider.
  - Un double clic droit sur un jeton le cible toujours, et ferme le menu.

## 0.22.1 (8 décembre 2026)

- Glisser un objet pour le monter ou le descendre dans une liste longue (une dizaine d'objets et plus) marche maintenant d'un seul geste.
  - La fiche défile toute seule quand on approche l'objet du bas ou du haut de la partie basse de la fiche, de plus en plus vite près du bord, et continue un peu au-delà du bord. Avant, il fallait viser une bande très fine au ras du bord, et le défilement était lent.
  - Lâcher l'objet sous le dernier de la liste, jusqu'en bas de la fiche, le met en dernier. Avant, il ne se passait rien et l'objet restait en haut.
  - Lâcher l'objet au-dessus du premier (sur le titre ou la zone de notes de la liste) le met en premier. Avant, il partait tout en bas.
  - Le trait violet montre où l'objet va tomber, aussi quand on est au-dessus ou en dessous de la liste.
- Les objets d'une même colonne suivent toujours l'ordre choisi. Avant, un objet déjà passé par une autre colonne (ou déposé depuis l'extérieur) restait toujours au-dessus des autres, quoi qu'on fasse.
- Mettre un objet tout en haut d'une liste marche aussi quand le premier objet a été créé directement sur la fiche. Avant, il pouvait se placer en deuxième.
- Un objet qu'on attrape puis qu'on relâche sur lui-même ne bouge plus. Avant, il partait en bas de la liste.
- L'objet qu'on déplace se met à sa nouvelle place tout de suite, sans attendre la réponse du serveur. Un joueur loin du serveur ne le voit plus revenir un instant à son ancienne place. Deux déplacements rapides l'un après l'autre donnent le bon ordre.
- L'objet qu'on tient reste grisé pendant tout le glisser.
- Même chose pour les aptitudes et les pouvoirs.
- Un objet rangé dans un autre (« Équipé avec ») peut maintenant être sorti en le glissant. On l'attrape sous son objet et on le lâche à la place voulue dans une liste, ou dans la zone « Équipé avec » d'un autre objet. Avant, l'attraper faisait glisser l'objet qui le contient. Le bouton de la chaîne barrée marche toujours.
- Un objet rangé dans un autre qu'on relâche dans ce même objet ne bouge plus.
- Un joueur qui lâche un objet sur la barre de macros n'y crée plus rien. Cette macro ouvrait la fiche de l'objet, que les joueurs n'ont pas le droit d'ouvrir. Le MJ et les assistants gardent ce raccourci.
- Migration (une fois, au lancement par le MJ) : l'ordre des objets portés de chaque personnage est enregistré tel qu'il s'affichait, pour qu'aucun sac ne change d'ordre avec la mise à jour.

## 0.22.0 (7 décembre 2026)

- États animés sur les jetons : en plus de son icône, chaque état s'anime sur le jeton, dans la couleur de son icône.
  - Brûlant : flammes qui montent et halo orange. Empoisonné : bulles vertes, jeton qui verdit par moments. Gelé : givre, cristaux qui scintillent, jeton bleuté qui ne respire plus. Choqué : arcs électriques et secousses. Corrodé : gouttes d'acide et fumée. Saignement : gouttes de sang qui tombent à côté.
  - Endormi : des « z » qui montent, jeton assombri. Inconscient : jeton sombre et immobile, une onde bleue pâle s'en échappe lentement. Etourdi : étoiles qui tournent au-dessus de la tête, jeton qui tangue. Apeuré : halo sombre, jeton qui tremble. Rage : anneaux rouges qui battent, jeton qui gonfle.
  - À terre : jeton penché et plus petit, petits nuages de poussière à ses pieds. Entravé : deux chaînes en croix, le jeton s'y débat de temps en temps. Paralysé : anneaux bleus qui se resserrent, le jeton ne respire plus.
  - En vol : le jeton monte et descend, deux ailes blanches battent, son ombre reste au sol. En lévitation : il flotte doucement au-dessus d'une lueur bleu pâle, de petits traits de lumière tombent dessous. Enterré : il s'enfonce dans un anneau de terre, des mottes sautent autour.
  - Aveugle : un bandeau noir flotte sur les yeux. Sourd : des ondes sonores arrivent des deux côtés et s'arrêtent sur une barrière bleue. Réduit au silence : une bulle de parole barrée d'une croix apparaît près de la tête.
  - Malade : une ligne de battements de cœur rouge passe sur le jeton, teinté jaune pâle. Maudit : un pentagramme violet tourne lentement autour. Régénère : croix vertes qui montent. Dégénère : croix rouges qui descendent. Amélioré : chevrons verts qui montent. Affaibli : chevrons rouges qui descendent.
  - Invisible : un contour en pointillés tourne autour (Foundry rend déjà le jeton transparent). Ciblé : un viseur rouge se resserre et se verrouille. Marqué : un sceau vert ondulé tourne autour. Béni : une auréole dorée flotte au-dessus de la tête, des étincelles dorées tombent. Support : une étoile jaune brille au-dessus de l'épaule dans une lueur jaune. Hide : un petit mur de briques cache le bas du jeton, qui est dans l'ombre et passe la tête par-dessus de temps en temps.
  - Protections contre le feu, contre le froid, magique et sacrée : une bulle claire avec un anneau qui tourne, dans leur couleur.
- Mort : rien de plus, le jeton est déjà gris et transparent depuis la 0.21.0.
- Les dessins passent sous les barres, les icônes et le nom du jeton. Plusieurs états se cumulent. Une seule teinte à la fois sur le jeton (Gelé passe en premier).
- Le réglage du monde « Bloodman : états animés sur les jetons », que seul le MJ peut changer, coupe tout pour tout le monde. Rien ne bouge non plus si l'ordinateur demande de réduire les animations.

## 0.21.0 (7 décembre 2026)

- Sang sur la carte : les gouttes ont maintenant la forme de vraies taches de sang vues du dessus. Une goutte lente laisse une tache ronde, une goutte rapide une tache allongée avec une pointe et quelques gouttelettes au bout, tournée dans le sens où elle a volé. Le sang gicle à l'opposé de l'attaquant, en éventail, avec quelques gouttes qui partent vers lui. L'attaquant est le jeton qui lance les dégâts, ou à défaut celui dont c'est le tour dans le combat. Sinon le sang part tout autour du jeton, comme avant.
- Sang sur la carte : les taches restent au sol, sous les jetons, et brunissent en séchant. Pendant un combat elles restent jusqu'à la fin du combat, puis s'effacent en deux secondes. Hors combat elles s'effacent au bout d'une demi-minute. Tous les joueurs voient les mêmes taches au même endroit. Elles disparaissent aussi quand on change de scène.
- Coups sur les jetons : le jeton recule à l'opposé de l'attaquant, s'écrase un peu du côté du coup, puis revient en place comme un ressort. Le chiffre des dégâts saute lui aussi à l'opposé de l'attaquant, retombe et rebondit. Il tremble pour un gros coup, et passe du rouge clair (égratignure) au rouge sombre (coup terrible).
- Coup fatal (PV qui tombent à 0, ou coup de grâce) : l'arrêt sur le coup dure plus longtemps, puis le coup se joue au ralenti, avec un plus grand éclair, beaucoup plus de sang et une flaque qui s'étend sous le jeton.
- Traînée de sang : un personnage qui n'a plus qu'un quart de ses PV (ou moins, 0 PV compris) laisse une goutte de sang par case quand son jeton se déplace, allongée dans le sens de la marche. Les gouttes suivent les mêmes règles que les autres taches (jusqu'à la fin du combat, ou une demi-minute hors combat) et tous les joueurs les voient au même endroit. Rien pour un jeton caché, ni pour un jeton qu'on téléporte d'un coup.
- Le réglage « Bloodman : sang » coupe tout le sang (gouttes, taches au sol et traînées) pour le joueur qui le décoche.
- Fiches de personnage et PNJ : quand les PV, les PP, l'XP voyage ou l'argent changent, les chiffres roulent comme un compteur jusqu'à la nouvelle valeur, vers le haut quand ça monte et vers le bas quand ça baisse. Un chiffre qu'on vient de taper soi-même ne roule pas.
- Fiches : un objet qui disparaît se replie au lieu de sauter, et les lignes en dessous glissent doucement à leur nouvelle place. Les lignes qui changent de place glissent aussi.
- Mode vente : la ligne vendue devient dorée, une pièce s'envole jusqu'au portefeuille, puis l'argent roule vers le haut avec un reflet doré.
- Jets de caractéristique : après le jet, la case de la caractéristique s'allume sur la fiche, en vert pour une réussite, en rouge pour un échec, en or et un peu plus grosse pour une réussite critique, en rouge qui tremble pour un échec critique. Avec les dés 3D, elle attend que les dés aient fini de rouler. Un jet caché n'allume rien.
- Fiches : les boutons s'enfoncent légèrement sous le clic. En ouvrant un onglet, ses lignes apparaissent l'une après l'autre en une demi-seconde.
- Bulle d'une caractéristique : elle nomme maintenant chaque objet qui donne un bonus ou un malus, par exemple « base 60 · Casque +2 · Gants −1 = 61 », au lieu d'un seul total pour tous les objets.
- Fiches de personnage et PNJ : la fiche ne remonte plus tout en haut à chaque changement (PV, argent, objet retiré, vente, mode vente). Elle reste là où on l'avait laissée.
- Rien de ces mouvements ne se joue si l'ordinateur demande de réduire les animations.
- Fiches de personnage : un joueur qui a seulement le droit de regarder la fiche d'un autre personnage la voit grisée. Il ne peut plus rien y changer ni y lancer de dés. Avant, la fiche avait l'air modifiable, mais les changements n'étaient jamais enregistrés et une relance pouvait se faire sans payer les PP.
- Sans MJ ni assistant connecté : glisser un objet d'un personnage à un autre, et les autres actions qui passent par le MJ, affichent un message au lieu de ne rien faire sans prévenir.
- Test d'expérience : un seul test pour trois cases cochées, même si l'on clique la fenêtre puis la flèche. Avant, deux tests pouvaient partir, et le second pouvait effacer le +1 gagné par le premier.
- Relance de dégâts : la carte « Suivi MJ » de la relance porte « Relance » et « Remplace le coup précédent », pour ne pas additionner les deux cartes en lisant le chat.
- Relance de dégâts sans MJ connecté : elle est refusée avant de payer les PP quand une cible appartient à quelqu'un d'autre. Avant, les 4 PP étaient perdus.
- Caractéristiques : une case vidée pour être retapée garde sa valeur, au lieu de passer à 0 (et le personnage à 0 PV). Les nombres à virgule sont arrondis.
- Fiches d'objet : chaque réglage marche maintenant de la même façon pour tous les types (arme, objet, protection, soin, ration, aptitude, pouvoir). Le type ne change plus que la couleur et la liste où l'objet se range sur la fiche du personnage.
- UTILISABLE sur OUI : l'objet a un bouton UTILISER (MANGER pour une ration). Il paie le coût en PP et prévient le MJ. Si l'objet a un dé de dégâts ou de soin, ce dé apparaît après UTILISER, comme pour les pouvoirs. Sans dé, UTILISER joue le son de l'objet et retire un usage. Une grenade fumigène a donc son bouton UTILISER, et disparaît de la fiche à son dernier usage.
- UTILISABLE sur NON : les dés de dégâts et de soin sont là tout de suite, et le coût en PP est payé au moment du jet.
- Dégâts et soin : tout objet avec DÉGÂTS sur OUI et un dé écrit a son bouton de dégâts, et tout objet avec SOIN sur OUI a son bouton de soin (1d4 si aucun dé n'est écrit). Un objet avec dégâts peut être relancé comme une arme. Une arme sans dé écrit, ou avec DÉGÂTS sur NON, n'affiche plus de faux bouton 1d4.
- Bonus de PV et de PP : ils comptent pour tous les types, par exemple une amulette +5 PV. Avant, seuls les aptitudes et les pouvoirs les donnaient.
- Coût en PP : tous les types le payent. Avant, seuls les pouvoirs.
- Coût en XP voyage : il est retiré pour tous les types quand on achète ou ajoute l'objet sur un personnage joueur. Passer un objet d'un personnage à un autre ne coûte jamais d'XP voyage.
- Munitions : un objet coché DISTANCE avec MUN sur OUI utilise les munitions du personnage, avec son chargeur et le bouton RECHARGER, comme une arme. Une arme sans choix reste une arme à distance.
- Points d'armure et bonus de caractéristiques : ils comptent aussi sur un soin ou une ration. Les PA d'une aptitude ou d'un pouvoir s'affichent sur sa ligne.
- Protections : UTILISABLE passe une fois sur NON pour toutes les protections du monde, au premier chargement par le MJ (c'était un ancien réglage d'office qui ne servait à rien). Les nouvelles protections commencent aussi sur NON.
- Rations : UTILISABLE est toujours sur OUI (verrouillé sur la fiche), pour garder le bouton MANGER.
- Aptitudes : MONTRER AU MJ reste sur une aptitude qui n'est pas utilisable. Une aptitude utilisable prévient le MJ avec UTILISER.
- Fenêtre d'achat : elle montre les dégâts, le soin, les PA, la catégorie et le chargeur de tout objet, plus seulement des armes, soins et protections.
- Combat : les engrenages vert et rouge des actions deviennent des pastilles rondes, de la même taille. Elles n'apparaissent plus que sur le jeton dont c'est le tour, et respirent doucement avec un petit halo. Sous la souris, une pastille grossit et brille. Au clic, l'action est dépensée et la pastille rétrécit puis s'efface. Quand le tour passe, les pastilles quittent le jeton et apparaissent en grossissant sur le suivant. Rien ne bouge si l'ordinateur demande de réduire les animations.
- Panneau BLOODMAN du MJ : le nombre de dés du chaos se tape directement dans sa case, de 0 à 100. Entrée valide, Échap annule. Quand le nombre change, il roule jusqu'à sa nouvelle valeur, et la case s'allume en rouge quand il monte, en blanc quand il baisse.
- Panneau BLOODMAN : quand un joueur ajoute un dé du chaos avec une relance, une petite bulle « +1 » avec le nom de son personnage sort de la case.
- Panneau BLOODMAN : les boutons s'enfoncent sous le clic, et une bulle d'aide explique chacun au survol.
- Panneau BLOODMAN : version sombre, de la même taille. Le panneau et ses boutons sont noirs avec un liseré rouge sang, et la case des dés du chaos est noire avec le chiffre en blanc. Sous la souris, chaque bouton grossit un peu et s'entoure d'un halo rouge, comme MODE VENTE avec son doré.
- PNJ boss seul : ses PV max ne comptent plus que les personnages joueurs du même niveau que lui, sur une carte à plusieurs niveaux. Ils sont recalculés quand un joueur ou le boss change de niveau, arrive ou part.

## 0.20.0 (4 décembre 2026)

- Mode vente pour tous les joueurs. Le MJ l'ouvre et le ferme avec le bouton MODE VENTE, en bas du panneau Bloodman (sous FULL PV, XP, FULL PP). Le bouton devient doré et affiche VENTE OUVERTE tant que la vente dure, et chaque joueur reçoit un message à l'ouverture et à la fermeture. Sur les fiches de personnage joueur, un bandeau doré l'annonce en haut de l'onglet Équipement. Chaque arme, protection, objet, soin ou ration affiche alors un bouton VENDRE avec son prix de vente. Un clic retire l'objet de la fiche, ajoute son prix de vente au portefeuille (Actuel) et l'annonce dans le chat. Les objets « équipé avec » l'objet vendu restent sur la fiche et reprennent leur place habituelle. Un objet sans prix de vente garde un bouton pâle qui explique pourquoi.
- Fiche d'objet : nouveau champ SON DU RECHARGEMENT en bas du rectangle des dégâts et munitions. Le son choisi est joué pour tout le monde quand on appuie sur RECHARGER sur la fiche du personnage.
- Coups sur les jetons : le coup se sent davantage, et d'autant plus que les dégâts sont forts par rapport aux PV maximum. Le jeton s'arrête net un très court instant (il se décale, gonfle un peu et devient rouge), puis il tremble, un éclair rouge jaillit et le chiffre des dégâts est plus gros. Des gouttes de sang giclent dans toutes les directions, comme vues du dessus, et retombent en taches tout autour du jeton. Elles sont plus nombreuses et vont plus loin pour un coup plus fort. Chaque joueur peut couper le sang dans ses réglages (« Bloodman : giclée de sang »). Rien de tout cela ne bouge si l'ordinateur demande de réduire les animations.

## 0.19.3 (4 décembre 2026)

- Menu des états du jeton (clic droit sur le jeton) : il reprend l'aspect et le fonctionnement de Foundry d'origine. Bloodman y ajoute seulement la durée en tours et tes icônes en couleur. La palette des états retrouve son panneau, et la liste des tours est rangée tout en haut de la palette, au lieu de flotter au-dessus du jeton.
- Menu des états du jeton : un clic droit sur une icône d'état ne crée plus l'état en double. Foundry et Bloodman l'appliquaient chacun de leur côté, et la copie de Foundry restait affichée en grande icône sur le personnage. Le clic droit fait maintenant comme dans Foundry d'origine. L'état s'affiche en grand au milieu du jeton, sans décompte de tours, jusqu'à ce qu'on le retire. Dans la liste, son icône garde un cadre.
- Menu des états du jeton : le clic gauche garde le décompte de Bloodman (une petite icône par tour, une de moins à chaque tour du personnage en combat). La liste des tours propose en plus « Sans limite » tout en haut. L'état pose alors une seule icône et reste jusqu'à ce qu'on le retire.

## 0.19.2 (4 décembre 2026)

- Fiches de personnage, PNJ et objet : on peut de nouveau taper sans pause dans les cases de texte (Identité, notes, nom). Quand on reprenait la frappe au moment de l'enregistrement automatique, des lettres se perdaient ou s'inséraient au mauvais endroit, et la fiche pouvait se mettre à alterner sans fin entre deux versions du texte. Le redessin de la fiche était pris pour une sortie de la case et enregistrait un texte périmé. Les espaces tapés juste avant une pause ne disparaissent plus non plus.
- Combat : les deux engrenages du jeton échangent leur place. Le rouge (action complexe) est en haut, le vert (action simple) juste en dessous.
- Éléments « équipé avec » : un pouvoir utilisable rangé sous un autre élément lance de nouveau ses dégâts. Après « Utiliser », sa pastille de dégâts apparaissait mais le clic ne faisait rien, car la fiche oubliait aussitôt que le pouvoir était activé.
- Éléments « équipé avec » : cliquer la pastille d'un élément rangé ne lance plus aussi l'élément parent. Une arme rangée sous un pouvoir n'affiche plus « Cette arme n'a pas de dé de dégâts », et un parent à dégâts n'ouvre plus une seconde fenêtre.
- Fiches de personnage et PNJ : au fil d'une longue séance, cliquer un état, déposer un transport ou cliquer le portrait ne déclenche plus l'action plusieurs fois. Chaque redessin de la fiche ajoutait une copie de plus de ces actions, ce qui pouvait ralentir la fiche.

## 0.19.1 (2 décembre 2026)

- Fiches de personnage et PNJ : en tapant une note, le curseur ne sort plus de la case au moment de l'enregistrement automatique. La fiche se redessinait avec tous ses onglets fermés un court instant, et la case cachée ne pouvait pas reprendre le curseur.

## 0.19.0 (2 décembre 2026)

- Fiches : la corbeille des lignes d'objets ne tremble plus au survol. Elle prend simplement une lueur rouge, et le crayon une lueur blanche.
- Notes et textes des fiches (personnage, PNJ, objet) : enregistrés automatiquement pendant la frappe, moins d'une seconde après la dernière touche, et à la fermeture de la fiche, même avec Échap. Si la fiche se rafraîchit pendant la frappe, le texte tapé et le curseur restent en place.
- Notes des fiches de personnage : les fiches ouvertes chez les autres joueurs se mettent à jour dès qu'une note est enregistrée.
- Fiche d'objet : les cadenas sont remplacés par des interrupteurs écrits OUI ou NON. NON se remarque (contour et mot en rouge) et la valeur qu'il coupe devient pâle et barrée. OUI reste discret.
- Nouveaux objets : ils n'utilisent pas de munitions tant que MUN n'est pas activé. Les objets existants et les copies gardent leur réglage.
- Pastille de munitions : une arme sans chargeur affiche « MUN 20 » (le stock du personnage où elle puise) au lieu de « 20 / 20 ». Une bulle explique chaque pastille.

## 0.18.2 (1er décembre 2026)

- Fiches joueur et PNJ : ESP passe avant PHY. L'ordre des caractéristiques est maintenant MEL, VIS, ESP, PHY, MOU, ADR, PER, SOC, SAV, pour les valeurs comme pour la ligne des états au-dessus. Les bonus de caractéristiques de la fiche d'objet suivent le même ordre.

## 0.18.1 (1er décembre 2026)

- Fiches PNJ : le cadenas des caractéristiques est de retour en haut de la fenêtre, et l'ouvrir rend bien les valeurs modifiables. Depuis la refonte, les valeurs des PNJ restaient verrouillées et ne pouvaient plus être modifiées.

## 0.18.0 (1er décembre 2026)

- Boutons des lignes d'objets : au survol, chaque bouton s'allume en néon de sa couleur et joue un petit effet. Les dés de DÉGÂTS roulent, SOIN bat comme un cœur, MANGER se remplit, UTILISER fait le tour de son bord en lumière, MONTRER MJ envoie deux ondes, RECHARGER charge une barre puis flashe, RELANCE prend un reflet doré. Le crayon s'éclaire, la poubelle grésille en rouge. Les pastilles non cliquables (PA, munitions, compteurs) ne bougent pas.
- Fiches joueur et PNJ : les noms des objets, aptitudes et pouvoirs sont deux crans moins gras (normal au lieu de semi-gras), plus lisibles.
- Bouton ATTAQUE : au survol, ses lettres se « décryptent » (caractères qui défilent puis se fixent un à un, avec un dédoublement cyan et magenta), puis il garde une lueur rouge et de fines lignes d'écran. Rien ne bouge si Windows demande de réduire les animations.
- Relance des dégâts : une relance entièrement arrêtée par l'armure affiche aussi le « 0 » au-dessus du jeton.
- Relance des dégâts : une relance qui remplace un coup fatal par un coup sans dégâts rend le personnage « à terre » au lieu de mort. À l'inverse, une relance qui fait de vrais dégâts à un personnage à 0 PV le tue.
- Jetons : deux chiffres qui partent en même temps sur un jeton s'affichent l'un sous l'autre au lieu de se superposer.
- Chat : le cercle de survol ne reste plus sur le jeton quand le message survolé est supprimé.

## 0.17.0 (1er décembre 2026)

- Armure : seules les protections de la colonne de gauche comptent leurs PA. Une protection rangée dans le sac reste visible sur la fiche, mais ses PA ne réduisent plus les dégâts.
- Chat : les jets de soin retrouvent la carte Bloodman (le nom en gras de la phrase de soin les faisait prendre pour la carte d'un autre module).
- Pastilles des lignes d'objets : couleur pleine et claire, texte noir, sans contour, comme le bouton ATTAQUE. Rouge dégâts, vert-bleu soin, vert manger, bleu utiliser, violet montrer au MJ, argent armure, laiton munitions, orange recharger, or relance, gris compteurs.
- Suivi MJ des dégâts : libellés accentués (Dégâts bruts, Pénétration, Résultat final, Perte réelle).
- État mort : il n'est plus remplacé par le saignement juste après le coup fatal.
- Coup fatal : un personnage ou un PNJ qui subit des dégâts alors qu'il est déjà à 0 PV meurt. La goutte de sang est remplacée par le crâne de l'état « mort », le jeton devient gris et ne respire plus. Il reste mort tant que ses PV restent à 0.
- Menu des états, trèfle : plus de clignotement au survol (le bouton ne change plus de taille sous la souris).
- Jetons : chiffres flottants au-dessus du jeton (« −5 » en rouge, « +3 » en vert) quand ses PV changent.
- Jetons : un coup entièrement arrêté par l'armure affiche aussi son chiffre, un « 0 » argenté au-dessus du jeton, visible par tous les joueurs.
- Jetons : à 0 PV, le personnage est à terre et non mort (tremblement, éclair rouge, puis un peu de couleur en moins et légère transparence, la respiration continue). Avec l'état « mort », le jeton devient entièrement gris, plus transparent, et ne respire plus.
- Jetons : les jetons encore en vie respirent doucement (réglage client « Bloodman : respiration des jetons »).
- Voile de blessure : les bords de l'écran du joueur rougissent quand son personnage passe sous la moitié de ses PV, de plus en plus fort, avec un éclair à chaque coup (réglage client « Bloodman : voile de blessure »).
- Chat : survoler un message met en valeur le jeton qui l'a envoyé sur la carte.
- Fiche : la bulle d'une valeur de caractéristique détaille son calcul (base, états, objets, archétype).
- Fiche : les blocs (armes, munitions, protections, monnaies, transports, objets, aptitudes, pouvoirs) se replient avec la flèche de leur titre ; la fiche s'en souvient pour chaque personnage.
- Jetons : tremblement et éclair rouge quand le personnage perd des PV, lueur verte quand il en regagne.
- Jetons : sous un quart des PV, pouls rouge lent, visible seulement du MJ et du propriétaire.
- Jetons : un jet critique fait partir une onde autour du jeton, dorée pour une réussite, rouge pour un échec (avec un tremblement).

## 0.16.3 (30 novembre 2026)

- Fiche d'objet : le coût en points de puissance s'affiche « COÛT » en petit au-dessus de « PP ».
- Menu des états : le bouton s'allume en rouge au survol et quand le menu est ouvert, le menu apparaît en fondu, l'état survolé est clairement marqué.
- Trèfle du jet de chance : il monte et respire tant que la souris reste dessus.
- Jet d'expérience réussi : la valeur de la caractéristique fait un petit saut avec un anneau doré.
- XP de voyage : lueur dorée et tour de boussole quand des points sont ajoutés.
- PV sous un quart : la barre bat comme un pouls, de plus en plus vite quand elle se vide, et la valeur bat avec elle.
- PP sous un quart : la barre violette vacille comme une ampoule fatiguée et ses bulles ralentissent.
- Jauge vide : barre grise et immobile, chiffres éteints.
- XP de voyage : la valeur actuelle est dorée (même taille, même place).
- Initiative : un seul résumé par combat. Chaque nouveau jet visible s'y ajoute (ou remplace celui du même combattant), le résumé redescend en bas du chat et les messages séparés sont effacés.
- Fenêtre réduite (double clic sur la barre de titre) : une barre courte avec le seul nom du personnage et la croix, centrés, sans contenu qui déborde.
- Fiche repliée : tirer le coin de redimensionnement vers le bas la déplie.
- Initiative : les jets sont enfin reconnus (Foundry 14) et réunis dans une carte unique, avec portrait, nom et score de chaque combattant, du plus haut au plus bas.
- Munitions : l'alerte « Plus de munitions sur la ligne active » ne s'affiche plus en permanence, seulement pendant 3 minutes après un tir ou un rechargement refusé faute de munitions, ou quand le stock actif vient de tomber à 0.
- Listes vides : une petite phrase discrète (« Aucune arme », « Le sac est vide »…).
- Portrait : léger tremblement sous un voile rouge quand le personnage perd des PV, voile vert doux quand il en regagne.
- Objet ajouté : la nouvelle ligne glisse dans sa liste avec un bref éclat.
- Jet depuis la fiche : la valeur cliquée s'enfonce comme un bouton.
- Sac : icône de sac à dos devant le compteur, chiffres alignés, bulle d'aide qui indique que la capacité se modifie.

## 0.16.2 (30 novembre 2026)

- Fiche PNJ : fond teinté lie-de-vin pour la distinguer d'un coup d'œil d'une fiche de personnage joueur.
- Fiche PNJ : le bloc des notes rapides s'aligne sur les ronds des caractéristiques (de MEL à ALL), garde un espace avant les onglets, et son libellé (à l'intérieur) disparaît dès qu'il contient du texte.
- Notes des objets : une note longue garde la hauteur normale de la ligne (une ligne terminée par « … ») ; une petite flèche au bout de la ligne la déplie et la replie. La note reste dépliée tant que la fiche est ouverte.

## 0.16.1 (30 novembre 2026)

- Barres de PV et PP sur les jetons retirées ; celles posées par la version 0.16.0 sont enlevées au lancement du monde.
- Combat : le rond et l'étoile des actions deviennent deux petites roues dentées sur le bord en haut à droite du jeton (verte pour l'action simple, rouge pour l'action complexe) ; un clic les retire comme avant.
- Pulsation des caractéristiques plus rapide.
- Animations : l'éclat des jauges et la pulsation des caractéristiques se voient enfin. La fiche se réaffiche souvent plusieurs fois après une modification, et l'animation disparaissait avec le premier affichage.

## 0.16.0 (30 novembre 2026)

### Fiches
- Notes cachées : un œil dans la case NOTES de la fiche d'objet cache la note sur les fiches de personnage et de PNJ, pour tout le monde. Elle reste lisible dans la fiche de l'objet.
- Les notes des objets s'affichent en entier sur les fiches ; la ligne s'agrandit avec le texte.

### Jetons
- PV et PP affichés en barres sur les jetons (barre 1 et barre 2), modifiables depuis le HUD du jeton. Les jetons existants sans barres sont réglés automatiquement au premier chargement du monde par le MJ.

### Animations
- Jauges PV et PP qui glissent vers leur nouvelle valeur avec un éclat rouge (perte) ou vert (gain), bulles un peu plus visibles.
- Réussite critique avec un balayage lumineux, échec critique avec une secousse et un flash rouge, seulement à l'arrivée du message.
- Repli et dépli de la fiche en douceur, fondu au changement d'onglet, cadenas qui glisse avec un petit rebond et bref éclat des valeurs déverrouillées.
- La valeur d'une caractéristique pulse quand un état ou un objet la modifie.
- Toutes les animations s'arrêtent si l'ordinateur du joueur demande de réduire les animations.

### Chat et modules
- Les cartes d'autres modules (oracle du destin...) ne sont plus masquées par l'habillage des jets Bloodman.
- Fonction `game.bloodman.createDialog` : les modules bm- ouvrent leurs fenêtres avec l'habillage Bloodman.

### Technique
- Préparation de Foundry V16 : la fiche ne dépend plus de l'ancienne classe de fiche V1, seules les fiches ApplicationV2 sont enregistrées.
- Code mort retiré (ancien bouton d'édition des caractéristiques).

## 0.15.0 (30 novembre 2026)

Refonte visuelle complète et corrections issues de l'audit du système.

### Fiches de personnage et de PNJ
- Nouvelle mise en page : partie haute fixe (portrait, jauges PV et PP verticales, caractéristiques en colonnes, ligne des états) et trois onglets (Équipement, Aptitudes et pouvoirs, Identité).
- Cadenas dans la barre de titre pour déverrouiller les valeurs de base des caractéristiques (joueurs de confiance et MJ).
- Panneau repliable : un bouton rond replie le bas de la fiche ; la fiche se rouvre comme on l'a laissée.
- Sac en une seule liste, éléments « équipé avec » affichés sous leur parent.
- Le glisser-déposer enregistre enfin l'ordre des objets, aptitudes et pouvoirs.

### Fiche d'objet
- Nouvelle fiche, sur le système de fenêtres actuel de Foundry (ApplicationV2).
- Un cadenas par valeur (dégâts, munitions, armure, soin, PP, coût en PP, PV, chaque caractéristique).
- Teinte de la fenêtre selon le type d'objet.

### Fenêtres et chat
- Fenêtre de réglage des dégâts redessinée : + et − qui suivent d4, d6, d8, d10 et d12.
- Toutes les fenêtres du système partagent le même habillage sombre.
- Cartes de jets dans le chat : portrait du personnage, réussite ou échec encadré, barre clignotante pour les critiques, couleur du joueur sur le côté.

### Technique
- Polices livrées avec le système (plus de téléchargement depuis Google).
- Environ 16 000 lignes de styles anciens remplacées par environ 6 700.
- Foundry VTT 14.371 vérifié.
