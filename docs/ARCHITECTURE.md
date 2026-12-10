# Architecture technique proposée

## Processus et données

Un superviseur local charge une configuration validée par campagne et lance le même exécutable Node.js dans un processus enfant distinct pour chaque campagne active. Chaque enfant reçoit uniquement sa configuration et ses références/valeurs secrètes. Ne pas hériter de tout l'environnement du parent. Lancer chaque enfant avec son client Discord, ses journaux et ses répertoires propres. Une configuration invalide ou un arrêt enfant est signalé, avec reprise à délai croissant quand approprié. Le superviseur maintient les autres enfants actifs.

Le schéma de configuration couvre identité et activation, application et références de secrets, listes Discord autorisées, identité visuelle et messages, prompts, joueurs et personnages, lexique, destination Notion, modèles/paramètres et conservation. Valider notamment les doublons d'identité ou de racine, les chemins hors racine et les liens symboliques/jonctions qui contournent l'isolation. Le prototype utilise une seule configuration fictive sans présumer du profil des campagnes.

Chaque campagne a une racine privée et sa propre base SQLite pour sessions, consentements, états et mémoire joueurs. Le stockage privé MJ est distinct, sous des accès système séparés ou équivalents, hors du processus des bots joueurs. Les entrées non relues sont elles-mêmes privées. Les processus enfants protègent contre les pannes. Les accès au système de fichiers et le périmètre des services déterminent la protection des données. Tester ces frontières explicitement.

### Arborescence locale actuelle

`local/campaigns/<campagne>/` regroupe le profil vocal, les textes autorisés pour la chronique et les notes de préparation de la même campagne. Les notes confidentielles et leurs archives se trouvent dans `local/campaigns/<campagne>/mj/`. Le générateur de chronique charge uniquement le fichier de voix configuré directement à la racine du profil. Il refuse les chemins imbriqués et indirects. Le sous-dossier `mj/` reste hors des entrées du bot et des livrables joueurs.

L’ensemble de `local/` est exclu de Git. Cette disposition fournit une séparation dans le chargement actuel. L’isolation par droits système mentionnée plus haut reste à mettre en place si un service MJ est ajouté. Les captures et sorties de traitement se trouvent sous `data/<campagne>/`.

La régie actuelle pilote une connexion vocale à la fois. Le [profil de campagne](CAMPAIGNS.md) rassemble les salons, bots, participants et options de traitement dans `campaign.json`. Le module `src/campaign/profile.ts` résout les anciens formats et normalise les salons. Le bot choisi utilise les autorisations et le répertoire de la campagne sélectionnée. L’identité générique de Nilo est fournie avec le dépôt et peut être configurée pour une application Discord propre à l’installation.

Les catalogues du système, de la campagne et de la séance aident à diagnostiquer les décodages. Seuls les indices déclarés explicitement sont transmis à Whisper. Le dossier privé de la séance conserve les réponses brutes de chaque exécution, ainsi que les corrections humaines et les exclusions de relecture. La génération utilise les répliques incluses. [Pipeline de transcription](TRANSCRIPTION.md)


## Dés Discord

Le panneau de dés Knight utilise une connexion Discord dédiée aux interactions textuelles, ouverte avec la régie pour les profils ayant activé `dice`. Son moteur et son historique local sont indépendants du vocal. Le traitement associe le jet à la séance active de la même campagne. Les événements JSON par interaction conservent les valeurs jouées avant la publication dans Discord.

## Capture

L'adaptateur Discord reçoit des paquets Opus par utilisateur consenti. Écrire des fragments bornés, décodables avec leurs métadonnées et finalisés progressivement. Garder un journal de session avec une origine UTC pour l'audit et une horloge monotone pour les décalages. Vérifier si l'adaptateur expose des temps RTP utilisables. À défaut, mesurer les limites d'une timeline basée sur l'arrivée et enregistrer les lacunes. À la reconnexion, ouvrir une nouvelle époque de transport reliée à la même session. Après crash, récupérer les fragments terminés et signaler les intervalles incomplets. FFmpeg intervient hors capture pour lire et vérifier les pistes.

Séparer l'autorisation de commande, l'accord des personnes et l'état de capture. Actualiser les pistes individuellement à l’arrivée et au départ. En mode oral appliquer les accords préalables du groupe aux arrivées. En mode Discord attendre l’accord individuel avant d’écrire la nouvelle piste. Un refus explicite suspend toute la capture. Publier l'état au départ, en pause, à la reprise et à l'arrêt. Arrêter la capture si le statut vocal ou les consentements deviennent inconnus.

## Traitements après session

Une file persistante par campagne suit transcription, extraction factuelle, rédaction, validation et publication. L'ordonnancement global donne un seul traitement GPU à la fois et le worker reçoit un travail borné à une campagne. Les sorties versionnées sont écrites en temporaire puis finalisées avant l'avancement d'état. Une reprise conserve les étapes déjà terminées.

Un worker Python transcrit les pistes indépendamment. L'export inclut version du schéma, session, locuteur, début et fin relatifs, texte et provenance du fragment. La VAD conserve le repère temporel d'origine. L'adaptateur Ollama, local uniquement, traite des fenêtres avec recouvrement contrôlé, fusionne les faits dédoublonnés et produit deux livrables. Les références aux segments survivent à la fusion. Le modèle narratif reçoit le relevé approuvé et des connaissances autorisées.

SQLite conserve les IDs Notion et une clé de session stable. L'adaptateur sérialise la création pour une session et réconcilie la destination avec une propriété Session ID après un résultat ambigu avant toute nouvelle création. Une page créée est ensuite mise à jour par son ID. L'intégration Notion par campagne accède seulement à sa destination joueurs. Les réponses et publications utilisent une projection approuvée de la mémoire, avec vérification d'accès avant récupération. Les propositions de mise à jour de fiches passent par une file de validation humaine.

La première recherche locale de mémoire consulte les séances de la campagne choisie et utilise uniquement le texte factuel dont la validation correspond à la transcription actuelle. Les résultats renvoient à leur séance source. La recherche est lexicale et s’exécute dans la régie locale.
