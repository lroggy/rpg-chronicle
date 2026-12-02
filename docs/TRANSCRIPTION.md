# Transcrire une session

Après la prise, exporter les WAV avec la commande voice export du [guide vocal](VOICE_TEST.md). Depuis la racine du dépôt, remplacer ID-DE-SESSION par le nom du dossier de prise.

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
