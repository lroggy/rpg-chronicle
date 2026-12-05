"""Transcription locale des WAV exportés par RPG Chronicle."""

import argparse
import io
import json
import os
import re
import sys
import sysconfig
import tempfile
import wave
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


def read_lexicon(path):
    if not path.exists():
        return {}
    if path.resolve() != path:
        raise ValueError("Lexique indirect")
    return json.loads(path.read_text(encoding="utf-8-sig"))


def transcription_terms(options, campaign_lexicon, general_lexicon):
    names = {}
    aliases = {}
    for level, source in enumerate((options, campaign_lexicon, general_lexicon)):
        words = source.get("lexicon", [])
        variants = source.get("aliases", {})
        if not isinstance(words, list) or not all(isinstance(word, str) and word.strip() for word in words):
            raise ValueError("Le lexique doit être une liste de termes")
        for word in words:
            if word.casefold() not in aliases:
                names.setdefault(word.casefold(), word)
        if not isinstance(variants, dict):
            raise ValueError("Les variantes doivent former un objet")
        for variant, target in variants.items():
            if not isinstance(target, str) or not variant.strip():
                raise ValueError("Chaque variante doit désigner un terme du lexique")
            if target.casefold() not in names:
                if level == 2 and target.casefold() in aliases:
                    continue
                raise ValueError("Chaque variante doit désigner un terme du lexique")
            spelling = variant.casefold()
            if spelling not in names:
                aliases.setdefault(spelling, names[target.casefold()])
        if level == 1:
            hotwords = ", ".join(names.values())
    return list(names.values()), aliases, hotwords


SENTENCE_END = re.compile(r"""[.!?…][»”"'’)\]]*\s*$""")
CONTINUATION_GAP_MS = 3200
MAX_SEGMENT_MS = 120000
MAX_SEGMENT_CHARS = 4000


def split_on_silence(item):
    words = getattr(item, "words", None) or []
    boundaries = []
    for i in range(1, len(words)):
        gap = round((words[i].start - words[i - 1].end) * 1000)
        if gap > CONTINUATION_GAP_MS or (gap >= 1200 and SENTENCE_END.search(words[i - 1].word)):
            boundaries.append(i)
    if not boundaries:
        return [(item.start, item.end, item.text.strip())]
    edges = [0, *boundaries, len(words)]
    return [
        (words[first].start, words[last - 1].end, "".join(word.word for word in words[first:last]).strip())
        for first, last in zip(edges, edges[1:])
    ]


def join_sentence_fragments(segments):
    joined = []
    for segment in segments:
        current = joined[-1] if joined else None
        if (current and current["speakerId"] == segment["speakerId"]
                and -250 <= segment["startMs"] - current["endMs"] <= CONTINUATION_GAP_MS
                and not SENTENCE_END.search(current["text"])
                and "amara.org" not in (current["text"] + " " + segment["text"]).casefold()
                and max(current["endMs"], segment["endMs"]) - current["startMs"] <= MAX_SEGMENT_MS
                and len(current["text"]) + 1 + len(segment["text"]) <= MAX_SEGMENT_CHARS):
            current["text"] += " " + segment["text"]
            current["endMs"] = max(current["endMs"], segment["endMs"])
        else:
            joined.append(dict(segment))
    return joined


