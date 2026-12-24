"""Render every episode in public/episodes.json: one clip per question and one full clip.

Usage: python tools/make_episode.py
Writes the start and end second of each line in the full clip back to the JSON.
All sound effects are synthesised here, so there is nothing to license.
"""
import json
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro
from make_audio import CACHE, FFMPEG, ROOT

RATE = 24000
PAUSE = 0.35  # default silence between two lines
EPISODES = ROOT / "public/episodes.json"


def silence(seconds: float) -> np.ndarray:
    return np.zeros(int(seconds * RATE), dtype=np.float32)


def phone(x: np.ndarray) -> np.ndarray:
    """Keep the telephone band, with soft edges."""
    spectrum, f = np.fft.rfft(x), np.fft.rfftfreq(len(x), 1 / RATE)
    gain = 1 / (1 + (280 / np.maximum(f, 1)) ** 6) / (1 + (f / 3600) ** 8)
    return np.fft.irfft(spectrum * gain, len(x)).astype(np.float32)


def level(x: np.ndarray, rms: float) -> np.ndarray:
    """Bring speech to one loudness, measured where somebody is talking."""
    loud = x[np.abs(x) > 0.02]
    x = x * (rms / np.sqrt(np.mean(loud**2)))
    return np.tanh(x / 0.9) * 0.9


def fade(x: np.ndarray, seconds: float = 0.01) -> np.ndarray:
    n = min(int(seconds * RATE), len(x) // 2)
    ramp = np.linspace(0, 1, n, dtype=np.float32)
    x = x.copy()
    x[:n] *= ramp
    x[-n:] *= ramp[::-1]
    return x


def tone(freqs: list[float], seconds: float, gain: float) -> np.ndarray:
    t = np.arange(int(seconds * RATE)) / RATE
    return fade(sum(np.sin(2 * np.pi * f * t) for f in freqs).astype(np.float32) * gain / len(freqs))


def ring() -> np.ndarray:
    """British ringing tone, then the click of an answered call."""
    burst = tone([400, 450], 0.4, 0.16)
    double = np.concatenate([burst, silence(0.2), burst])
    return np.concatenate([silence(0.2), double, silence(1.1), double, silence(0.6)])


def key(midi: int, seconds: float) -> np.ndarray:
    """One soft piano-like note: decaying, slightly sharp overtones."""
    t = np.arange(int(seconds * RATE)) / RATE
    f = 440 * 2 ** ((midi - 69) / 12)
    x = sum(np.sin(2 * np.pi * f * n * np.sqrt(1 + 0.0004 * n * n) * t) * np.exp(-t * (1.3 + 0.8 * n)) / n**1.5 for n in range(1, 7))
    x *= np.minimum(1, t / 0.004)
    return fade(x.astype(np.float32), 0.004)


def music(seconds: float) -> np.ndarray:
    """A slow waltz in A minor, long enough for `seconds`."""
    beat = 0.42
    bars = [(45, 60, 64, 76), (41, 60, 65, 77), (43, 59, 62, 74), (40, 59, 64, 71)]
    out = silence(seconds + 3)
    for i in range(int(seconds / beat) + 1):
        bass, low, high, melody = bars[i // 3 % len(bars)]
        for note, gain in ([(bass, 0.8), (melody, 1.0)] if i % 3 == 0 else [(low, 0.45), (high, 0.45)]):
            x, at = key(note, 2.4) * gain, int(i * beat * RATE)
            end = min(len(out), at + len(x))
            out[at:end] += x[: end - at]
    out = out[: int(seconds * RATE)]
    return fade(out / np.max(np.abs(out)), 0.05)


def render(tts: Kokoro, item: dict, cast: dict) -> tuple[np.ndarray, list[tuple[float, float]]]:
    out, times, music_from = silence(0.25), [], None
    for n, line in enumerate(item["lines"]):
        who, sound = cast[line["who"]], line.get("sound")
        if sound == "ring":
            out = np.concatenate([out, ring()])
        elif sound == "music":
            music_from = len(out)
            out = np.concatenate([out, silence(3.0)])
        elif n:
            out = np.concatenate([out, silence(0.15 if sound == "silence" else line.get("pause", PAUSE))])
        if sound == "silence":
            # The music is cut off in the middle of a bar
            under = phone(music((len(out) - music_from) / RATE))
            out[music_from:] += 0.10 * under[: len(out) - music_from]
            out = np.concatenate([out, silence(line["pause"])])
        x, rate = tts.create(line["text"].replace("{", "").replace("}", ""), voice=who["voice"], speed=who["speed"], lang=who["accent"].lower())
        assert rate == RATE
        x = level(phone(x) if who["phone"] else x, 0.13)
        start = len(out) / RATE
        out = np.concatenate([out, x])
        times.append((start, len(out) / RATE))
        if line.get("after") == "note":
            out = np.concatenate([out, silence(0.9), phone(key(45, 2.2)) * 0.22])
        elif line.get("after") == "hangup":
            beep = np.concatenate([tone([400], 0.35, 0.12), silence(0.35)])
            out = np.concatenate([out, silence(0.5), beep, beep, beep])
    return np.concatenate([out, silence(0.3)]), times


def write(path: Path, x: np.ndarray) -> None:
    wav = path.with_suffix(".wav")
    sf.write(wav, x, RATE)
    subprocess.run([str(FFMPEG), "-y", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-b:a", "64k", str(path)], check=True)
    wav.unlink()


def main() -> None:
    episodes = json.loads(EPISODES.read_text(encoding="utf-8"))
    tts = Kokoro(str(CACHE / "kokoro-v1.0.onnx"), str(CACHE / "voices-v1.0.bin"))
    for episode in episodes:
        cast, full = {c["id"]: c for c in episode["cast"]}, silence(0)
        for item in episode["items"]:
            x, times = render(tts, item, cast)
            offset = len(full) / RATE
            for line, (start, end) in zip(item["lines"], times, strict=True):
                line["start"], line["end"] = round(offset + start, 2), round(offset + end, 2)
            write(ROOT / "public" / item["audio"], x)
            full = np.concatenate([full, x])
            print(f"{item['id']}: {len(x) / RATE:.1f}s, peak {np.abs(x).max():.2f}")
        write(ROOT / "public" / episode["audio"], full)
        print(f"{episode['id']}: {len(full) / RATE:.1f}s")
    EPISODES.write_text(json.dumps(episodes, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
