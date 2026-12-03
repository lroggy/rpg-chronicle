# Cahier des charges

RPG Chronicle tourne sur un ordinateur personnel, sous Windows natif en priorité et sous Linux autant que possible. Il n'y a qu'un hôte actif à la fois sur le dual boot. L'audio est enregistré sur disque pendant la partie, puis traité après la session. Craig, les services externes d'enregistrement et les services IA distants sont exclus. Les intégrations réseau sont Discord, Notion et GitHub pour le développement.

## Campagnes

Une campagne est ajoutée par configuration. Elle a un identifiant unique, des profils nom/avatar/personnalité, des prompts et interactions, un bot et une application Discord distincts avec un token dédié, des serveurs/salons autorisés, ses joueurs/personnages, un lexique, sa mémoire, sa destination Notion, ses réglages de transcription/génération et ses règles de conservation. Chaque bot s'active indépendamment. Une défaillance reste limitée à sa campagne.

Forbidden Lands est la première campagne, généralement le lundi soir. Le bot y jouera un barde médiéval fantastique, avec personnalité définitive à configurer. Knight pourra utiliser une IA futuriste produisant des rapports de mission. Ces profils sont des données de configuration.

## Capture et transcription

Annoncer l'état de la capture. Une arrivée ou un départ ordinaire conserve la prise et les autres pistes. Un refus explicite suspend immédiatement la prise pour tous. Identifier les locuteurs par ID Discord. Enregistrer progressivement des pistes séparées sur une timeline commune, avec pause, reprise, arrivées, départs, reconnexions et récupération après crash. Conserver les entrées nécessaires pour relancer le traitement.

Transcrire en français avec modèle et lexique configurables, accélération GPU lorsque disponible et filtrage VAD conservant les temps d'origine. Produire un JSON horodaté, ordonné et attribué aux locuteurs, y compris les chevauchements.

## Récits et mémoire

Produire un relevé factuel et une chronique narrative distincte. Distinguer les faits joués, hypothèses, intentions non exécutées, échanges de règles et hors-jeu. Rattacher les faits à la transcription et signaler les passages incertains. Traiter les longues sessions en plusieurs lots.

Créer une page Notion par session et publier les deux textes approuvés. Reprendre les échecs sans doublon. Exploiter les anciennes sessions et les fiches de personnages, lieux et intrigues pour répondre aux joueurs à partir des informations qu'ils sont autorisés à voir. Demander une validation humaine avant toute modification d'une fiche existante. Les secrets du MJ restent dans un espace privé distinct, absent des livrables joueurs.

## Une soirée avec la version finale

Le lundi soir, le MJ ouvre RPG Chronicle sur son PC. L’accueil lui présente ses campagnes et la dernière session de chacune. Il choisit Forbidden Lands, retrouve en quelques lignes où la compagnie s’était arrêtée, puis invite Merigall dans le salon vocal. Merigall arrive en pause. Quand la table est prête, le MJ démarre la prise et peut retourner dans Discord pour jouer. Il ne revient dans la régie que si quelque chose demande son attention.

Après la partie, le MJ clique sur **Terminer la session**. Les joueurs peuvent quitter Discord immédiatement. Le lendemain, l’accueil présente un brouillon à relire, avec les quelques passages où un nom, une action ou une révélation demande une décision. Le MJ écoute un extrait, corrige une attribution, lit la chronique et approuve la publication. La semaine suivante, un joueur peut demander à Merigall à qui la compagnie avait confié un objet et retrouver la séance où cette décision a été prise.

Les sections suivantes décrivent la **cible fonctionnelle**. La régie locale, la prise multipiste, la transcription avec lexique et la génération d’un premier brouillon existent au stade du prototype. La recette vocale complète reste ouverte. La gestion simultanée de plusieurs campagnes, l’atelier de relecture, la mémoire interrogeable et la publication Notion font partie des travaux à venir. [Avancement et validations](../ROADMAP.md)

### Préparer une campagne une seule fois

Depuis **Campagnes**, le responsable crée ou importe une configuration. L’assistant lui fait associer l’application Discord de la campagne, vérifier l’identité du bot, choisir les serveurs et salons autorisés, désigner les responsables et tester les permissions utiles. Il règle ensuite la destination Notion, les modèles locaux, le mode de consentement et la conservation des données. Les secrets sont saisis sur le PC et masqués à la réouverture. Une configuration incomplète indique précisément quelle fonction reste indisponible. Une panne de Notion, par exemple, laisse la capture utilisable.

Le MJ peut associer chaque joueur à son compte Discord, à un ou plusieurs personnages et à leurs surnoms. Il entretient un lexique de noms propres, lieux et variantes entendues. Il peut aussi régler le ton des messages du bot et prévisualiser sa voix narrative sur un passage fictif. Il active chaque bot séparément. Deux campagnes utilisant le même nom de personnage gardent chacune leurs fiches, leurs sources et leur historique.

