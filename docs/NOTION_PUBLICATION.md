# Publier une séance dans Notion

Créer une connexion interne Notion avec les droits de lecture, d’insertion et de mise à jour. Donner à cette connexion accès à la base destinée aux joueurs. Ajouter une propriété **RPG Chronicle ID** de type **Texte** à la source de données. Le nom de la colonne titre se configure séparément. Récupérer l’identifiant de la source de données, qui peut différer de l’identifiant de la base. [Documentation Notion](https://developers.notion.com/reference/query-a-data-source)

Dans le profil local `local/campaigns/<campagne>/campaign.json`, ajouter un bloc `notion` comme dans cet exemple fictif.

```json
{
  "notion": {
    "label": "Carnet des joueurs",
    "dataSourceId": "00000000-0000-4000-8000-000000000001",
    "titleProperty": "Nom",
    "tokenEnv": "RPG_NOTION_TOKEN_EXAMPLE"
  }
}
```

Dans `.env`, renseigner la variable de jeton choisie. Dans la régie, ouvrir une séance transcrite puis **Comptes-rendus**. Valider les deux textes et cliquer sur **Publier sur Notion**. Seuls ces textes sont envoyés. Une mise à jour remplace le contenu de la page générée, donc effectuer les retouches dans la régie. [Mise à jour du contenu Markdown](https://developers.notion.com/reference/update-page-markdown)

Après une réponse de création ambiguë, la relance recherche la clé de la séance et réutilise la page retrouvée. Si la recherche ne renvoie encore aucune page, la régie suspend la création pour éviter un doublon. Le journal de publication local garde la destination et le lien de la page. Vérifier la source Notion avant toute réconciliation manuelle.
