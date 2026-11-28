# Bloodman Smoke Checklist

Objectif: valider rapidement le systeme Bloodman dans Foundry VTT v14 apres une refactorisation, sans tester l'equilibrage ni inventer de nouveaux comportements.

## Preconditions

- [ ] Lancer Foundry VTT v14 avec une world utilisant le systeme `bloodman`.
- [ ] Ouvrir les outils navigateur et garder l'onglet Console visible.
- [ ] Avoir au moins un utilisateur GM et un utilisateur joueur connectables.
- [ ] Creer ou preparer:
  - [ ] un acteur `personnage`;
  - [ ] un acteur `personnage-non-joueur`;
  - [ ] un item `arme`;
  - [ ] un item `objet`;
  - [ ] un item `aptitude`;
  - [ ] un item `pouvoir`;
  - [ ] une scene avec un token joueur et un token PNJ.

## Chargement Et Console

- [ ] Charger la world sans erreur rouge dans la console.
- [ ] Verifier la presence du log `compat:init` avec version/generation Foundry.
- [ ] Verifier que les avertissements eventuels ne bloquent pas le chargement.
- [ ] Verifier que les fichiers CSS et images du systeme se chargent sans 404.
- [ ] Redemarrer la world une fois et confirmer que la migration `schemaVersion` n'est pas rejouee inutilement.
- [ ] Comme GM, verifier que `bloodman.lastMigrationReport` contient un JSON valide apres chargement.

## Fiches Acteurs

- [ ] Ouvrir la fiche joueur depuis la barre laterale.
- [ ] Ouvrir la meme fiche joueur depuis un token sur la scene.
- [ ] Ouvrir la fiche PNJ depuis la barre laterale.
- [ ] Ouvrir la meme fiche PNJ depuis un token sur la scene.
- [ ] Verifier que les tabs s'ouvrent sans erreur: caracteristiques, equipement, aptitudes, pouvoirs, notes si presents.
- [ ] Verifier que PV/PP/PM/voyage sont visibles et coherents.
- [ ] Modifier PV/PP cote GM et verifier que la fiche ouverte se met a jour sans boucle de rerender visible.
- [ ] Modifier une note textarea et verifier que la fenetre ne saute pas et que la saisie reste fluide.
- [ ] Sur fiche joueur, cliquer le bouton Chance et verifier qu'un message de chat est cree.
- [ ] Sur fiche PNJ, verifier que les cases `JET CACHE` sont visibles, cliquables et alignees.
- [ ] En v14, verifier que les fiches utilisent les controles ApplicationV2 attendus, dont le menu d'actions et le detachement de fenetre.

## Droits Joueur Et GM

- [ ] Se connecter comme joueur non-GM.
- [ ] Ouvrir la fiche joueur possedee par ce joueur.
- [ ] Verifier que les champs non autorises restent verrouilles.
- [ ] Verifier que le joueur peut utiliser les actions attendues sur ses items.
- [ ] Depuis le GM, modifier un parametre visible et confirmer que le joueur voit la mise a jour.
- [ ] Verifier qu'une action joueur necessitant relais GM ne produit pas d'erreur socket ou console.

## Inventaire, Portage Et Equipement

- [ ] Ajouter une arme, un objet, une aptitude et un pouvoir sur la fiche joueur.
- [ ] Verifier que chaque item apparait dans la bonne section.
- [ ] Verifier que le champ POIDS accepte 0 et conserve cette valeur apres reouverture de l'item.
- [ ] Ajouter et transferer un objet de poids 0 sur PJ et PNJ : le portage reste inchange, meme a la limite maximale.
- [ ] Basculer un interrupteur d'item monde puis embarque ; verifier le changement sur un autre client et apres rechargement.
- [ ] Transferer un objet entre deux tokens non lies provenant du meme modele PNJ, depuis la fiche et via le relais joueur.
- [ ] Si la creation d'un enfant de transfert echoue, verifier que la source reste intacte et qu'aucune copie partielle ne reste a destination.
- [ ] Verifier qu'un relais joueur ne peut pas modifier la limite de portage reservee au MJ.
- [ ] Modifier la limite maximale d'objets transportables cote GM sur PJ et PNJ.
- [ ] Verifier que le compteur affiche bien objets portes / limite maximale.
- [ ] Verifier qu'un joueur non-GM voit la limite sans pouvoir la modifier.
- [ ] Glisser des objets entre les colonnes de portage cote joueur.
- [ ] Fermer et rouvrir la fiche, puis confirmer que la limite maximale reste enregistree.
- [ ] Baisser la limite et verifier que l'ajout de nouveaux objets respecte le maximum.
- [ ] Tester le reordonnancement d'items cote GM.
- [ ] Tester le reordonnancement d'items cote joueur non-GM si l'acteur lui appartient.
- [ ] Supprimer un item lie/equipe et verifier que les liens enfants sont nettoyes sans erreur console.

## Drag And Drop