### Piloter la table depuis le PC et Discord

| Moment | Sur le PC du responsable | Pour les participants dans Discord |
|---|---|---|
| Avant la prise | Choisir le salon, rejoindre, donner un titre à la session et vérifier la connexion vocale, les accords et l’espace disque. | Voir le nom du bot, le statut **En pause** et la manière de refuser ou suspendre la prise. |
| Pendant la prise | Voir la durée réellement enregistrée, les personnes présentes, le dernier signal et le volume écrit par piste. Une piste à zéro reste visible. Ajouter un repère de scène en un clic. | Lire **Enregistrement en cours** dans le panneau du salon. L’activité du bot relaie cet état. La signalisation emploie du texte en plus de la couleur. |
| Pause ou incident | Lire la cause, voir depuis quand la prise est suspendue et ce qui permet de reprendre. Les repères temporels conservent la durée de l’interruption. | Voir immédiatement la suspension quand la connexion le permet. Tout participant peut signaler son désaccord. Le responsable peut aussi piloter la pause. |
| Fin de partie | Clôturer les pistes et quitter le vocal. Retrouver la session et son traitement depuis l’accueil. | Voir **Capture terminée**. Le salon est libéré dès la clôture de la capture. |

En mode oral, le responsable atteste les accords déjà recueillis au démarrage. En mode Discord, chacun donne son accord dans le salon. En mode oral, l’accord préalable du groupe couvre aussi ses arrivées tardives. Le bot ouvre leur piste dès leur arrivée et rappelle le moyen de refuser. En mode Discord, les pistes déjà autorisées continuent pendant que le nouvel arrivant donne son accord pour sa propre voix. Un refus exprimé par le bouton suffit, sans justification écrite. Le retour d’une personne dont le refus est encore actif suspend de nouveau la prise. Après un retrait, le refus reste effectif jusqu’à ce que la personne le lève. Après une coupure, la reprise exige une connexion vocale protégée opérationnelle, des accords valides et une action du responsable. La capture écrit progressivement sur disque. Un arrêt brutal laisse une session récupérable avec sa dernière limite connue.

### Passer de quatre heures de jeu à une relecture courte

La bibliothèque conserve chaque séance avec son titre, sa date et son état. Le MJ peut fermer la régie après la prise, puis retrouver à la prochaine ouverture l’étape à reprendre. Une file locale indique si l’export, la transcription, l’extraction des événements ou la rédaction est en attente, en cours ou en échec. Les campagnes se partagent le GPU après leurs prises. Le MJ peut différer un traitement pour jouer sur le même PC. Une relance réutilise les étapes terminées.

Dans **Relire la session**, la transcription française suit l’ordre des échanges. Chaque réplique porte son horodatage, sa piste et le nom du locuteur. Les prises de parole simultanées restent consultables séparément. Cliquer sur une phrase fait écouter l’extrait correspondant. Le MJ peut corriger un mot, réattribuer un rôle ou exclure une piste de lecture externe du récit. L’identité du compte Discord permet d’identifier la voix enregistrée. L’attribution d’une réplique à un personnage précis reste éditable, notamment lorsque le MJ interprète plusieurs PNJ.

Une correction peut rester propre à cette séance ou enrichir le lexique des suivantes. Le texte brut et la version corrigée restent consultables. Le MJ peut relancer la rédaction après une correction, conserver ses retouches et comparer les versions. Les passages incertains, les chevauchements ambigus et les lacunes audio sont accessibles directement depuis la relecture.

### Produire deux textes qui répondent à deux usages

**Le compte-rendu factuel** aide le MJ à préparer la suite. Il présente les événements dans leur ordre, les décisions prises, les conséquences observées et les questions ouvertes. Chaque fait renvoie aux répliques qui le soutiennent. Si quelqu’un dit « On pourrait brûler le pont » et que le groupe traverse ensuite sans autre précision, la traversée apparaît parmi les événements et l’incendie reste une idée évoquée. Une discussion de règles ou une conversation hors jeu garde sa propre catégorie.

**La chronique** donne aux joueurs le plaisir de retrouver leur soirée. Le narrateur reçoit les événements retenus, la mémoire accessible aux joueurs et son profil de voix. Pour Forbidden Lands, Merigall peut raconter comme un barde qui choisit soigneusement ses mots. Le rythme, les images et le point de vue lui appartiennent. Les actes, les dialogues attribués, les motivations et les révélations doivent rester soutenus par les sources approuvées. Pour Knight, les mêmes étapes peuvent aboutir à un rapport de mission rédigé par une IA. Le MJ peut régénérer uniquement le récit après avoir ajusté le ton.

