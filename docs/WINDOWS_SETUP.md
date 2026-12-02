# Installation Windows

## État observé au 1er décembre 2026

Windows 25H2, build 26200, x64. Git 2.56.0.windows.4 et Node 24.22.3 proviennent du runtime de Codex. Yarn 4.19.0 a été téléchargé dans le dossier de travail voisin et utilisé pour ce dépôt. npm, Corepack et Yarn n'étaient pas visibles initialement dans le PATH. Le seul python.exe trouvé était l'alias Microsoft Store. Python exécutable, FFmpeg/ffprobe, Ollama et nvcc n'ont pas été détectés. L'alias winget était présent mais inexécutable dans le shell de cette session.

nvidia-smi détecte la GeForce RTX 5060 Laptop GPU, 8151 Mio de VRAM, capacité de calcul 12.0, pilote 610.71 en mode WDDM. Il annonce CUDA 13.3 côté pilote. Vérifier séparément le runtime et les DLL de calcul demandés par la roue CTranslate2. L'inférence réelle Faster-Whisper et le chargement GPU Ollama restent à tester.

## Socle

Sur une installation indépendante de Codex, installer [Git](https://git-scm.com/download/win) et [Node.js 24 x64](https://nodejs.org/en/download). Si Corepack est absent, l'installer avec npm. Depuis le dépôt, Corepack utilise la version Yarn de package.json. Les mêmes contrôles sont prévus sous Linux avec Node.js 24.

```powershell
node --version
corepack yarn --version
corepack yarn install --immutable
corepack yarn lint
corepack yarn build
corepack yarn test
```

## Prototype vocal

Prévoir [FFmpeg et ffprobe pour Windows](https://ffmpeg.org/download.html#build-windows), puis vérifier les deux commandes avec -version. Créer une application et un bot de test séparés sur le portail Discord. Inviter le bot sur un serveur de test avec accès au seul salon utilisé et droit de connexion. Configurer les identifiants de test dans local/ et le token dans .env une fois le prototype disponible. Conserver le token sur la machine. Effectuer un essai avec deux volontaires consentants, selon ROADMAP.md.

## Traitements après session

Au jalon transcription, installer [Python 3.12 x64](https://www.python.org/downloads/windows/) et créer un environnement .venv local. Vérifier la compatibilité des roues Faster-Whisper et CTranslate2 et des DLL NVIDIA sur Windows avant de verrouiller leurs versions. Contrôler les bibliothèques selon le [guide Blackwell](https://docs.nvidia.com/cuda/blackwell-compatibility-guide/) et relever le résultat avec un modèle multilingue et un court échantillon français sur CUDA.

Au jalon génération, installer [Ollama natif pour Windows](https://docs.ollama.com/windows), désactiver le cloud via OLLAMA_NO_CLOUD=1, redémarrer puis vérifier que le serveur écoute sur 127.0.0.1. Charger un modèle local et valider sa répartition CPU/GPU avec ollama ps. Les modèles et fichiers de campagne sont exclus de Git. [Configuration locale Ollama](https://docs.ollama.com/faq)

Le [guide du prototype vocal](VOICE_TEST.md) décrit les permissions, le fichier de configuration et la recette. Le prototype exporte directement les WAV avec son décodeur local. FFmpeg est facultatif pour cet essai.

Le [guide de transcription](TRANSCRIPTION.md) décrit le parcours GPU vérifié sur Windows et les versions utilisées.
