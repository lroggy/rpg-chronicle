# Essai du prototype vocal

## Préparer le salon

Créer une application Discord dédiée, ajouter son bot au serveur de test et lui accorder Voir le salon, Se connecter et Envoyer des messages dans le chat du salon vocal. Les boutons utilisent ce chat. Activer le mode développeur de Discord pour copier les identifiants. Le responsable doit lui-même rejoindre le vocal. Utiliser un salon privé avec deux personnes et le bot de test comme seuls participants.

Créer `local/campaigns/essai/campaign.json` d’après l’[exemple de configuration](CAMPAIGNS.md), avec `campaign` réglé sur `essai`. Renseigner le serveur, le responsable, le bot et les salons vocaux autorisés. Le champ `campaign` détermine le sous-dossier privé dans `data/`. Renseigner dans `.env` le jeton référencé par `tokenEnv`.

```text
corepack yarn install --immutable
corepack yarn build
corepack yarn voice panel
```

Dans la régie, sélectionner la campagne et le salon, puis cliquer sur **Rejoindre**. Le bot arrive en pause et publie ses boutons. Chaque personne clique sur **Je consens**. Le responsable clique sur **Démarrer / reprendre**. Le bot vérifie la présence d'un code DAVE actif avant le démarrage et pendant la capture. Tout participant peut refuser et suspendre ainsi la prise. Une arrivée ou un départ ordinaire laisse les autres pistes en cours. En mode Discord la nouvelle voix devient enregistrable après son accord. Une reconnexion vocale demande de nouveaux accords. Le bouton **Terminer** clôt la session. En cas d'arrêt du processus, relancer le bot crée une nouvelle session.

## Consulter les séances dans la régie de bureau

Depuis le bilan, utilise **Relire et corriger**, **Texte brut**, **Texte corrigé** ou **Comptes-rendus**. Le bouton **Mémoire de campagne** ouvre la recherche de la campagne choisie. Ces pages s’ouvrent dans l’application Electron. Le lien **Régie vocale** redonne le focus à la fenêtre principale. Les pages Notion publiées s’ouvrent dans le navigateur habituel.

Pendant la prise, **Ajouter un repère** consigne l’instant et le libellé facultatif sans interrompre l’enregistrement. Les repères du bilan et de la relecture ouvrent la réplique la plus proche. Dans **Pistes à enregistrer**, vérifie que chaque personne a reçu de l’audio quand elle prend la parole. La régie indique aussi les pistes exclues et l’ancienneté du dernier paquet enregistré.

Dans **Comptes-rendus → Sources par fait**, ouvre la réplique citée ou son extrait sonore. Lorsque le compte-rendu est devenu obsolète après une correction, régénère-le pour retrouver les liens de ses sources.

## Navigateur d’ambiance dans la régie

