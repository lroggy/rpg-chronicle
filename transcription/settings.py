"""Validated decoder settings and campaign vocabulary."""

import json
import re
import unicodedata

from corrections import Correction

IDENTIFIER = re.compile(r"[a-z][a-z0-9-]{0,40}")
TOKENS = re.compile(r"[^\W_]+(?:[-’'][^\W_]+)*", re.UNICODE)
DEFAULT_MODEL = "faster-whisper-medium"


def contained(parent, name):
    root = parent.resolve()
    path = (root / name).resolve()
    if not path.is_relative_to(root):
        raise ValueError("Chemin hors du dossier autorisé")
    return path


def campaign_profile_path(path):
    if path.name.lower() in {"campaign.json", "voice.json", "voices.json"}:
        for name in ("campaign.json", "voice.json", "voices.json"):
            candidate = path.with_name(name)
            if candidate.exists() or candidate.is_symlink():
                if candidate.resolve() != candidate.absolute() or not candidate.is_file():
                    raise ValueError("Profil de campagne indirect ou invalide")
                return candidate
    return path


def spelling(text):
    return unicodedata.normalize("NFKC", text).casefold().replace("’", "'")


def read_lexicon(path):
    if not path.exists():
        return {}
    if path.resolve() != path:
        raise ValueError("Lexique indirect")
    result = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(result, dict):
        raise ValueError("Le lexique doit former un objet")
    return result


def terms(value, label, hints=False):
    if not isinstance(value, list) or not all(
        isinstance(word, str) and word.strip()
        and (not hints or len(word) <= 100 and not any(
            unicodedata.category(char).startswith("C") or char == "," for char in word
        ))
        for word in value
    ):
        raise ValueError(label + " doit être une liste de termes valides")
    return [word.strip() for word in value]


def limit_hints(hints, encode, budget):
    selected = []
    seen = set()
    for hint in hints:
        key = spelling(hint)
        if key in seen:
            continue
        candidate = " " + ", ".join([*selected, hint])
        if len(encode(candidate)) <= budget:
            selected.append(hint)
            seen.add(key)
    return selected


class Vocabulary:
    def __init__(self, sources):
        self.names = {}
        self.hints = []
        self.corrections = []
        aliases = {}
        rule_keys = set()
        for label, source in sources:
            for name in terms(source.get("lexicon", []), label):
                self.names.setdefault(spelling(name), name)
            explicit = terms(source.get("hotwords", []), "hotwords (" + label + ")", hints=True)
            for name in explicit:
                self.names.setdefault(spelling(name), name)
            if label != "general":
                self.hints.extend(explicit)
            variants = source.get("aliases", {})
            if not isinstance(variants, dict):
                raise ValueError("Les variantes doivent former un objet")
            for alias, target in variants.items():
                terms([alias, target], "aliases")
                aliases.setdefault(spelling(alias.strip()), spelling(target.strip()))
            rules = source.get("corrections", [])
            if not isinstance(rules, list):
                raise ValueError("Les corrections doivent former une liste")
            for entry in rules:
                rule = Correction.parse(entry)
                key = (spelling(rule.variant), frozenset(map(spelling, rule.near)))
                if key not in rule_keys:
                    self.corrections.append(rule)
                    rule_keys.add(key)
        # A known canonical spelling must never be treated as a misrecognition of another word.
        self.aliases = {alias: self.names[target] for alias, target in aliases.items()
                        if alias not in self.names and target in self.names}
        self.catalogue_pattern = self.pattern(self.names)
        self.alias_pattern = self.pattern(self.aliases)

    @staticmethod
    def pattern(entries):
        if entries:
            alternatives = "|".join(re.escape(key) for key in sorted(entries, key=len, reverse=True))
            return re.compile(r"(?<![\w-])(?:" + alternatives + r")(?![\w-])")
        return None

    def matches(self, text):
        return set(self.catalogue_pattern.findall(spelling(text))) if self.catalogue_pattern else set()

    def candidates(self, text):
        if not self.alias_pattern:
            return []
        return list(dict.fromkeys(self.aliases[match.group()] for match in self.alias_pattern.finditer(spelling(text))))


def vocabulary_for(options, local, profiles, campaign, directory, campaign_lexicon=None):
    if not IDENTIFIER.fullmatch(campaign):
        raise ValueError("Campagne de transcription invalide")
    system = options.get("system")
    sources = [
        ("session", read_lexicon(directory / "transcription-lexicon.json")),
        ("campaign-profile", options),
        ("campaign", campaign_lexicon if campaign_lexicon is not None else
         read_lexicon(local / "campaigns" / campaign / "transcription-lexicon.json")),
    ]
    if system is not None:
        if not isinstance(system, str) or not IDENTIFIER.fullmatch(system):
            raise ValueError("Système de jeu invalide")
        for root in (local, profiles):
            file = root / "systems" / system / "transcription-lexicon.json"
            sources.append(("system", read_lexicon(file)))
    sources.append(("general", read_lexicon(local / "transcription-lexicon.json")))
    return Vocabulary(sources)


def number(options, key, default, minimum, maximum, integer=False):
    value = options.get(key, default)
    allowed = (int,) if integer else (int, float)
    if type(value) not in allowed or not minimum <= value <= maximum:
        raise ValueError(f"{key} doit être compris entre {minimum} et {maximum}")
    return value


def enabled(options, key, default):
    value = options.get(key, default)
    if type(value) is not bool:
        raise ValueError(f"{key} doit être un booléen")
    return value


def decoder_settings(options):
    language = options.get("language", "fr")
    if not isinstance(language, str) or not re.fullmatch(r"[a-z]{2,3}|auto", language):
        raise ValueError("language doit être un code de langue Whisper ou auto")
    temperature = options.get("temperatures", [0.0, 0.2, 0.4, 0.6, 0.8, 1.0])
    if not isinstance(temperature, list) or not temperature or len(temperature) > 6 or any(
        type(item) not in (int, float) or not 0 <= item <= 1 for item in temperature
    ):
        raise ValueError("temperatures doit contenir de 1 à 6 valeurs entre 0 et 1")
    vad = options.get("vad", {})
    if not isinstance(vad, dict):
        raise ValueError("vad doit former un objet")
    return {
        "language": None if language == "auto" else language,
        "task": "transcribe",
        "condition_on_previous_text": enabled(options, "conditionOnPreviousText", False),
        "word_timestamps": True,
        "temperature": tuple(temperature),
        "beam_size": number(options, "beamSize", 5, 1, 10, integer=True),
        "compression_ratio_threshold": number(options, "compressionRatioThreshold", 2.4, 1, 5),
        "log_prob_threshold": number(options, "logProbThreshold", -1.0, -4, 0),
        "no_speech_threshold": number(options, "noSpeechThreshold", .6, 0, 1),
        "hallucination_silence_threshold": number(options, "hallucinationSilenceSeconds", 1.5, .2, 8),
        "vad_filter": enabled(vad, "enabled", True),
        "vad_parameters": {
            "threshold": number(vad, "threshold", .50, .1, .95),
            "min_speech_duration_ms": number(vad, "minSpeechMs", 0, 0, 500, integer=True),
            "min_silence_duration_ms": number(vad, "minSilenceMs", 700, 100, 3000, integer=True),
            "speech_pad_ms": number(vad, "paddingMs", 400, 0, 1000, integer=True),
        },
    }
