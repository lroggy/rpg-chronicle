# Changelog

## Non publié

- Fenêtre dédiée pour créer une campagne ou configurer Nilo et icône RPG Chronicle pour les fenêtres Windows.

- Profils de campagne consolidés dans `campaign.json`, avec salons vocaux et textuels, bots, dés et participants.

- Transcription locale avec contexte borné, reprise des passages suspects et conservation des sorties Whisper brutes.

- Réserve de 1,5 s pour la diffusion Discord, fondu progressif en cas d’épuisement et diagnostic dans la régie.

- Panneau Discord de jets Knight avec formulaires, commandes slash, historique local par campagne et emojis à cadre argenté pour les faces paires.

- Curseur d’intensité du fondu dans Ambiance, de la transition immédiate à 4 s par phase.

- Sources web HTTPS dans Ambiance, y compris les pages de lecture Suno, Notion et Spotify et les liens audio directs.

- Fondu de sortie et d’entrée lors des changements de morceau depuis la régie.

- Curseur de volume d’Ambiance pour l’écoute YouTube locale et la diffusion Discord.

- Encodage Opus de la musique Discord à 128 kbit/s en stéréo, avec désactivation demandée des traitements vocaux sur la capture d’onglet.

- Édition de la bibliothèque musicale depuis Ambiance avec ajout, modification et suppression.

- Bibliothèque musicale par campagne dans Ambiance, avec dossiers repliables et ouverture des liens YouTube dans le lecteur intégré.

- Relecture, textes brut et corrigé, comptes-rendus et mémoire de campagne ouverts dans des fenêtres Electron.

- Message d’attente dans Ambiance quand le bot est seul ou que Discord prépare la connexion chiffrée.

- Navigateur d’ambiance intégré à la régie dans un bloc pleine largeur qui peut être replié pendant la diffusion Discord.

- Coupure automatique du son local de l’onglet pendant sa diffusion sur Discord.

- Bloc IA locale et GPU dans la régie, avec modèles Ollama chargés, avancement de Whisper et mesures NVIDIA.

- Export corrigé sans horodatages, mis à jour dans le dossier de la séance à chaque correction enregistrée.

- Recherche locale dans les comptes-rendus factuels validés, avec lien vers leur séance source.

- Pagination synchronisée en haut et en bas de la page de relecture.

- Blocs de dialogue repliables dans la relecture, avec accès aux fragments et à leurs corrections.

- Thème Studio partagé par la régie, la relecture, le dialogue horodaté et les comptes-rendus.
- Regroupement plus souple dans le dialogue et rapprochement des fragments de phrases inachevées lors des nouvelles transcriptions.

- Repli de l’éditeur au second clic et sélection par plage avec Maj + clic dans la relecture.

- Relecture structurée par tours de parole, avec correction et écoute séparées pour chaque segment.

- Liste de bots nommés et choix du bot par défaut dans chaque profil vocal.

- Design Studio pour la régie vocale, avec capture et pistes côte à côte sur grand écran et bilan en pleine largeur.

- Configuration locale de la session générique et création de campagnes dans la régie, avec choix du bot et édition des rôles et personnages des participants.
- Relecture sous la réplique, couleurs par piste, étiquettes, exclusions groupées et restauration des répliques supprimées.
- Lexiques de campagne et de français général séparés, détection de crédits parasites et découpage des répliques autour des silences longs.
- Port local fixe configurable et réduction des messages Discord lors de la capture.
- Initialisation automatique des dépendances et de la compilation au premier lancement Windows.

- Initialisation du socle Node.js, TypeScript, Yarn, ESLint et Jest.
- Ajout des instructions de reprise, du cahier des charges, de l'architecture multicampagne, des décisions, de l'installation Windows et des critères d'acceptation.
- Extension des exclusions Git aux secrets, configurations privées et données de campagne.
- Prototype vocal à consentement unanime, capture Opus multipiste et export WAV local relançable.
- Ajout du mode de test avec autorisation explicite de la piste du bot de lecture.
- Mode de consentement oral préalable configurable par campagne, avec maintien du retrait individuel.
- Transcription française locale hors session avec Faster-Whisper sur CUDA, lexique par campagne et export JSON chronologique.
- Fin de session Discord avec export et transcription automatiques, dialogue local lisible et relance sur échec.
- Lexique de campagne avec variantes orthographiques et première chronique locale sourcée, proposée au MJ pour relecture.

- Ajout de la régie vocale locale, des compteurs audio par participant et du panneau d’état actualisé dans Discord.

- Capture continue pendant les arrivées et départs ordinaires, avec ajout des nouvelles pistes selon le mode de consentement. Transcription des longues pistes en fenêtres bornées de cinq minutes.

- Lanceur graphique commun avec sélection de campagne et de bot. Le bot rejoint le vocal avec l’écoute désactivée et rétablit cet état à chaque pause.

- Sélection des pistes individuelles dans la régie et exclusions initiales configurables par campagne pour les bots de musique.

- Bilan de capture dans la régie avec historique par campagne, plages d’activité des pistes, progression par étape, consultation du transcript et relance du traitement des prises clôturées.

- Récupération et transcription depuis la régie des prises interrompues dont le processus de capture est arrêté.

- Relecture locale des répliques avec extraits audio par locuteur, corrections réversibles et prise en compte dans la chronique.

- Regroupement des fragments contigus d’un même locuteur dans le dialogue lisible.

- Ajout des graphies et variantes mal transcrites au lexique local de la campagne depuis la page de relecture.

- Lanceur Windows unique pour toutes les campagnes. Retrait du démarrage par profil et de l’ancien programme de vérification du socle.

- Profil générique Nilo fourni au premier démarrage, avec sa voix, son avatar et sa bannière.

- Génération locale et validation indépendante du compte-rendu factuel et de la chronique dans la régie, avec des liens vers les répliques sources.

- Sauvegarde des lots et des passages de chronique pour reprendre après une interruption.

- Publication manuelle des comptes-rendus validés dans Notion, avec identification stable de la page de séance et reprise après une réponse de création incertaine.
