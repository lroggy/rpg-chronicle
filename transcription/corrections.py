"""Narrow, auditable spelling rules. Audio attribution and order stay intact."""

import re
from dataclasses import dataclass


APOSTROPHES = "['’]"
PROTECTED = re.compile(
    r"[+−-]?\d+(?:[.,]\d+)?|\b(?:ne|non|pas|jamais|aucunes?|aucuns?|ni|sans|(?:plus|moins) un|peut-être"
    r"|zéro|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze"
    r"|quinze|seize|vingt|trente|quarante|cinquante|soixante|cent|mille)\b|\bn['’]", re.I,
)


def _literal(phrase):
    pattern = r"\s+".join(APOSTROPHES.join(map(re.escape, re.split(APOSTROPHES, word))) for word in phrase.split())
    return re.compile(r"(?<![\w-])" + pattern + r"(?![\w-])", re.I)


def protected_tokens(text):
    return [word.lower().replace("’", "'") for word in PROTECTED.findall(text)]


@dataclass(frozen=True)
class Correction:
    variant: str
    canonical: str
    near: tuple
    pattern: re.Pattern
    anchors: tuple

    @classmethod
    def parse(cls, rule):
        if not isinstance(rule, dict):
            raise ValueError("Correction de transcription invalide")
        variant, canonical, near = rule.get("variant"), rule.get("canonical"), rule.get("near", [])
        if (not isinstance(variant, str) or not re.search(r"\w", variant)
                or not isinstance(canonical, str) or not re.search(r"\w", canonical)
                or not isinstance(near, list) or not all(isinstance(s, str) and re.search(r"\w", s) for s in near)):
            raise ValueError("Une correction exige une variante, une graphie et des indices textuels valides")
        variant, canonical = variant.strip(), canonical.strip()
        if len(variant.split()) == 1 and not near:
            raise ValueError("Une correction portant sur un seul mot exige un contexte")
        if protected_tokens(variant) != protected_tokens(canonical):
            raise ValueError("Une correction ne peut modifier les nombres ou les négations")
        near = tuple(s.strip() for s in near)
        return cls(variant, canonical, near, _literal(variant), tuple(_literal(s) for s in near))

    def applies(self, source, start, end):
        if not self.anchors:
            return True
        # Restrict the evidence to the same sentence and the same speaker fragment.
        left = re.split(r"[.!?…]", source[max(0, start - 100):start])[-1]
        right = re.split(r"[.!?…]", source[end:end + 100])[0]
        return any(anchor.search(left) or anchor.search(right) for anchor in self.anchors)


def correct_text(text, rules):
    changes = []
    for rule in rules:
        for match in rule.pattern.finditer(text):
            start, end = match.span()
            if not rule.applies(text, start, end) or any(start < c["end"] and end > c["start"] for c in changes):
                continue
            before, after = match[0], rule.canonical
            if before[0].isupper():
                after = after[0].upper() + after[1:]
            if before != after:
                changes.append(dict(start=start, end=end, before=before, after=after))
    changes.sort(key=lambda c: c["start"])
    corrected = text
    for change in reversed(changes):
        corrected = corrected[:change["start"]] + change["after"] + corrected[change["end"]:]
    return corrected, changes
