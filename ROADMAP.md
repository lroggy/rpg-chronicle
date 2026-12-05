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
## Améliorations de la régie

- [ ] Comparer Small et Medium sur une séance Knight relue. Les deux modèles ont été comparés sur GPU avec un [échantillon synthétique](docs/TRANSCRIPTION.md#comparatif-whisper-small-et-medium-sous-windows).
- [x] Séparer les corrections de français général et les graphies de campagne. Les lexiques sont stockés en dehors de `voice.json` et les anciens champs restent lisibles.
- [x] Regrouper les fragments proches d’une même voix et couper une réplique autour d’un silence long repéré dans les horodatages des mots.
- [x] Étiqueter les répliques à la relecture. Hors-jeu, parole en personnage, action, interaction MJ et règles alimentent la génération.
- [x] Renforcer les instructions du compte-rendu sur les faits établis, les déclarations, les intentions et les passages incertains.
- [x] Sélectionner Nilo par défaut pour Knight et vérifier l’accès au salon auprès de Discord.
- [x] Renseigner la description de l’application Discord de Nilo.
- [x] Réduire les messages de capture en réutilisant le panneau d’état et en supprimant les rappels d’arrivée redondants.
- [x] Créer des campagnes et configurer le profil générique depuis la régie après installation. Nilo est l’identité Discord de la session générique.
- [x] Choisir par nom parmi les bots déclarés dans le profil de chaque campagne pour la prise suivante.
- [x] Ouvrir l’éditeur sous la réplique et distinguer les pistes par leur couleur.
- [x] Présenter la relecture par tours de parole et conserver l’édition et l’écoute de chaque segment.
- [x] Supprimer une réplique avec restauration possible. Exclure une réplique ou une sélection de la génération.
- [x] Associer les participants en vocal à leurs personnages depuis la régie.
- [x] Proposer une adresse locale stable, avec port substituable en cas de conflit.
- [x] Adopter le design Studio pour la régie vocale à la suite du choix parmi les [trois prototypes](docs/regie-designs.html).
- [x] Appliquer Studio à la relecture, au dialogue horodaté et aux comptes-rendus.
- [x] Donner la priorité aux fins de phrase lors du regroupement et recoller les fragments compatibles lors des nouvelles transcriptions.
- [x] Écarter les crédits de sous-titres probables de la génération et signaler les répétitions à vérifier.