- [ ] Glisser un item depuis la sidebar vers une fiche joueur.
- [ ] Glisser un item depuis une fiche vers une autre fiche.
- [ ] Glisser un item entre sections compatibles d'une meme fiche.
- [ ] Verifier que les aptitudes ne vont que dans la zone aptitude.
- [ ] Verifier que les pouvoirs ne vont que dans la zone pouvoir.
- [ ] Glisser un Actor PNJ vers la fiche personnage si cette interaction est attendue.
- [ ] Verifier qu'un drop interdit affiche le dialogue ou le warning attendu, sans mutation partielle.
- [ ] Verifier qu'aucune erreur console n'apparait pendant les drops.

## Jets Simples Et Rerolls

- [ ] Faire un jet de caracteristique joueur.
- [ ] Faire un jet de caracteristique PNJ visible.
- [ ] Faire un jet de caracteristique PNJ cache.
- [ ] Tester le reroll joueur et verifier le cout PP/chaos attendu.
- [ ] Tester le reroll PNJ comme GM et verifier la consommation du chaos.
- [ ] Verifier que les messages chat affichent formule, total et contexte lisiblement.

## Degats, Soins Et Dialogues

- [ ] Envoyer deux attaques simultanees sur un PNJ non lie : les deux pertes de PV doivent s'additionner.
- [ ] Relancer avec un resultat plus faible puis plus fort : chaque nouveau resultat remplace le precedent et preserve les autres attaques et soins.
- [ ] Fermer la configuration des degats par croix et Echap : l'action s'annule completement et la fenetre d'observation disparait.
- [ ] Selectionner une cible token et lancer un jet de degats avec une arme.
- [ ] Lancer une attaque simple depuis l'equipement.
- [ ] Verifier que la formule de l'attaque simple peut etre modifiee (`1d6`, `1d8`, etc.).
- [ ] Ouvrir la fenetre de configuration des degats cote GM.
- [ ] Ouvrir la fenetre de configuration des degats cote joueur.
- [ ] Verifier bonus brut, penetration, formule, source et stepper.
- [ ] Verifier que la configuration de degats memorisee est reprise au prochain dialogue.
- [ ] Appliquer des degats a une cible avec armure/protection.
- [ ] Verifier que le recap chat affiche attaquant, cible, formule, penetration, armure, perte reelle et total.
- [ ] Tester un soin.
- [ ] Tester un pouvoir qui fait des degats.
- [ ] Tester un pouvoir qui soigne.
- [ ] Tester un partage de degats si plusieurs cibles sont selectionnees.
- [ ] Verifier qu'aucun message HTML non echappe n'apparait dans le chat.
- [ ] Saisir une formule de degats invalide puis cliquer sur `Lancer` : un avertissement apparait et la fenetre reste ouverte pour corriger.
- [ ] Cote joueur, ouvrir la fenetre de degats puis fermer le navigateur du joueur : la fenetre de suivi du MJ se ferme.
- [ ] Cote joueur, modifier vite les valeurs de la fenetre de degats juste apres son ouverture : le MJ ne voit qu'une seule fenetre de suivi.

## PV Critiques Et Statuts

- [ ] Mettre un PJ a `0 PV`.
- [ ] Verifier que le token PJ affiche le statut saignement sans erreur `ActiveEffect ... does not exist`.
- [ ] Remonter le PJ au-dessus de `0 PV`.
- [ ] Verifier que le statut saignement disparait sans message rouge.
- [ ] Mettre un PNJ a `0 PV`.
- [ ] Verifier que le token PNJ affiche le statut mort sans statut saignement concurrent.
- [ ] Remonter le PNJ au-dessus de `0 PV`.
- [ ] Verifier que le statut mort disparait sans message rouge.

## Combat, Tokens Et HUD

- [ ] Lancer les initiatives en aveugle avec un combattant masque : aucun resume public ne doit reveler les jets ou ce combattant.
- [ ] Ajouter PJ et PNJ au combat.
- [ ] Lancer l'initiative.
- [ ] Verifier que le nom des combatants est lisible et stable.
- [ ] Passer plusieurs tours et verifier le reset PM attendu.
- [ ] Verifier le focus du token actif si attendu.
- [ ] Ouvrir le TokenHUD et verifier que les icones/statuts Bloodman restent visibles.
- [ ] Tester le compteur HUD de tour si utilise.

## Panneau Du Chaos

- [ ] Faire deux relances joueur simultanees : le Chaos augmente de deux, y compris avec le relais chat de secours.
- [ ] Comme GM, verifier que le panneau `Bloodman` du chaos apparait.
- [ ] Cliquer `+` et verifier que la valeur augmente.
- [ ] Cliquer `-` et verifier que la valeur baisse sans passer sous `0`.
- [ ] Deplacer le panneau et verifier qu'il reste dans le viewport.
- [ ] Recharger la world et verifier que la position client est conservee.
- [ ] Cliquer `XP`, attribuer de l'XP voyage a un token joueur, puis verifier le chat et la ressource voyage.
- [ ] Cliquer `FULL PV` avec un token joueur puis un token PNJ selectionne et verifier la restauration.
- [ ] Cliquer `FULL PP` avec un token joueur puis un token PNJ selectionne et verifier la restauration.
- [ ] Comme joueur, provoquer une demande d'ajustement chaos via reroll et verifier que le GM la recoit/applique sans erreur.