Pour une longue session, le moteur travaille par scènes ou fenêtres horodatées, puis rapproche les événements récurrents en conservant toutes leurs références. Une contradiction entre une séance ancienne et une réplique récente est présentée au MJ avec les deux sources. Une répétition technique peut se clore sans événement de campagne. L’aperçu joueur permet de relire exactement ce qui sera partagé.

### Faire grandir la mémoire sans dévoiler l’envers du décor

| Document du profil de Merigall | Contenu et usage |
|---|---|
| `merigall-voix.md` | Personnalité permanente, style, comportement et motivations que le narrateur peut exprimer devant les joueurs. |
| `mj/secrets-mj.md` | Vérités cachées, objectifs confidentiels et notes de préparation. Seul l’espace privé du MJ peut les consulter. |
| `memoire-campagne.md` | Événements vécus, découvertes et révélations autorisées, avec une référence à la session correspondante. |

Ces noms illustrent la configuration de la campagne. Chaque autre bot choisit ses propres fichiers. Le MJ peut sélectionner une information devenue publique, rédiger ce que les personnages ont effectivement appris, puis approuver son ajout à la mémoire joueurs. Le bot chargé de répondre aux joueurs reçoit uniquement les informations autorisées. Cette restriction s’applique aussi à la recherche des sources, aux titres affichés et aux citations.

Après la séance, le MJ voit les modifications proposées aux fiches de personnages, lieux, objets et intrigues. Chaque proposition présente l’ancienne valeur, le changement suggéré et son origine. Le MJ peut accepter, corriger ou écarter chaque proposition indépendamment de la publication du récit. Une hypothèse formulée plusieurs fois reste une hypothèse tant qu’aucune source approuvée ne la confirme.

### Publier, puis retrouver une réponse en jeu

Depuis l’aperçu, le MJ approuve les versions à publier. La régie indique la campagne et la destination Notion avant l’envoi. Une page de session rassemble le compte-rendu destiné aux joueurs et la chronique. La régie conserve le lien et la version publiée. Une correction approuvée met à jour la même page. Après une interruption réseau, le traitement retrouve une page déjà créée avant de reprendre. Les pistes audio, la transcription brute, les notes de préparation et les brouillons restent sur le PC.

Dans un salon autorisé, un joueur peut poser une question au bot de sa campagne, par exemple « À qui avons-nous promis de rendre la clef ? ». Le bot répond dans sa voix, donne le nom si la promesse est établie et cite la séance ou la fiche accessible où la retrouver. Si deux clefs peuvent correspondre, il demande laquelle. Si les souvenirs autorisés ne permettent pas de trancher, il le dit sans donner d’indice sur les notes privées. Avant la prochaine partie, le MJ peut aussi demander un rappel des engagements en cours et relire leur dernière mention.

### Administrer et récupérer ses données

Le responsable règle par campagne combien de temps conserver l’audio, les transcriptions, les brouillons et les textes approuvés. Avant un nettoyage, il voit le volume libéré et les possibilités de retraitement qui disparaîtront. Il peut exporter les WAV, la transcription structurée en JSON, le dialogue lisible et les récits en Markdown. Une sauvegarde de campagne permet de restaurer les sessions, les corrections, les validations et les liens Notion sur le poste choisi. La documentation précise comment rétablir séparément les secrets locaux. Les données réelles et les sauvegardes restent exclues du dépôt Git.

### Recette de la version finale

- **Une soirée complète.** Depuis le raccourci Windows, rejoindre, enregistrer deux voix, suspendre, reprendre et terminer. Chaque participant peut identifier l’état dans Discord. La relecture retrouve les deux pistes, les chevauchements et les interruptions.
- **Un incident récupérable.** Couper la connexion pendant une prise, puis interrompre un traitement local. La capture signale la lacune, les pistes déjà écrites restent lisibles et le traitement reprend depuis la bibliothèque.
- **Deux campagnes simultanées.** Faire tourner deux bots et provoquer une erreur sur l’un. L’autre poursuit sa session. La recherche d’un même nom dans les deux campagnes ne renvoie que les sources de la campagne interrogée.
- **Un récit vérifiable.** Sur une session longue contenant une rumeur, un projet abandonné et une scène jouée, retrouver chaque preuve depuis le relevé, corriger un nom puis régénérer le récit en conservant la correction.
- **Une révélation maîtrisée.** Interroger le bot sur un fait réservé au MJ. Après révélation en jeu et validation, seule la formulation approuvée devient consultable, avec sa source.
- **Une publication durable.** Simuler une coupure juste après la création d’une page Notion, relancer, puis publier une correction. Vérifier qu’une seule page contient la dernière version approuvée et qu’une restauration locale retrouve son lien.

Dans la régie commune, la campagne sélectionne sa configuration vocale, son bot et sa destination de stockage. En vocal, le bot désactive sa propre écoute à l’arrivée et pendant chaque pause pour rendre son état visible à côté de son nom dans Discord. Le démarrage et la reprise réactivent son écoute.
