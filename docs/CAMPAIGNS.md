# Configuration d’une campagne

Chaque campagne locale utilise `local/campaigns/<campagne>/campaign.json`. Le profil générique fourni avec le projet se trouve dans `profiles/generique/campaign.json`. La régie crée les profils locaux à cet emplacement.

Dans la régie Electron, **Créer une campagne** ouvre une fenêtre dédiée. Le nom suggère un identifiant local modifiable. Si une campagne est déjà configurée, tu peux reprendre ses identifiants de serveur, de salon et de responsable. Un lien Discord vers un salon renseigne son identifiant et celui du serveur. **Charger les salons vocaux** vérifie l’identité du bot et affiche les salons qu’il peut voir sur le serveur. Les identifiants restent saisissables à la main. [Salons visibles via Discord](https://docs.discord.com/developers/resources/guild#get-guild-channels)

Une campagne qui utilise Nilo réutilise son jeton local. Si nécessaire, **Configurer Nilo** ouvre sa configuration et rend ensuite la main au formulaire de création. Le bouton **Créer la campagne** enregistre le profil et le sélectionne dans la régie. **Annuler** ferme le formulaire.

```json
{
  "campaign": "aube",
  "displayName": "Aube",
  "guildId": "10000000000000001",
  "operatorId": "10000000000000002",
  "consentMode": "discord",
  "channels": {
    "voice": ["10000000000000003", "10000000000000004"],
    "text": { "dice": "10000000000000005" }
  },
  "bots": {
    "nilo": { "profile": "nilo", "name": "Nilo" },
    "vigie": { "name": "Vigie", "applicationId": "10000000000000006", "tokenEnv": "RPG_DISCORD_TOKEN_VIGIE" }
  },
  "defaultBot": "vigie",
  "dice": { "system": "knight", "bot": "vigie", "installEmojis": true },
  "participants": {
    "10000000000000002": { "role": "mj" },
    "10000000000000007": { "role": "joueur", "characters": ["Alve", "Céleste"], "defaultCharacter": "Alve" }
  }
}
```

- `channels.voice` liste les salons autorisés pour la capture. Le premier sert de salon initial au moteur vocal. `channels.text` associe des usages aux identifiants de salons. La clé `dice` est utilisée par le panneau des dés.
- `defaultBot` sélectionne le bot initial dans la régie. `dice.bot` permet d’utiliser un autre bot pour les jets. La section `dice` est facultative.
- `participants` associe un compte Discord à son rôle. Un joueur peut avoir plusieurs personnages et un personnage par défaut. Les modifications de rôle et de personnages faites dans la régie sont enregistrées ici.
- Les sections existantes `transcription`, `chronicle` et `notion` restent dans le profil. Le lexique, les musiques, les textes de campagne et les séances gardent leurs propres fichiers. Les jetons restent dans `.env` ou le magasin local de la régie. Le profil contient leurs références `tokenEnv`.

## Migrer des profils existants

Ferme la régie et lance `corepack yarn voice migrate-campaigns` après compilation. Le migrateur rassemble les salons et le fichier de participants dans le profil, puis archive les anciens fichiers sous `local/config-backups/`. Les anciens chemins `voice.json` restent acceptés par les outils pour les installations existantes. Quand les deux formats coexistent, `campaign.json` est prioritaire.
