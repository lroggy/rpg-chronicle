# Essai du prototype vocal

## Préparer le salon

Créer une application Discord dédiée, ajouter son bot au serveur de test et lui accorder Voir le salon, Se connecter et Envoyer des messages dans le chat du salon vocal. Les boutons utilisent ce chat. Activer le mode développeur de Discord pour copier les identifiants. Le responsable doit lui-même rejoindre le vocal. Utiliser un salon privé avec deux personnes et le bot de test comme seuls participants.

Créer `local/campaigns/essai/voice.json` avec `campaign` réglé sur `essai` et `tokenEnv` sur `RPG_DISCORD_TOKEN_EXAMPLE`. Renseigner applicationId, guildId, channelId et operatorId par les ID de l'application, du serveur, du salon vocal et du compte responsable. Le champ campaign détermine le sous-dossier privé sous data/. Renseigner RPG_DISCORD_TOKEN_EXAMPLE dans .env à la racine du dépôt. Garder la valeur sur la machine.

```text
corepack yarn install --immutable
corepack yarn build
corepack yarn voice panel
```

Dans la régie, sélectionner la campagne et le salon, puis cliquer sur **Rejoindre**. Le bot arrive en pause et publie ses boutons. Chaque personne clique sur **Je consens**. Le responsable clique sur **Démarrer / reprendre**. Le bot vérifie la présence d'un code DAVE actif avant le démarrage et pendant la capture. Tout participant peut refuser et suspendre ainsi la prise. Une arrivée ou un départ ordinaire laisse les autres pistes en cours. En mode Discord la nouvelle voix devient enregistrable après son accord. Une reconnexion vocale demande de nouveaux accords. Le bouton **Terminer** clôt la session. En cas d'arrêt du processus, relancer le bot crée une nouvelle session.

## Lecteur YouTube dans Ambiance

Dans le bloc **Ambiance** de la régie, colle l’URL d’une vidéo et clique sur **Lire sur ce PC**. Le lecteur officiel utilise la session YouTube de ton navigateur et la sortie audio habituelle du PC. Certaines vidéos interdisent la lecture intégrée. Le lien sous le lecteur permet de les ouvrir sur YouTube.

Pour autoriser un compte Google dans la régie et y afficher le nom de sa chaîne, active **YouTube Data API v3** dans Google Cloud et crée un client OAuth de type **Application Web**. Ajoute l’URI de redirection exacte `http://127.0.0.1:47831/youtube/oauth/callback` en utilisant le port de la régie si tu l’as modifié. Si l’application OAuth est en mode test, ajoute ton compte à la liste des utilisateurs de test.

