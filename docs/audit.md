# Audit du système Bloodman pour Foundry VTT V14

Audit réalisé le 28 novembre 2026, en lecture seule, sur le commit `d0dbc7c` « objet_ignore_armure ».

## Suivi des corrections

Les corrections sont faites sur la branche `chantier-audit`. La version d'avant le chantier est marquée par le tag `V1.28.11.2026-stable` sur GitHub (commit `d0dbc7c`).

| Point | État | Commit |
|---|---|---|
| B1, automatismes réservés au MJ principal | Corrigé, à tester en jeu avec deux comptes MJ | `mj_principal_automatismes` |
| B2, annulation de la répartition | Corrigé. Le jet reste visible, suivi de « Attaque annulée », et rien n'est dépensé. | `annulation_repartition_degats` |
| M1, saisie invalide dans la fenêtre de dégâts | Corrigé, la fenêtre reste ouverte | `dialogues_saisie_invalide` |
| M12, bouton bloqué après une erreur | Corrigé | `dialogues_saisie_invalide` |
| M16, messages de jet attendus | Corrigé | `dialogues_saisie_invalide` |
| M4, purge du registre des dégâts | Corrigé, 30 entrées gardées par cible | `purge_registre_degats` |
| M2 et M3, affichage de l'option « ignore armure » | Corrigé | `ignore_armure_affichage` |
| B4, filet de sécurité pour la V16 | Fait. La migration complète de la feuille d'objet reste à faire. | `filet_securite_appv1` |
| `.gitignore` | Ajouté | `gitignore` |
| M6, plafonner les dégâts relayés | Abandonné. La fenêtre de répartition permet volontairement d'attribuer plus que le jet. | |
| M5, écriture en une fois | Reporté, cas d'échec rare et correction lourde pour les tokens non liés | |
| M11, fenêtres de suivi MJ orphelines | Corrigé | `fenetres_suivi_mj` |
| B3, M7 et autres points visuels | En attente, à coordonner avec la refonte visuelle | |

## État du dépôt au moment de l'audit

| Point vérifié | Constat |
|---|---|
| Branche | `master` |
| Dernier commit | `d0dbc7c` « objet_ignore_armure », identique à `origin/master` sur GitHub (vérifié avec `git ls-remote`) |
| Changements non commités | Aucun |
| Synchronisation | Le dépôt local et GitHub sont alignés |
| Version de Foundry installée | 14.371 (mise à jour de sécurité du 26 novembre 2026), alors que `system.json` annonce 14.370 comme version vérifiée |
| Tests automatiques | 127 fichiers de tests, tous réussis avec `node --test tests/unit/` |

Écarts à signaler.

- `system.json` indique la version `0.14.2`, alors que GitHub porte déjà les tags `Bloodman-V14.2`, `Bloodman-V14.3` et `Bloodman-V14.5`. On ne sait plus quelle version correspond à quel état du code.
- Trois branches locales anciennes subsistent (`backup-before-af3f16-visual-only`, `backup-before-origin-reset-3d1c75e`, `refonte_visuelle_chat`).
- Le dépôt n'a pas de fichier `.gitignore`.

## Méthode

- Lecture directe du code du système, sans rien modifier. Les seuls scripts écrits l'ont été dans un dossier temporaire extérieur au dépôt.
- Vérification des API dans le code source de Foundry 14.371 installé sur la machine (client, common et serveur). C'est la référence la plus fiable pour cette version précise.
- Lecture des notes de version officielles 14.359 (première version stable V14), 14.370 et 14.371. La page sur le manifeste (`/article/manifest/`) renvoie une erreur 404. Les dates de suppression des anciennes API ne figurent pas dans ces pages, elles ont été vérifiées dans le code de Foundry.
- Chaque constat indique s'il est **confirmé dans le code** ou s'il reste **à tester en jeu**.

## Résumé pour un non-spécialiste

Le système fonctionne sur Foundry 14.371. Aucun bug bloquant n'a été trouvé. Le code est soigné sur les points délicats. Les échanges entre joueurs et MJ sont bien sécurisés, les relances de dégâts se compensent correctement, et la plupart des fenêtres se ferment proprement.

