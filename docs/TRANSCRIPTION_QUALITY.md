# Validation de la transcription après le 7 décembre 2026

## Constats

Avant le changement, Faster-Whisper 1.2.1 utilisait déjà le français, la tâche `transcribe`, les horodatages par mot, le VAD Silero et `condition_on_previous_text=False`. Seule la durée du silence du VAD était modifiée, à 700 ms. Le seuil de parole restait à 0,50, la durée de parole minimale à 0 ms et la marge à 400 ms. Le faisceau de 5, les températures de secours et les seuils de silence, log-probabilité et compression étaient hérités de Faster-Whisper.

Le worker envoyait le catalogue de campagne entier comme `hotwords`. Faster-Whisper 1.2.1 tronque ce champ à environ 223 tokens et réinjecte cette tête de catalogue à chaque fenêtre de décodage. Une longue liste confère donc un fort avantage arbitraire aux premiers noms, même sur une piste bruitée ou peu intelligible. Le rapport identifie aussi des anomalies déjà présentes dans le texte avant correction lexicale. Le correcteur pouvait modifier d’autres passages, car il remplaçait toutes les occurrences des alias, y compris les homophones valides. Une comparaison sans lexique confirme un effet du contexte sur certaines sorties et laisse subsister d’autres erreurs phonétiques.

## Mesures locales

Huit extraits de pistes séparées ont été transcrits sur la RTX 5060 Laptop en CUDA float16. Deux contiennent des lectures pour lesquelles un texte écrit a été retrouvé. Le tableau compte les modifications de mots pour rejoindre cette référence. La mesure inclut les commentaires, variations et onomatopées prononcés dans l’extrait. Un WER exact exigerait une transcription de référence vérifiée mot à mot à l’écoute.

| Variante | Lecture d’Œil-de-Rose | Lecture du basilic |
|---|---:|---:|
| Small, ancien contexte de campagne, VAD initial | 59 / 120 (49,2 %) | 32 / 149 (21,5 %) |
| Small, sans contexte, VAD initial | 42 / 120 (35,0 %) | 30 / 149 (20,1 %) |
| Small, sans contexte, VAD renforcé | 53 / 120 (44,2 %) | 32 / 149 (21,5 %) |
| Medium, sans contexte, VAD renforcé | 34 / 120 (28,3 %) | 18 / 149 (12,1 %) |
| Medium, quelques indices propres à chaque lecture | 14 / 120 (11,7 %) | 31 / 149 (20,8 %) |
| Medium, sans indices, conditionnement précédent actif | 24 / 120 (20,0 %) | 15 / 149 (10,1 %) |

Sur l’extrait suspect de catalogue, l’ancien décodage a produit 16 mots, contre un faux crédit de sous-titrage de quatre mots avec Medium neutre. Un autre extrait bruité a donné cinq mots avec Small et aucun avec Medium. Les courtes découpes n’ont pas reproduit toutes les anomalies du transcript original, ce qui empêche d’attribuer chaque erreur à un unique paramètre. Le décodage Small à température zéro a produit une boucle de plus de cent mots sur un extrait contenant un rire. Les températures de secours restent disponibles.

Avec le nouveau pipeline et Small, le détecteur a envoyé deux boucles réelles du décodage en seconde passe. Les deux sorties de remplacement ont passé les contrôles, ce qui confirme le fonctionnement de la reprise sans valider chaque parole à l’oreille.

Le profil privé de Forbidden Lands utilise Medium et les valeurs VAD 0,55, 150 ms de parole minimale, 650 ms de silence et 250 ms de marge. Medium avec contexte précédent a donné de meilleurs scores sur ces deux lectures. Le conditionnement reste désactivé sur le profil de jeu, où la continuité d’une lecture ne représente pas les interruptions, les bruits et les changements de sujet d’une partie complète. Les courts indices explicites restent possibles au niveau de la séance, car leur effet varie selon le passage.

## Rejouer la comparaison

1. Copier seulement les extraits WAV dans un dossier de travail situé sous `local/`, en gardant un nom de piste numérique.
2. Transcrire ces mêmes extraits avec le profil de production, puis avec les réglages à comparer. Fixer la langue, le dispositif et le modèle lorsqu’un seul paramètre est étudié.
3. Vérifier les bornes, relever les paroles réellement prononcées et calculer la distance de Levenshtein au niveau des mots. Comptabiliser séparément les ajouts sur les plages non parlées, les noms reconnus, les boucles et les reprises ambiguës.
4. Consulter le fichier `transcript-whisper.<exécution>.jsonl` pour identifier les réponses du moteur et les décisions. Garder les extraits, références privées et résultats détaillés dans le dossier local.
