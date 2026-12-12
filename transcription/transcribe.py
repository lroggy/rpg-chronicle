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
from collections import Counter
from pathlib import Path
from uuid import UUID, uuid4

from corrections import correct_text
from quality import choose_retry, flags, score
from settings import DEFAULT_MODEL, campaign_profile_path, contained, decoder_settings, enabled, limit_hints, number, vocabulary_for


SENTENCE_END = re.compile(r"""[.!?…][»”"'’)\]]*\s*$""")
ABBREVIATION = re.compile(r"\b(?:M|Mme|Mlle|Dr|Pr|etc|cf|p)\.$", re.I)
APOSTROPHE_START = re.compile(r"^[’'][^\W_]", re.UNICODE)
ELIDABLE = re.compile(r"(?:^|\W)(?:[cdjlmnst]|qu)$", re.I)
CONTINUATION_GAP_MS = 3200
MAX_SEGMENT_MS = 120000
MAX_SEGMENT_CHARS = 4000


def sentence_end(text):
    return SENTENCE_END.search(text) and not ABBREVIATION.search(text.rstrip())


def split_on_silence(item, continuation_ms=CONTINUATION_GAP_MS, sentence_ms=1200):
    words = getattr(item, "words", None) or []
    boundaries = []
    for i in range(1, len(words)):
        gap = round((words[i].start - words[i - 1].end) * 1000)
        if gap > continuation_ms or (gap >= sentence_ms and sentence_end(words[i - 1].word)):
            boundaries.append(i)
    if not boundaries:
        return [(item.start, item.end, item.text.strip())]
    edges = [0, *boundaries, len(words)]
    return [
        (words[first].start, words[last - 1].end, "".join(word.word for word in words[first:last]).strip())
        for first, last in zip(edges, edges[1:])
    ]


def join_sentence_fragments(segments, continuation_ms=CONTINUATION_GAP_MS):
    joined = []
    for segment in segments:
        current = joined[-1] if joined else None
        gap = segment["startMs"] - current["endMs"] if current else 0
        if (current and current["speakerId"] == segment["speakerId"]
                and -250 <= gap <= continuation_ms
                and not sentence_end(current["text"])
                and not (current.get("qualityFlags") or segment.get("qualityFlags"))
                and max(current["endMs"], segment["endMs"]) - current["startMs"] <= MAX_SEGMENT_MS
                and len(current["text"]) + 1 + len(segment["text"]) <= MAX_SEGMENT_CHARS):
            separator = "" if gap <= 250 and ELIDABLE.search(current["text"]) and APOSTROPHE_START.match(segment["text"]) else " "
            current["text"] += separator + segment["text"]
            current["endMs"] = max(current["endMs"], segment["endMs"])
            if "rawSegmentIds" in current:
                current["rawSegmentIds"] = list(dict.fromkeys(current["rawSegmentIds"] + segment["rawSegmentIds"]))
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


def retry_clip(track, start_ms, end_ms):
    with wave.open(str(track), "rb") as wav:
        rate = wav.getframerate()
        start = min(wav.getnframes(), max(0, round((start_ms - 240) * rate / 1000)))
        end = min(wav.getnframes(), round((end_ms + 240) * rate / 1000))
        if end <= start:
            return None, 0
        wav.setpos(start)
        params = wav.getparams()
        data = wav.readframes(end - start)
    if not data:
        return None, 0
    out = io.BytesIO()
    with wave.open(out, "wb") as wav:
        wav.setparams(params)
        wav.writeframes(data)
    out.seek(0)
    return out, round(start * 1000 / rate)


def raw_segment(item, segment_id, speaker, offset, attempt):
    return dict(kind="segment", id=segment_id, speakerId=speaker, attempt=attempt, offsetMs=offset,
                start=item.start, end=item.end, text=item.text, tokens=list(getattr(item, "tokens", None) or []),
                seek=getattr(item, "seek", None), decoderId=getattr(item, "id", None),
                scores={name: score(item, name) for name in ("avg_logprob", "no_speech_prob", "compression_ratio", "temperature")},
                words=[dict(start=word.start, end=word.end, text=word.word, probability=score(word, "probability"))
                       for word in (getattr(item, "words", None) or [])])


