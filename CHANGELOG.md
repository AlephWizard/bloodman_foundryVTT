# Journal des versions

## En préparation (branche developpement)

- Notes cachées : un œil dans la case NOTES de la fiche d'objet cache la note sur les fiches de personnage et de PNJ, pour tout le monde. Elle reste lisible dans la fiche de l'objet.
- Animations : les jauges PV et PP glissent vers leur nouvelle valeur avec un éclat rouge (perte) ou vert (gain).
- Animations : une réussite critique arrive dans le chat avec un balayage lumineux, un échec critique avec une secousse et un flash rouge. Seulement à l'arrivée du message.
- Animations : repli et dépli de la fiche en douceur, fondu au changement d'onglet, cadenas qui glisse avec un petit rebond et bref éclat des valeurs déverrouillées.
- Animations : la valeur d'une caractéristique pulse quand un état ou un objet la modifie.
- Bulles des jauges un peu plus visibles.
- Toutes les animations s'arrêtent si le système du joueur demande de réduire les animations.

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