Relance **RPG-Chronicle.cmd**, puis déplie le bloc **Ambiance** dans la régie de bureau. Le navigateur à un onglet s’ouvre sur YouTube. Tu peux te connecter directement sur le site. Le profil de navigation persiste dans `local/ambiance-browser`. [Navigateurs compatibles avec la connexion Google](https://support.google.com/accounts/answer/7675428?hl=fr)

Pour ajouter des favoris à une campagne, place `musiques.json` à côté de son `campaign.json` dans `local/campaigns`. La régie accepte aussi `musique.json`. Un dossier a un `label` et une liste `children` qui peut contenir des sous-dossiers ou des musiques. Une musique a un `label` et une `url` web en HTTPS. La colonne de gauche s’actualise au changement de campagne. Après avoir édité le fichier, clique sur **Actualiser**. Un clic sur le nom d’une musique ouvre sa page dans le navigateur intégré.

Colle le lien d’un morceau Suno, une page Notion avec un bloc audio ou une URL audio directe dans la barre d’adresse. Pour Notion, préfère le lien de la page si celui du fichier expire. Connecte-toi au site dans l’onglet si nécessaire. Les liens Spotify s’ouvrent aussi dans l’onglet. La lecture dépend notamment de la disponibilité de Widevine pour les pistes protégées. [Lecteur web Spotify](https://support.spotify.com/fr/article/web-player-help/) · [Fichiers audio dans Notion](https://www.notion.com/help/images-files-and-media)

Dans **Musiques de campagne**, le bouton **+** de l’en-tête ou d’un dossier permet d’ajouter une piste ou un dossier à cet emplacement. Le crayon ouvre le formulaire de la piste sous son titre. Le menu **⋯** permet de supprimer la piste ou de renommer et supprimer un dossier. Le filtre recherche les titres et les noms de dossier, accents facultatifs.

Glisse la poignée d’une piste ou d’un dossier entre deux lignes, au centre d’un dossier ou sur l’en-tête pour revenir à la racine. Un dossier fermé s’ouvre si tu le survoles pendant le déplacement. Vide le filtre pour réorganiser la bibliothèque. Au clavier, place le focus sur la poignée et utilise **Alt + ↑/↓** pour changer l’ordre, **Alt + →** pour entrer dans le dossier précédent et **Alt + ←** pour sortir du dossier. **Annuler le déplacement** restaure le dernier déplacement tant que tu n’as pas enregistré une autre modification de l’arborescence. L’édition ne change pas la piste en cours de diffusion. **Actualiser** recharge le fichier si tu l’as modifié en dehors de la régie.

La bibliothèque affiche la durée arrondie à la minute à droite du titre lorsqu’elle est connue. À l’ouverture d’un favori, la régie essaie de récupérer la durée fournie par la page et la mémorise en secondes dans le champ facultatif `durationSeconds`. Une page qui ne fournit pas de durée finie conserve son titre seul.

```json
{
  "label": "Ambiances",
  "children": [
    { "label": "Forêt", "children": [] },
    { "label": "Exemple", "url": "https://www.youtube.com/watch?v=M7lc1UVf-VE" }
  ]
}
```

Fais rejoindre le salon par le bot et vérifie qu’il détient la permission **Parler**. Lance une ambiance que tu peux diffuser et clique sur **Diffuser cet onglet sur Discord**. L’application sélectionne l’onglet et coupe sa sortie locale. La régie ne transmet aucune image et ne sauvegarde pas le flux partagé.

Replie **Ambiance** ou mets la capture des voix en pause pour vérifier que la diffusion continue. **Arrêter la diffusion** restitue le son au PC. Avec une deuxième personne, confirme l’écoute sur Discord et vérifie qu’aucune piste ne correspond au bot dans l’export.

La diffusion démarre après avoir accumulé 1,5 s de son côté bot. Si la réserve descend sous 200 ms, le volume baisse progressivement. Si elle s’épuise, le bot attend d’avoir à nouveau 1,5 s en réserve, puis remonte le volume sur 200 ms. Un retour des blocs pendant la baisse fait remonter le volume sans attendre la coupure. **Arrêter la diffusion** coupe immédiatement le son transmis. Le compteur d’épuisements et l’intervalle maximal de la boucle Node sont affichés dans **Ambiance** et conservés dans le journal de séance à la fin de chaque diffusion.

Le bot encode la musique en Opus stéréo à 48 kHz, avec un débit cible de 128 kbit/s. Pour comparer le rendu, écoute le même passage dans le navigateur intégré puis dans Discord, à niveau comparable. [Plage de débits recommandée pour la musique stéréo](https://www.rfc-editor.org/rfc/rfc7587.html#section-3.1.1)

Le curseur **Volume d’ambiance** atténue le volume réglé dans le lecteur de la page, aussi bien à l’écoute locale que sur Discord. À 100 %, le lecteur garde son niveau, à 50 % la régie l’atténue d’environ 18 dB et à 0 % elle coupe le son. Entre 1 % et 100 %, chaque point correspond à environ 0,36 dB. La régie mémorise le dernier réglage.

Quand tu ouvres un autre morceau depuis les favoris ou la barre d’adresse d’Ambiance, le curseur **Intensité du fondu** règle la durée de la baisse et de la remontée. À 0 % le fondu est désactivé. À 50 %, chaque phase dure 2 s, et à 100 %, elle dure 4 s. La première piste descend depuis le niveau auquel elle joue. La suivante remonte depuis le silence jusqu’à son propre niveau, atténué par le volume d’ambiance. La régie mémorise l’intensité choisie.

Pendant une diffusion Discord, la régie attend que le flux capturé atteigne le silence avant de naviguer depuis les favoris ou la barre d’adresse. La remontée commence au premier signal de la nouvelle page après chargement. À 0 %, il reste une rampe de 20 ms par phase sur Discord pour éviter une coupure sur un échantillon non nul.

Le diagnostic **Crête PCM sur 3 s** mesure le signal juste avant Opus. Il affiche aussi le maximum de la diffusion, le nombre de trames à −1 dBFS ou plus et le nombre d’échantillons à pleine échelle. La dernière trame proche de la pleine échelle est horodatée. Le journal de séance reçoit ces valeurs en fin de diffusion.

## Écouter et valider

Le terminal affiche le dossier de session. Après la prise, exporter en remplaçant le chemin ci-dessous par celui affiché.

```text
corepack yarn voice export data/essai/ID-DE-SESSION
```

Chaque ID correspond à un fichier .packets contenant les paquets Opus avec leur temps d'arrivée monotone en millisecondes, puis à un WAV mono 48 kHz après export. Importer les WAV à l'origine zéro dans un éditeur multipiste. Les silences préservent les décalages et les pauses. L'export est relançable et signale une fin de paquet tronquée. Le journal events.jsonl conserve les changements de participants, accords, pauses et démarrages. Les données restent privées. Effacer le dossier de test après validation selon l'accord des participants.

1. Avant tout accord puis avec un seul accord, parler et vérifier que le démarrage est refusé et qu'aucune piste n'apparaît.
2. Enregistrer deux phrases reconnaissables en alternance, puis simultanément. Vérifier à l'écoute les deux identités et l'absence de mélange. Avec un signal commun capté simultanément par les deux microphones, mesurer dans les WAV l'écart de début. Objectif provisoire en réseau stable ≤ 250 ms.
3. Prononcer des marqueurs distincts pendant une pause, après un retrait, à l'arrivée d'un participant et lors de la reprise autorisée. Vérifier l'absence de tous les marqueurs interdits. Faire sortir puis revenir une personne et renouveler son accord.
4. Interrompre la connexion du bot, la rétablir, renouveler les accords et refaire une prise. Vérifier les lacunes dans la chronologie. Couper ensuite le processus pendant une prise et exporter les fichiers existants.
5. Conserver un relevé anonymisé avec versions Windows, Node, dépendances, nombre de participants, indices DAVE, durées, attribution, écart mesuré, pauses et éventuels décrochages. La validation humaine de l'écoute conditionne la suite.

La réception utilise les temps d'arrivée locaux, sensibles à la gigue réseau. Une coupure brutale peut perdre les dernières écritures du cache disque. Le relevé des essais en salon figure dans ROADMAP.md.

## Essai avec un bot de lecture

Activer playbackTest (booléen true) dans la configuration locale du test. Le responsable rejoint le vocal avec le bot de lecture, donne son propre accord puis sélectionne le compte du bot dans le menu avant de démarrer. Après le départ puis le retour du bot de lecture, renouveler son autorisation. Utiliser un extrait reconnaissable et parler seul, puis pendant la lecture.

## Accord oral préalable

Avec consentMode réglé sur oral dans la configuration locale, le responsable présent démarre la prise sur la base des accords déjà reçus. Le journal local conserve la liste des présents et le responsable à chaque démarrage. Aucun clic individuel ni autorisation distincte du bot de lecture ne sont nécessaires. Une arrivée ordinaire ouvre la nouvelle piste sous les accords oraux préalables du groupe. Un départ ferme uniquement la piste concernée. Un refus bloque la prise tant que la personne est présente, y compris si elle revient dans la même session. Elle peut annuler son refus avec le bouton prévu. La valeur discord ou un champ absent conserve le fonctionnement par accords individuels.

Après Terminer, le traitement automatique et sa relance sont décrits dans le [guide de transcription](TRANSCRIPTION.md).

## Piloter une session depuis le PC

Sous Windows, **RPG-Chronicle.cmd** ouvre la régie dans le navigateur par défaut. Sous Linux, lancer la même interface depuis le dépôt compilé.

```powershell
corepack yarn voice panel
```

Choisir la campagne et le salon puis **Rejoindre**. Le bot arrive en pause. Le menu présente les salons vocaux autorisés sur le serveur et accessibles au bot. Ajouter leurs identifiants à la liste `channels.voice` de la configuration locale.

Quand le responsable est présent en vocal et que les accords sont réunis, cliquer sur **Enregistrer**. La durée exclut les pauses. Pour chaque personne présente, la régie montre les données audio reçues depuis le début de la prise, en Kio, et signale une activité récente. Les arrivées et les départs ordinaires laissent la prise active. **Terminer et quitter** ferme les pistes, libère le salon et lance la transcription si de l’audio a été reçu. Garder la fenêtre de lancement ouverte pendant le traitement. Fermer uniquement l’onglet laisse la régie fonctionner. Le lien affiché dans la fenêtre de lancement permet de le rouvrir.

Dans Discord, ouvrir le chat associé au salon vocal. Le panneau du bot affiche **En pause**, **Enregistrement en cours** ou **Capture terminée**. Le bot annonce également les transitions dans le chat et actualise son activité. Chaque participant conserve ses commandes de pause et de retrait.

## Choisir une campagne et vérifier l’écoute

Le choix de campagne reste verrouillé pendant la session et son traitement.

Observer le bot depuis un second client Discord. À son arrivée en pause, le casque doit être barré. Démarrer une prise, vérifier que le casque redevient actif et que le compteur audio avance. Faire une pause, reprendre puis retirer un accord. Le casque doit se barrer à chacune des pauses et le compteur doit rester immobile. Le micro du bot reste coupé pendant la prise.

Dans **Pistes à enregistrer**, décocher un participant coupe immédiatement sa piste individuelle. Le choix reste actif après une pause ou un retour dans le salon, jusqu’à la fin de la session. Pour exclure une source avant même son arrivée, ajouter son identifiant Discord à la liste facultative `excludedParticipantIds` dans le profil vocal de la campagne. Une piste décochée toute la soirée ne produit aucun fichier et aucune réplique dans la transcription. Une exclusion en cours de prise conserve le son déjà enregistré. La sélection agit sur la capture locale, la musique reste audible en vocal.

Après **Terminer et quitter**, la régie affiche le **Bilan de session**. Il indique le temps écoulé jusqu’à la clôture, la durée de capture active, les interruptions consignées et, pour chaque voix, les horodatages du premier et du dernier paquet audio écrit. Ces deux repères incluent les silences intermédiaires. Le bilan signale les fins de piste tronquées et les exclusions journalisées. Pour les anciennes prises, certains noms ou choix d’exclusion peuvent manquer.

Le traitement affiche son étape (export, transcription, écriture du dialogue). **Ouvrir le transcript** affiche le texte dans un onglet local. Hors vocal, choisir une campagne puis une séance dans le bilan permet de consulter son résultat, y compris après redémarrage. Une prise clôturée avec des pistes et sans transcript peut être retraitée depuis ce bilan. Une session interrompue avant sa clôture nécessite encore une récupération séparée.

Après un arrêt brutal, relancer la régie et choisir la campagne. Une prise ouverte par une version qui consigne son processus apparaît comme **Session interrompue** quand ce processus a disparu. Le bilan indique le dernier paquet sauvegardé. Cliquer sur **Récupérer et transcrire** pour exporter les paquets complets puis lancer la transcription. Le journal et les pistes d’origine restent sur le disque. Une fin de paquet tronquée est signalée et écartée lors de l’export.

La récupération est bloquée pendant que le processus de capture est actif. Les anciennes sessions sans clôture et sans identifiant de processus demandent une vérification manuelle. L’audio perdu avant son écriture ne peut pas être reconstitué.
