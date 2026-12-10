# Décisions architecturales

## Profils de campagne consolidés

`campaign.json` rassemble les réglages de la régie, des intégrations et des traitements. Les identifiants des salons sont classés par usage, et le salon des dés est déclaré dans `channels.text.dice`. Le profil garde les références aux jetons. Les contenus de campagne et les données de séance conservent leurs fichiers. Les anciens formats sont lus pendant la transition, et la migration archive les sources avant leur retrait. [Format et migration](CAMPAIGNS.md)

## Transcription · Contexte borné et conservation des sorties Whisper

Le catalogue sert à repérer les variantes et les suites anormales. Le moteur reçoit uniquement les indices choisis au niveau de la séance, de la campagne ou du système, dans un budget de tokens. Une seconde passe bornée sur la même piste peut départager une anomalie. La sortie JSON publiée pointe vers un journal brut immuable propre à l’exécution, qui conserve les premiers décodages, les reprises et leurs scores. Les corrections humaines continuent à être stockées séparément. [Constats et mesures](TRANSCRIPTION_QUALITY.md)

État des vérifications au 1er décembre 2026.

## ADR 001 — Socle Node restreint

Node.js 24 LTS (24.22.3 vérifié), Yarn 4.19.0 avec résolution verrouillée et node_modules, TypeScript 5.9.3, ESLint 10.16.0, typescript-eslint 8.74.0 et Jest 30.5.2. Node 26 est aussi LTS selon le calendrier officiel. La branche 24 correspond au runtime vérifié et satisfait les exigences de Discord Voice. TypeScript 5.9 reste dans la plage déclarée par typescript-eslint, qui exclut TypeScript 7. Le test Jest exécute le JavaScript compilé. Démarrer avec des modules TypeScript simples. NestJS, disponible en 12.6.3 sur npm à la vérification, est différé tant que l'assemblage des processus et adaptateurs ne l'exige pas. [Calendrier Node.js](https://github.com/nodejs/Release) · [Yarn et Corepack](https://yarnpkg.com/corepack) · [Compatibilité NestJS](https://docs.nestjs.com/faq/versions)

## ADR 002 — Réception Discord à valider

Tester d'abord discord.js 14.28.1 et @discordjs/voice 0.19.2 (Node >=22.12) dont la dépendance @snazzah/davey est déclarée en ^0.1.9. Un essai hors dépôt sous Windows x64 a chargé @snazzah/davey 0.1.12 et son export natif DAVESession avec Node 24.22.3. Verrouiller cette combinaison au prototype et vérifier la réception réelle en salon. Le code de VoiceReceiver déchiffre et expose les paquets par utilisateur, tandis que la réception n'est pas documentée par Discord. Le changelog 0.19.2 apporte des corrections de paquets, et des tickets rapportent des déchiffrements en échec sur des versions antérieures. Le passage de l'état Ready et les événements de parole seuls sont insuffisants. DAVE est obligatoire selon Discord. [Annonce Discord](https://discord.com/blog/bringing-dave-to-all-discord-platforms) · [Bibliothèque Voice](https://discordjs.dev/docs/packages/voice/main) · [Changelog](https://github.com/discordjs/discord.js/blob/main/packages/voice/CHANGELOG.md) · [Échec documenté](https://github.com/discordjs/discord.js/issues/11419)

Pycord est une piste secondaire. La version publiée relevée est 2.8.1 et sa PR de réception DAVE #3159 est ouverte et non fusionnée à la vérification. L'extension discord-ext-voice-recv suit également un correctif dédié. Évaluer une version maintenue et reproductible avec les mêmes tests si le premier candidat échoue. [Pycord](https://github.com/Pycord-Development/pycord/pull/3159) · [discord-ext-voice-recv](https://github.com/imayhaveborkedit/discord-ext-voice-recv/pull/54)

## ADR 003 — Traitement local et stockage

Python 3.12 x64 comme cible initiale, Faster-Whisper 1.2.1 et CTranslate2 4.9.1 comme candidats relevés. Vérifier la roue Windows, le runtime CUDA 12 compatible Blackwell (12.8 ou plus récent dans la branche 12) et les DLL cuBLAS/cuDNN requises par la roue. Démarrer le test en float16 sur un échantillon français et vérifier l'activité GPU. Tester FFmpeg/ffprobe pour le contrôle des pistes et la préparation hors capture. Faster-Whisper utilise PyAV pour le décodage. Ollama local sur loopback, cloud désactivé, modèle quantifié choisi après mesure sur la VRAM disponible. [Faster-Whisper](https://github.com/SYSTRAN/faster-whisper) · [CTranslate2](https://github.com/OpenNMT/CTranslate2/releases) · [FFmpeg](https://ffmpeg.org/download.html) · [Ollama](https://docs.ollama.com/gpu)

SQLite par campagne, avec node:sqlite à évaluer en premier pour réduire les dépendances natives. Notion via un adaptateur local et un token par destination, version de protocole épinglée à l'intégration selon la documentation. @notionhq/client 5.33.0 relevé comme candidat. [API Notion](https://developers.notion.com/reference/post-page)

## ADR 004 — Format du prototype vocal

Conserver par participant un flux de paquets Opus avec en-tête de six octets (millisecondes uint32 et longueur uint16 en little endian). Un worker utilise OpusScript pour mesurer le niveau sonore pendant la session. Cette mesure est indépendante de la sauvegarde des paquets. Après la prise, OpusScript sert aussi à l’export WAV. Chaque paquet complet reste exploitable après interruption.

## ADR 005 — Adresse de la régie

La régie écoute uniquement sur `127.0.0.1`, avec le port fixe `47831` et une surcharge par `RPG_PANEL_PORT`. Le port dynamique d’origine évitait les conflits pour les lancements simultanés. Il sert encore aux tests isolés.

## ADR 006 — Navigateur d’ambiance dans la régie Electron

Une fenêtre Electron héberge la régie locale et un onglet YouTube dans deux vues sandboxées. L’onglet occupe le bloc Ambiance et reste chargé quand le bloc se replie. Seule la régie peut demander sa capture audio, via un clic. Le PCM est transmis au bot déjà connecté par l’API locale. Le profil de navigation réside sous `local/ambiance-browser` et reste hors Git. [Vues Electron](https://www.electronjs.org/docs/latest/api/web-contents-view) · [Capture audio dans Electron](https://www.electronjs.org/docs/latest/api/session#sessetdisplaymediarequesthandlerhandler-opts)
