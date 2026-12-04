# Transcrire une session

Dans le chat du salon vocal, le responsable clique sur **Terminer**. Le bot ferme les pistes, quitte le vocal et lance sur le PC l’export puis la transcription. Le chat annonce la disponibilité du dialogue. Ouvrir le fichier local `data/<campagne>/<session>/transcript.txt` pour lire les répliques horodatées. Pour les nouvelles prises, le bot ajoute aux identifiants les noms visibles pendant la capture lorsqu’ils sont disponibles. Le contenu du dialogue reste sur le PC.

Si le traitement échoue, les pistes restent disponibles. Consulter le diagnostic dans le terminal, corriger la cause et cliquer sur **Relancer le traitement** dans le même chat. Le responsable peut le faire après avoir quitté le vocal. Si le bot a été arrêté depuis l’échec, relancer toute la chaîne depuis la racine du dépôt avec l’identifiant du dossier de session.

```text
corepack yarn voice process local/campaigns/essai.json ID-DE-SESSION
```

La commande vérifie la clôture dans le journal de la session. Si les WAV sont déjà exportés, la commande Python suivante permet aussi de recalculer uniquement le JSON.

```powershell
.venv\Scripts\python.exe transcription/transcribe.py local/campaigns/essai.json ID-DE-SESSION
```

Le résultat est enregistré dans data/<campagne>/<session>/transcript.json. Les temps sont exprimés en millisecondes depuis le début de la session. Chaque segment porte l'identifiant Discord de sa piste. Les segments de locuteurs différents peuvent se chevaucher. Une relance remplace le JSON après traitement de toutes les pistes. Les fichiers sources restent disponibles.

## Installation sur un autre poste Windows

