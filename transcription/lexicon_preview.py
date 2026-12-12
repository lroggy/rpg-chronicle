"""Preview the effective Whisper hints and spelling rules without loading Whisper."""

import json
import re
import sys
from pathlib import Path

from corrections import correct_text
from settings import DEFAULT_MODEL, campaign_profile_path, contained, limit_hints, number, spelling, vocabulary_for


def main():
    profile, session = sys.argv[1:3]
    config = json.loads(campaign_profile_path(Path(profile)).read_text(encoding="utf-8-sig"))
    campaign = config["campaign"]
    options = config.get("transcription", {})
    edited = json.load(sys.stdin)
    sources = vocabulary_for(options, Path("local").resolve(), Path("profiles").resolve(), campaign,
                             Path("data").resolve() / campaign / session, edited["lexicon"])
    model = options.get("model", DEFAULT_MODEL)
    if not re.fullmatch(r"[A-Za-z0-9_-]+", model):
        raise ValueError("Nom de modèle invalide")
    tokenizer_file = contained(Path("models"), model) / "tokenizer.json"
    budget = number(options, "hotwordTokenBudget", 24, 0, 64, integer=True)
    distinct = dict(reversed([(spelling(hint), hint) for hint in sources.hints]))
    if tokenizer_file.is_file():
        from tokenizers import Tokenizer
        tokenizer = Tokenizer.from_file(str(tokenizer_file))
        selected = limit_hints(sources.hints, lambda text: tokenizer.encode(text, add_special_tokens=False).ids, budget)
        picked = set(map(spelling, selected))
        skipped = list(dict.fromkeys(hint for hint in sources.hints if spelling(hint) not in picked))
    else:
        selected, skipped = None, list(distinct.values())
    result, changes = correct_text(edited["sample"], sources.corrections)
    print(json.dumps(dict(budget=budget, model=model, selected=selected, skipped=skipped,
                          result=result, changes=changes), ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError) as error:
        print(json.dumps({"error": str(error)}, ensure_ascii=False))
