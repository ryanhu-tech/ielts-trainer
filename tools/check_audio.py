"""Transcribe the question clips with Whisper and report items whose answer was not heard.

Usage: python tools/check_audio.py [item_id ...]   (needs: pip install faster-whisper)
"""
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel

ROOT = Path(__file__).resolve().parent.parent

FFMPEG = Path(sys.executable).parent / "ffmpeg"


def decode(path: Path) -> np.ndarray:
    raw = subprocess.run(
        [str(FFMPEG), "-loglevel", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", "16000", "-"],
        check=True, capture_output=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.float32)


def words(text: str) -> str:
    return " ".join(re.findall(r"[a-z0-9']+", text.lower()))


def main() -> None:
    items = json.loads((ROOT / "public/items.json").read_text(encoding="utf-8"))
    for file in ("episodes.json", "tracks.json"):
        for series in json.loads((ROOT / "public" / file).read_text(encoding="utf-8")):
            items += series["items"]
    model = WhisperModel("small.en", device="cpu", compute_type="int8")
    wanted = set(sys.argv[1:])
    for item in items:
        if wanted and item["id"] not in wanted:
            continue
        segments, _ = model.transcribe(decode(ROOT / "public" / item["audio"]), beam_size=5)
        heard = "".join(s.text for s in segments).strip()
        ok = any(f" {words(a)} " in f" {words(heard)} " for a in item["accepted"])
        print(f"{'ok   ' if ok else 'CHECK'} {item['id']} {heard}")


if __name__ == "__main__":
    main()