def audio_windows(track, seconds=300):
    """Bound decoder/VAD memory on long 48 kHz mono PCM exports."""
    if track.stat().st_size <= seconds * 96000 + 44:
        yield str(track), 0
        return
    with wave.open(str(track), "rb") as wav:
        rate = wav.getframerate()
        if (rate, wav.getnchannels(), wav.getsampwidth()) != (48000, 1, 2):
            raise ValueError("Format de piste exportée inattendu")
        while wav.tell() < wav.getnframes():
            start = wav.tell()
            pcm = wav.readframes(rate * seconds)
            if not pcm:
                raise ValueError("Piste WAV tronquée")
            if not pcm.strip(b"\0"):
                continue
            if wav.tell() < wav.getnframes():
                # Prefer a silent 100 ms interval near the cut; never discard frames.
                width = rate // 10 * 2
                for cut in range(len(pcm) - width, max(0, len(pcm) - 10 * rate * 2), -width):
                    if not pcm[cut:cut + width].strip(b"\0"):
                        wav.setpos(start + cut // 2)
                        pcm = pcm[:cut]
                        break
            audio = io.BytesIO()
            with wave.open(audio, "wb") as out:
                out.setparams((1, 2, rate, 0, "NONE", "not compressed"))
                out.writeframes(pcm)
            audio.seek(0)
            yield audio, round(start * 1000 / rate)


def transcribe_session(directory, model, metadata, lexicon, aliases=None, hotwords=None, on_track=None):
    correct = name_corrector(lexicon, {} if aliases is None else aliases)
    tracks = sorted(p for p in directory.glob("*.wav") if re.fullmatch(r"[0-9]{17,20}", p.stem))
    sources = {p.stem for p in directory.glob("*.packets")}
    if not tracks or sources - {p.stem for p in tracks}:
        raise ValueError("Exporter toutes les pistes de la session en WAV avant la transcription")
    segments = []
    # The exporter can produce a header-only WAV from a torn first packet.
    active_tracks = [track for track in tracks if track.stat().st_size != 44]
    for index, track in enumerate(active_tracks, 1):
        if on_track:
            on_track(index, len(active_tracks))
        for audio, offset in audio_windows(contained(directory, track.name)):
            speech, _ = model.transcribe(
                audio, language="fr", task="transcribe",
                vad_filter=True, vad_parameters={"min_silence_duration_ms": 700},
                hotwords=(", ".join(lexicon) if hotwords is None else hotwords) or None,
                condition_on_previous_text=False, word_timestamps=True,
                hallucination_silence_threshold=1.5,
            )
            for item in speech:
                for start, end, text in split_on_silence(item):
                    if not text:
                        continue
                    segments.append(dict(speakerId=track.stem, startMs=offset + round(start * 1000),
                                         endMs=offset + round(end * 1000), text=text))
    segments.sort(key=lambda s: (s["startMs"], s["endMs"], s["speakerId"]))
    segments = join_sentence_fragments(segments)
    for segment in segments:
        raw_text = segment["text"]
        segment["text"] = correct(raw_text)
        if segment["text"] != raw_text:
            segment["rawText"] = raw_text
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
    parser.add_argument("--progress", action="store_true")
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
    local = Path("local").absolute()
    lexicon, aliases, hotwords = transcription_terms(
        options, read_lexicon(local / "campaigns" / campaign / "transcription-lexicon.json"),
        read_lexicon(local / "transcription-lexicon.json"),
    )
    device = args.device or options.get("device", "cuda")
    if device not in {"cpu", "cuda"}:
        raise ValueError("Choisir cpu ou cuda")
    os.environ["HF_HUB_OFFLINE"] = "1"
    if sys.platform == "win32" and device == "cuda":
        dlls = Path(sysconfig.get_path("purelib")) / "nvidia/cublas/bin"
        if dlls.is_dir():
            os.environ["PATH"] = str(dlls) + os.pathsep + os.environ["PATH"]
    from faster_whisper import WhisperModel

    def report_track(index, total):
        print(f"RPG_WHISPER\t{name}\t{device}\t{index}\t{total}", flush=True)

    precision = "float16" if device == "cuda" else "int8"
    if args.progress:
        report_track(0, 0)
    model = WhisperModel(str(local_model), device=device, compute_type=precision, local_files_only=True)
    meta = dict(campaign=campaign, sessionId=args.session, model=name, device=device, computeType=precision)
    result = transcribe_session(directory, model, meta, lexicon, aliases, hotwords,
                                on_track=report_track if args.progress else None)
    print(f"{len(result['segments'])} segments exportés dans {directory / 'transcript.json'}")


if __name__ == "__main__":
    main()