Renseigne `RPG_YOUTUBE_CLIENT_ID` et `RPG_YOUTUBE_CLIENT_SECRET` dans le fichier privé `.env`, relance la régie puis clique sur **Autoriser avec Google**. L’autorisation en lecture seule sert uniquement à identifier la chaîne. Pour te connecter au lecteur lui-même, utilise **Ouvrir mon compte sur YouTube** dans le même navigateur. [Règles de l’API YouTube](https://developers.google.com/youtube/terms/developer-policies)

## Diffuser une ambiance dans Discord

Fais rejoindre le salon par le bot sélectionné dans la régie. Il lui faut la permission **Parler** dans ce salon. Ouvre **Ambiance** dans Chrome ou Edge, puis clique sur **Diffuser un onglet sur Discord**. Sélectionne l’onglet où joue un son que tu peux diffuser et coche **Partager l’audio de l’onglet**. Pendant le partage, la lecture locale de cet onglet est coupée et le bot diffuse son audio dans le salon. À l’arrêt du partage, le son de l’onglet revient sur le PC. La régie ne transmet aucune image et ne sauvegarde pas le flux partagé.

Clique sur **Arrêter la diffusion**, arrête le partage dans le navigateur ou ferme l’onglet de la régie pour couper le son côté Discord. La pause de la capture vocale laisse la diffusion en cours. En cas de coupure vocale, lance un nouveau partage après la reconnexion.

Pour valider en conditions réelles, demande à une deuxième personne de confirmer qu’elle entend le son, démarre et mets en pause la capture vocale pendant la lecture, puis vérifie que l’export ne contient aucune piste au nom du bot. Les micros des participants peuvent reprendre le son joué sur leurs haut-parleurs.

## Essayer le navigateur d’ambiance intégré

Relance **RPG-Chronicle.cmd**, puis clique sur **Ouvrir le navigateur d’ambiance** dans la régie. Si l’exécutable Electron manque, son téléchargement démarre au premier clic. Le prototype ouvre YouTube dans une fenêtre séparée à un seul onglet. Le profil de navigation persiste dans `local/ambiance-browser`. Connecte-toi sur la page Google si elle l’autorise, puis ferme et rouvre la fenêtre pour vérifier que ton compte reste connecté. Google peut bloquer la connexion dans un navigateur intégré. [Google](https://support.google.com/accounts/answer/7675428?hl=fr)

Fais rejoindre le salon par le bot, lance une ambiance que tu peux diffuser et clique sur **Diffuser cet onglet sur Discord** dans la fenêtre Electron. L’application sélectionne son onglet automatiquement et coupe sa sortie locale pendant le partage. **Arrêter la diffusion** restitue le son au PC. Vérifie l’écoute dans le salon, puis démarre et mets en pause l’enregistrement depuis la régie pendant la diffusion.

## Écouter et valider

Le terminal affiche le dossier de session. Après la prise, exporter en remplaçant le chemin ci-dessous par celui affiché.

```text
corepack yarn voice export data/essai/ID-DE-SESSION
```

Chaque ID correspond à un fichier .packets contenant les paquets Opus avec leur temps d'arrivée monotone en millisecondes, puis à un WAV mono 48 kHz après export. Importer les WAV à l'origine zéro dans un éditeur multipiste. Les silences préservent les décalages et les pauses. L'export est relançable et signale une fin de paquet tronquée. Le journal events.jsonl conserve les changements de participants, accords, pauses et démarrages. Les données restent privées. Effacer le dossier de test après validation selon l'accord des participants.

1. Avant tout accord puis avec un seul accord, parler et vérifier que le démarrage est refusé et qu'aucune piste n'apparaît.
2. Enregistrer deux phrases reconnaissables en alternance, puis simultanément. Vérifier à l'écoute les deux identités et l'absence de mélange. Avec un signal commun capté simultanément par les deux microphones, mesurer dans les WAV l'écart de début. Objectif provisoire en réseau stable ≤ 250 ms.
3. Prononcer des marqueurs distincts pendant une pause, après un retrait, à l'arrivée d'un participant et lors de la reprise autorisée. Vérifier l'absence de tous les marqueurs interdits. Faire sortir puis revenir une personne et renouveler son accord.
4. Interrompre la connexion du bot, la rétablir, renouveler les accords et refaire une prise. Vérifier les lacunes dans la chronologie. Couper ensuite le processus pendant une prise et exporter les fichiers existants.
5. Conserver un relevé anonymisé avec versions Windows, Node, dépendances, nombre de participants, indices DAVE, durées, attribution, écart mesuré, pauses et éventuels décrochages. La validation humaine de l'écoute conditionne la suite.

La réception utilise les temps d'arrivée locaux, sensibles à la gigue réseau. Une coupure brutale peut perdre les dernières écritures du cache disque. Le relevé des essais en salon figure dans ROADMAP.md.

## Essai avec un bot de lecture

Activer playbackTest (booléen true) dans la configuration locale du test. Le responsable rejoint le vocal avec le bot de lecture, donne son propre accord puis sélectionne le compte du bot dans le menu avant de démarrer. Après le départ puis le retour du bot de lecture, renouveler son autorisation. Utiliser un extrait reconnaissable et parler seul, puis pendant la lecture.

## Accord oral préalable

Avec consentMode réglé sur oral dans la configuration locale, le responsable présent démarre la prise sur la base des accords déjà reçus. Le journal local conserve la liste des présents et le responsable à chaque démarrage. Aucun clic individuel ni autorisation distincte du bot de lecture ne sont nécessaires. Une arrivée ordinaire ouvre la nouvelle piste sous les accords oraux préalables du groupe. Un départ ferme uniquement la piste concernée. Un refus bloque la prise tant que la personne est présente, y compris si elle revient dans la même session. Elle peut annuler son refus avec le bouton prévu. La valeur discord ou un champ absent conserve le fonctionnement par accords individuels.

Après Terminer, le traitement automatique et sa relance sont décrits dans le [guide de transcription](TRANSCRIPTION.md).

## Piloter une session depuis le PC

Sous Windows, **RPG-Chronicle.cmd** ouvre la régie dans le navigateur par défaut. Sous Linux, lancer la même interface depuis le dépôt compilé.

```powershell
corepack yarn voice panel
```

Choisir la campagne et le salon puis **Rejoindre**. Le bot arrive en pause. Le menu présente les salons vocaux autorisés sur le serveur et accessibles au bot. Le champ existant `channelId` désigne le premier salon autorisé. Pour en proposer d’autres, ajouter leurs identifiants dans le tableau facultatif `channelIds` de la configuration locale.

Quand le responsable est présent en vocal et que les accords sont réunis, cliquer sur **Enregistrer**. La durée exclut les pauses. Pour chaque personne présente, la régie montre les données audio reçues depuis le début de la prise, en Kio, et signale une activité récente. Les arrivées et les départs ordinaires laissent la prise active. **Terminer et quitter** ferme les pistes, libère le salon et lance la transcription si de l’audio a été reçu. Garder la fenêtre de lancement ouverte pendant le traitement. Fermer uniquement l’onglet laisse la régie fonctionner. Le lien affiché dans la fenêtre de lancement permet de le rouvrir.

Dans Discord, ouvrir le chat associé au salon vocal. Le panneau du bot affiche **En pause**, **Enregistrement en cours** ou **Capture terminée**. Le bot annonce également les transitions dans le chat et actualise son activité. Chaque participant conserve ses commandes de pause et de retrait.

## Choisir une campagne et vérifier l’écoute

Le choix de campagne reste verrouillé pendant la session et son traitement.

Observer le bot depuis un second client Discord. À son arrivée en pause, le casque doit être barré. Démarrer une prise, vérifier que le casque redevient actif et que le compteur audio avance. Faire une pause, reprendre puis retirer un accord. Le casque doit se barrer à chacune des pauses et le compteur doit rester immobile. Le micro du bot reste coupé pendant la prise.

Dans **Pistes à enregistrer**, décocher un participant coupe immédiatement sa piste individuelle. Le choix reste actif après une pause ou un retour dans le salon, jusqu’à la fin de la session. Pour exclure une source avant même son arrivée, ajouter son identifiant Discord à la liste facultative `excludedParticipantIds` dans le profil vocal de la campagne. Une piste décochée toute la soirée ne produit aucun fichier et aucune réplique dans la transcription. Une exclusion en cours de prise conserve le son déjà enregistré. La sélection agit sur la capture locale, la musique reste audible en vocal.

Après **Terminer et quitter**, la régie affiche le **Bilan de session**. Il indique le temps écoulé jusqu’à la clôture, la durée de capture active, les interruptions consignées et, pour chaque voix, les horodatages du premier et du dernier paquet audio écrit. Ces deux repères incluent les silences intermédiaires. Le bilan signale les fins de piste tronquées et les exclusions journalisées. Pour les anciennes prises, certains noms ou choix d’exclusion peuvent manquer.

Le traitement affiche son étape (export, transcription, écriture du dialogue). **Ouvrir le transcript** affiche le texte dans un onglet local. Hors vocal, choisir une campagne puis une séance dans le bilan permet de consulter son résultat, y compris après redémarrage. Une prise clôturée avec des pistes et sans transcript peut être retraitée depuis ce bilan. Une session interrompue avant sa clôture nécessite encore une récupération séparée.

Après un arrêt brutal, relancer la régie et choisir la campagne. Une prise ouverte par une version qui consigne son processus apparaît comme **Session interrompue** quand ce processus a disparu. Le bilan indique le dernier paquet sauvegardé. Cliquer sur **Récupérer et transcrire** pour exporter les paquets complets puis lancer la transcription. Le journal et les pistes d’origine restent sur le disque. Une fin de paquet tronquée est signalée et écartée lors de l’export.

La récupération est bloquée pendant que le processus de capture est actif. Les anciennes sessions sans clôture et sans identifiant de processus demandent une vérification manuelle. L’audio perdu avant son écriture ne peut pas être reconstitué.