Depuis la racine du dépôt, avec Python 3.12 x64 et un pilote NVIDIA compatible, installer les dépendances puis télécharger le modèle public une seule fois.

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -r transcription/requirements.txt
.venv\Scripts\python.exe -m pip install nvidia-cublas-cu12==12.9.1.4
.venv\Scripts\hf.exe download Systran/faster-whisper-small config.json tokenizer.json vocabulary.txt model.bin --revision 536b0662742c02347bc0e980a01041f333bce120 --local-dir models/faster-whisper-small
```

La transcription utilise exclusivement le modèle local. Pour une exécution CPU, passer --device cpu et omettre cuBLAS à l'installation. Sous Linux, utiliser .venv/bin/python. Le parcours GPU a été vérifié sur Windows avec Faster-Whisper 1.2.1, CTranslate2 4.9.1 et PyAV 16.1.0.

Le bloc facultatif suivant dans la configuration privée de la campagne règle le modèle, le périphérique et le lexique.

```json
{"transcription": {"model": "faster-whisper-small", "device": "cuda", "lexicon": ["Aurore"]}}
```

Le lexique guide le modèle. Vérifier les noms propres et les passages ambigus à l'écoute. Les tests synthétiques du worker se lancent avec python -m unittest discover -s transcription.

## Graphie des noms de campagne

Dans la configuration privée, transcription.lexicon contient les graphies canoniques. Le moteur les utilise comme indices pendant le décodage. Le dictionnaire facultatif transcription.aliases associe une variante constatée à un terme de ce lexique. La correction respecte les limites de mots et conserve le texte du décodeur dans rawText si une substitution a eu lieu. Éviter les variantes ambiguës qui correspondent également à un mot courant.

## Brouillon de chronique locale

Après la transcription, démarrer Ollama en mode local avec OLLAMA_NO_CLOUD=1, puis lancer depuis la racine :

```text
corepack yarn voice chronicle local/campaigns/essai.json ID-DE-SESSION
```

Configurer chronicle.model avec un modèle installé dans Ollama, chronicle.port avec le port local (11434 par défaut), et chronicle.voiceFile avec le nom du profil de voix destiné aux joueurs, placé directement dans local/campaigns/<campagne>/. Sur le poste de test, la distribution portable écoute sur le port 11435 et utilise models/ollama. Pour la redémarrer dans PowerShell :

```powershell
$env:OLLAMA_HOST = '127.0.0.1:11435'
$env:OLLAMA_NO_CLOUD = '1'
$env:OLLAMA_MODELS = (Resolve-Path models/ollama).Path
& local/runtime/ollama/ollama.exe serve
```

Pour exclure un enregistrement de lecture externe, déposer chronicle-input.json dans le dossier de la session avec un tableau excludeSpeakers contenant les identifiants de ses pistes. Cette sélection porte uniquement sur la chronique. Le transcript conserve les voix originales.

Le premier passage traite les répliques par lots et associe chaque fait ou incertitude à des numéros de segments. Le second rédige un brouillon à partir des événements classés comme joués. Si le relevé ne contient aucun événement joué, le résultat est une note hors aventure. Le MJ retrouve le texte dans chronicle.md et le relevé avec ses références dans chronicle.json. Relire le classement, les noms et chaque affirmation avant de partager un extrait. Les sources vidéo mêlées au micro d’un joueur demandent une relecture manuelle. La génération est indépendante de la capture et de la transcription.

Pour une répétition technique identifiée par le MJ, ajouter le champ sessionType avec la valeur technical-test dans chronicle-input.json. Ce mode classe toutes les répliques conservées hors jeu et génère une courte note de répétition.

## Relire et corriger une réplique

Dans la régie, choisir une séance transcrite et cliquer sur **Relire et corriger**. Sélectionner une réplique pour écouter le passage sur la piste du locuteur. Modifier le texte et enregistrer la correction. Le texte d’origine peut être consulté et rétabli. Les corrections restent propres à la séance dans `transcript-corrections.json`. La prochaine génération de chronique les applique directement, y compris lors d’une simple relance de la commande `voice chronicle`. L’export initial du transcript reste disponible depuis le bilan.

Si une nouvelle transcription change le texte, la position ou les horodatages d’une réplique, la correction précédente ne lui est pas réattribuée automatiquement.

Dans le dialogue lisible, les fragments rapprochés d’un même locuteur sont regroupés quand la ponctuation indique que sa phrase continue. Un changement de voix, une pause marquée ou une ponctuation de fin délimite un nouveau bloc. Le JSON et l’écran de relecture conservent les segments du modèle pour retrouver les extraits précis. Sur les pistes longues, le traitement utilise aussi des fenêtres d’environ cinq minutes. Il cherche un silence près de la limite et peut couper dans la parole si aucun silence n’est trouvé.

### Réutiliser une graphie pour les séances suivantes

Dans **Relire et corriger**, sélectionne une réplique puis clique sur **Ajouter au lexique de la campagne**. Tu peux sélectionner le nom dans le champ de correction avant d’ouvrir le formulaire pour préremplir sa graphie officielle. Indique, si nécessaire, la variante que le modèle écrit à tort. La graphie sert d’indice à Faster-Whisper. La variante est remplacée par la graphie officielle lors des prochaines transcriptions de cette campagne. Le bouton **Enregistrer la correction** continue de servir à corriger la séance déjà transcrite.

## Générer et valider depuis la régie

Dans le bilan d’une séance transcrite, ouvrir **Comptes-rendus** et cliquer sur **Générer les brouillons**. Ollama doit être démarré localement. Un profil de campagne sans voix personnalisée utilise le conteur générique Nilo. La régie indique si la transcription contient des corrections enregistrées. Une séance brute peut servir de premier brouillon.

Le compte-rendu factuel donne les références des répliques. Les liens ouvrent leur extrait dans la relecture. Le compte-rendu et la chronique peuvent être corrigés, enregistrés et validés indépendamment. Les validations restent locales. Après une modification de la transcription, les validations précédentes sont signalées comme anciennes et la régie exige une nouvelle génération avant de valider la version actuelle. Les textes enregistrés des générations précédentes restent dans les fichiers de relecture de la séance.

Sur une séance longue, la régie affiche le lot de répliques analysé, puis le passage de chronique en cours. Une réponse incomplète du modèle est réessayée avec moins de répliques ou de faits. Le compteur de corrections indique la version du texte utilisée et s’affiche séparément.

### Reprendre une génération interrompue

La régie sauvegarde les résultats après chaque lot d’extraction et chaque passage de chronique terminé. Après un arrêt de l’application ou d’Ollama, rouvre le bilan, puis **Comptes-rendus → Reprendre la génération**. Seul le lot ou passage en cours lors de l’interruption est à refaire. Une modification de la transcription, du profil de voix ou du modèle déclenche une nouvelle génération. Le point de reprise reste dans le dossier privé de la séance jusqu’à l’écriture des brouillons.
