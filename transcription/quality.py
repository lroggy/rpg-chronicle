"""Flag unreliable decoding and select a local second pass conservatively."""

import math
import re
import unicodedata
from difflib import SequenceMatcher

from corrections import protected_tokens
from settings import spelling, TOKENS


SUBTITLE_CREDIT = re.compile(
    r"^(?:sous[- ]titres?(?: réalisés?| générés?)? par (?:la communauté d['’])?amara\.org"
    r"|sous[- ]titrage [\w’'-]{0,8}\d{2,}[\w’'-]{0,4}"
    r"|merci d['’]avoir regardé (?:cette|la) vidéo)[.!…\s]*$", re.I,
)
FILLERS = frozenset(("ah", "ha", "euh", "hum", "hein", "hm", "oh", "mh"))


def words(text):
    return TOKENS.findall(spelling(text))


def score(item, name):
    value = getattr(item, name, None)
    if isinstance(value, (int, float)) and math.isfinite(value):
        return value
    return None


def is_loop(tokens):
    for size in range(1, min(6, len(tokens) // 4) + 1):
        for i in range(len(tokens) - 4 * size + 1):
            phrase = tokens[i:i + size]
            if tokens[i:i + 4 * size] == phrase * 4 and (
                any(token not in FILLERS for token in phrase) or tokens[i:i + 8 * size] == phrase * 8
            ):
                return True
    return False


def flags(item, vocabulary, language="fr"):
    text = item.text.strip()
    tokens = words(text)
    probability = score(item, "avg_logprob")
    silence = score(item, "no_speech_prob")
    compression = score(item, "compression_ratio")
    reasons = []
    if SUBTITLE_CREDIT.fullmatch(text):
        reasons.append("subtitle-credit")
    if "\ufffd" in text:
        reasons.append("replacement-character")
    if language == "fr" and any(char.isalpha() and "LATIN" not in unicodedata.name(char, "")
                                 for char in text):
        reasons.append("unexpected-script")
    if probability is not None and probability < -1.15:
        reasons.append("low-confidence")
    if silence is not None and silence >= .60 and probability is not None and probability < -.85:
        reasons.append("likely-non-speech")
    if compression is not None and compression >= 2.4:
        reasons.append("high-compression")
    if is_loop(tokens):
        reasons.append("repetition-loop")
    if len(tokens) >= 6 and item.end - item.start < .25:
        reasons.append("collapsed-timing")
    elif len(tokens) >= 10 and len(tokens) > 9 * (item.end - item.start):
        reasons.append("excessive-word-rate")
    names = vocabulary.matches(text)
    if len(names) >= 5 and (text.count(",") >= 3 or probability is not None and probability < -.8):
        reasons.append("catalogue-density")
    return reasons


def agree_with_alias(original, candidates, retry, vocabulary):
    reference = words(original)
    revised = words(retry)
    if not reference or not revised or not set(map(spelling, candidates)) & vocabulary.matches(retry):
        return False
    return SequenceMatcher(a=reference, b=revised, autojunk=False).ratio() >= .65 or (
        len(reference) <= 3 and vocabulary.alias_pattern is not None
        and words(vocabulary.alias_pattern.sub(lambda m: vocabulary.aliases[m[0]], spelling(original))) == revised
    )


def choose_retry(item, reasons, candidates, retry, info, vocabulary, language="fr"):
    """Return original, retry, or suppress with evidence. Nothing mutates raw attempts."""
    suspect = [flags(candidate, vocabulary, language) for candidate in retry]
    original_words = len(words(item.text))
    retry_text = " ".join(candidate.text.strip() for candidate in retry)
    retry_words = len(words(retry_text))
    if retry_words and not any(suspect) and protected_tokens(item.text) == protected_tokens(retry_text):
        if reasons:
            if reasons != ["low-confidence"] or retry_words >= max(1, original_words * .6):
                return "retry"
        elif agree_with_alias(item.text, candidates, retry_text, vocabulary):
            return "retry"
    decoded_duration = score(info, "duration_after_vad")
    if not retry_words and ("likely-non-speech" in reasons or (
        decoded_duration is not None and decoded_duration < .20
        and any(reason in reasons for reason in ("subtitle-credit", "low-confidence", "replacement-character"))
    )):
        return "suppress"
    return "original"
