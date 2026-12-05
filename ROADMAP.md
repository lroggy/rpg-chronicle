# Roadmap

| Jalon | État | Critères d'acceptation |
|---|---|---|
| 0. Socle local | Vérifié sous Windows | Installation immuable, lint, compilation et test de la régie compilée réussis. Documentation et exclusions vérifiées. |
| 1. Prototype vocal DAVE | Réception à deux sources validée sous Windows, essais de robustesse ouverts | Dans un salon Discord privé sous Windows, le bot négocie DAVE et deux volontaires consentants obtiennent chacun une piste Opus lisible et attribuée au bon ID. Deux prises, incluant paroles simultanées, arrivée/départ et reconnexion, gardent leurs pistes et repères. Pause et refus produisent zéro audio concerné. Mesurer l'écart de synchronisation sur un signal commun (objectif provisoire 250 ms maximum en réseau stable) et noter les pertes/décrochages. Conserver un relevé de test sans audio réel ni identifiants dans Git. Faire valider le résultat avant le jalon 2. |
| 2. Enregistrement multicampagne | À faire après validation DAVE | Deux bots issus du même code tournent en parallèle avec des configurations distinctes. Désactiver ou faire tomber l'un laisse l'autre actif. Vérifier les refus hors périmètre, retraits d'accord, reconnexions, écritures progressives et récupération après arrêt forcé. Tester le cloisonnement stockage, secrets et accès système. |
| 3. Transcription locale | Premier essai CUDA réussi sur prises solo et duo, qualité à relire | Un échantillon français consenti produit du JSON segmenté, daté, attribué et trié, avec chevauchements conservés. Une relance à partir des pistes ne nécessite pas Discord. Le lexique est configurable. Une inférence CTranslate2 sur le GPU de l'hôte est mesurée. |
| 4. Compte-rendu et chronique | À faire | Une session longue dépasse le contexte d'une requête et fournit deux livrables distincts. Un jeu annoté teste faits, hypothèses, intentions, règles et hors-jeu. Les faits renvoient à leur source et les incertitudes sont visibles. |
| 5. Notion et mémoire | À faire | Un timeout après création suivi d'une relance laisse une seule page par session. Les deux textes approuvés y figurent. Une question cite les sessions accessibles, refuse les secrets MJ ou d'une autre campagne et signale les lacunes. Les fiches existantes exigent une validation humaine. |
| 6. Exploitation et portabilité | À faire | Installation documentée et exécution native vérifiées sur Windows. Installation et tests sur Linux, rétention, sauvegarde/restauration et reprise des travaux validées. |

Pour le prototype, conserver versions exactes, durée, liste des scénarios, état DAVE et résultats d'écoute/décodage. Si l'audio manque, se corrompt ou se mélange, documenter le résultat et évaluer un autre adaptateur avec le même protocole de test.

Essai Windows du 1er décembre 2026 : prise solo sous DAVE exportée et reconnue par le participant, phrase intelligible jusqu’au bout. Une deuxième prise de 53,04 s avec un participant et un bot de lecture a produit deux pistes distinctes sous DAVE. Le participant a confirmé la séparation à l’écoute, y compris pendant environ 6 s de chevauchement. Restent à tester en salon deux microphones humains, la synchronisation sur un signal commun, les pauses et retraits, les arrivées et départs, la reconnexion et la récupération après arrêt brutal.

Le bouton Terminer enchaîne la fermeture des pistes, leur export et la transcription locale. Le parcours de traitement a été vérifié sur une copie de prise à deux sources avec un échec provoqué puis une relance. La recette complète avec le nouveau bouton reste à vérifier en salon.

Génération locale : premier brouillon relançable à partir du transcript avec profil par campagne et classification des répliques. La fidélité sur une partie longue reste à évaluer.

Régie vocale disponible. Recette en salon à confirmer sur deux clients Discord : rejoindre en pause, observer la prise et les compteurs, retirer un accord, reprendre, terminer et rejoindre une nouvelle session.

