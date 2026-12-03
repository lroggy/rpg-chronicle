# Nilo

**Session générique** apparaît dans la régie même si aucune campagne locale n’existe. Le profil de base, la voix du conteur et les visuels sont fournis dans le dépôt. Chaque installation configure le bot Discord de Nilo et ses propres salons. Les pistes, les transcriptions et les chroniques restent locales dans `data/generique/`.

## Activer le vocal

1. Crée une application nommée **Nilo** dans le portail Discord. Dans **Bot**, ajoute [l’avatar](../profiles/generique/avatar.png) et [la bannière](../profiles/generique/banner.png). Conserve le jeton du bot dans le fichier local `.env` sous `RPG_DISCORD_TOKEN_GENERIC`. Nilo utilise un jeton distinct.
2. Installe l’application sur le serveur en autorisant **Voir le salon**, **Se connecter** et **Envoyer des messages** dans le chat vocal. [Documentation Discord](https://docs.discord.com/developers/quick-start/getting-started)
3. Dans les **Informations générales** de l’application Discord, copie **Application ID** et renseigne `applicationId` dans le fichier versionné `profiles/generique/voice.json`. Cet identifiant public est commun aux installations de ce bot.
4. Copie le profil vers `local/campaigns/generique/voice.json` et renseigne `guildId`, `channelId` et `operatorId` uniquement dans cette copie. L’identifiant d’application est lu depuis le profil versionné. Le mode de consentement fourni demande l’accord de chaque participant dans Discord.
5. Redémarre la régie et choisis **Session générique**. Configure le port ou le modèle Ollama local dans la copie privée si nécessaire pour la chronique.

Les profils personnels et la configuration opérationnelle de Nilo se trouvent sous `local/`, exclu de Git. La [voix intégrée](../profiles/generique/voix.md) est utilisée pour la chronique générique. Le lexique de cette installation, lorsqu’il est enrichi depuis la relecture, reste dans la copie privée.

## Visuels

Générés avec l’outil d’images intégré. Le portrait carré montre Nilo de trois quarts, avec des boucles brunes, un sourire discret et une broche boussole ambrée. La bannière reprend ce personnage assis devant des dés, avec un col de montagne et une station orbitale en arrière-plan. Les deux images sont sans lettrage.