La dernière modification (les objets qui ignorent l'armure) fonctionne sur tous les chemins de dégâts, y compris quand le MJ applique les dégâts à la place du joueur et lors d'une relance. Deux petits défauts d'affichage subsistent. La case ressemble à un troisième type d'arme, et le message de chat ne dit pas que l'armure a été ignorée.

Les problèmes les plus utiles à corriger sont les suivants.

1. **Deux comptes MJ connectés en même temps.** Avec un MJ et un assistant connectés en même temps, plusieurs automatismes se déclenchent deux fois (statuts à 0 PV, images et noms des tokens, compteurs de tours).
2. **La fenêtre de répartition des dégâts entre plusieurs cibles.** La fermer ou cliquer sur « Annuler » n'applique aucun dégât, mais la munition, les PP ou l'objet à usage unique sont quand même dépensés.
3. **Le style des fenêtres de dialogue.** Une partie de la mise en forme prévue ne s'applique pas, à cause d'une balise de formulaire en double.
4. **L'avenir du système.** La feuille d'objet utilise l'ancien cadre de fenêtres de Foundry. Il fonctionne encore mais sera supprimé en V16. Tel que le code est écrit, le système entier refusera alors de se charger.

Le code reste lourd à faire évoluer. Le fichier principal compte 9 120 lignes, le CSS 14 500 lignes avec 1 777 `!important`, et il n'existe pas de modèle de données. Ce n'est pas urgent, mais chaque nouvelle fonction coûtera plus cher tant que ce n'est pas assaini.

## Notes sur 10

| Domaine | Note | Explication |
|---|---|---|
| Structure | 5/10 | Gros effort de découpage (environ 150 modules dans `src/`, des règles pures et testables). Mais `bloodman.mjs` fait encore 9 120 lignes. La fiche acteur V2 récupère les méthodes de l'ancienne fiche V1 par copie. Il n'y a ni modèle de données, ni `package.json`, ni outil de contrôle du code. Cinq modules ne sont jamais chargés. Certaines fonctions existent en plusieurs exemplaires. |
| Fiabilité | 6/10 | Nombreuses protections (verrous, registre des dégâts appliqués, anti-doublons, élection d'un MJ principal pour les requêtes, promesses de dialogue résolues une seule fois). Les tests passent. En revanche, plusieurs automatismes se déclenchent deux fois avec deux MJ. La répartition annulée fait perdre des ressources. Sans modèle de données, les valeurs ne sont jamais contrôlées par Foundry. |
| Performances | 6/10 | Le moteur de jets est chargé seulement au premier usage et les observateurs sont bien déconnectés. Mais le fichier principal de 352 Ko est chargé d'un bloc, le CSS est très volumineux et chargé en 26 fichiers, et la police est téléchargée depuis Google à chaque connexion. Le registre des dégâts grossit sans fin sur les fiches. |
| Compatibilité | 6/10 | Aucune API cassée en 14.371. Les dialogues passent par DialogV2, le chat par `renderChatMessageHTML`, la fiche acteur par ApplicationV2. Mais la feuille d'objet reste en AppV1, dont la suppression est prévue en V16, et les classes V1 sont évaluées au chargement. Trois méthodes de Foundry sont remplacées sans libWrapper. La version vérifiée annoncée (14.370) est en retard sur l'installée (14.371). |
| Sécurité | 8/10 | Très bon niveau. L'identité de l'expéditeur vient du serveur Foundry et ne peut pas être falsifiée. Chaque requête vérifie que le joueur possède l'acteur concerné, les soins sont plafonnés et le HTML du chat est échappé. Seul écart, les dégâts relayés par le MJ ne sont pas plafonnés. |
| Interface | 5/10 | Interface riche et soignée visuellement. Mais une partie du CSS des dialogues ne s'applique pas, des règles CSS débordent sur Foundry (tout le chat est recoloré, des classes génériques comme `.card` ne sont pas rattachées à la fiche), de nombreux textes sont écrits en dur et sans accents, et il n'existe pas de traduction anglaise. |

## Bugs

Aucun bug **bloquant** n'a été trouvé sur Foundry 14.371.

### Importants

#### B1. Plusieurs automatismes MJ s'exécutent une fois par MJ connecté

| | |
|---|---|
| Fichiers et lignes | `src/hooks/actor-update.mjs:128`, `:147`, `:158`, `:217` · `src/hooks/token-combat.mjs:167`, `:174`, `:375` · `bloodman.mjs:2795`, `:2823`, `:2849` · `src/rules/zero-pv-status.mjs:203` · `bloodman.mjs:3253` (migrations) |
| Cause | Ces traitements ne vérifient que `game.user.isGM`. Or ce test est vrai pour tout MJ et pour tout assistant MJ (vérifié dans `common/documents/user.mjs:124` de Foundry). Le système possède pourtant déjà une élection de MJ principal (`isCurrentUserPrimaryPrivilegedOperator`), qu'il utilise pour les requêtes de joueurs et les marqueurs d'action. |
| Effet en jeu | Avec un MJ et un assistant connectés, les statuts à 0 PV (saignement, mort), l'état blessé, les images et les noms des tokens sont recalculés et écrits deux fois. Des statuts peuvent apparaître en double un instant. Les compteurs de tours du HUD peuvent baisser de deux crans au lieu d'un. Si deux MJ se connectent en même temps, les migrations peuvent tourner deux fois. |
| Correction | Remplacer `game.user.isGM` par `isCurrentUserPrimaryPrivilegedOperator()` dans ces fonctions, comme c'est déjà fait dans `src/ui/token-action-markers.mjs:569`. |
| Effort | 1 à 2 h |
| Statut | Confirmé dans le code. L'effet exact (doublons visibles, compteurs) est à tester en jeu avec deux comptes MJ. Un même compte MJ ouvert dans deux onglets n'est pas couvert, car les deux onglets portent le même identifiant d'utilisateur. Foundry a la même limite. |

#### B2. Annuler la répartition multi-cibles dépense quand même les ressources

| | |
|---|---|
| Fichiers et lignes | `src/dice/roll-helpers.mjs:1905` (sortie sans dégâts) · munitions dépensées avant, lignes `2059` à `2085` · jet publié ligne `2087` · objet à usage unique consommé ensuite par l'appelant, `bloodman.mjs:7638` à `7642` |
| Cause | Pour plusieurs cibles, la fenêtre de répartition s'ouvre après le jet. Les munitions (ou les PP via `beforeRoll`) sont déjà dépensées et le jet est déjà publié. Si la fenêtre est fermée par la croix, par Échap ou par « Annuler », la fonction renvoie un résultat vide mais non nul. L'appelant considère donc l'attaque comme réussie. |
| Effet en jeu | Le joueur perd une munition, des PP ou un objet à usage unique, le jet apparaît dans le chat, mais aucune cible ne subit de dégâts. Le contexte de relance est enregistré sans aucune cible. |
| Correction | Selon la règle voulue (voir question Q1). Soit annuler vraiment, en ouvrant la répartition avant de dépenser quoi que ce soit, ou en rendant `null` et en restituant les ressources. Soit garder l'attaque, mais empêcher la fermeture sans répartition et retirer le bouton « Annuler ». |
| Effort | 1 à 2 h une fois la règle tranchée |
| Statut | Confirmé dans le code. Le caractère volontaire ou non reste à confirmer avec toi. |

#### B3. Les classes CSS des contenus de dialogue disparaissent

| | |
|---|---|
| Fichiers et lignes | `src/dice/roll-helpers.mjs:994` · `bloodman.mjs:3286`, `:3346`, `:3402`, `:3445`, `:8289` · `src/hooks/damage-config-popup.mjs:79` · `src/ui/damage-split-dialog.mjs:71` · `src/ui/drop-decision-dialog.mjs:31` |
| Cause | DialogV2 place le contenu dans son propre `<form>` (`client/applications/api/dialog.mjs:206` à `211` de Foundry). Les contenus Bloodman commencent eux aussi par `<form class="bm-damage-config ...">`. La norme HTML interdit un formulaire dans un formulaire, le navigateur ignore donc la balise intérieure et sa classe. Environ 485 règles CSS visent ces classes (`.bm-damage-config`, `.bm-transfer-dialog`, `.bm-drop-insufficient-funds`, `.bm-growth-dialog`, etc.). Le code contient d'ailleurs un correctif JavaScript qui force la mise en page quand le CSS ne s'applique pas (`applyDialogUiFallback`, `src/dice/roll-helpers.mjs:1175`). |
| Effet en jeu | Les fenêtres de dégâts, de répartition, de transfert d'objet, d'expérience et de récupération PP/PV n'ont pas toute la mise en forme prévue. Cela explique probablement une partie des 2 251 lignes de `bloodman-dialog-overrides.css`. |
| Correction | Remplacer la balise extérieure `<form>` de ces contenus par une `<div>` qui garde les mêmes classes. Vérifier ensuite chaque fenêtre, puis supprimer les correctifs devenus inutiles. |
| Effort | 1 à 2 h, plus une vérification visuelle de chaque fenêtre |
| Statut | Confirmé dans le code et par la règle HTML. Le rendu exact est à observer en jeu (inspecter la fenêtre de dégâts et chercher la classe `bm-damage-config`). |

#### B4. Feuille d'objet en AppV1, classes V1 évaluées au chargement

| | |
|---|---|
| Fichiers et lignes | `bloodman.mjs:276` et `:277` (classes de base V1) · `bloodman.mjs:8715` (feuille d'objet) · `bloodman.mjs:3901` et `:8325` (anciennes fiches acteur V1, toujours définies) · `bloodman.mjs:8690` à `8706` (copie des méthodes V1 vers la fiche V2) |
| Cause | AppV1 est dépréciée depuis la V13 et sa suppression est prévue en V16 (`client/appv1/api/application-v1.mjs:61` à `63` de Foundry). La feuille d'objet en hérite directement. Les classes de fiches V1 sont déclarées au chargement du module, même si elles ne servent plus sur V14. |
| Effet en jeu | Aujourd'hui, un avertissement de dépréciation apparaît dans la console à la première ouverture d'une fiche d'objet. En V16, `class ... extends BaseActorSheet` échouera au chargement du fichier et le système ne démarrera plus du tout. |
| Correction | Réécrire la feuille d'objet en `ItemSheetV2` avec `HandlebarsApplicationMixin`, en s'inspirant de la fiche acteur V2. Déplacer les méthodes communes dans un module partagé, puis supprimer les classes V1 et la copie de méthodes. |
| Effort | Plusieurs jours |
| Statut | Confirmé dans le code |

### Mineurs

| N° | Problème | Fichier et ligne | Effet en jeu | Correction proposée | Effort | Statut |
|---|---|---|---|---|---|---|
| M1 | Une formule de dégâts invalide ferme la fenêtre | `src/dice/roll-helpers.mjs:1323`, `:1334`, `:1338` | Le bouton « Lancer » renvoie `false` pour garder la fenêtre ouverte, mais DialogV2 la ferme quand même. Le jet est annulé et il faut recommencer. Aucune ressource n'est perdue. | Valider la saisie en direct et désactiver « Lancer », ou passer `form.closeOnSubmit` à `false` et fermer à la main | 1 à 2 h | Confirmé dans le code |
| M2 | La carte de chat ne dit pas que l'armure a été ignorée | `src/ui/damage-chat.mjs:147` | Le MJ voit « 3 -> 0 » comme pour une pénétration, sans savoir pourquoi | Transmettre `ignoreArmor` au message et afficher « Armure ignorée » | 1 à 2 h | Confirmé dans le code |
| M3 | La case « IGNORE ARMURE » ressemble à un type d'arme | `templates/item-unified.html:169` à `172`, style rond dans `styles/items/item-unified-core.css:346` à `361` | La case est rangée avec « Distance » et « Corps à corps » et a la même pastille ronde. On croit à un choix exclusif. | La sortir du groupe « Type d'arme » et lui donner le style interrupteur des autres options | < 30 min | Confirmé dans le code |
| M4 | Le registre des dégâts n'est jamais purgé | `src/rules/damage-reroll-application.mjs:7` et `:63` | Chaque coup reçu ajoute une entrée définitive dans `flags.bloodman.damageRolls` de la cible. Sur une longue campagne, les fiches des personnages grossissent. | Ne garder que les entrées récentes (par exemple les 50 dernières) ou les effacer avec le message de chat | 1 à 2 h | Confirmé dans le code |
| M5 | Premier dégât local écrit en deux fois | `src/dice/roll-helpers.mjs:1666` (PV) puis `:1958` (registre) | Si la seconde écriture échoue, la relance devient impossible pour ce jet. Le chemin du MJ, lui, écrit les deux ensemble (`src/hooks/damage-request.mjs:97` à `101`). | Écrire PV et registre dans une seule mise à jour, comme côté MJ | 1 à 2 h | Confirmé dans le code |
| M6 | Dégâts relayés non plafonnés | `src/hooks/damage-request.mjs:32` | Un joueur qui triche avec la console peut demander n'importe quel montant de dégâts sur n'importe quel token. Les soins, eux, sont plafonnés. | Plafonner au maximum de la formule, comme `getHealingRequestMaximum` le fait pour les soins | 1 à 2 h | Confirmé dans le code |
| M7 | CSS qui déborde sur Foundry | `styles/chat.css:1` à `16` · `styles/ui/token-hud.css:1` à `8` · `styles/actors/actor-personnage-core.css:321`, `:388`, `:394` (et environ 400 autres sélecteurs) | Tout le chat de Foundry est recoloré en vert gris avec `!important`, même en thème sombre. Des classes génériques (`.card`, `.column`, `.portrait`) s'appliqueraient à n'importe quel module qui les utilise. Aucun conflit actuel avec tes modules installés. | Préfixer chaque règle par la classe de la fiche (`.bloodman-sheet`) ou du système | 1 jour | Confirmé dans le code |
| M8 | Police téléchargée depuis Google | `styles/base/foundation.css:1` | Sans Internet, la police Oswald ne se charge pas. Chaque client contacte Google à chaque connexion. | Copier la police dans `fonts/` et la déclarer avec `@font-face` | < 30 min | Confirmé dans le code |
| M9 | Textes écrits en dur | `src/ui/damage-chat.mjs:150` à `165` · `bloodman.mjs:7960`, `:7988` · `src/sheets/actor-item-dnd.mjs:569` · `src/ui/token-hud.mjs:604` · `src/rules/item-reroll-execution.mjs:193` · `src/rules/status-effects.mjs:28` à `38` | Libellés sans accents (« Degats bruts », « Penetration », « Suivi MJ »), statuts en anglais (« Rage », « Hide »), impossible à traduire. 96 appels à `tl()` gardent aussi un texte de secours français dans le code. | Passer ces textes dans `lang/fr.json` | 1 jour | Confirmé dans le code |
| M10 | Migrations limitées au monde | `src/migrations/index.mjs:490` | Les tokens non liés posés sur les scènes et les compendiums (option désactivée par défaut) ne sont pas migrés. La normalisation au fil de l'eau limite l'impact. | Parcourir aussi `scene.tokens` pour les tokens non liés | une demi-journée | À tester en jeu |
| M11 | Fenêtres de suivi MJ qui peuvent rester ouvertes | `src/hooks/damage-config-popup.mjs:161` · `src/hooks/damage-split-popup.mjs:167` | Si le joueur se déconnecte pendant sa saisie, la fenêtre de suivi du MJ ne se ferme jamais. Une mise à jour arrivée avant la fin de l'affichage peut ouvrir une deuxième fenêtre. | Fermer les fenêtres de suivi d'un joueur à sa déconnexion et tester `rendered` plutôt que `element.length` | 1 à 2 h | À tester en jeu |
| M12 | Bouton de dialogue bloqué après une erreur | `src/ui/dialog-rendering.mjs:28` | DialogV2 désactive les boutons pendant l'action. Si l'action échoue, ils restent grisés et il faut fermer la fenêtre. | Entourer l'appel d'un `try/catch` qui prévient le joueur | < 30 min | Confirmé dans le code |
| M13 | Manifeste incomplet ou en retard | `system.json:5`, `:7`, `:10` | Version différente des tags GitHub, lien de téléchargement vers la branche master (chaque installation reçoit l'état du moment, tests compris), version vérifiée 14.370 au lieu de 14.371, champs `url`, `bugs`, `license`, `readme`, `changelog` et `primaryTokenAttribute` absents | Voir l'étape 4 du plan d'action | une demi-journée | Confirmé dans le code |
| M14 | Patches de Foundry sans libWrapper | `src/rules/combatant-initiative-patch.mjs:40` · `src/ui/token-hud.mjs:956` · `src/ui/token-effect-background.mjs:72` | Fonctionne en 14.371. Un module qui modifie les mêmes méthodes peut entrer en conflit. | Utiliser une classe `Combatant` dédiée via `CONFIG.Combatant.documentClass`, et libWrapper ou les hooks pour le reste | une demi-journée | Confirmé dans le code |
| M15 | Code mort | `rollHelpers.mjs`, `utils/*.mjs`, `src/rules/boolean-flags.mjs` (jamais importés) · `bloodman.mjs:960` et `src/dice/roll-helpers.mjs:58` (canal de secours par chat désactivé) · `src/hooks/damage-config-popup.mjs:32` et voisins (repli `globalThis.Dialog`) · `src/sheets/register-sheets.mjs:32` et `:44` (Foundry V14 n'enregistre plus de feuille « core » pour les acteurs et objets) | Aucun effet en jeu. Code plus long à lire. Aucun module `bm-*` n'utilise ces fichiers. | Supprimer | 1 à 2 h | Confirmé dans le code |
| M16 | Message de jet envoyé sans attendre | `src/dice/roll-helpers.mjs:1604`, `:2087`, `:2163`, `:2222`, `:2281` | En cas d'erreur à la création du message, rien n'est signalé et l'erreur part dans la console | Ajouter `await` | < 30 min | Confirmé dans le code |
| M17 | Aucune barre de token par défaut | `system.json` (pas de `primaryTokenAttribute`) | Sans modèle de données ni `template.json`, Foundry ne peut pas proposer d'attribut par défaut pour les barres des nouveaux tokens | Les barres de Foundry attendent un objet avec `value` et `max`, or les PV sont stockés sous `current` et `max`. Il faut donc d’abord un modèle de données (ou un champ `value`), puis déclarer `primaryTokenAttribute` | Avec les modèles de données | À tester en jeu |

## Les trois points demandés

### Les objets qui ignorent l'armure (dernier commit)

L'option est bien prise en compte partout.

- Arme (`doDamageRoll`) et dégâts directs des aptitudes, pouvoirs et objets (`doDirectDamageRoll`). Les six appels à `doDirectDamageRoll` dans `bloodman.mjs` transmettent un identifiant, l'option de l'objet est donc retrouvée. Le seul appel sans objet est l'attaque simple, qui n'a pas d'option.
- Cible possédée par le lanceur (`applyDamageToActor`) et cible appliquée par le MJ via le socket. L'option passe dans la requête (`src/dice/roll-helpers.mjs:1493`) et est relue côté MJ (`src/hooks/damage-request.mjs:34`).
- Tokens liés et non liés, sur les deux chemins.
- Relance. L'option est enregistrée avec le premier jet et réutilisée telle quelle, même si l'objet a été modifié entre-temps (`src/rules/damage-reroll-application.mjs:92`).
- La normalisation de la case est correcte. « false », « 0 », « off », vide et absent donnent tous `false`. Les objets anciens et ceux du compendium, qui n'ont pas ce champ, commencent donc décochés.
- Les soins ne sont pas concernés.

Restent les défauts d'affichage M2 et M3, et une question de règle (Q4).

### L'annulation des dégâts précédents lors d'une relance

Le mécanisme est solide.

- Le premier jet enregistre sur la cible ce qu'il a réellement retiré. La relance retire cette contribution puis applique la nouvelle valeur.
- Cas vérifiés à la main sur le code. Cible soignée entre-temps, cible déjà à 0 PV avec une relance plus faible ou plus forte, PV maximum atteint. Les résultats sont justes.
- Les numéros de révision empêchent d'appliquer deux fois la même relance. Seul le MJ principal traite les relances envoyées par les joueurs.
- La clé du registre est la même au premier jet et à la relance, que l'on passe par le MJ ou non.
- Les statuts à 0 PV sont resynchronisés après une relance.

Points à surveiller. Le registre n'est jamais purgé (M4). Le premier jet local est écrit en deux fois (M5). La relance prend l'armure actuelle de la cible, pas celle du premier jet (question Q2).

### La fermeture des boîtes de dialogue

Toutes les fenêtres lues sont protégées contre la double validation. Une variable `settled` ou `resolved` garantit que le résultat n'est rendu qu'une fois. La croix et Échap rendent une valeur neutre (« Non », « fermer » ou rien). Aucune promesse ne reste bloquée. DialogV2 désactive aussi les boutons pendant l'action, ce qui empêche le double clic.

Les vrais problèmes sont B2 (annulation de la répartition), B3 (style perdu), M1 (fermeture sur erreur de saisie), M11 (fenêtres de suivi orphelines) et M12 (boutons bloqués après une erreur).

## Questions sur les règles du jeu

### Réponses reçues le 28 novembre 2026

- **Q1.** Fermer la fenêtre de répartition annule l'attaque. B2 est donc bien un bug, et aucune ressource ne doit être dépensée.
- **Q2.** On prend toujours l'armure actuelle. Le code fait déjà cela, aucune correction n'est nécessaire.
- **Q3.** Une armure rangée dans le sac ne protège pas, seulement une armure portée. C'est déjà possible à la main avec l'interrupteur « Protection » de chaque objet (`system.protectionEnabled`, `templates/item-unified.html:204`). Un objet dont l'interrupteur est coupé n'ajoute plus de PA. Le contenu du sac écrit dans le champ texte « Objets » ne compte pas. Aucune correction n'est nécessaire.
- **Q4.** La case reste disponible sur tous les types d'objets, car des objets qui ne sont pas des armes peuvent infliger des dégâts. Seule la correction d'affichage M3 reste utile.

### Questions posées

- **Q1.** Dans une attaque à plusieurs cibles, si le joueur annule ou ferme la fenêtre de répartition, l'attaque doit-elle être annulée (ressources rendues) ou considérée comme faite (ressources dépensées) ?
- **Q2.** Lors d'une relance de dégâts, l'armure à prendre en compte est-elle celle du moment du premier jet ou celle de la cible au moment de la relance ?
- **Q3.** Le code additionne les PA de tous les objets dont la protection est activée, qu'ils soient portés ou rangés. Il n'existe pas de notion d'objet « équipé ». Une armure rangée dans le sac doit-elle protéger ?
- **Q4.** La case « IGNORE ARMURE » s'affiche sur les sept types d'objets, y compris protection, ration et soin. Faut-il la limiter aux types qui infligent des dégâts (arme, objet, aptitude, pouvoir) ?

## Améliorations possibles

### Intérêt fort

| Amélioration | Pourquoi | Effort |
|---|---|---|
| Passer aux modèles de données (`TypeDataModel`) pour chaque type d'acteur et d'objet | Foundry fournirait les valeurs par défaut, les types et les barres de token. Une bonne partie du code de normalisation et de migration deviendrait inutile. Aujourd'hui, le bloc `system` est un objet libre que Foundry ne contrôle jamais. | Plusieurs jours, à faire type par type |
| Réécrire la feuille d'objet en ApplicationV2 et supprimer les classes V1 | Prépare la V16 (B4) et simplifie la fiche acteur | Plusieurs jours |
| Rattacher tout le CSS au système et réduire les `!important` | Une fois B3 corrigé, beaucoup de surcharges deviennent inutiles. On réduit les conflits avec Foundry et les modules. | 1 jour ou plus |
| Publier par versions GitHub | Un zip et un `system.json` par version, un manifeste qui pointe vers `releases/latest`. Les joueurs reçoivent une version stable et figée. | Une demi-journée |

### Intérêt moyen

| Amélioration | Pourquoi | Effort |
|---|---|---|
| Ajouter un `package.json` avec ESLint et une action GitHub qui lance les tests | Les 127 tests tourneraient à chaque push | 1 à 2 h |
| Regrouper les fonctions en double | `toFiniteNumber` existe en 4 exemplaires, `toNonNegativeInt` en 3, `getProtectionPA` en 2 (`bloodman.mjs:2220` et `src/dice/roll-helpers.mjs:198`, avec une petite différence de lecture du nombre) | 1 à 2 h |
| Découper `bloodman.mjs` | Déplacer les classes de fiches dans `src/sheets/`. Le fichier passerait de 9 120 lignes à un simple point d'entrée. | Plusieurs jours |
| Fusionner les deux fiches d'acteur | `actor-joueur.html` et `actor-non-joueur.html` sont identiques à environ 90 %. Des partials communs éviteraient de corriger deux fois. | 1 jour |
| Ajouter une traduction anglaise | Utile seulement pour une publication large. Sans `en.json`, un Foundry en anglais affiche les clés brutes dans les fiches. | 1 jour |

### Intérêt faible

| Amélioration | Pourquoi | Effort |
|---|---|---|
| Supprimer les 30 clés inutilisées de `lang/fr.json` | Fichier plus lisible | < 30 min |
| Mettre à jour `.github/copilot-instructions.md` | Il parle encore de Foundry V13 et décrit `rollHelpers.mjs` comme moteur de jets, alors que ce n'est plus qu'un renvoi | < 30 min |
| Ajouter `README.md`, `LICENSE` et `CHANGELOG.md` | Nécessaire pour une publication publique | 1 à 2 h |
| Ajouter un `.gitignore` | Éviter de committer par erreur `node_modules/`, `.vscode/`, les journaux ou les fichiers `LOCK` des compendiums | < 30 min |
| Mettre le module de compendium sous Git | `bloodman-classique-compedium` n'a ni dépôt, ni sauvegarde de version, ni lien d'installation. Son champ `discord` contient un lien Amazon. | 1 à 2 h |

## Tests à faire à la main dans Foundry

Prévoir un monde de test avec un MJ, un joueur et, pour certains tests, un second compte MJ ou assistant. La liste complète existante est dans `tests/smoke/manual-checklist.md`, celle-ci la complète.

### Ignorer l'armure

1. Cible à 3 PA, jet de 8 sans autre modificateur. Case décochée, la cible perd 5 PV. Case cochée, elle perd 8 PV et garde 3 PA.
2. Refaire le test en joueur sur un PNJ (le MJ applique les dégâts), puis en MJ, sur un token lié puis non lié.
3. Refaire le test avec une aptitude, un pouvoir et un objet qui infligent des dégâts.
4. Cocher la case, relancer les dégâts, décocher la case puis relancer encore. La relance garde l'option du premier jet.
5. Vérifier que changer le type d'arme ne décoche pas la case.

### Relances

6. Cible sans armure à 20 PV sur 20, jet de 10 (elle tombe à 10). Soigner la cible de 5, puis relancer avec 4. La cible doit finir à 20 PV, son maximum.
7. Cible sans armure à 5 PV, jet de 10 (elle tombe à 0, statut saignement ou mort). Relancer avec 3. La cible remonte à 2 PV et le statut disparaît.
8. Attaque sur deux cibles avec répartition, puis relance. Chaque cible retrouve sa contribution précédente avant la nouvelle.
9. Relance demandée par un joueur, MJ connecté. Un seul message de dégâts doit apparaître.

### Fenêtres de dialogue

10. Fenêtre de dégâts. Saisir une formule invalide et cliquer sur « Lancer » (M1).
11. Attaque à deux cibles. Fermer la fenêtre de répartition par la croix, puis par « Annuler ». Noter la munition, les PP et le chat (B2).
12. Ouvrir la fenêtre de dégâts, inspecter l'élément et chercher la classe `bm-damage-config` (B3). Comparer l'affichage avec le rendu voulu.
13. Fermer chaque fenêtre (dégâts, répartition, transfert d'objet, dépassement de mouvement, expérience, récupération PP et PV) par la croix, puis par Échap. Rien ne doit rester bloqué et l'action ne doit pas partir.
14. Côté joueur, ouvrir la fenêtre de dégâts et vérifier que la fenêtre de suivi s'ouvre chez le MJ. Fermer côté joueur, celle du MJ doit se fermer. Recommencer en déconnectant le joueur pendant la saisie (M11).

### Plusieurs clients connectés

15. Connecter un MJ et un assistant. Faire tomber un PNJ à 0 PV et compter les effets « mort » sur le token (B1).
16. Avec les deux comptes MJ, poser un compteur de tours sur un token en combat et passer un tour. Le compteur doit baisser d'un seul cran (B1).
17. Changer l'image d'un acteur avec les deux comptes MJ connectés. Les tokens doivent être mis à jour une seule fois, sans clignotement.

### Compatibilité et interface

18. Ouvrir la console (F12), ouvrir une fiche d'objet et noter l'avertissement AppV1 (B4).
19. Basculer Foundry en thème sombre et regarder le chat et les fiches (M7).
20. Couper Internet et recharger. Vérifier la police des fiches (M8).
21. Créer un nouveau token et regarder si une barre de PV est proposée par défaut (M17).

## Plan d'action par étapes

**Étape 1, corrections rapides et sûres (environ une journée).**
- B1, réserver les automatismes au MJ principal.
- M3 et M2, rendre l'option « ignore armure » lisible dans la fiche et dans le chat.
- M12 et M16, protéger les boutons de dialogue et attendre les messages de jet.
- M13, aligner la version de `system.json` sur les tags et passer la version vérifiée à 14.371 après tests.
- Ajouter un `.gitignore`.

**Étape 2, fenêtres de dialogue (une demi-journée à une journée, après tes réponses).**
- B2, selon ta réponse à Q1.
- B3, remplacer les `<form>` intérieurs par des `<div>`, puis vérifier chaque fenêtre.
- M1 et M11.

**Étape 3, données de combat (environ une journée).**
- M4 et M5, purger le registre des dégâts et l'écrire en une seule fois.
- Q2 et Q3, ajuster le calcul de l'armure selon tes réponses.

**Étape 4, préparation d'une publication (une demi-journée à une journée).**
- Publier par versions GitHub, avec un zip par version, et pointer le manifeste vers `releases/latest/download/system.json`.
- Compléter `system.json` (`url`, `bugs`, `license`, `readme`, `changelog`, `primaryTokenAttribute`).
- Ajouter `README.md`, `LICENSE` et `CHANGELOG.md`, et mettre à jour les instructions Copilot.
- Mettre le module de compendium sous Git.
- Supprimer le code mort (M15) et héberger la police localement (M8).

**Étape 5, préparation de la V16 (plusieurs jours, à étaler).**
- B4, feuille d'objet en ApplicationV2, suppression des classes V1.
- Modèles de données `TypeDataModel`, type par type.
- Rattacher le CSS au système et alléger les surcharges (M7).
- M14, patches propres, et découpage progressif de `bloodman.mjs`.

## Les trois priorités

1. **Réserver les automatismes au MJ principal (B1).** Une à deux heures pour supprimer les doublons dès que deux comptes MJ sont connectés.
2. **Fiabiliser les fenêtres de dialogue (B2, B3, M1).** Ne plus perdre de ressources en annulant une répartition, et retrouver la mise en forme prévue des fenêtres. Il me faut d'abord ta réponse à Q1.
3. **Sortir la feuille d'objet de l'ancien cadre AppV1 (B4).** C'est le seul point qui empêcherait le système de démarrer dans une future version de Foundry. Il vaut mieux l'étaler dès maintenant plutôt que de le subir au passage en V16.
