import json
import tempfile
import unittest
import wave
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

from corrections import Correction, correct_text
from quality import choose_retry, flags
from settings import Vocabulary, campaign_profile_path, decoder_settings, limit_hints, vocabulary_for
from transcribe import join_sentence_fragments, split_on_silence, transcribe_session


def fixture(text, start=0, end=2, **scores):
    return SimpleNamespace(text=text, start=start, end=end, **scores)


def fake_model():
    model = Mock()
    model.hf_tokenizer.encode.side_effect = lambda text, **_: SimpleNamespace(ids=text.split())
    return model


class TranscriptionTest(unittest.TestCase):
    def test_campaign_profile_accepts_legacy_command_paths(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            old = root / "voice.json"
            current = root / "campaign.json"
            old.write_text("{}", encoding="utf-8")
            self.assertEqual(campaign_profile_path(current), old)
            current.write_text("{}", encoding="utf-8")
            self.assertEqual(campaign_profile_path(old), current)
            old.unlink()
            self.assertEqual(campaign_profile_path(old), current)

    def test_scoped_vocabulary_and_token_budget(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            session = root / "data" / "session"
            for path, data in (
                (session, {"hotwords": ["Les Hautes Rives"]}),
                (root / "campaigns/aube", {"lexicon": ["Aurore"], "hotwords": ["Ronce"], "aliases": {"ronse": "Ronce"}}),
                (root / "systems/jeu", {"hotwords": ["dé rouge"], "corrections": [
                    {"variant": "jet corail-lle", "canonical": "jet Corail"},
                ]}),
                (root / "campaigns/autre", {"hotwords": ["Intrus"], "corrections": [
                    {"variant": "jet corail-lle", "canonical": "jet Intrus"},
                ]}),
                (root, {"hotwords": ["Français"]}),
            ):
                path.mkdir(exist_ok=True, parents=True)
                (path / "transcription-lexicon.json").write_text(json.dumps(data), encoding="utf-8")
            lex = vocabulary_for({"system": "jeu"}, root, root / "profiles", "aube", session)
            self.assertEqual(lex.hints, ["Les Hautes Rives", "Ronce", "dé rouge"])
            self.assertEqual(limit_hints(lex.hints, str.split, 4), ["Les Hautes Rives", "Ronce"])
            self.assertEqual(limit_hints(lex.hints, str.split, 0), [])
            self.assertEqual(lex.candidates("On rejoint Ronse."), ["Ronce"])
            self.assertEqual(lex.candidates("Ronsera"), [])
            self.assertNotIn("intrus", lex.names)
            self.assertEqual(correct_text("Un jet corail-lle.", lex.corrections)[0], "Un jet Corail.")
            another = vocabulary_for({}, root, root / "profiles", "autre", session)
            self.assertEqual(correct_text("Un jet corail-lle.", another.corrections)[0], "Un jet Intrus.")
            with self.assertRaises(ValueError):
                vocabulary_for({"system": "../jeu"}, root, root / "profiles", "aube", session)

    def test_decoder_defaults_language_and_campaign_overrides(self):
        self.assertEqual(decoder_settings({})["language"], "fr")
        self.assertFalse(decoder_settings({})["condition_on_previous_text"])
        settings = decoder_settings({"language": "auto", "conditionOnPreviousText": True,
                                     "vad": {"threshold": .55, "minSpeechMs": 150}})
        self.assertIsNone(settings["language"])
        self.assertEqual(settings["task"], "transcribe")
        self.assertEqual(settings["vad_parameters"]["min_speech_duration_ms"], 150)
        with self.assertRaises(ValueError):
            decoder_settings({"vad": {"threshold": 1.1}})

    def test_word_timing_splits_a_long_silence_without_changing_the_words(self):
        word = lambda start, end, text: SimpleNamespace(start=start, end=end, word=text)
        item = SimpleNamespace(start=0, end=3.1, text="Va bien. Puis oui.", words=[
            word(0, .1, " Va"), word(.2, .5, " bien."),
            word(2.2, 2.5, " Puis"), word(2.6, 3.1, " oui."),
        ])
        self.assertEqual(split_on_silence(item), [(0, .5, "Va bien."), (2.2, 3.1, "Puis oui.")])
        item.words[1].word = " bien"
        item.text = "Va bien Puis oui."
        self.assertEqual(split_on_silence(item), [(0, 3.1, item.text)])

    def test_incomplete_sentences_join_across_model_boundaries(self):
        def segment(speaker, start, end, text):
            return dict(speakerId=speaker, startMs=start, endMs=end, text=text)

        fragments = [
            segment("a", 0, 1000, "Sur le chemin"),
            segment("a", 3500, 4000, "nous avons"),
            segment("a", 4600, 5000, "attendu."),
            segment("a", 5300, 6000, "Ensuite nous avons"),
            segment("b", 5500, 6500, "Pardon ?"),
            segment("a", 6600, 8000, "traversé la rivière."),
        ]
        self.assertEqual(join_sentence_fragments(fragments), [
            segment("a", 0, 5000, "Sur le chemin nous avons attendu."), *fragments[3:],
        ])
        self.assertEqual(fragments[0]["text"], "Sur le chemin")
        self.assertEqual(len(join_sentence_fragments([
            segment("a", 0, 1500, "On entend"),
            {**segment("a", 2000, 3500, "Sous-titres réalisés par Amara.org."), "qualityFlags": ["subtitle-credit"]},
        ])), 2)

    def test_flags_detect_report_patterns_without_treating_suggestions_as_truth(self):
        lex = Vocabulary([("campaign", {"lexicon": ["Ronce", "Brume", "Aurore", "Écorce", "Haute-Rive", "Givre"]})])
        self.assertIn("repetition-loop", flags(fixture("Ben écoutez, sur ce, sur ce, sur ce, sur ce."), lex))
        self.assertIn("catalogue-density", flags(fixture("Ronce, Brume, Aurore, Écorce, Haute-Rive, Givre."), lex))
        self.assertEqual(flags(fixture("Euh, ha ha ha, je push en high fantasy."), lex), [])
        self.assertIn("unexpected-script", flags(fixture("Un nom 이�, dans le bruit."), lex))
        self.assertEqual(flags(fixture("한글"), lex, None), [])
        self.assertIn("replacement-character", flags(fixture("Un nom �."), lex))
        self.assertIn("subtitle-credit", flags(fixture("Sous-titrage ST’501"), lex))
        self.assertEqual(flags(fixture("On a parlé du sous-titrage de la vidéo."), lex), [])
        ordinary = fixture("On visite la basilique dans un an, repère la place.")
        self.assertEqual(flags(ordinary, lex), [])
        silence = fixture("Une sortie.", avg_logprob=-1.4, no_speech_prob=.9)
        self.assertEqual(choose_retry(silence, flags(silence, lex), [], [], None, lex), "suppress")
        recitation = fixture("Ronce, Brume, Aurore, Écorce, Haute-Rive, Givre.")
        self.assertEqual(choose_retry(recitation, flags(recitation, lex), [], [recitation], None, lex), "original")

    def test_elision_rejoins_only_an_uninterrupted_speaker(self):
        first = dict(speakerId="a", startMs=0, endMs=200, text="C")
        second = dict(speakerId="a", startMs=230, endMs=900, text="'est décidé.")
        self.assertEqual(join_sentence_fragments([first, second])[0]["text"], "C'est décidé.")
        intervening = dict(speakerId="b", startMs=210, endMs=450, text="Oui !")
        self.assertEqual(join_sentence_fragments([first, intervening, second]), [first, intervening, second])
        first["text"], second["text"] = "Je", "ne sais pas."
        self.assertEqual(join_sentence_fragments([first, second])[0]["text"], "Je ne sais pas.")
        self.assertEqual(join_sentence_fragments([first, intervening, second]), [first, intervening, second])

    def test_scoped_spellings_keep_numbers_negations_and_ordinary_words(self):
        rules = [Correction.parse(entry) for entry in [
            {"variant": "section corail-lle", "canonical": "section Corail"},
            {"variant": "chevalier Anne-Na", "canonical": "chevalier Anna"},
            {"variant": "Bonjour Oscar", "canonical": "Bonjour Oskar", "near": ["son perroquet"]},
            {"variant": "avant l'heure du verre", "canonical": "avant l'heure du Verre"},
        ]]
        pairs = [
            ("La section corail-lle annonce difficulté 5 et six succès.",
             "La section Corail annonce difficulté 5 et six succès."),
            ("C'est peut-être le chevalier Anne-Na, il n’a pas menti.", "C'est peut-être le chevalier Anna, il n’a pas menti."),
            ("Bonjour Oscar, dit-il à son perroquet.", "Bonjour Oskar, dit-il à son perroquet."),
            ("Bonjour Oscar. Il nourrit son perroquet.", "Bonjour Oscar. Il nourrit son perroquet."),
            ("avant l’heure du verre", "avant l'heure du Verre"),
            ("J'ai acheté un coca à Calais.", "J'ai acheté un coca à Calais."),
        ]
        for before, after in pairs:
            with self.subTest(before=before):
                self.assertEqual(correct_text(before, rules)[0], after)
                self.assertEqual(correct_text(before, [])[0], before)
        with self.assertRaises(ValueError):
            Correction.parse({"variant": "six dés", "canonical": "dix dés"})
        with self.assertRaises(ValueError):
            Correction.parse({"variant": "coca", "canonical": "cocard"})
        source = fixture("Il n’a pas voulu lancer six dés.", avg_logprob=-1.3)
        for altered in ("Il a voulu lancer six dés.", "Il n’a pas voulu lancer dix dés."):
            lex = Vocabulary([])
            self.assertEqual(choose_retry(source, ["low-confidence"], [], [fixture(altered)], None, lex), "original")

    def test_spelling_changes_are_audited_with_original_ids_and_timing(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            speaker = "10000000000000001"
            (folder / (speaker + ".wav")).touch()
            model = fake_model()
            model.transcribe.return_value = ([fixture("Je parle à la section corail-lle.")], None)
            lex = Vocabulary([("campaign", {"corrections": [
                {"variant": "section corail-lle", "canonical": "section Corail"},
            ]})])
            result = transcribe_session(folder, model, {}, lex)
            row, = result["segments"]
            self.assertEqual(row["text"], "Je parle à la section Corail.")
            self.assertEqual((row["speakerId"], row["startMs"], row["endMs"]), (speaker, 0, 2000))
            journal = [json.loads(line) for line in (folder / result["rawWhisper"]).read_text(encoding="utf-8").splitlines()]
            self.assertEqual(journal[1]["kind"], "window")
            self.assertEqual(journal[2]["text"], "Je parle à la section corail-lle.")
            self.assertEqual(journal[3]["rawSegmentIds"], row["rawSegmentIds"])
            self.assertEqual(journal[3]["changes"][0]["before"], "section corail-lle")

    def test_overlap_rerun_and_interrupted_job(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            speakers = ["10000000000000001", "10000000000000002"]
            for speaker in speakers:
                (folder / (speaker + ".wav")).touch()

            def infer(filename, **options):
                self.assertEqual(options["hotwords"], "Aurore")
                start = 2 if Path(filename).stem == speakers[0] else 1
                return [SimpleNamespace(start=start, end=3, text=" Bonjour ")], None

            model = fake_model()
            model.transcribe.side_effect = infer
            track_progress = Mock()
            vocabulary = Vocabulary([("session", {"hotwords": ["Aurore"]})])
            for _ in range(2):
                result = transcribe_session(folder, model, {}, vocabulary, on_track=track_progress)
                self.assertEqual([s["speakerId"] for s in result["segments"]], speakers[::-1])
                self.assertEqual([s["endMs"] for s in result["segments"]], [3000, 3000])
            self.assertEqual([call.args for call in track_progress.call_args_list], [(1, 2), (2, 2)] * 2)
            previous = (folder / "transcript.json").read_bytes()
            artifacts = sorted(folder.glob("transcript-whisper.*.jsonl"))
            model.transcribe.side_effect = [([], None), RuntimeError("interruption")]
            with self.assertRaises(RuntimeError):
                transcribe_session(folder, model, {}, vocabulary)
            self.assertEqual((folder / "transcript.json").read_bytes(), previous)
            self.assertEqual(sorted(folder.glob("transcript-whisper.*.jsonl")), artifacts)

    def test_retry_uses_the_same_track_without_hints_and_preserves_auditable_raw_text(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            speaker = "10000000000000001"
            with wave.open(str(folder / (speaker + ".wav")), "wb") as track:
                track.setparams((1, 2, 48000, 0, "NONE", "not compressed"))
                track.writeframes(bytes(48000 * 6))
            corrupt = fixture(" Ben, sur ce, sur ce, sur ce, sur ce. ", 1, 2.5, compression_ratio=3.0)
            recovered = fixture(" Bon, à plus ! ", .4, 1.5, avg_logprob=-.2,
                                words=[SimpleNamespace(start=.4, end=.6, word=" Bon,", probability=.91)])
            neutral = fixture(" Dans un an, je visite la basilique ; je push après. ", 2.6, 5.5)
            model = fake_model()
            model.transcribe.side_effect = [([corrupt, neutral], None), ([recovered], None)]
            lex = Vocabulary([("campaign", {"lexicon": ["basilic"], "hotwords": ["basilic"],
                                            "aliases": {"basilique": "basilic"}})])
            result = transcribe_session(folder, model, {}, lex, {"conditionOnPreviousText": True})
            retry = model.transcribe.call_args_list[1].kwargs
            self.assertFalse(retry["condition_on_previous_text"])
            self.assertIsNone(retry["hotwords"])
            self.assertEqual(result["segments"][0]["text"], "Bon, à plus !")
            self.assertEqual(result["segments"][0]["startMs"], 1160)
            self.assertIn("basilique ; je push", result["segments"][1]["text"])
            rows = [json.loads(line) for line in (folder / result["rawWhisper"]).read_text(encoding="utf-8").splitlines()]
            self.assertEqual(next(row for row in rows if row.get("attempt") == "first")["text"], corrupt.text)
            self.assertEqual(next(row for row in rows if row.get("attempt") == "retry")["words"][0]["probability"], .91)

    def test_long_wave_preserves_samples_and_time_across_window_boundaries(self):
        from transcribe import audio_windows

        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "long.wav"
            sample = bytes([100, 0])
            data = sample * 38400 + bytes(19200) + sample * 96000
            with wave.open(str(path), "wb") as target:
                target.setparams((1, 2, 48000, 0, "NONE", "not compressed"))
                target.writeframes(data)
            reconstructed = bytearray()
            for chunk, offset in audio_windows(path, seconds=1):
                self.assertEqual(offset, round(len(reconstructed) / 96))
                with wave.open(chunk, "rb") as source:
                    reconstructed.extend(source.readframes(source.getnframes()))
            self.assertEqual(reconstructed, data)
