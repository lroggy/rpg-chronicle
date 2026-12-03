import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

from transcribe import name_corrector, transcribe_session


class TranscriptionTest(unittest.TestCase):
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
            for _ in range(2):
                result = transcribe_session(folder, model, {}, ["Aurore"])
                self.assertEqual([s["speakerId"] for s in result["segments"]], speakers[::-1])
                self.assertEqual([s["endMs"] for s in result["segments"]], [3000, 3000])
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