Essai accéléré du 3 décembre 2026 pour les sessions longues. Sur une horloge simulée de deux heures, 360 000 paquets Opus de 20 ms ont donné 691 200 000 octets PCM sur la piste principale. Une seconde voix rejoint à une heure puis repart. Faster-Whisper sur CUDA retrouve les marqueurs du début, du milieu et de la fin avec les deux identités attendues. La majorité de cette fixture est silencieuse. La tenue de la liaison Discord pendant une partie entière reste à mesurer en salon.

Le bilan de fin de session est disponible dans la régie. Les deux anciennes prises transcrites de Knight servent de contrôle de compatibilité. La régie récupère les paquets complets après arrêt brutal du processus de capture. Une vérification en partie reste prévue.

Un premier atelier de relecture permet d’écouter une réplique, de corriger son texte et de réutiliser la correction dans la chronique. Une graphie et sa variante peuvent être ajoutées au lexique de la campagne depuis la relecture.

La régie génère et permet de valider deux brouillons à partir d’une séance brute ou corrigée. Une correction après génération rend la validation obsolète. La fidélité sur une partie longue reste à mesurer.

La publication Notion des deux textes approuvés est implémentée et vérifiée contre une API simulée. La recette sur une base Notion réelle reste à faire.


---
#TODO :
- vérifier pourquoi encore autant d'erreur dans le dernier transcript de la partie Knight. Voir pour un meilleur model de transcript ?
- faire en sorte que les corrections améliorent le Lexique. Séparer les erreur qui sont lié à vocabulaire spécifique de la campagne, et les erreur de transcript qui comprennent mal le français en géneral. Bouton pour tagger un terme comme étant spécifique à la campagne ?
- continuer d'améliorer le découpage des vocaux, éviter de couper entre des phrases. Regrouper les ligne quand elles se suivent si elles ne sont pas séparé par de long silences. a l'inverse, couper les bloc si ils comportent un long silence / texte non intelligible.
- taguer chaque réplique (possible dès le transcript ?) :
    - Hors-jeu (discussion diverses, remarques HRP, blagues, ...)
    - RP (le joueur incarne le personnage qui parle à la première personne), Action (le joueur décrit une action du personnage)
    - Interaction MJ (le MJ décrit une scène, un joueur pose une question au MJ, ...)
- travailler les instructions de génération de compte rendu
- passer la campagne Knight sous le bot Nilo
- rajouter une description à l'application discord Nilo, + une description visible sous discord
- revoir les messages posté dans le chat discord pour moins spammer
- boutons pour créer une campagne et selectionner son bot sur l'interface, fix bot Nilo sur la campagne générique + simplifier le process de création de campagne. Après le clonage du projet, il faut pouvoir lancer directement, configurer la campagne générique via l'interface, sans àvoir a faire de config à la main
- Page "relire et corriger" : lors du clic sur une ligne, le bloc d'édition doit s'afficher en dessous de la ligne et pas en hautt de la page
- Revoir le design global de la régie. Proposer plusieurs proto de design system a valider avec moi
- faire en sorte que les paramètre de lexicon et aliases ne se retrouvent pas dans le voice.json ?
- port fix, pourquoi avoir choisit de le changer à chaque lancement de la régie ?
- possibilité de choisir plusieurs bot pour une même campagne ?
- dans la page Relire et corriger, permettre de supprimer un bloc
- dans la page Relire et corriger, permettre d'exclure un bloc ou un groupe de bloc de la session (ne sera pas pris en compte dans le résumé)
- Dans l'interface, permettre de choisir le nom de personnage des participant sur discord
- filtrer les segments absurdes, notamment les crédits de sous-titres inventés et les répétitions produites à la place d’un rire
- Dans la page de relecture du transcript, mettre des couleur différentes selons les joueur ou identifier rapidement qui parle
