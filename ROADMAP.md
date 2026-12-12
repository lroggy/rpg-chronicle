# Roadmap

## Qualité de transcription

- [x] Conserver les sorties brutes et les scores Whisper, limiter les indices et réécouter les passages suspects.
- [x] Comparer les réglages de Forbidden Lands sur huit extraits, dont deux lectures. [Mesures et protocole](docs/TRANSCRIPTION_QUALITY.md)
- [x] Comparer les indices Whisper sur des extraits de Knight et journaliser les corrections orthographiques ciblées. [Mesures Knight](docs/TRANSCRIPTION_QUALITY.md#validation-ciblée-sur-knight)
- [ ] Valider le nouveau pipeline sur une séance entière.

## Diffusion d’ambiance

- [x] Accepter les sources web HTTPS et régler la durée du fondu entre les morceaux.
- [x] Ajouter une réserve de 1,5 s, le fondu en cas d’épuisement et des diagnostics visibles dans la régie.
- [x] Réorganiser la bibliothèque depuis chaque ligne, filtrer les pistes et les dossiers, mémoriser les durées disponibles.
- [ ] Écouter une diffusion Discord en conditions réelles avec le nouveau tampon.

| Jalon | État | Critères d'acceptation |
|---|---|---|
| 0. Socle local | Vérifié sous Windows | Installation immuable, lint, compilation et test de la régie compilée réussis. Documentation et exclusions vérifiées. |
| 1. Prototype vocal DAVE | Réception à deux sources validée sous Windows, essais de robustesse ouverts | Dans un salon Discord privé sous Windows, le bot négocie DAVE et deux volontaires consentants obtiennent chacun une piste Opus lisible et attribuée au bon ID. Deux prises, incluant paroles simultanées, arrivée/départ et reconnexion, gardent leurs pistes et repères. Pause et refus produisent zéro audio concerné. Mesurer l'écart de synchronisation sur un signal commun (objectif provisoire 250 ms maximum en réseau stable) et noter les pertes/décrochages. Conserver un relevé de test sans audio réel ni identifiants dans Git. Faire valider le résultat avant le jalon 2. |
| 2. Enregistrement multicampagne | À faire après validation DAVE | Deux bots issus du même code tournent en parallèle avec des configurations distinctes. Désactiver ou faire tomber l'un laisse l'autre actif. Vérifier les refus hors périmètre, retraits d'accord, reconnexions, écritures progressives et récupération après arrêt forcé. Tester le cloisonnement stockage, secrets et accès système. |
| 3. Transcription locale | Premier essai CUDA réussi sur prises solo et duo, qualité à relire | Un échantillon français consenti produit du JSON segmenté, daté, attribué et trié, avec chevauchements conservés. Une relance à partir des pistes ne nécessite pas Discord. Le lexique est configurable. Une inférence CTranslate2 sur le GPU de l'hôte est mesurée. |
| 4. Compte-rendu et chronique | À faire | Une session longue dépasse le contexte d'une requête et fournit deux livrables distincts. Un jeu annoté teste faits, hypothèses, intentions, règles et hors-jeu. Les faits renvoient à leur source et les incertitudes sont visibles. |
| 5. Notion et mémoire | Publication testée en simulation, recherche locale des faits validés | Un timeout après création suivi d'une relance laisse une seule page par session. Les deux textes approuvés y figurent. Une question cite les sessions accessibles, refuse les secrets MJ ou d'une autre campagne et signale les lacunes. Les fiches existantes exigent une validation humaine. |
| 6. Exploitation et portabilité | À faire | Installation documentée et exécution native vérifiées sur Windows. Installation et tests sur Linux, rétention, sauvegarde/restauration et reprise des travaux validées. |

Pour le prototype, conserver versions exactes, durée, liste des scénarios, état DAVE et résultats d'écoute/décodage. Si l'audio manque, se corrompt ou se mélange, documenter le résultat et évaluer un autre adaptateur avec le même protocole de test.

Essai Windows du 1er décembre 2026 : prise solo sous DAVE exportée et reconnue par le participant, phrase intelligible jusqu’au bout. Une deuxième prise de 53,04 s avec un participant et un bot de lecture a produit deux pistes distinctes sous DAVE. Le participant a confirmé la séparation à l’écoute, y compris pendant environ 6 s de chevauchement. Restent à tester en salon deux microphones humains, la synchronisation sur un signal commun, les pauses et retraits, les arrivées et départs, la reconnexion et la récupération après arrêt brutal.

Le bouton Terminer enchaîne la fermeture des pistes, leur export et la transcription locale. Le parcours de traitement a été vérifié sur une copie de prise à deux sources avec un échec provoqué puis une relance. La recette complète avec le nouveau bouton reste à vérifier en salon.

Génération locale : premier brouillon relançable à partir du transcript avec profil par campagne et classification des répliques. La fidélité sur une partie longue reste à évaluer.

Régie vocale disponible. Recette en salon à confirmer sur deux clients Discord : rejoindre en pause, observer la prise et les compteurs, retirer un accord, reprendre, terminer et rejoindre une nouvelle session.

Navigateur d’ambiance à un onglet disponible en prototype Windows. Valider la connexion YouTube et sa persistance au redémarrage, puis confirmer dans Discord l’écoute sans doublon local pendant l’enregistrement des voix. Les onglets multiples et leur mixage suivent cette recette.

Essai accéléré du 3 décembre 2026 pour les sessions longues. Sur une horloge simulée de deux heures, 360 000 paquets Opus de 20 ms ont donné 691 200 000 octets PCM sur la piste principale. Une seconde voix rejoint à une heure puis repart. Faster-Whisper sur CUDA retrouve les marqueurs du début, du milieu et de la fin avec les deux identités attendues. La majorité de cette fixture est silencieuse. La tenue de la liaison Discord pendant une partie entière reste à mesurer en salon.

Le bilan de fin de session est disponible dans la régie. Les deux anciennes prises transcrites de Knight servent de contrôle de compatibilité. La régie récupère les paquets complets après arrêt brutal du processus de capture. Une vérification en partie reste prévue.

Un premier atelier de relecture permet d’écouter une réplique, de corriger son texte et de réutiliser la correction dans la chronique. Une graphie et sa variante peuvent être ajoutées au lexique de la campagne depuis la relecture.

La régie génère et permet de valider deux brouillons à partir d’une séance brute ou corrigée. Une correction après génération rend la validation obsolète. La fidélité sur une partie longue reste à mesurer.

La publication Notion des deux textes approuvés est implémentée et vérifiée contre une API simulée. La recette sur une base Notion réelle reste à faire.

La régie permet de rechercher des mots-clés dans les comptes-rendus factuels validés d’une campagne et d’ouvrir les séances sources. La prochaine étape est d’utiliser ces sources pour répondre à une question avec citations, puis de définir les autorisations côté Discord.



## Dés Knight

- [x] Implémenter les tests de caractéristiques, dégâts, violence et dés libres, avec un historique privé par campagne.
- [x] Publier le panneau Discord, vérifier sa réutilisation au redémarrage et installer les emojis à cadre argenté. [Activation et critères de recette](docs/KNIGHT_DICE.md)
- [x] Choisir le salon et republier le panneau depuis la régie.
- [ ] Vérifier les lancers simultanés avec deux joueurs sur le serveur Discord.

## À étudier

- [ ] Ajouter d’autres systèmes de dés par campagne et étudier le déclenchement vocal des lancers.

## Capture et relecture

- [x] File « À vérifier » avec motif, écoute et validation conservée.
- [x] Repères de séance horodatés, accessibles depuis le bilan et la relecture.
- [x] Retranscription ciblée avec indice facultatif et comparaison avant validation.
- [x] Éditeur de lexique par campagne avec aperçu des indices et essai des corrections.
- [x] Contrôle des pistes avec état de réception, exclusion et dernier paquet reçu.
- [x] Liens par fait vers les répliques et les extraits qui le justifient.
- [ ] Valider les repères et le contrôle des pistes pendant une prise Discord réelle.
