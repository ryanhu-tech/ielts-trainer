import { h } from "./dom";
import { type Look, LOOKS, savedLook } from "./looks";

// Layered Japanese anime portrait driven by live audio energy and frequency balance.
// Uses five visual-novel mouth states (rest, mid, aa, ee, oo) over the 512x640 RGBA rig.
export type Mood = "rest" | "talk" | "listen" | "think";
export type Viseme = "rest" | "mid" | "aa" | "ee" | "oo";
export interface Face { el: HTMLElement; mood: (m: Mood) => void; stop: () => void }

export function pickViseme(open: number, wide: number): Viseme {
  if (open < 0.08) return "rest";
  if (open < 0.25) return "mid";
  if (wide > 0.35) return "ee";
  if (wide < -0.25) return "oo";
  return "aa";
}

const layer = (cls: string, src: string, origin?: [number, number]) =>
  h("img", {
    class: `layer ${cls}`,
    src,
    alt: "",
    draggable: "false",
    style: origin ? `transform-origin:${origin[0]}% ${origin[1]}%` : undefined,
  });

export function face(voice: AnalyserNode | null, as: Look = savedLook()): Face {
  const spec = LOOKS[as];
  const blinkImg = layer("blink", spec.blink);
  const mouthA = layer("mouth mouth-a", spec.mouthA, spec.mouthOrigin);
  const mouthO = layer("mouth mouth-o", spec.mouthO, spec.mouthOrigin);
  const rig = h("div", { class: "vn-rig" }, layer("base", spec.base), blinkImg, mouthA, mouthO);
  const emote = h("div", { class: "vn-emote", "aria-hidden": "true" }, h("i"), h("i"), h("i"));
  const frame = h("div", { class: "vn-frame" }, rig, emote);
  const el = h("div", {
    class: "face",
    role: "img",
    "aria-label": "口說夥伴 Nora",
    style: `--vn-bg:${spec.bg};--vn-accent:${spec.accent}`,
  }, frame);
  el.dataset.look = as;
  el.dataset.mood = "rest";
  el.dataset.viseme = "rest";

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wave = new Float32Array(voice?.fftSize ?? 0), bands = new Uint8Array(voice?.frequencyBinCount ?? 0);
  const eased = { open: 0, wide: 0, tilt: 0, lean: 0 };
  let mood: Mood = "rest", since = performance.now(), blinkAt = since + 2200, nod = 0, frameId = 0;

  const ease = (key: keyof typeof eased, to: number, by: number) => { eased[key] += (to - eased[key]) * by; };
  const band = (from: number, to: number) => {
    const width = voice!.context.sampleRate / voice!.fftSize;
    let sum = 0, n = 0;
    for (let i = Math.floor(from / width); i < to / width; i++) { sum += bands[i] ?? 0; n++; }
    return sum / Math.max(1, n) / 255;
  };

  let shown = false;
  const draw = (now: number) => {
    if (shown && !el.isConnected) return;
    shown = el.isConnected;
    frameId = requestAnimationFrame(draw);

    let open = 0, wide = 0;
    if (voice && mood === "talk") {
      voice.getFloatTimeDomainData(wave);
      voice.getByteFrequencyData(bands);
      let sum = 0;
      for (const x of wave) sum += x * x;
      open = Math.min(1, Math.max(0, Math.sqrt(sum / wave.length) - 0.008) * 6.5);
      // Higher frequency energy corresponds to spread lips ("ee"), lower energy to rounded lips ("oo")
      wide = open > 0.05 ? Math.max(-1, Math.min(1, (band(1800, 3600) - band(250, 700)) * 3 + 0.15)) : 0;
    }
    ease("open", open, open > eased.open ? 0.55 : 0.32);
    ease("wide", wide, 0.25);

    const viseme = pickViseme(eased.open, eased.wide);
    if (el.dataset.viseme !== viseme) el.dataset.viseme = viseme;
    if (viseme === "rest") {
      mouthA.style.opacity = "0";
      mouthO.style.opacity = "0";
    } else if (viseme === "mid") {
      mouthA.style.opacity = "0.88";
      mouthA.style.transform = "scale(0.76, 0.68)";
      mouthO.style.opacity = "0";
    } else if (viseme === "ee") {
      mouthA.style.opacity = "1";
      mouthA.style.transform = "scale(1.08, 0.80)";
      mouthO.style.opacity = "0";
    } else if (viseme === "oo") {
      mouthA.style.opacity = "0";
      mouthO.style.opacity = "1";
      mouthO.style.transform = "scale(1, 1)";
    } else {
      mouthA.style.opacity = "1";
      mouthA.style.transform = "scale(1, 1)";
      mouthO.style.opacity = "0";
    }

    // Smooth 3-stage anime blink: half (35ms) -> closed (95ms) -> half (35ms)
    const elapsed = now - blinkAt;
    if (elapsed > 165) {
      blinkAt = now + 2200 + Math.random() * 2800;
      blinkImg.style.opacity = "0";
    } else if (elapsed < 0) {
      blinkImg.style.opacity = "0";
    } else if (elapsed < 35 || elapsed > 130) {
      blinkImg.style.opacity = "0.55";
    } else {
      blinkImg.style.opacity = "1";
    }

    const t = (now - since) / 1000;
    if (mood === "listen" && now > nod + 5200 && t > 2) nod = now;
    const nodding = now - nod < 700 ? Math.sin((now - nod) / 700 * Math.PI) * 3.5 : 0;
    const breathe = still ? 0 : Math.sin(now / 1450) * 1.6;
    ease("tilt", still ? 0 : mood === "listen" ? 2.2 : mood === "think" ? -2.8 : Math.sin(now / 1100) * (mood === "talk" ? 1.2 : 0.4), 0.06);
    ease("lean", still ? 0 : (mood === "listen" ? 2.5 : 0) + nodding + eased.open * -1.4, 0.16);
    rig.style.transform = `translate3d(0, ${(breathe + eased.lean).toFixed(2)}px, 0) rotate(${eased.tilt.toFixed(2)}deg)`;
  };

  frameId = requestAnimationFrame(draw);
  return {
    el,
    mood: m => { mood = m; since = performance.now(); el.dataset.mood = m; },
    stop: () => cancelAnimationFrame(frameId),
  };
}
