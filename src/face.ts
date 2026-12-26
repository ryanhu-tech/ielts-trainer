import { h } from "./dom";
import { type Look, LOOKS, savedLook } from "./looks";

// Nora, drawn as shapes and moved by code: the mouth follows the sound that is
// really playing, so it fits any voice without a video or a downloaded model.
export type Mood = "rest" | "talk" | "listen" | "think";
export interface Face { el: HTMLElement; mood: (m: Mood) => void; stop: () => void }

// `open` 0 to 1; `wide` -1 (as in "oo") to 1 (as in "ee"). At rest it is a small smile.
export function lips(open: number, wide: number): string {
  const w = 19 + 5 * wide - 4 * open, y = 179 + 2 * open;
  return `M${(160 - w).toFixed(1)} ${y}Q160 ${(y + 11 - 16 * open).toFixed(1)} ${(160 + w).toFixed(1)} ${y}Q160 ${(y + 12 + 22 * open).toFixed(1)} ${(160 - w).toFixed(1)} ${y}Z`;
}

export function face(voice: AnalyserNode | null, as: Look = savedLook()): Face {
  const el = h("div", { class: "face", role: "img", "aria-label": "口說夥伴 Nora" });
  el.innerHTML = LOOKS[as].svg;
  el.dataset.look = as;
  const part = (name: string) => el.querySelector<SVGElement>(`[data-part="${name}"]`)!;
  const ears = el.querySelector<SVGElement>('[data-part="ears"]');
  const [clip, body, head, eyes, look, lids, brows, mouth, teeth, tongue] = ["clip", "body", "head", "eyes", "look", "lids", "brows", "lips", "teeth", "tongue"].map(part);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wave = new Float32Array(voice?.fftSize ?? 0), bands = new Uint8Array(voice?.frequencyBinCount ?? 0);
  const eased = { open: 0, wide: 0, tilt: 0, lean: 0, up: 0, brow: 0, ears: 0 };
  let mood: Mood = "rest", since = performance.now(), blink = since + 1500, nod = 0, frame = 0;

  const ease = (key: keyof typeof eased, to: number, by: number) => { eased[key] += (to - eased[key]) * by; };
  const band = (from: number, to: number) => {
    const width = voice!.context.sampleRate / voice!.fftSize;
    let sum = 0, n = 0;
    for (let i = Math.floor(from / width); i < to / width; i++) { sum += bands[i] ?? 0; n++; }
    return sum / Math.max(1, n) / 255;
  };

  let shown = false;
  const draw = (now: number) => {
    if (shown && !el.isConnected) return; // its screen is gone
    shown = el.isConnected;
    frame = requestAnimationFrame(draw);
    let open = 0, wide = 0;
    if (voice && mood === "talk") {
      voice.getFloatTimeDomainData(wave);
      voice.getByteFrequencyData(bands);
      let sum = 0;
      for (const x of wave) sum += x * x;
      open = Math.min(1, Math.max(0, Math.sqrt(sum / wave.length) - 0.008) * 6.5);
      // More energy high up means spread lips, more low down means rounded ones
      wide = open > 0.05 ? Math.max(-1, Math.min(1, (band(1800, 3600) - band(250, 700)) * 3 + 1)) : 0;
    }
    ease("open", open, open > eased.open ? 0.55 : 0.3);
    ease("wide", wide, 0.25);
    const t = (now - since) / 1000;
    if (mood === "listen" && now > nod + 5200 && t > 2) nod = now;
    const nodding = now - nod < 700 ? Math.sin((now - nod) / 700 * Math.PI) * 5 : 0;
    ease("tilt", still ? 0 : mood === "listen" ? 3.5 : mood === "think" ? -4 : Math.sin(now / 900) * (mood === "talk" ? 2 : 0.8), 0.06);
    ease("lean", still ? 0 : (mood === "listen" ? 4 : 0) + nodding + eased.open * -2, 0.18);
    ease("up", mood === "think" ? 1 : 0, 0.12);
    ease("brow", mood === "think" ? -4 : mood === "listen" ? -2 : eased.open * -3, 0.12);

    ease("ears", mood === "listen" && !still ? -5 : 0, 0.15);
    ears?.setAttribute("transform", `translate(0 ${eased.ears.toFixed(2)})`);

    const shape = lips(eased.open, eased.wide);
    mouth.setAttribute("d", shape);
    clip.setAttribute("d", shape);
    const visible = eased.open > 0.12 ? "visible" : "hidden";
    teeth.setAttribute("visibility", visible);
    tongue.setAttribute("visibility", visible);
    teeth.setAttribute("y", String(178 - 5 * eased.open));
    tongue.setAttribute("cy", String(184 + 15 * eased.open));
    head.setAttribute("transform", `translate(0 ${eased.lean.toFixed(2)}) rotate(${eased.tilt.toFixed(2)} 160 210)`);
    body.setAttribute("transform", `translate(0 ${still ? 0 : (Math.sin(now / 1300) * 1.2).toFixed(2)})`);
    look.setAttribute("transform", `translate(${(eased.up * 3.2).toFixed(2)} ${(eased.up * -1.8).toFixed(2)})`);
    brows.setAttribute("transform", `translate(0 ${eased.brow.toFixed(2)})`);
    if (now > blink + 130) blink = now + 1800 + Math.random() * 3200;
    const shut = now > blink;
    eyes.setAttribute("visibility", shut ? "hidden" : "visible");
    lids.setAttribute("visibility", shut ? "visible" : "hidden");
  };
  frame = requestAnimationFrame(draw);
  return { el, mood: m => { mood = m; since = performance.now(); el.dataset.mood = m; }, stop: () => cancelAnimationFrame(frame) };
}
