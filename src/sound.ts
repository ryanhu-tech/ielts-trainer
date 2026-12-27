// Raw audio helpers for the conversation. Gemini hears 16 kHz and speaks 24 kHz, 16-bit.
export const HEAR_RATE = 16000;

// Averages the samples inside each output step and carries the remainder over,
// so blocks join without clicks
export function resampler(from: number, to = HEAR_RATE): (block: Float32Array) => Float32Array<ArrayBuffer> {
  const step = from / to;
  if (step < 1) throw new Error(`麥克風取樣率太低：${from}`);
  let sum = 0, count = 0, position = 0;
  return block => {
    const out: number[] = [];
    for (const x of block) {
      sum += x; count++; position++;
      if (position >= step) { out.push(sum / count); sum = 0; count = 0; position -= step; }
    }
    return Float32Array.from(out);
  };
}

export function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return btoa(text);
}

export function toPcm(samples: Float32Array): Uint8Array<ArrayBuffer> {
  const view = new DataView(new ArrayBuffer(samples.length * 2));
  samples.forEach((x, n) => view.setInt16(n * 2, Math.round(Math.max(-1, Math.min(1, x)) * 32767), true));
  return new Uint8Array(view.buffer);
}

export function fromPcm(base64: string): Float32Array<ArrayBuffer> {
  const raw = atob(base64), view = new DataView(new ArrayBuffer(raw.length));
  for (let n = 0; n < raw.length; n++) view.setUint8(n, raw.charCodeAt(n));
  return Float32Array.from({ length: raw.length >> 1 }, (_, n) => view.getInt16(n * 2, true) / 32768);
}

export function join(blocks: Float32Array[]): Float32Array<ArrayBuffer> {
  const all = new Float32Array(blocks.reduce((n, b) => n + b.length, 0));
  let at = 0;
  for (const b of blocks) { all.set(b, at); at += b.length; }
  return all;
}

export function toWav(samples: Float32Array, rate = HEAR_RATE): Uint8Array<ArrayBuffer> {
  const pcm = toPcm(samples), out = new Uint8Array(44 + pcm.length), view = new DataView(out.buffer);
  const text = (at: number, s: string) => { for (let n = 0; n < s.length; n++) out[at + n] = s.charCodeAt(n); };
  text(0, "RIFF"); view.setUint32(4, 36 + pcm.length, true); text(8, "WAVEfmt "); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, "data"); view.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

// Phones and Bluetooth headphones need a moment to wake up and drop what plays meanwhile,
// so every clip starts with this many seconds of a hiss too faint to notice
export const LEAD = 1.5;

export const withLead = (samples: Float32Array, rate: number): Float32Array<ArrayBuffer> =>
  join([Float32Array.from({ length: Math.round(LEAD * rate) }, () => (Math.random() - 0.5) * 0.001), samples]);

export const loudness = (samples: Float32Array): number => Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / Math.max(1, samples.length));

export const QUIET_SECONDS = 4;

// Decides when somebody has finished. Learners stop to think, so the wait is long.
export function endOfTurn(): (level: number, seconds: number) => { spoke: boolean; quiet: number; over: boolean } {
  let loud = 0, talked = 0, quiet = 0;
  return (level, seconds) => {
    loud = Math.max(loud, level);
    if (level > Math.max(0.012, loud * 0.15)) { talked += seconds; quiet = 0; } else quiet += seconds;
    const spoke = talked >= 0.4;
    return { spoke, quiet, over: spoke && quiet >= QUIET_SECONDS };
  };
}
