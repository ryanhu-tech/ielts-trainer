import { h } from "./dom";

// Nora, drawn as shapes and moved by code: the mouth follows the sound that is
// really playing, so it fits any voice without a video or a downloaded model.
export type Mood = "rest" | "talk" | "listen" | "think";
export interface Face { el: HTMLElement; mood: (m: Mood) => void; stop: () => void }

const SKIN = "#f1c3a0", SHADE = "#dda180", HAIR = "#8f3f27", DARK = "#6f2d1b";
const SVG = `<svg viewBox="20 10 280 276" preserveAspectRatio="xMidYMax meet">
  <defs><clipPath id="nora-lips"><path data-part="clip"/></clipPath><clipPath id="nora-round"><circle cx="160" cy="150" r="132"/></clipPath></defs>
  <circle cx="160" cy="150" r="132" fill="#262c4b"/>
  <g clip-path="url(#nora-round)"><g data-part="body">
    <path d="M52 300C54 246 96 232 132 224L160 250L188 224C224 232 266 246 268 300Z" fill="#1c46c4"/>
    <path d="M128 224L160 268L192 224L184 212H136Z" fill="#fff"/>
    <path d="M126 222L112 236L142 284L160 262ZM194 222L208 236L178 284L160 262Z" fill="#15369b"/>
    <path d="M139 190H181V222Q160 244 139 222Z" fill="${SHADE}"/>
  </g></g>
  <g data-part="head">
    <path d="M92 118C88 58 124 32 162 32C204 32 234 62 229 120C227 150 236 176 226 196C214 214 190 206 184 196H136C128 208 106 212 95 196C86 178 95 150 92 118Z" fill="${DARK}"/>
    <ellipse cx="105" cy="136" rx="9" ry="14" fill="${SHADE}"/><ellipse cx="215" cy="136" rx="9" ry="14" fill="${SHADE}"/>
    <circle cx="104" cy="155" r="4.5" fill="#ffe04a"/><circle cx="216" cy="155" r="4.5" fill="#ffe04a"/>
    <path d="M108 116C108 78 132 62 160 62C188 62 212 78 212 116V142C212 180 186 208 160 208C134 208 108 180 108 142Z" fill="${SKIN}"/>
    <ellipse cx="126" cy="162" rx="11" ry="7" fill="#eaa98a"/><ellipse cx="194" cy="162" rx="11" ry="7" fill="#eaa98a"/>
    <g data-part="eyes">
      <ellipse cx="135" cy="134" rx="10" ry="10.5" fill="#fff"/><ellipse cx="185" cy="134" rx="10" ry="10.5" fill="#fff"/>
      <g data-part="look"><circle cx="135" cy="135" r="6.4" fill="#2b1a14"/><circle cx="185" cy="135" r="6.4" fill="#2b1a14"/>
      <circle cx="137" cy="133" r="1.8" fill="#fff"/><circle cx="187" cy="133" r="1.8" fill="#fff"/></g>
      <path d="M123 131V121H147V131Q135 124.500 123 131ZM173 131V121H197V131Q185 124.500 173 131Z" fill="${SKIN}"/><path d="M124 131Q135 124 146 131M174 131Q185 124 196 131" fill="none" stroke="${DARK}" stroke-width="2.4" stroke-linecap="round"/>
    </g>
    <g data-part="lids" fill="${SKIN}" stroke="${DARK}" stroke-width="2.2" stroke-linecap="round"><path d="M124 134Q135 141 146 134"/><path d="M174 134Q185 141 196 134"/></g>
    <g fill="none" stroke="#15182b" stroke-width="3"><circle cx="135" cy="135" r="18.5"/><circle cx="185" cy="135" r="18.5"/><path d="M153.500 132Q160 127 166.500 132M116.500 131L107 127M203.500 131L213 127"/></g>
    <g data-part="brows" fill="none" stroke="${DARK}" stroke-width="4" stroke-linecap="round"><path d="M122 110Q134 102 147 108"/><path d="M173 108Q186 102 198 110"/></g>
    <path d="M160 142Q154 160 158 163Q161 165 165 162" fill="none" stroke="${SHADE}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <path data-part="lips" fill="#6d1f2b" stroke="#b4503f" stroke-width="3.2" stroke-linejoin="round"/>
    <g clip-path="url(#nora-lips)"><rect data-part="teeth" x="138" width="44" height="7" fill="#fff"/><ellipse data-part="tongue" cx="160" rx="13" ry="8" fill="#d9717a"/></g>
    <path d="M100 124C98 72 128 44 166 46C204 48 224 78 220 126C214 104 204 92 190 84C166 96 128 92 114 98C106 104 102 112 100 124Z" fill="${HAIR}"/>
  </g>
</svg>`;

// `open` 0 to 1; `wide` -1 (as in "oo") to 1 (as in "ee"). At rest it is a small smile.
export function lips(open: number, wide: number): string {
  const w = 19 + 5 * wide - 4 * open, y = 179 + 2 * open;
  return `M${(160 - w).toFixed(1)} ${y}Q160 ${(y + 11 - 16 * open).toFixed(1)} ${(160 + w).toFixed(1)} ${y}Q160 ${(y + 12 + 22 * open).toFixed(1)} ${(160 - w).toFixed(1)} ${y}Z`;
}

export function face(voice: AnalyserNode | null): Face {
  const el = h("div", { class: "face", role: "img", "aria-label": "口說夥伴 Nora" });
  el.innerHTML = SVG;
  const part = (name: string) => el.querySelector<SVGElement>(`[data-part="${name}"]`)!;
  const [clip, body, head, eyes, look, lids, brows, mouth, teeth, tongue] = ["clip", "body", "head", "eyes", "look", "lids", "brows", "lips", "teeth", "tongue"].map(part);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wave = new Float32Array(voice?.fftSize ?? 0), bands = new Uint8Array(voice?.frequencyBinCount ?? 0);
  const eased = { open: 0, wide: 0, tilt: 0, lean: 0, up: 0, brow: 0 };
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
