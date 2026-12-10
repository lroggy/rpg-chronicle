# Lancer les dés Knight dans Discord

## Activer le panneau pour une campagne

1. Sur Discord, crée un salon textuel pour les jets. Active le **Mode développeur** dans les paramètres avancés de Discord, puis fais un clic droit sur le salon et choisis **Copier l’identifiant du salon**.
2. Vérifie que le bot choisi est installé sur le serveur et qu’il peut **Voir le salon**, **Envoyer des messages**, **Intégrer des liens** et **Voir les anciens messages** dans ce salon. Pour l’épinglage automatique, donne-lui aussi **Épingler des messages**. L’installation sur le serveur permet d’utiliser les commandes de l’application via les scopes `bot` et `applications.commands`. [Permissions Discord](https://docs.discord.com/developers/topics/permissions) · [Commandes Discord](https://docs.discord.com/developers/interactions/application-commands#authorizing-your-application)
3. Ajoute la clé `dice` au profil privé `local/campaigns/<campagne>/campaign.json`. Ajoute aussi le salon textuel à `channels.text.dice`. Le bot de dés est le bot par défaut de la campagne. Pour choisir un autre bot, ajoute `"bot": "identifiant-du-bot"` dans `dice`, avec une clé existante de `bots`.

```json
{
  "channels": { "text": { "dice": "100000000000000000" } },
  "dice": {
    "system": "knight",
    "installEmojis": true
  }
}
```

4. Relance RPG Chronicle avec le lanceur habituel. Le bot publie **Interface tactique du Knight** dans le salon, ou réutilise le message existant. Laisse la régie tourner pour servir les boutons et les commandes, même lorsque le bot est hors vocal.

Tu peux aussi renseigner le salon depuis **Gestion des dés**, sous **Capture vocale**. Cette tuile repliable apparaît pour les campagnes équipées d’un lanceur. La liste montre les salons textuels que le bot des dés peut voir sur le serveur de la campagne.

Pour déplacer les jets, choisis le nouveau salon et clique sur **Enregistrer le salon**, puis sur **Republier le panneau**. L’enregistrement prend effet tout de suite et les anciens boutons indiquent que les jets se font dans le salon configuré. Chaque republication ajoute un panneau en bas du salon et laisse un lien vers celui-ci à la place du panneau précédent du même salon. Au redémarrage, la régie reprend le dernier panneau publié. Le lien affiché par la régie ouvre directement le panneau dans Discord.

Pour les emojis, `installEmojis: true` crée uniquement les faces manquantes parmi les six [PNG du projet](../assets/knight-dice). Pour un import manuel dans le portail Discord, utilise `knight_d6_1`, `knight_d6_3` et `knight_d6_5` pour les faces impaires et ajoute le suffixe `_argent` aux faces paires. Ces nouveaux noms permettent aux anciens jets de continuer à afficher leurs emojis. Une table `emojiIds` peut aussi associer les faces (`"1"` à `"6"`) à des identifiants personnalisés. Les faces indisponibles s’affichent en chiffres. [Emojis d’application Discord](https://docs.discord.com/developers/resources/emoji#list-application-emojis)

## Faire un jet

Clique sur **Test de caractéristiques**, **Dégâts**, **Violence**, **Dés libres** ou **Aide** dans le panneau. Le résultat apparaît dans le salon des jets. Les commandes `/jet`, `/degats`, `/violence`, `/des` et `/aide` sont aussi disponibles dans ce salon. La commande ouvre le formulaire si son argument principal est vide.

Les jets acceptent de 1 à 60 dés. Dans un test, chaque D6 pair donne une réussite. Une réserve entièrement paire déclenche un seul second lancer. Une réserve entièrement impaire constitue un échec critique quel que soit le total d’OD. Pour réussir face à une opposition, il faut la dépasser strictement. Laisser l’opposition vide permet d’obtenir le nombre de réussites seul.

## Retrouver un résultat local

Chaque jet est conservé dans `data/<campagne>/<session>/dice/<interaction>.json` pendant une session vocale active, y compris en pause, ou dans `data/<campagne>/.dice/rolls/` hors session. Ces fichiers restent privés. Les identifiants de panneau sous `data/<campagne>/.dice/` permettent de retrouver les messages au redémarrage. Supprimer une séance dans la régie supprime aussi les jets stockés dans son dossier.

Pour la recette Discord, clique sur le premier bouton, saisis uniquement le nombre de dés et vérifie le résultat public. Fais un essai à deux joueurs, puis relance RPG Chronicle et vérifie que le même message reste utilisable. Essaie aussi une saisie invalide et un test avec une opposition de 0.
