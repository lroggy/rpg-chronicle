# Transcrire une session

Dans le chat du salon vocal, le responsable clique sur **Terminer**. Le bot ferme les pistes, quitte le vocal et lance sur le PC l’export puis la transcription. Le chat annonce la disponibilité du dialogue. Ouvrir le fichier local `data/<campagne>/<session>/transcript.txt` pour lire les répliques horodatées. Pour les nouvelles prises, le bot ajoute aux identifiants les noms visibles pendant la capture lorsqu’ils sont disponibles. Le contenu du dialogue reste sur le PC.

Pendant la prise, **Pistes à enregistrer** affiche le poids des données et le temps cumulé au-dessus d’un seuil sonore. **Audio reçu** signale des paquets récents. **Son détecté** indique que le niveau reçu a franchi le seuil. La mesure utilise le niveau RMS de l’audio décodé dans un worker séparé. Le seuil par défaut est de −45 dBFS. Pour le changer, renseigne `voiceActivityThresholdDb` dans le profil `campaign.json` de la campagne, puis rouvre la prise. Un bruit assez fort contribue au compteur.

Le camembert répartit le total de ces durées entre les joueurs, avec la durée et le pourcentage de chacun. Deux pistes simultanément au-dessus du seuil accumulent chacune du temps. Le cumul d’un joueur reste visible après son départ. Les bots sont exclus du graphique. L’option **Inclure le MJ** ajoute les comptes configurés avec le rôle `mj`. Le disque reste gris tant que les pistes affichées n’ont aucun son au-dessus du seuil.

Si le traitement échoue, les pistes restent disponibles. Consulter le diagnostic dans le terminal, corriger la cause et cliquer sur **Relancer le traitement** dans le même chat. Le responsable peut le faire après avoir quitté le vocal. Si le bot a été arrêté depuis l’échec, relancer toute la chaîne depuis la racine du dépôt avec l’identifiant du dossier de session.

```text
corepack yarn voice process local/campaigns/essai/campaign.json ID-DE-SESSION
```

La commande vérifie la clôture dans le journal de la session. Si les WAV sont déjà exportés, la commande Python suivante permet aussi de recalculer uniquement le JSON.

```powershell
.venv\Scripts\python.exe transcription/transcribe.py local/campaigns/essai/campaign.json ID-DE-SESSION
```

Le résultat est enregistré dans `data/<campagne>/<session>/transcript.json`. Les temps sont exprimés en millisecondes depuis le début de la session. Chaque segment porte l'identifiant Discord de sa piste. Les segments de locuteurs différents peuvent se chevaucher. Une relance remplace le JSON après traitement de toutes les pistes. Les fichiers sources restent disponibles.

Le champ `rawWhisper` pointe vers le fichier privé `transcript-whisper.<exécution>.jsonl`. Il conserve les réponses intégrales du premier décodage et des seconds passages, avant découpage et assemblage. Les lignes portent les temps en secondes d’origine, le décalage de la fenêtre en millisecondes, la langue, les durées avant et après VAD, les tokens, les scores de probabilité de silence et de compression, la log-probabilité moyenne, la température et les probabilités des mots. Les lignes `decision` indiquent le signal et le résultat retenu. `rawSegmentIds` relie chaque réplique à ces données. Les fichiers bruts des exécutions précédentes restent dans le dossier privé de la séance.

## Installation sur un autre poste Windows

