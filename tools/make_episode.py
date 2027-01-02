"""Render public/episodes.json and public/tracks.json: one clip per question, one full
clip and, for episodes, the spoken sample answer.

Usage: python tools/make_episode.py [episode_or_track_id ...]
Writes the start and end second of each line in the full clip back to the JSON.
All sound effects are synthesised here, so there is nothing to license.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro
from make_audio import CACHE, FFMPEG, ROOT

RATE = 24000
PAUSE = 0.35  # default silence between two lines


def silence(seconds: float) -> np.ndarray:
    return np.zeros(int(seconds * RATE), dtype=np.float32)


def phone(x: np.ndarray) -> np.ndarray:
    """Keep the telephone band, with soft edges."""
    spectrum, f = np.fft.rfft(x), np.fft.rfftfreq(len(x), 1 / RATE)
    gain = 1 / (1 + (280 / np.maximum(f, 1)) ** 6) / (1 + (f / 3600) ** 8)
    return np.fft.irfft(spectrum * gain, len(x)).astype(np.float32)


def room_pa(x: np.ndarray, snr_db: float = 21.0) -> np.ndarray:
    """Subtle lecture-room reverb, mild PA speaker roll-off, and faint pink room tone."""
    ir_len = int(0.065 * RATE)
    t = np.arange(ir_len, dtype=np.float32) / RATE
    rng = np.random.default_rng(7)
    ir = np.zeros(ir_len, dtype=np.float32)
    ir[0] = 1.0
    ir[1:] = rng.standard_normal(ir_len - 1).astype(np.float32) * np.exp(-t[1:] * 52.0) * 0.055
    # Early reflections from a small exam hall
    for delay_ms, gain in ((13, 0.14), (27, 0.09), (44, 0.05)):
        idx = int(delay_ms / 1000 * RATE)
        if idx < ir_len:
            ir[idx] += gain
    ir /= np.sqrt(np.sum(ir**2))
    n_fft = 1 << (len(x) + ir_len - 1).bit_length()
    wet = np.fft.irfft(np.fft.rfft(x, n_fft) * np.fft.rfft(ir, n_fft), n_fft)[: len(x)]
    # Gentle PA bandwidth shaping (180 Hz - 6.2 kHz)
    spec, f = np.fft.rfft(wet), np.fft.rfftfreq(len(wet), 1 / RATE)
    gain = 1 / (1 + (180 / np.maximum(f, 1)) ** 4) / (1 + (f / 6200) ** 6)
    shaped = np.fft.irfft(spec * gain, len(wet)).astype(np.float32)
    # Deterministic faint pink noise for non-sterile exam room ambience
    white = rng.standard_normal(len(shaped)).astype(np.float32)
    ws, wf = np.fft.rfft(white), np.fft.rfftfreq(len(white), 1 / RATE)
    pink = np.fft.irfft(ws / np.sqrt(np.maximum(wf, 20.0)), len(white)).astype(np.float32)
    sig_rms = np.sqrt(np.mean(shaped[np.abs(shaped) > 0.015] ** 2)) if np.any(np.abs(shaped) > 0.015) else 0.1
    pink_rms = np.sqrt(np.mean(pink**2)) + 1e-9
    noise_gain = sig_rms / (10 ** (snr_db / 20.0)) / pink_rms
    return (shaped + pink * noise_gain).astype(np.float32)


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


def low_pass(x: np.ndarray, cutoff: float) -> np.ndarray:
    spectrum, f = np.fft.rfft(x), np.fft.rfftfreq(len(x), 1 / RATE)
    return np.fft.irfft(spectrum / (1 + (f / cutoff) ** 4), len(x)).astype(np.float32)


def thump(seconds: float, cutoff: float, decay: float, gain: float) -> np.ndarray:
    """A short burst of dull noise: a hand on a door, or the tick of a clock."""
    n = int(seconds * RATE)
    x = np.random.default_rng(1).standard_normal(n) * np.exp(-np.arange(n) / RATE * decay)
    x = low_pass(x, cutoff)
    return fade(x / np.max(np.abs(x)) * gain, 0.002)


def knock() -> np.ndarray:
    one = np.concatenate([thump(0.12, 420, 45, 0.5), silence(0.14)])
    return np.concatenate([silence(0.2), one, one, one, silence(0.7)])


def clock() -> np.ndarray:
    tick, tock = thump(0.05, 3200, 130, 0.13), thump(0.05, 2200, 130, 0.11)
    return np.concatenate([np.concatenate([tick, silence(0.45), tock, silence(0.45)])] * 2 + [silence(0.1)])


def render(tts: Kokoro, item: dict, cast: dict, over_phone: bool, acoustic: str | None = None) -> tuple[np.ndarray, list[tuple[float, float]]]:
    out, times, music_from = silence(0.25), [], None
    # In a phone call the piano is heard down the line, otherwise in the room
    distant = phone if over_phone else (lambda x: x)
    for n, line in enumerate(item["lines"]):
        who, sound = cast[line["who"]], line.get("sound")
        if sound == "ring":
            out = np.concatenate([out, ring()])
        elif sound in ("knock", "clock"):
            out = np.concatenate([out, knock() if sound == "knock" else clock()])
        elif sound == "music":
            music_from = len(out)
            out = np.concatenate([out, silence(3.0)])
        elif n:
            out = np.concatenate([out, silence(0.15 if sound == "silence" else line.get("pause", PAUSE))])
        if sound == "silence":
            # The music is cut off in the middle of a bar
            under = distant(music((len(out) - music_from + 1) / RATE))  # one spare sample against rounding
            out[music_from:] += 0.10 * under[: len(out) - music_from]
            out = np.concatenate([out, silence(line["pause"])])
        x, rate = tts.create(line["text"].replace("{", "").replace("}", ""), voice=who["voice"], speed=who["speed"], lang=who["accent"].lower())
        assert rate == RATE
        if who["phone"]:
            x = phone(x)
        elif acoustic == "room":
            x = room_pa(x)
        x = level(x, 0.13)
        start = len(out) / RATE
        out = np.concatenate([out, x])
        times.append((start, len(out) / RATE))
        if line.get("after") == "note":
            out = np.concatenate([out, silence(0.9), distant(key(45, 2.2)) * 0.22])
        elif line.get("after") == "hangup":
            beep = np.concatenate([tone([400], 0.35, 0.12), silence(0.35)])
            out = np.concatenate([out, silence(0.5), beep, beep, beep])
    return np.concatenate([out, silence(0.3)]), times


def write(path: Path, x: np.ndarray) -> None:
    wav = path.with_suffix(".wav")
    sf.write(wav, x, RATE)
    subprocess.run([str(FFMPEG), "-y", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-b:a", "64k", str(path)], check=True)
    wav.unlink()


def sample(tts: Kokoro, speak: dict) -> None:
    # One sentence at a time: read as a whole it is rushed, without room to breathe
    x = silence(0.2)
    for sentence in re.split(r"(?<=[.?!])\s+", speak["sample"]):
        voice, rate = tts.create(sentence, voice=speak["voice"], speed=0.94, lang=speak["accent"].lower())
        assert rate == RATE
        x = np.concatenate([x, voice, silence(0.5)])
    write(ROOT / "public" / speak["audio"], level(x, 0.13))
    print(f"{speak['audio']}: {len(x) / RATE:.1f}s")


def clips(tts: Kokoro, series: dict) -> None:
    cast, full = {c["id"]: c for c in series["cast"]}, silence(0)
    for item in series["items"]:
        x, times = render(tts, item, cast, series.get("overPhone", False), series.get("acoustic"))
        x = np.concatenate([x, silence(series.get("rest", 0))])
        offset = len(full) / RATE
        for line, (start, end) in zip(item["lines"], times, strict=True):
            line["start"], line["end"] = round(offset + start, 2), round(offset + end, 2)
        write(ROOT / "public" / item["audio"], x)
        full = np.concatenate([full, x])
        print(f"{item['id']}: {len(x) / RATE:.1f}s, peak {np.abs(x).max():.2f}")
    write(ROOT / "public" / series["audio"], full)
    words = sum(len(line["text"].split()) for item in series["items"] for line in item["lines"])
    print(f"{series['id']}: {len(full) / RATE:.1f}s, {words / len(full) * RATE * 60:.0f} words a minute", flush=True)


def main() -> None:
    tts = Kokoro(str(CACHE / "kokoro-v1.0.onnx"), str(CACHE / "voices-v1.0.bin"))
    wanted = set(sys.argv[1:])
    for file in ("episodes.json", "tracks.json"):
        path = ROOT / "public" / file
        everything = json.loads(path.read_text(encoding="utf-8"))
        chosen = [s for s in everything if not wanted or s["id"] in wanted]
        for series in chosen:
            clips(tts, series)
            if "speak" in series:
                sample(tts, series["speak"])
        if chosen:
            path.write_text(json.dumps(everything, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
