# Cahier des charges

RPG Chronicle tourne sur un ordinateur personnel, sous Windows natif en priorité et sous Linux autant que possible. Il n'y a qu'un hôte actif à la fois sur le dual boot. L'audio est enregistré sur disque pendant la partie, puis traité après la session. Craig, les services externes d'enregistrement et les services IA distants sont exclus. Les intégrations réseau sont Discord, Notion et GitHub pour le développement.

## Campagnes

Une campagne est ajoutée par configuration. Elle a un identifiant unique, des profils nom/avatar/personnalité, des prompts et interactions, un bot et une application Discord distincts avec un token dédié, des serveurs/salons autorisés, ses joueurs/personnages, un lexique, sa mémoire, sa destination Notion, ses réglages de transcription/génération et ses règles de conservation. Chaque bot s'active indépendamment. Une défaillance reste limitée à sa campagne.

Forbidden Lands est la première campagne, généralement le lundi soir. Le bot y jouera un barde médiéval fantastique, avec personnalité définitive à configurer. Knight pourra utiliser une IA futuriste produisant des rapports de mission. Ces profils sont des données de configuration.

## Capture et transcription

Annoncer l'état de la capture. Obtenir l'accord explicite avant d'enregistrer et suspendre si un nouvel arrivant n'a pas consenti ou si un accord est retiré. Identifier les locuteurs par ID Discord. Enregistrer progressivement des pistes séparées sur une timeline commune, avec pause, reprise, arrivées, départs, reconnexions et récupération après crash. Conserver les entrées nécessaires pour relancer le traitement.

Transcrire en français avec modèle et lexique configurables, accélération GPU lorsque disponible et filtrage VAD conservant les temps d'origine. Produire un JSON horodaté, ordonné et attribué aux locuteurs, y compris les chevauchements.

## Récits et mémoire

Produire un relevé factuel et une chronique narrative distincte. Distinguer les faits joués, hypothèses, intentions non exécutées, échanges de règles et hors-jeu. Rattacher les faits à la transcription et signaler les passages incertains. Traiter les longues sessions en plusieurs lots.

Créer une page Notion par session et publier les deux textes approuvés. Reprendre les échecs sans doublon. Exploiter les anciennes sessions et les fiches de personnages, lieux et intrigues pour répondre aux joueurs à partir des informations qu'ils sont autorisés à voir. Demander une validation humaine avant toute modification d'une fiche existante. Les secrets du MJ restent dans un espace privé distinct, absent des livrables joueurs.
