"""Render the transcripts in public/items.json to mp3 with Kokoro (Apache-2.0).

Usage: python tools/make_audio.py [item_id ...]
Models are expected in ~/.cache/ielts-tts (see README).
"""
import json
import subprocess
import sys
import time
from pathlib import Path

import soundfile as sf
from kokoro_onnx import Kokoro

ROOT = Path(__file__).resolve().parent.parent
CACHE = Path.home() / ".cache" / "ielts-tts"
FFMPEG = Path(sys.executable).parent / "ffmpeg"


def main() -> None:
    items = json.loads((ROOT / "public/items.json").read_text(encoding="utf-8"))
    wanted = set(sys.argv[1:])
    tts = Kokoro(str(CACHE / "kokoro-v1.0.onnx"), str(CACHE / "voices-v1.0.bin"))
    for item in items:
        if wanted and item["id"] not in wanted:
            continue
        start = time.time()
        samples, rate = tts.create(
            item.get("speech", item["transcript"]), voice=item["voice"], speed=item["speed"], lang=item["accent"].lower()
        )
        out = ROOT / "public" / item["audio"]
        out.parent.mkdir(parents=True, exist_ok=True)
        wav = out.with_suffix(".wav")
        sf.write(wav, samples, rate)
        subprocess.run(
            [str(FFMPEG), "-y", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-b:a", "64k", str(out)],
            check=True,
        )
        wav.unlink()
        print(f"{item['id']}: {len(samples) / rate:.1f}s audio in {time.time() - start:.1f}s")


if __name__ == "__main__":
    main()
