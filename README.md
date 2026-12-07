# RPG Chronicle

Application auto-hébergée pour enregistrer, transcrire et raconter des sessions de jeu de rôle sur Discord. Chaque campagne stocke ses données séparément et peut utiliser un bot dédié ou Nilo. Les traitements IA sont locaux. Les comptes-rendus approuvés peuvent être publiés dans Notion.

La capture multipiste sous DAVE a été vérifiée sous Windows. La régie permet de piloter la prise, puis de consulter et corriger la transcription. Voir le [guide de la régie](docs/VOICE_TEST.md).

## Démarrage

Sous Windows, installe Node.js 24 avec npm, puis ouvre **RPG-Chronicle.cmd**. Au premier lancement, le lanceur installe les dépendances verrouillées et compile la régie. Une connexion Internet est nécessaire pendant cette installation. La configuration de Nilo se fait ensuite depuis la régie.

Sur Linux ou pour les contrôles de développement, utiliser [Corepack](https://yarnpkg.com/corepack) depuis la racine du dépôt.

```text
corepack yarn install --immutable
corepack yarn lint
corepack yarn build
corepack yarn test
```

[Installation Windows](docs/WINDOWS_SETUP.md) · [Roadmap](ROADMAP.md) · [Cahier des charges](docs/PROJECT.md) · [Architecture](docs/ARCHITECTURE.md) · [Décisions](docs/DECISIONS.md) · [Changelog](CHANGELOG.md)

Les configurations de campagne se trouvent dans local/, les secrets dans .env ou un magasin local, les données dans data/. Le dépôt est public. Utiliser uniquement des exemples fictifs.

La [transcription française locale](docs/TRANSCRIPTION.md) convertit les WAV en segments horodatés et attribués aux locuteurs.

La [régie vocale locale](docs/VOICE_TEST.md#piloter-une-session-depuis-le-pc) permet de choisir un salon, piloter la capture et suivre les pistes. Dans la régie de bureau, le bloc **Ambiance** ouvre YouTube et diffuse l’audio vers le bot. La relecture, les transcriptions, les comptes-rendus et la mémoire s’ouvrent dans des fenêtres de la même application.

Sous Windows, ouvrir **RPG-Chronicle.cmd**, choisir la campagne, le bot Discord puis le salon. La régie découvre les profils vocaux activés dans `local/campaigns/<campagne>/voice.json`. Les bots disponibles et leur nom se règlent dans la [configuration de la campagne](docs/GENERIC_PROFILE.md#choisir-les-bots-dune-campagne). Sous Linux, ouvrir la même régie avec `corepack yarn voice panel` après compilation.

Le [profil générique Nilo](docs/GENERIC_PROFILE.md) est disponible dès le premier lancement. Il fournit une voix de conteur et des paramètres de transcription pour n’importe quelle table de jeu. Sa connexion Discord se configure localement.

La régie écoute sur `127.0.0.1:47831`. La variable locale `RPG_PANEL_PORT` permet de choisir un autre port. Depuis la régie, crée une campagne ou configure Nilo pour la session générique.

Pour partager deux textes validés, voir la [publication dans Notion](docs/NOTION_PUBLICATION.md).

**Mémoire de campagne** recherche des mots-clés dans les comptes-rendus factuels validés de la campagne sélectionnée. Chaque résultat renvoie à la séance source.

**Dés Knight** propose un panneau interactif et des commandes dans Discord. [Activer le panneau pour une campagne](docs/KNIGHT_DICE.md).
