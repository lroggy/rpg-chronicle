# RPG Chronicle

Application auto-hébergée pour enregistrer, transcrire et raconter des sessions de jeu de rôle sur Discord. Chaque campagne utilise son propre bot et ses propres données. Les traitements IA sont locaux. Les comptes-rendus approuvés peuvent être publiés dans Notion.

Ce dépôt contient le socle de développement. Le binaire de vérification affiche le nom et la version du projet. Le prototype vocal enregistre des pistes Opus individuelles et les exporte en WAV. La validation DAVE en salon Discord reste à effectuer. Voir le [guide du prototype](docs/VOICE_TEST.md).

## Démarrage

Avec Node.js 24 et [Corepack](https://yarnpkg.com/corepack) installé, lancer depuis la racine du dépôt.

```text
corepack yarn install --immutable
corepack yarn lint
corepack yarn build
corepack yarn test
node dist/index.js
```

[Installation Windows](docs/WINDOWS_SETUP.md) · [Roadmap](ROADMAP.md) · [Cahier des charges](docs/PROJECT.md) · [Architecture](docs/ARCHITECTURE.md) · [Décisions](docs/DECISIONS.md) · [Changelog](CHANGELOG.md)

Les futures configurations réelles iront dans local/, les secrets dans .env ou un magasin local, les données dans data/. Le dépôt est public. Utiliser uniquement des exemples fictifs.

La [transcription française locale](docs/TRANSCRIPTION.md) convertit les WAV en segments horodatés et attribués aux locuteurs.

La [régie vocale locale](docs/VOICE_TEST.md#piloter-une-session-depuis-le-pc) permet de choisir un salon, piloter la capture et suivre les pistes depuis le navigateur.

Sous Windows, ouvrir **RPG-Chronicle.cmd**, choisir la campagne puis le salon. Le bot associé est indiqué à côté du choix de campagne. La régie découvre les profils vocaux activés dans `local/campaigns/<campagne>/voice.json`. Les champs facultatifs `displayName` et `botName` personnalisent les libellés. Sous Linux, ouvrir la même régie avec `corepack yarn voice panel` après compilation.
