"""Render the examiner's lines for the trial conversation in public/talks.json.

Usage: python tools/make_talk.py
The lines are the opening with question 1, the other questions, and the closing.
"""
import json

from kokoro_onnx import Kokoro
from make_audio import CACHE, ROOT
from make_episode import RATE, level, silence, write

import numpy as np


def lines(talks: dict) -> list[list[str]]:
    trial = talks["trial"]
    topic = next(t for t in talks["topics"] if t["id"] == trial["topic"])
    first, *rest = topic["part1"]
    general, *last = topic["part3"]
    return [[trial["opening"], first], *([q] for q in rest), [trial["bridge"], general], *([q] for q in last), [trial["closing"]]]


def main() -> None:
    talks = json.loads((ROOT / "public/talks.json").read_text(encoding="utf-8"))
    tts = Kokoro(str(CACHE / "kokoro-v1.0.onnx"), str(CACHE / "voices-v1.0.bin"))
    files = talks["trial"]["audio"]
    turns = lines(talks)
    assert len(files) == len(turns)
    for file, turn in zip(files, turns):
        parts = [silence(0.15)]
        for text in turn:
            samples, rate = tts.create(text, voice=talks["trial"]["voice"], speed=0.95, lang="en-gb")
            assert rate == RATE
            parts += [level(samples, 0.11), silence(0.35)]
        write(ROOT / "public" / file, np.concatenate(parts))
        print(file, " ".join(turn))


if __name__ == "__main__":
    main()
