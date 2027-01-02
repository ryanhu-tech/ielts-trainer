"""Optional Edge-TTS generator for Australian, New Zealand, and Indian English accents.

Usage:
  pip install edge-tts
  python tools/make_accent_audio.py --target items --ids m1-011,m1-012 --accent en-AU

Writes 24 kHz mono 64k MP3 files matching Kokoro's loudness and updates accent/voice metadata.
"""
import argparse
import asyncio
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FFMPEG = Path(sys.executable).parent / "ffmpeg"

VOICES = {
    "en-AU": ["en-AU-NatashaNeural", "en-AU-WilliamNeural"],
    "en-NZ": ["en-NZ-MollyNeural", "en-NZ-MitchellNeural"],
    "en-IN": ["en-IN-NeerjaNeural", "en-IN-PrabhatNeural"],
}


def require_edge_tts():
    try:
        import edge_tts  # noqa: F401
        return edge_tts
    except ImportError:
        sys.exit(
            "edge-tts is not installed in this Python environment.\n"
            f"Install it with: {sys.executable} -m pip install edge-tts"
        )


async def synth(edge_tts, text: str, voice: str, rate_pct: str, out_mp3: Path) -> None:
    tmp_mp3 = out_mp3.with_suffix(".raw.mp3")
    communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate_pct)
    await communicate.save(str(tmp_mp3))
    subprocess.run(
        [
            str(FFMPEG), "-y", "-loglevel", "error", "-i", str(tmp_mp3),
            "-af", "loudnorm=I=-18:TP=-1.5:LRA=7",
            "-ar", "24000", "-ac", "1", "-b:a", "64k", str(out_mp3),
        ],
        check=True,
    )
    tmp_mp3.unlink()


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate AU/NZ/IN accent clips via edge-tts")
    parser.add_argument("--accent", required=True, choices=list(VOICES.keys()))
    parser.add_argument("--ids", required=True, help="Comma-separated item IDs from public/items.json")
    parser.add_argument("--voice-index", type=int, default=0, choices=[0, 1])
    args = parser.parse_args()

    edge_tts = require_edge_tts()
    items_path = ROOT / "public" / "items.json"
    items = json.loads(items_path.read_text(encoding="utf-8"))
    wanted = {x.strip() for x in args.ids.split(",") if x.strip()}
    voice = VOICES[args.accent][args.voice_index]

    changed = 0
    for item in items:
        if item["id"] not in wanted:
            continue
        text = item.get("speech", item["transcript"])
        speed = float(item.get("speed", 1.0))
        rate_pct = f"{round((speed - 1.0) * 100):+d}%"
        out_mp3 = ROOT / "public" / item["audio"]
        asyncio.run(synth(edge_tts, text, voice, rate_pct, out_mp3))
        item["accent"] = args.accent
        item["voice"] = voice
        changed += 1
        print(f"{item['id']} -> {args.accent} ({voice}, {rate_pct})")

    if changed:
        items_path.write_text(json.dumps(items, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Updated {changed} items.")


if __name__ == "__main__":
    main()
