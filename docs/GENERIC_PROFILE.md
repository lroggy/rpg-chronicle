# Nilo

**Session générique** apparaît dans la régie même si aucune campagne locale n’existe. Le profil de base, la voix du conteur et les visuels sont fournis dans le dépôt. Chaque installation configure le bot Discord de Nilo et ses propres salons. Les pistes, les transcriptions et les chroniques restent locales dans `data/generique/`.

## Activer le vocal

1. Crée une application nommée **Nilo** dans le portail Discord. Dans **Bot**, ajoute [l’avatar](../profiles/generique/avatar.png) et [la bannière](../profiles/generique/banner.png). Conserve le jeton du bot dans le fichier local `.env` sous `RPG_DISCORD_TOKEN_GENERIC`. Nilo utilise un jeton distinct.
2. Dans **Installation**, active **Guild Install**, choisis **Discord Provided Link** et ajoute le scope `bot` dans les réglages par défaut de **Guild Install**. Sélectionne **Voir le salon**, **Se connecter** et **Envoyer des messages**, puis enregistre. Ouvre le lien fourni, choisis **Ajouter au serveur**, sélectionne le serveur et clique sur **Autoriser**. Si Nilo est déjà membre, règle les droits dans **Modifier le salon → Permissions** en ajoutant Nilo ou son rôle. Sur un salon privé, autorise les trois droits explicitement. [Installation Discord](https://docs.discord.com/developers/quick-start/getting-started) · [Permissions des salons](https://support.discord.com/hc/en-us/articles/206029707-Setting-Up-Permissions-FAQ)
3. Dans les **Informations générales** de l’application Discord, copie **Application ID**. L’identifiant public du Nilo du projet est fourni dans `profiles/generique/campaign.json`. Une installation qui héberge sa propre application Nilo peut renseigner son identifiant et son jeton depuis la régie.
4. Dans la régie, choisis **Session générique**, puis **Configurer Nilo**. Renseigne le serveur, le salon vocal, le compte responsable et, si nécessaire, l’identifiant de ton application Nilo et son jeton. La régie enregistre ces paramètres sous `local/`. Le mode de consentement fourni demande l’accord de chaque participant dans Discord.
5. Pour une autre campagne, choisis **Créer une campagne** puis Nilo ou un bot dédié. La liste **Bot Discord** affiche les noms déclarés dans le fichier de la campagne.

Les profils personnels et la configuration opérationnelle de Nilo se trouvent sous `local/`, exclu de Git. La régie conserve les jetons saisis dans `local/discord-tokens.json` et accepte aussi ceux de `.env`. La [voix intégrée](../profiles/generique/voix.md) est utilisée pour la chronique générique.

## Choisir les bots d’une campagne

Dans `local/campaigns/<campagne>/campaign.json`, ajoute ces propriétés au profil existant. Chaque entrée de `bots` a un identifiant stable et un `name` affiché dans la régie. `defaultBot` est l’identifiant sélectionné au démarrage. Si tu omets cette propriété, la régie sélectionne la première entrée.

```json
{
  "defaultBot": "nilo",
  "bots": {
    "nilo": { "name": "Nilo", "profile": "nilo" },
    "ronce": {
      "name": "Ronce",
      "applicationId": "10000000000000001",
      "tokenEnv": "RPG_DISCORD_TOKEN_RONCE"
    }
  }
}
```

`profile: "nilo"` réutilise la connexion Discord de Nilo. Un bot dédié utilise son propre identifiant d’application et une référence vers son jeton local. Les salons autorisés et les paramètres de transcription restent définis par la campagne. Relance la régie après une modification manuelle du profil.

## Visuels

Générés avec l’outil d’images intégré. Le portrait carré montre Nilo de trois quarts, avec des boucles brunes, un sourire discret et une broche boussole ambrée. La bannière reprend ce personnage assis devant des dés, avec un col de montagne et une station orbitale en arrière-plan. Les deux images sont sans lettrage.