Depuis la racine du dépôt, avec Python 3.12 x64 et un pilote NVIDIA compatible, installer les dépendances puis télécharger le modèle public une seule fois.

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -r transcription/requirements.txt
.venv\Scripts\python.exe -m pip install nvidia-cublas-cu12==12.9.1.4
.venv\Scripts\hf.exe download Systran/faster-whisper-medium config.json tokenizer.json vocabulary.txt model.bin --revision 08e178d48790749d25932bbc082711ddcfdfbc4f --local-dir models/faster-whisper-medium
```

La transcription utilise exclusivement le modèle local. Pour une exécution CPU, passer --device cpu et omettre cuBLAS à l'installation. Sous Linux, utiliser .venv/bin/python. Le parcours GPU a été vérifié sur Windows avec Faster-Whisper 1.2.1, CTranslate2 4.9.1 et PyAV 16.1.0.

**Medium** est le modèle par défaut. Dans la régie, ouvre **IA locale et GPU**, puis **Modèle de transcription** pour choisir un autre modèle installé dans `models/`. Le choix est enregistré dans le profil local de la campagne et s’applique au prochain traitement. Le bilan d’une séance conserve le nom du modèle effectivement utilisé.

Dans **Relire et corriger**, la file **À vérifier** donne accès aux répliques signalées par le décodage et aux corrections automatiques relevées lors des nouvelles transcriptions. **Écouter la suivante** joue la piste du locuteur avec jusqu’à 2,5 s de contexte de chaque côté. Tu peux marquer un passage comme vérifié. Le choix est conservé lors de la réouverture de la séance.

Pour réécouter un passage avec le modèle, ouvre **Retranscrire cette réplique**. Les bornes en secondes sont relatives à son début et permettent de choisir jusqu’à 60 s sur sa piste. Tu peux fournir un indice facultatif. La proposition reste dans la comparaison jusqu’à ce que tu la places dans l’éditeur, puis l’enregistres comme une correction ordinaire.

Le bloc facultatif suivant dans la configuration privée d’une campagne règle le modèle, la langue, le VAD et le budget de contexte. Le français est forcé avec `language: "fr"`, et `"auto"` utilise la détection. La tâche est toujours `transcribe`, y compris quand une voix emploie des termes anglais.

```json
{
  "transcription": {
    "model": "faster-whisper-medium",
    "device": "cuda",
    "language": "fr",
    "system": "forbidden-lands",
    "conditionOnPreviousText": false,
    "hotwordTokenBudget": 24,
    "retryBudgetPerWindow": 12,
    "vad": {"threshold": 0.55, "minSpeechMs": 150, "minSilenceMs": 650, "paddingMs": 250}
  }
}
```

Les valeurs génériques du VAD sont un seuil de 0,50, une parole minimale de 0 ms, un silence de 700 ms et une marge de 400 ms. Le décodage utilise une largeur de faisceau de 5, plusieurs températures de secours et les seuils de silence 0,6, de log-probabilité −1 et de compression 2,4. Les clés `beamSize`, `temperatures`, `noSpeechThreshold`, `logProbThreshold`, `compressionRatioThreshold` et `hallucinationSilenceSeconds` permettent de les ajuster par campagne. `vad.enabled` permet de désactiver le VAD pour un diagnostic.

Les tests synthétiques du worker se lancent avec `python -m unittest discover -s transcription`.

Les [mesures comparatives du 7 décembre](TRANSCRIPTION_QUALITY.md) décrivent les réglages retenus pour Forbidden Lands.

## Graphie des noms de campagne

Chaque fichier peut contenir `lexicon` pour le catalogue, `hotwords` pour une courte liste de termes attendus à l’oral et `aliases` pour les variantes constatées. Les indices explicites sont assemblés dans l’ordre séance, campagne, système, jusqu’au budget mesuré par le tokenizer. Un catalogue de plusieurs centaines de noms sert au diagnostic et reste hors du prompt. Les termes ordinaires, les expressions orales et les mots anglais restent tels que le moteur les restitue.

- **Système de jeu** · `profiles/systems/<système>/transcription-lexicon.json` et son complément local `local/systems/<système>/transcription-lexicon.json`.
- **Campagne** · `local/campaigns/<campagne>/transcription-lexicon.json` et le profil privé `campaign.json`.
- **Séance** · `data/<campagne>/<séance>/transcription-lexicon.json`. Y placer uniquement les indices pertinents à cette partie, sans recopier la légende ou le texte à transcrire.
- **Français général** · `local/transcription-lexicon.json`, pour les variantes de diagnostic communes.

Les alias ne remplacent aucun mot dans le texte. Par défaut, ils sont consignés dans les décisions. L’option `retryAliases: true` peut déclencher une nouvelle écoute ciblée d’un passage peu confiant. Le candidat doit être reconnu sur l’audio et le reste du passage doit rester cohérent. Un passage marqué suspect est réécouté sans indices ni contexte précédent, dans la limite du budget de reprises. En cas de doute, le texte du premier passage reste signalé dans la relecture. Une suppression exige une seconde passe vide et un indice de non-parole.

Une liste facultative `corrections` permet d’appliquer des graphies validées après le décodage. Chaque règle a une `variant` et une `canonical`. Une liste `near` exige au moins un indice près de la variante dans la même phrase. Elle est obligatoire pour remplacer un mot isolé. Par exemple, `{"variant":"section corail-lle","canonical":"section Corail"}` cible l’expression complète. Le journal brut conserve chaque changement, ses horodatages, la piste et les identifiants des segments d’origine. La passe de correction laisse les segments déjà signalés à vérifier. Les reprises et les corrections sont contrôlées pour préserver les nombres, les négations et certaines marques d’incertitude.

**Éditer le lexique de la campagne** ouvre le catalogue, les indices, les variantes et les corrections. L’aperçu utilise le tokenizer du modèle sélectionné pour afficher les indices retenus et ceux hors budget. Depuis la relecture, l’aperçu inclut aussi les indices de la séance. L’enregistrement modifie le fichier local de la campagne.

## Brouillon de chronique locale

Après la transcription, démarrer Ollama en mode local avec OLLAMA_NO_CLOUD=1, puis lancer depuis la racine :

```text
corepack yarn voice chronicle local/campaigns/essai/campaign.json ID-DE-SESSION
```

Configurer chronicle.model avec un modèle installé dans Ollama, chronicle.port avec le port local (11434 par défaut), et chronicle.voiceFile avec le nom du profil de voix destiné aux joueurs, placé directement dans local/campaigns/<campagne>/. Sur le poste de test, la distribution portable écoute sur le port 11435 et utilise models/ollama. Pour la redémarrer dans PowerShell :

```powershell
$env:OLLAMA_HOST = '127.0.0.1:11435'
$env:OLLAMA_NO_CLOUD = '1'
$env:OLLAMA_MODELS = (Resolve-Path models/ollama).Path
& local/runtime/ollama/ollama.exe serve
```

Dans la régie, déplier **IA locale et GPU** pour voir les modèles chargés sur les instances Ollama configurées et les mesures globales des cartes NVIDIA. L’activité de la régie indique l’étape de génération ou, pendant la transcription, le modèle Whisper, le périphérique et la piste en cours. Le **Bilan de session** indique le modèle réellement utilisé si la transcription contient cette information. La régie interroge Ollama et NVIDIA toutes les quatre secondes environ pendant que le bloc est ouvert et l’onglet visible.

Pour exclure un enregistrement de lecture externe, déposer chronicle-input.json dans le dossier de la session avec un tableau excludeSpeakers contenant les identifiants de ses pistes. Cette sélection porte uniquement sur la chronique. Le transcript conserve les voix originales.

Le premier passage traite les répliques par lots et associe chaque fait ou incertitude à des numéros de segments. Le second rédige un brouillon à partir des événements classés comme joués. Si le relevé ne contient aucun événement joué, le résultat est une note hors aventure. Le MJ retrouve le texte dans chronicle.md et le relevé avec ses références dans chronicle.json. Relire le classement, les noms et chaque affirmation avant de partager un extrait. Les sources vidéo mêlées au micro d’un joueur demandent une relecture manuelle. La génération est indépendante de la capture et de la transcription.

Pour une répétition technique identifiée par le MJ, ajouter le champ sessionType avec la valeur technical-test dans chronicle-input.json. Ce mode classe toutes les répliques conservées hors jeu et génère une courte note de répétition.

## Relire et corriger une réplique

**Texte corrigé** est accessible dans le bilan et dans la relecture. L’aperçu permet de copier ou télécharger `transcript-corrige.txt` en UTF-8. Il contient le dialogue agrégé avec les corrections et les attributions enregistrées. Les répliques exclues de la génération, les répliques supprimées et les pistes exclues de la génération sont écartées. Le document contient uniquement les prises de parole, avec le nom du personnage, le rôle MJ ou un libellé générique comme « Voix 2 ». Les horodatages et identifiants Discord de la régie restent dans les données techniques.

Le fichier du dossier de la séance est actualisé à chaque enregistrement d’une correction, d’une attribution, d’une exclusion ou d’une restauration depuis la régie. Il est également produit en fin de transcription et recalculé à l’ouverture de l’export.

La liste **Session à consulter** affiche la date, l’heure et la durée totale de chaque session, pauses comprises. Le signe « ≥ » indique que la durée correspond au dernier repère du journal d’une session sans clôture.

Dans le **Bilan de session**, sélectionne une séance puis clique sur **Supprimer la session** pour effacer définitivement son dossier local après confirmation. Les pistes audio, transcriptions, corrections, comptes-rendus et sauvegardes rangés dans ce dossier sont supprimés ensemble.

Dans la régie, choisir une séance transcrite et cliquer sur **Relire et corriger**. Chaque bloc correspond à un tour de parole. Il rassemble les segments consécutifs d’un même locuteur et du même personnage, quelle que soit la ponctuation. Une intervention masquée conserve sa place dans l’ordre des tours. La pagination garde chaque tour entier.

À l’intérieur d’un tour, les fragments rapprochés sont présentés dans les mêmes blocs que dans **Texte brut**. Déplie un bloc pour afficher ses fragments et leurs repères. Clique sur **Écouter** pour lire un segment sur sa piste, ou sur son texte pour ouvrir l’éditeur sous le segment. Le texte d’origine peut être consulté et rétabli. Les corrections restent propres à la séance dans `transcript-corrections.json`. La prochaine génération de chronique les applique directement, y compris lors d’une simple relance de la commande `voice chronicle`. L’export initial du transcript reste disponible depuis le bilan.

Si une nouvelle transcription change le texte, la position ou les horodatages d’une réplique, la correction précédente ne lui est pas réattribuée automatiquement.

Dans **Texte brut**, la même voix peut enchaîner des phrases séparées par un écart horodaté allant jusqu’à 1,5 s. Le bloc vise au plus 60 s et 900 caractères. Ces limites de présentation s’appliquent en fin de phrase. Si la phrase semble continuer, le regroupement accepte jusqu’à 3,2 s d’écart et peut dépasser ces limites.

Lors d’une nouvelle transcription, le worker recolle aussi les fragments d’une phrase inachevée jusqu’à 3,2 s d’écart, dans la limite de 120 s et 4 000 caractères par segment fusionné. Une autre voix empêche la fusion. Une pause plus longue ou une ponctuation mal reconnue peut encore créer une coupure. La relecture des anciennes séances garde les répliques déjà transcrites et leurs repères. Sur les pistes longues, le worker cherche un silence près de la limite de ses fenêtres d’environ cinq minutes.

### Afficher les personnages et les PNJ

Renseigne la section `participants` du fichier `campaign.json` à partir de [l’exemple](CAMPAIGNS.md), y compris pour le profil `generique` si nécessaire. Chaque clé est l’identifiant Discord du compte, entre guillemets. Pour le rôle `joueur`, indique les noms dans `characters`. La régie les propose à la relecture. Si `defaultCharacter` désigne un nom de la liste, la régie l’affiche par défaut. Sans ce réglage, elle affiche la liste des noms. Le rôle `mj` affiche « MJ » tant que le personnage de la réplique reste à préciser. Les comptes absents du fichier gardent le libellé de leur piste.

Dans **Relire et corriger**, sélectionne une réplique puis utilise **Personnage ou PNJ de cette réplique**. Efface le champ et enregistre pour rétablir le nom par défaut. L’attribution est propre à la réplique. Le dialogue texte téléchargé depuis la régie reprend le nom choisi et sépare deux personnages qui partagent le même micro. Le fichier source conserve les identifiants pour retrouver l’audio. Une relance qui modifie les segments peut nécessiter de refaire leurs attributions.

L’éditeur s’ouvre sous la réplique sélectionnée. Clique de nouveau sur le texte pour le replier. Une correction en cours reste dans l’éditeur jusqu’à son enregistrement. Les couleurs identifient les pistes. Choisis une étiquette pour distinguer hors-jeu, parole en personnage, action, interaction MJ et règles. Pour exclure un groupe de la génération, coche la première réplique puis maintiens **Maj** en cliquant sur la dernière. La plage inclut les répliques intermédiaires, même sur plusieurs pages. Une réplique supprimée disparaît aussi du dialogue. Active **Afficher les répliques supprimées** pour la restaurer. Le journal d’annotations protège le texte et les horodatages d’origine.

Une ligne constituée d’un crédit de sous-titres connu est proposée comme exclusion automatique. Tu peux la réinclure. Les répétitions simples sont signalées à la relecture.

### Réutiliser une graphie pour les séances suivantes

Dans **Relire et corriger**, sélectionne une réplique puis clique sur **Ajouter au lexique**. Choisis **Vocabulaire de la campagne** pour les noms et termes de l’univers, ou **Français général** pour une variante utile à toutes les campagnes. Les ajouts enrichissent le catalogue dans `transcription-lexicon.json` sous la campagne ou sous `local/`. Pour donner un indice au modèle, place le terme parmi les `hotwords` explicites de la séance ou du profil.

## Comparatif Whisper Small et Medium sous Windows

Un échantillon français synthétique de 22,9 s contient 60 mots, dont cinq noms fictifs. Il a été transcrit sur la RTX 5060 Laptop en CUDA float16, au calme puis avec un bruit blanc ajouté à 10 dB. Le nombre d’erreurs compte les ajouts, omissions et substitutions de mots. Les durées excluent le chargement du modèle.

| Échantillon | Small seul | Small avec lexique | Medium seul | Medium avec lexique |
|---|---:|---:|---:|---:|
| Calme | 6 erreurs | 3 erreurs | 2 erreurs | 0 erreur |
| Bruité | 5 erreurs | 2 erreurs | 3 erreurs | 0 erreur |

Avec le lexique, les deux modèles retrouvent les cinq noms dans les deux conditions. Small transcrit en 5,5 à 5,7 s avec le lexique, Medium en 8,3 à 11,2 s. Medium est un candidat pour le prochain comparatif sur une séance Knight relue, avec voix multiples et contexte de campagne. La qualité sur cet extrait court ne permet pas de trancher pour une partie entière.

## Générer et valider depuis la régie

Dans le bilan d’une séance transcrite, ouvrir **Comptes-rendus** et cliquer sur **Générer les brouillons**. Ollama doit être démarré localement. Un profil de campagne sans voix personnalisée utilise le conteur générique Nilo. La régie indique si la transcription contient des corrections enregistrées. Une séance brute peut servir de premier brouillon.

Le compte-rendu factuel donne les références des répliques. Les liens ouvrent leur extrait dans la relecture. Le compte-rendu et la chronique peuvent être corrigés, enregistrés et validés indépendamment. Les validations restent locales. Après une modification de la transcription, les validations précédentes sont signalées comme anciennes et la régie exige une nouvelle génération avant de valider la version actuelle. Les textes enregistrés des générations précédentes restent dans les fichiers de relecture de la séance.

Sur une séance longue, la régie affiche le lot de répliques analysé, puis le passage de chronique en cours. Une réponse incomplète du modèle est réessayée avec moins de répliques ou de faits. Le compteur de corrections indique la version du texte utilisée et s’affiche séparément.

### Reprendre une génération interrompue

La régie sauvegarde les résultats après chaque lot d’extraction et chaque passage de chronique terminé. Après un arrêt de l’application ou d’Ollama, rouvre le bilan, puis **Comptes-rendus → Reprendre la génération**. Seul le lot ou passage en cours lors de l’interruption est à refaire. Une modification de la transcription, du profil de voix ou du modèle déclenche une nouvelle génération. Le point de reprise reste dans le dossier privé de la séance jusqu’à l’écriture des brouillons.
