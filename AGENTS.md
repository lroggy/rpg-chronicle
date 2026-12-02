# Instructions pour Codex

Lire README.md, ROADMAP.md, docs/PROJECT.md, docs/ARCHITECTURE.md, docs/DECISIONS.md et docs/WINDOWS_SETUP.md à la reprise. Consulter la roadmap pour les essais vocaux encore ouverts. La réception multipiste sous DAVE a été validée à l’écoute et le travail de transcription locale est engagé à la demande du propriétaire.

- Privilégier Windows natif et garder le code portable sous Linux. Séparer logique métier et adaptateurs. Maintenir un moteur générique et une configuration par campagne.
- Utiliser des branches de fonctionnalité et des Conventional Commits. Exécuter yarn lint, yarn build et yarn test avant chaque commit. Mettre à jour la documentation, les décisions et la roadmap selon les changements.
- Présenter les modifications importantes. Proposer les push, interdire les force-push et demander validation avant toute fusion.
- Utiliser uniquement des fixtures synthétiques. Avant de commiter, inspecter l'index. Garder hors Git les secrets, identifiants réels, fichiers locaux et données de campagne. Ne jamais afficher de token dans les logs.
- Exiger et enregistrer l'accord explicite des participants avant toute capture. Isoler les campagnes et réserver les secrets du MJ à un circuit privé. Traiter l'audio et le texte localement. Notion ne reçoit que les livrables joueurs approuvés.
- La campagne privée accepte un accord oral préalable consigné par le responsable au démarrage. Respecter le mode de consentement configuré par campagne.
