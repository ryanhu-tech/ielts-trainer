"""Transcribe the question clips with Whisper and report items whose answer was not heard.

Usage:
  python tools/check_audio.py [item_id ...]           # verify answer words are heard
  python tools/check_audio.py --write-focus          # write word-level [start, end] focus window into items.json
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


def find_focus(heard_words: list[tuple[str, float, float]], candidates: list[str], clip_end: float) -> list[float] | None:
    tokens = [w for w, _, _ in heard_words]
    for cand in candidates:
        parts = words(cand).split()
        if not parts:
            continue
        n = len(parts)
        for i in range(len(tokens) - n + 1):
            if tokens[i : i + n] == parts:
                s = max(0.0, heard_words[i][1] - 0.7)
                e = min(clip_end, heard_words[i + n - 1][2] + 0.7)
                return [round(s, 2), round(e, 2)]
        # Fallback: match single answer word as substring of a spoken token (e.g. punctuation/compounds)
        if n == 1 and len(parts[0]) >= 3:
            for w, st, en in heard_words:
                if parts[0] in w or w in parts[0]:
                    return [round(max(0.0, st - 0.7), 2), round(min(clip_end, en + 0.7), 2)]
    return None


def write_focus(model: WhisperModel) -> None:
    path = ROOT / "public/items.json"
    items = json.loads(path.read_text(encoding="utf-8"))
    matched = 0
    for item in items:
        audio = decode(ROOT / "public" / item["audio"])
        clip_end = len(audio) / 16000.0
        segments, _ = model.transcribe(audio, beam_size=5, word_timestamps=True)
        heard_words = [
            (words(w.word), float(w.start), float(w.end))
            for seg in segments
            for w in (seg.words or [])
            if words(w.word)
        ]
        # Prefer transcript gap word(s) so number items match spoken words too
        before, after = item["prompt"].split("____")
        gap_text = item["transcript"][len(before) : len(item["transcript"]) - len(after)]
        window = find_focus(heard_words, [gap_text, *item["accepted"]], clip_end)
        if window:
            item["focus"] = window
            matched += 1
    path.write_text(json.dumps(items, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Focus windows written: {matched}/{len(items)}")


def main() -> None:
    args = sys.argv[1:]
    model = WhisperModel("small.en", device="cpu", compute_type="int8")
    if "--write-focus" in args:
        return write_focus(model)
    items = json.loads((ROOT / "public/items.json").read_text(encoding="utf-8"))
    for file in ("episodes.json", "tracks.json"):
        for series in json.loads((ROOT / "public" / file).read_text(encoding="utf-8")):
            items += series["items"]
    wanted = set(args)
    for item in items:
        if wanted and item["id"] not in wanted:
            continue
        segments, _ = model.transcribe(decode(ROOT / "public" / item["audio"]), beam_size=5)
        heard = "".join(s.text for s in segments).strip()
        ok = any(f" {words(a)} " in f" {words(heard)} " for a in item["accepted"])
        print(f"{'ok   ' if ok else 'CHECK'} {item['id']} {heard}")


if __name__ == "__main__":
    main()