def window_info(info):
    return dict(language=getattr(info, "language", None), languageProbability=score(info, "language_probability"),
                languageAlternatives=getattr(info, "all_language_probs", None),
                duration=score(info, "duration"), durationAfterVad=score(info, "duration_after_vad"))


def decode_window(model, track, audio, offset, vocabulary, decoder, hints, limits, emit, stats, window_id):
    speech, info = model.transcribe(audio, **decoder, hotwords=hints)
    emit(dict(kind="window", id=window_id, speakerId=track.stem, offsetMs=offset, **window_info(info)))
    retries = 0
    for index, item in enumerate(speech):
        primary_id = f"{window_id}:{index}"
        emit(raw_segment(item, primary_id, track.stem, offset, "first"))
        start = offset + round(item.start * 1000)
        end = offset + round(item.end * 1000)
        reasons = flags(item, vocabulary, decoder["language"])
        candidates = vocabulary.candidates(item.text)
        action, selected, retry_ids = "original", [(item, offset)], []
        can_retry = retries < limits["retryBudget"] and 0 <= end - start <= 35_000
        try_alias = (not reasons and limits["retryAliases"] and candidates
                     and score(item, "avg_logprob") is not None and score(item, "avg_logprob") < -.65)
        if can_retry and (reasons or try_alias):
            clip, shift = retry_clip(track, start, end)
            if clip:
                retries += 1
                stats["retried"] += 1
                retry_decoder = {**decoder, "condition_on_previous_text": False, "no_repeat_ngram_size": 4}
                retry_hints = None if reasons else ", ".join(limit_hints(candidates, limits["encode"], 16)) or None
                try:
                    alternate, alternate_info = model.transcribe(clip, **retry_decoder, hotwords=retry_hints)
                    alternate = list(alternate)
                except (RuntimeError, ValueError):
                    stats["retryErrors"] += 1
                    emit(dict(kind="retry-error", parent=primary_id))
                else:
                    emit(dict(kind="retry-window", parent=primary_id, offsetMs=shift,
                              hotwords=retry_hints, noRepeatNgramSize=4, **window_info(alternate_info)))
                    relevant = []
                    for j, attempt in enumerate(alternate):
                        retry_id = f"{primary_id}:retry:{j}"
                        retry_ids.append(retry_id)
                        emit({**raw_segment(attempt, retry_id, track.stem, shift, "retry"), "parent": primary_id})
                        midpoint = shift + (attempt.start + attempt.end) * 500
                        if (attempt.text.strip() and start - 60 <= midpoint <= end + 60
                                and shift + attempt.start * 1000 <= end and shift + attempt.end * 1000 >= start):
                            relevant.append(attempt)
                    action = choose_retry(item, reasons, candidates, relevant, alternate_info, vocabulary, decoder["language"])
                    if action == "retry":
                        selected = [(candidate, shift) for candidate in relevant]
                    elif action == "suppress":
                        selected = []
        stats[action] += 1
        for reason in reasons:
            stats[reason] += 1
        if reasons or candidates or retry_ids:
            emit(dict(kind="decision", parent=primary_id, reasons=reasons, aliasHints=candidates,
                      retry=retry_ids, selection=action))
        for candidate, origin in selected:
            for start_sec, end_sec, text in split_on_silence(candidate, limits["continuationMs"], limits["sentencePauseMs"]):
                if not text:
                    continue
                first = origin + round(start_sec * 1000)
                last = origin + round(end_sec * 1000)
                if action == "retry":
                    first, last = max(start, first), min(end, last)
                if last < first:
                    continue
                row = dict(speakerId=track.stem, startMs=first, endMs=last, text=text,
                           rawSegmentIds=[primary_id, *retry_ids])
                if reasons and action == "original":
                    row["qualityFlags"] = reasons
                yield row


