export interface Fluency { talkSeconds: number; pauses: number; longest: number }
export interface SpeechStats { words: number; wpm: number; fillers: number; fillerList: string[] }

const FILLERS = /\b(?:um+|uh+|er+|erm+|hmm+|you know|i mean|basically|actually)\b/gi;

// Estimate speaking rate and hesitation fillers from ASR transcript (avoids matching "like" verb)
export function speechStats(transcript: string, talkSeconds: number): SpeechStats {
  const words = transcript.match(/[a-zA-Z0-9']+/g)?.length ?? 0;
  const wpm = talkSeconds > 0 ? Math.round((words / talkSeconds) * 60) : 0;
  const hits = [...transcript.matchAll(FILLERS)].map(m => m[0].toLowerCase());
  return { words, wpm, fillers: hits.length, fillerList: [...new Set(hits)] };
}

const FRAME = 0.05;      // seconds
const LONG_PAUSE = 1;    // seconds; shorter gaps are normal breathing

// Find silences by loudness. It works on the sound itself, so it says nothing
// about words or grammar, but it cannot flatter the speaker either.
export function fluency(samples: Float32Array, rate: number): Fluency {
  const size = Math.round(rate * FRAME), level: number[] = [];
  for (let at = 0; at + size <= samples.length; at += size) {
    let sum = 0;
    for (let i = at; i < at + size; i++) sum += samples[i] * samples[i];
    level.push(Math.sqrt(sum / size));
  }
  const sorted = [...level].sort((a, b) => a - b);
  const at = (share: number) => sorted[Math.floor(share * (sorted.length - 1))] ?? 0;
  const loud = at(0.95);
  if (loud < 0.004) return { talkSeconds: 0, pauses: 0, longest: 0 };
  // Above the room noise, but never so high that soft speech counts as silence
  const limit = Math.min(Math.max(at(0.05) * 2.5, loud * 0.08), loud * 0.3);
  const first = level.findIndex(x => x > limit), last = level.findLastIndex(x => x > limit);
  let pauses = 0, longest = 0, run = 0;
  for (let i = first; i <= last; i++) {
    if (level[i] <= limit) { run++; continue; }
    const seconds = run * FRAME;
    if (seconds >= LONG_PAUSE - 1e-9) pauses++;
    longest = Math.max(longest, seconds);
    run = 0;
  }
  return { talkSeconds: Math.round((last - first + 1) * FRAME), pauses, longest: Math.round(longest * 10) / 10 };
}