## Fiches Items

- [ ] Ouvrir une fiche item `arme`.
- [ ] Modifier type d'arme, munition, degats, soin et prix.
- [ ] Verifier que la preview prix/vente reste fluide.
- [ ] Ouvrir une fiche `aptitude` et verifier cout XP voyage et options de degats/soin.
- [ ] Ouvrir une fiche `pouvoir` et verifier cout PP et options de degats/soin.
- [ ] Glisser l'image/header d'un item et verifier que les donnees drag sont publiees.

## Ignorer L'armure

- [ ] Sur les sept types d'items, verifier l'interrupteur `IGNORE ARMURE` dans la carte du de de degats, independant du type d'arme.
- [ ] Verifier que les items nouveaux et les anciens sans ce champ commencent avec la case decochee.
- [ ] Cocher la case, fermer et rouvrir la fiche : la case reste cochee. Changer le type d'arme ne la decoche pas.
- [ ] Avec un jet de 8, une cible a 3 PA et aucun autre modificateur, verifier une perte de 5 PV case decochee puis 8 PV case cochee. Les PA restent a 3.
- [ ] Refaire ces essais cote MJ puis joueur, avec un token lie puis non lie, et sur un jet d'aptitude/pouvoir/objet.
- [ ] Relancer : seule la contribution du jet precedent est remplacee, avec la meme option d'armure, meme si l'item est modifie entre les deux jets.
- [ ] Dans le suivi MJ du chat, une cible touchee par un objet qui ignore l'armure affiche `Armure : Ignoree (PA)` au lieu de `PA -> 0`.

## Annulation De La Repartition

- [ ] Arme a distance, deux cibles. Fermer la fenetre de repartition par la croix : le jet reste dans le chat, suivi de `Attaque annulee`, la munition n'est pas depensee et aucune cible ne perd de PV.
- [ ] Meme essai avec `Annuler`, puis avec Echap.
- [ ] Pouvoir avec cout en PP, deux cibles. Fermer la repartition : les PP ne bougent pas.
- [ ] Objet a usage unique, deux cibles. Fermer la repartition : l'objet n'est pas consomme.
- [ ] Valider la repartition : la munition ou les PP sont depenses une seule fois et chaque cible recoit sa part.
- [ ] Pouvoir sans assez de PP : le message d'erreur apparait avant le jet, aucun de n'est lance.

## MJ Principal

- [ ] Connecter un MJ et un assistant MJ. Faire tomber un PNJ a 0 PV : un seul statut mort est pose.
- [ ] Avec les deux comptes connectes, passer un tour avec un compteur de tours actif : le compteur baisse d'un seul cran.
- [ ] Changer l'image ou le nom d'un acteur : les tokens sont mis a jour une seule fois.
- [ ] Deconnecter le premier MJ : le second prend le relais pour ces automatismes.

## Performance UI

- [ ] Ouvrir une fiche joueur avec plusieurs items.
- [ ] Changer rapidement de tabs.
- [ ] Modifier rapidement PV/PP/notes.
- [ ] Faire plusieurs drag and drop successifs.
- [ ] Verifier absence de saccade majeure et absence de render infini.
- [ ] Activer temporairement le setting `Bloodman debug sheet performance` si necessaire, puis verifier les logs.

## Modules Bloodman v14 Optionnels

- [ ] `bm-gestion-image`: clic droit/partage d'image depuis une fiche, affichage cote joueur et accuse socket.
- [ ] `bm-horloge`: ouverture de l'horloge, changement des ratios, pop-up lever/coucher du soleil.
- [ ] `bm-lampe-torche`: bouton de HUD token et remise a zero des presets lumiere.
- [ ] `bm-oracle-destin`: macro GM creee, jet du destin et carte chat.
- [ ] `bm-redimensionnement-token` / `bm-resize-token`: champs de cadrage/echelle, persistance apres rechargement.
- [ ] `bm-ui-joueur`: ajustements UI joueur sans masquer les controles GM.

## Criteres De Sortie

- [ ] Aucune erreur rouge persistante au lancement.
- [ ] Aucune erreur console pendant ouverture de fiches, drops, jets, degats et dialogs.
- [ ] Sheets PJ/PNJ ouvrables depuis sidebar et token.
- [ ] Inventaire, portage, aptitudes et pouvoirs stables apres fermeture/reouverture.
- [ ] Jets simples, degats, soins et rerolls fonctionnels cote GM et joueur.
- [ ] Panneau du chaos fonctionnel et position conservee.
- [ ] Aucun ralentissement majeur ou rerender continu observe.
