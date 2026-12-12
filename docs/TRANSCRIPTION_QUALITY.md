# Validation de la transcription après le 7 décembre 2026

## Validation ciblée sur Knight

La séance auditée utilisait Faster-Whisper 1.2.1, CTranslate2 4.9.1, Small en CUDA float16, le français, les horodatages par mot, le faisceau de 5 et les températures de secours. Le conditionnement sur le texte précédent était désactivé. Le VAD utilisait un seuil de 0,50, 0 ms de parole minimale, 700 ms de silence et une marge de 400 ms. Le journal ne contient aucun indice lexical injecté. Les confusions les plus fréquentes examinées étaient déjà présentes dans le premier décodage. La sortie comptait 807 segments bruts, 5 reprises et une reprise retenue.

Sept extraits problématiques ont été repris sur les pistes individuelles (environ 84 s au total). Chaque extrait avait une forme canonique attendue d’après l’audit. Le tableau compte les extraits où cette forme apparaît, avec les mêmes extraits et réglages de décodage. Les extraits ont été sélectionnés pour leurs erreurs connues. Ce comptage mesure la récupération de ces graphies et ne constitue pas un score global de fidélité du dialogue.

| Modèle | Sans indice | Cinq indices ciblés |
|---|---:|---:|
| Small | 0/7 | 5/7 |
| Medium | 1/7 | 4/7 |

Un second essai sur 30 extraits (4 min 45 s d’audio) a donné 17 à 18 formes attendues pour Medium contre 12 pour Small avec les mêmes cinq indices. Medium est devenu le modèle par défaut. Le VAD est resté identique. Les indices communs du système et ceux de la séance sont configurés séparément. La passe orthographique appliquée en simulation à l’ancienne sortie propose 21 changements ciblés sur 640 segments. Les pistes, horodatages, interventions et annotations existantes restent disponibles pour une comparaison à l’écoute. Les homophones ambigus et les passages narratifs incertains demandent une validation humaine. Aucun WER n’a été calculé sans référence annotée à l’écoute.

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
