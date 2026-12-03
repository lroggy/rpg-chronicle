# Le Témoin

**Session générique** apparaît dans la régie même si aucune campagne locale n’existe. Le profil de base, la voix du conteur et les visuels sont fournis dans le dépôt. Chaque installation configure le bot Discord du Témoin et ses propres salons. Les pistes, les transcriptions et les chroniques restent locales dans `data/generique/`.

## Activer le vocal

1. Crée une application nommée **Le Témoin** dans le portail Discord. Dans **Bot**, ajoute [l’avatar](../profiles/generique/avatar.png) et [la bannière](../profiles/generique/banner.png). Conserve le jeton du bot dans le fichier local `.env` sous `RPG_DISCORD_TOKEN_GENERIC`. Le Témoin utilise un jeton distinct.
2. Installe l’application sur le serveur en autorisant **Voir le salon**, **Se connecter** et **Envoyer des messages** dans le chat vocal. [Documentation Discord](https://docs.discord.com/developers/quick-start/getting-started)
3. Copie `profiles/generique/voice.json` vers `local/campaigns/generique/voice.json`. Ajoute `applicationId`, `guildId`, `channelId` et `operatorId`. Les identifiants sont des chaînes de caractères. Le mode de consentement fourni demande l’accord de chaque participant dans Discord.
4. Redémarre la régie et choisis **Session générique**. Configure le port ou le modèle Ollama local dans la copie privée si nécessaire pour la chronique.

Les profils personnels et la configuration opérationnelle du Témoin se trouvent sous `local/`, exclu de Git. La [voix intégrée](../profiles/generique/voix.md) est utilisée pour la chronique générique. Le lexique de cette installation, lorsqu’il est enrichi depuis la relecture, reste dans la copie privée.

## Visuels

Générés avec l’outil d’images intégré. Les prompts décrivent un avatar carré avec un carnet ivoire et un halo ambré sur fond bleu encre, puis une bannière panoramique avec un carnet, une lanterne et un tracé qui se prolonge en constellation. Les deux images sont sans lettrage.
