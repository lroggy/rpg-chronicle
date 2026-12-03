"""Transcription locale des WAV exportés par RPG Chronicle."""

import argparse
import json
import os
import re
import sys
import sysconfig
import tempfile
from pathlib import Path
from uuid import UUID


def contained(parent, name):
    root = parent.resolve()
    path = (root / name).resolve()
    if not path.is_relative_to(root):
        raise ValueError("Chemin hors du dossier autorisé")
    return path


def name_corrector(lexicon, aliases):
    if not isinstance(aliases, dict) or any(
        not isinstance(alias, str) or not alias.strip() or target not in lexicon
        for alias, target in aliases.items()
    ):
        raise ValueError("Chaque variante doit désigner un terme du lexique")
    names = {name.casefold(): name for name in lexicon if name.strip()}
    for alias, target in aliases.items():
        if names.setdefault(alias.casefold(), target) != target:
            raise ValueError("Variante ambiguë dans le lexique")
    pattern = re.compile(r"(?<!\w)(?:" + "|".join(re.escape(n) for n in sorted(names, key=len, reverse=True))
                         + r")(?!\w)", re.IGNORECASE) if names else None
    return lambda text: pattern.sub(lambda m: names.get(m[0].casefold(), m[0]), text) if pattern else text


def transcribe_session(directory, model, metadata, lexicon, aliases=None):
    correct = name_corrector(lexicon, {} if aliases is None else aliases)
    tracks = sorted(p for p in directory.glob("*.wav") if re.fullmatch(r"[0-9]{17,20}", p.stem))
    sources = {p.stem for p in directory.glob("*.packets")}
    if not tracks or sources - {p.stem for p in tracks}:
        raise ValueError("Exporter toutes les pistes de la session en WAV avant la transcription")
    segments = []
    for track in tracks:
        speech, _ = model.transcribe(
            str(contained(directory, track.name)), language="fr", task="transcribe",
            vad_filter=True, hotwords=", ".join(lexicon) or None,
            condition_on_previous_text=False, word_timestamps=True,
        )
        for item in speech:
            text = item.text.strip()
            if text:
                corrected = correct(text)
                segment = dict(speakerId=track.stem, startMs=round(item.start * 1000),
                               endMs=round(item.end * 1000), text=corrected)
                if corrected != text:
                    segment["rawText"] = text
                segments.append(segment)
    segments.sort(key=lambda s: (s["startMs"], s["endMs"], s["speakerId"]))
    result = dict(schemaVersion=1, **metadata, language="fr", timeOrigin="session",
                  speakers=[p.stem for p in tracks], segments=segments)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=directory,
                                     suffix=".tmp", delete=False) as out:
        temp = Path(out.name)
    try:
        temp.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        temp.replace(directory / "transcript.json")
    finally:
        temp.unlink(missing_ok=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("config", type=Path)
    parser.add_argument("session")
    parser.add_argument("--device", choices=["cpu", "cuda"])
    args = parser.parse_args()
    config = json.loads(args.config.read_text(encoding="utf-8-sig"))
    campaign = config["campaign"]
    if not re.fullmatch(r"[a-z][a-z0-9-]{0,40}", campaign) or str(UUID(args.session)) != args.session:
        raise ValueError("Campagne ou session invalide")
    directory = contained(contained(Path("data"), campaign), args.session)
    options = config.get("transcription", {})
    name = options.get("model", "faster-whisper-small")
    if not re.fullmatch(r"[A-Za-z0-9_-]+", name):
        raise ValueError("Nom du dossier modèle invalide")
    local_model = contained(Path("models"), name)
    if not (local_model / "tokenizer.json").is_file() or not (local_model / "model.bin").is_file():
        raise ValueError("Modèle local incomplet")
    lexicon = options.get("lexicon", [])
    if not isinstance(lexicon, list) or not all(isinstance(term, str) for term in lexicon):
        raise ValueError("Le lexique doit être une liste de termes")
    device = args.device or options.get("device", "cuda")
    if device not in {"cpu", "cuda"}:
        raise ValueError("Choisir cpu ou cuda")
    os.environ["HF_HUB_OFFLINE"] = "1"
    if sys.platform == "win32" and device == "cuda":
        dlls = Path(sysconfig.get_path("purelib")) / "nvidia/cublas/bin"
        if dlls.is_dir():
            os.environ["PATH"] = str(dlls) + os.pathsep + os.environ["PATH"]
    from faster_whisper import WhisperModel

    precision = "float16" if device == "cuda" else "int8"
    model = WhisperModel(str(local_model), device=device, compute_type=precision, local_files_only=True)
    meta = dict(campaign=campaign, sessionId=args.session, model=name, device=device, computeType=precision)
    result = transcribe_session(directory, model, meta, lexicon, options.get("aliases", {}))
    print(f"{len(result['segments'])} segments exportés dans {directory / 'transcript.json'}")


if __name__ == "__main__":
    main()
