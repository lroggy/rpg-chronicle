import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

from transcribe import join_sentence_fragments, name_corrector, split_on_silence, transcribe_session, transcription_terms


class TranscriptionTest(unittest.TestCase):
    def test_campaign_words_guide_decoding_and_general_words_only_correct(self):
        names, aliases, hotwords = transcription_terms(
            {"lexicon": ["Aurore"], "aliases": {"Auroreuh": "Aurore"}},
            {"lexicon": ["Ronce"], "aliases": {"ronse": "Ronce"}},
            {"lexicon": ["d’accord", "Ronse"], "aliases": {"daccor": "d’accord", "ronç": "Ronse"}},
        )
        self.assertEqual(hotwords, "Aurore, Ronce")
        self.assertEqual(name_corrector(names, aliases)("auroreuh, ronse, daccor"), "Aurore, Ronce, d’accord")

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
            segment("a", 2000, 3500, "Sous-titres réalisés par Amara.org."),
        ])), 2)

    def test_campaign_names_are_bounded_and_unambiguous(self):
        fix = name_corrector(["Aurore"], {"Haut Rore": "Aurore"})
        self.assertEqual(fix("HAUT RORE, aurore, aurores."), "Aurore, Aurore, aurores.")
        with self.assertRaises(ValueError):
            name_corrector(["Aurore", "Alve"], {"aurore": "Alve"})
        with self.assertRaises(ValueError):
            name_corrector([], {"Haut Rore": "Aurore"})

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

            model = Mock()
            model.transcribe.side_effect = infer
            track_progress = Mock()
            for _ in range(2):
                result = transcribe_session(folder, model, {}, ["Aurore"], on_track=track_progress)
                self.assertEqual([s["speakerId"] for s in result["segments"]], speakers[::-1])
                self.assertEqual([s["endMs"] for s in result["segments"]], [3000, 3000])
            self.assertEqual([call.args for call in track_progress.call_args_list], [(1, 2), (2, 2)] * 2)
            previous = (folder / "transcript.json").read_bytes()
            model.transcribe.side_effect = [([], None), RuntimeError("interruption")]
            with self.assertRaises(RuntimeError):
                transcribe_session(folder, model, {}, [])
            self.assertEqual((folder / "transcript.json").read_bytes(), previous)

    def test_long_wave_preserves_samples_and_time_across_window_boundaries(self):
        import wave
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