def transcribe_session(directory, model, metadata, vocabulary, options=None, on_track=None):
    options = {} if options is None else options
    decoder = decoder_settings(options)
    tokenizer = model.hf_tokenizer
    encode = lambda text: tokenizer.encode(text, add_special_tokens=False).ids
    budget = number(options, "hotwordTokenBudget", 24, 0, 64, integer=True)
    hints = limit_hints(vocabulary.hints, encode, budget)
    limits = dict(encode=encode, retryBudget=number(options, "retryBudgetPerWindow", 12, 0, 50, integer=True),
                  retryAliases=enabled(options, "retryAliases", False),
                  continuationMs=number(options, "continuationGapMs", CONTINUATION_GAP_MS, 250, 6000, integer=True),
                  sentencePauseMs=number(options, "sentencePauseMs", 1200, 300, 4000, integer=True))
    tracks = sorted(p for p in directory.glob("*.wav") if re.fullmatch(r"[0-9]{17,20}", p.stem))
    if any(track.resolve() != track.absolute() for track in tracks):
        raise ValueError("Piste de transcription indirecte")
    sources = {p.stem for p in directory.glob("*.packets")}
    if not tracks or sources - {p.stem for p in tracks}:
        raise ValueError("Exporter toutes les pistes de la session en WAV avant la transcription")
    stats = Counter(original=0, retried=0, retry=0, suppress=0, retryErrors=0)
    segments = []
    # The exporter can produce a header-only WAV from a torn first packet.
    active_tracks = [track for track in tracks if track.stat().st_size != 44]
    run_id = uuid4().hex
    raw_name = f"transcript-whisper.{run_id}.jsonl"
    temps = []
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=directory, suffix=".tmp", delete=False) as raw:
            temps.append(Path(raw.name))

            def emit(row):
                raw.write(json.dumps(row, ensure_ascii=False, allow_nan=False) + "\n")

            settings = {**decoder, "hotwords": hints, **{key: value for key, value in limits.items() if key != "encode"},
                        "corrections": [dict(variant=rule.variant, canonical=rule.canonical, near=rule.near)
                                        for rule in vocabulary.corrections]}
            emit(dict(kind="run", runId=run_id, configuration=settings, **metadata))
            for index, track in enumerate(active_tracks, 1):
                if on_track:
                    on_track(index, len(active_tracks))
                for window, (audio, offset) in enumerate(audio_windows(contained(directory, track.name)), 1):
                    segments.extend(decode_window(model, track, audio, offset, vocabulary, decoder,
                                                  ", ".join(hints) or None, limits, emit, stats, f"{index}:{window}"))
            segments.sort(key=lambda s: (s["startMs"], s["endMs"], s["speakerId"]))
            segments = join_sentence_fragments(segments, limits["continuationMs"])
            for segment in segments:
                if segment.get("qualityFlags"):
                    continue
                corrected, changes = correct_text(segment["text"], vocabulary.corrections)
                if changes:
                    emit(dict(kind="correction", speakerId=segment["speakerId"], startMs=segment["startMs"],
                              endMs=segment["endMs"], rawSegmentIds=segment["rawSegmentIds"], changes=changes))
                    stats["spellingCorrections"] += len(changes)
                    segment["spellingChanges"] = [{"before": c["before"], "after": c["after"]} for c in changes]
                    segment["text"] = corrected
        result = dict(schemaVersion=1, **metadata, language=decoder["language"] or "auto", timeOrigin="session",
                      speakers=[p.stem for p in tracks], segments=segments, transcriptionRun=run_id,
                      rawWhisper=raw_name, diagnostics=dict(stats))
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=directory, suffix=".tmp", delete=False) as out:
            temps.append(Path(out.name))
            json.dump(result, out, indent=2, ensure_ascii=False, allow_nan=False)
            out.write("\n")
        # Publish the immutable raw file first, so an older dialogue never points at a new run.
        temps[0].replace(directory / raw_name)
        try:
            temps[1].replace(directory / "transcript.json")
        except OSError:
            (directory / raw_name).unlink(missing_ok=True)
            raise
    finally:
        for temp in temps:
            temp.unlink(missing_ok=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("config", type=Path)
    parser.add_argument("session")
    parser.add_argument("--device", choices=["cpu", "cuda"])
    parser.add_argument("--progress", action="store_true")
    parser.add_argument("--excerpt", nargs=3, metavar=("SPEAKER", "START_MS", "END_MS"))
    parser.add_argument("--hint")
    args = parser.parse_args()
    config = json.loads(campaign_profile_path(args.config).read_text(encoding="utf-8-sig"))
    campaign = config["campaign"]
    if not re.fullmatch(r"[a-z][a-z0-9-]{0,40}", campaign) or str(UUID(args.session)) != args.session:
        raise ValueError("Campagne ou session invalide")
    directory = Path("data").absolute() / campaign / args.session
    if directory.resolve() != directory:
        raise ValueError("Dossier de transcription indirect")
    options = config.get("transcription", {})
    name = options.get("model", DEFAULT_MODEL)
    if not re.fullmatch(r"[A-Za-z0-9_-]+", name):
        raise ValueError("Nom du dossier modèle invalide")
    local_model = contained(Path("models"), name)
    if not (local_model / "tokenizer.json").is_file() or not (local_model / "model.bin").is_file():
        raise ValueError("Modèle local incomplet")
    vocabulary = vocabulary_for(options, Path("local").resolve(), Path("profiles").resolve(), campaign, directory)
    device = args.device or options.get("device", "cuda")
    if device not in {"cpu", "cuda"}:
        raise ValueError("Choisir cpu ou cuda")
    os.environ["HF_HUB_OFFLINE"] = "1"
    if sys.platform == "win32" and device == "cuda":
        dlls = Path(sysconfig.get_path("purelib")) / "nvidia/cublas/bin"
        if dlls.is_dir():
            os.environ["PATH"] = str(dlls) + os.pathsep + os.environ["PATH"]
    from faster_whisper import WhisperModel
    from importlib.metadata import version

    def report_track(index, total):
        print(f"RPG_WHISPER\t{name}\t{device}\t{index}\t{total}", flush=True)

    precision = "float16" if device == "cuda" else "int8"
    if args.progress:
        report_track(0, 0)
    model = WhisperModel(str(local_model), device=device, compute_type=precision, local_files_only=True)
    if args.excerpt:
        speaker, first, last = args.excerpt
        start, end = int(first), int(last)
        if not re.fullmatch(r"[0-9]{17,20}", speaker) or not 0 <= start < end <= start + 60000:
            raise ValueError("Extrait invalide")
        track = directory / (speaker + ".wav")
        if track.resolve() != track:
            raise ValueError("Piste indirecte")
        clip, offset = retry_clip(track, start, end)
        if not clip:
            raise ValueError("Extrait audio indisponible")
        encode = lambda text: model.hf_tokenizer.encode(text, add_special_tokens=False).ids
        hints = limit_hints([args.hint], encode, 24) if args.hint else []
        if args.hint and not hints:
            raise ValueError("Indice trop long pour Whisper")
        decoded, _ = model.transcribe(clip, **decoder_settings(options), hotwords=", ".join(hints) or None)
        text = "".join(word.word for piece in decoded for word in (piece.words or [])
                       if start <= offset + (word.start + word.end) * 500 < end).strip()
        print(json.dumps({"text": text, "model": name}, ensure_ascii=False))
        return
    meta = dict(campaign=campaign, sessionId=args.session, model=name, device=device, computeType=precision,
                fasterWhisper=version("faster-whisper"), ctranslate2=version("ctranslate2"))
    result = transcribe_session(directory, model, meta, vocabulary, options,
                                on_track=report_track if args.progress else None)
    print(f"{len(result['segments'])} segments exportés dans {directory / 'transcript.json'}")


if __name__ == "__main__":
    main()
