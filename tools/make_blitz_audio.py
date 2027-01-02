"""Render 38 compact British letter/digit/keyword clips for the UK Postcode & Code Blitz drill.

Usage: python tools/make_blitz_audio.py
Outputs 24 kHz mono 64k MP3 files into public/audio/blitz/.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

ROOT = Path(__file__).resolve().parent.parent
CACHE = Path.home() / ".cache" / "ielts-tts"
FFMPEG = Path(sys.executable).parent / "ffmpeg"
OUT = ROOT / "public" / "audio" / "blitz"
RATE = 24000

# Phonetic prompts so Kokoro speaks crisp British letter names instead of schwas
TOKENS: dict[str, str] = {
    "a": "ay.", "b": "bee.", "c": "see.", "d": "dee.", "e": "ee.",
    "f": "ef.", "g": "gee.", "h": "aitch.", "i": "eye.", "j": "jay.",
    "k": "kay.", "l": "el.", "m": "em.", "n": "en.", "o": "oh.",
    "p": "pee.", "q": "cue.", "r": "are.", "s": "ess.", "t": "tee.",
    "u": "you.", "v": "vee.", "w": "double you.", "x": "ex.", "y": "why.",
    "z": "zed.",
    "0": "zero.", "1": "one.", "2": "two.", "3": "three.", "4": "four.",
    "5": "five.", "6": "six.", "7": "seven.", "8": "eight.", "9": "nine.",
    "oh": "oh.", "double": "double.",
}


def trim_and_level(x: np.ndarray, rms: float = 0.13) -> np.ndarray:
    active = np.flatnonzero(np.abs(x) > 0.015)
    if len(active) > 0:
        pad = int(0.025 * RATE)
        x = x[max(0, active[0] - pad) : min(len(x), active[-1] + pad)]
    loud = x[np.abs(x) > 0.02]
    if len(loud) > 0:
        x = x * (rms / np.sqrt(np.mean(loud**2)))
    x = np.tanh(x / 0.9) * 0.9
    fade = min(int(0.008 * RATE), len(x) // 2)
    if fade > 0:
        ramp = np.linspace(0, 1, fade, dtype=np.float32)
        x[:fade] *= ramp
        x[-fade:] *= ramp[::-1]
    return x.astype(np.float32)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    tts = Kokoro(str(CACHE / "kokoro-v1.0.onnx"), str(CACHE / "voices-v1.0.bin"))
    total_bytes = 0
    for key, spoken in TOKENS.items():
        samples, rate = tts.create(spoken, voice="bf_emma", speed=1.05, lang="en-gb")
        assert rate == RATE
        clean = trim_and_level(samples)
        wav = OUT / f"{key}.wav"
        mp3 = OUT / f"{key}.mp3"
        sf.write(wav, clean, RATE)
        subprocess.run(
            [str(FFMPEG), "-y", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-b:a", "64k", str(mp3)],
            check=True,
        )
        wav.unlink()
        size = mp3.stat().st_size
        total_bytes += size
        print(f"{key:6s}: {len(clean) / RATE:.2f}s ({size / 1024:.1f} KB)")
    print(f"TOTAL: {len(TOKENS)} files, {total_bytes / 1024:.1f} KB")


if __name__ == "__main__":
    main()
