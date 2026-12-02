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
