// How Nora looks. Each character uses 512x640 RGBA WebP layers built by tools/build_sprites.mjs.
const SAVED = "ielts-trainer-look";
export type Look = "elf" | "cat" | "human";

export interface LookSpec {
  name: string;
  base: string;
  blink: string;
  mouthA: string;
  mouthO: string;
  mouthOrigin: [number, number]; // [x%, y%] on the 512x640 canvas
  bg: string;
  accent: string;
}

export const LOOKS: Record<Look, LookSpec> = {
  elf: {
    name: "妖精",
    base: "chars/elf-base.webp",
    blink: "chars/elf-blink.webp",
    mouthA: "chars/elf-mouth-a.webp",
    mouthO: "chars/elf-mouth-o.webp",
    mouthOrigin: [46.8, 47.5],
    bg: "radial-gradient(ellipse at 50% 34%, #204c52 0%, #142636 56%, #0c1322 100%)",
    accent: "#72e3c5",
  },
  cat: {
    name: "貓族",
    base: "chars/cat-base.webp",
    blink: "chars/cat-blink.webp",
    mouthA: "chars/cat-mouth-a.webp",
    mouthO: "chars/cat-mouth-o.webp",
    mouthOrigin: [48.1, 57.4],
    bg: "radial-gradient(ellipse at 50% 34%, #3d336d 0%, #1e1e42 56%, #101226 100%)",
    accent: "#f7c96d",
  },
  human: {
    name: "眼鏡學姊",
    base: "chars/human-base.webp",
    blink: "chars/human-blink.webp",
    mouthA: "chars/human-mouth-a.webp",
    mouthO: "chars/human-mouth-o.webp",
    mouthOrigin: [48.1, 49.9],
    bg: "radial-gradient(ellipse at 50% 34%, #2c406a 0%, #18223d 56%, #0e1324 100%)",
    accent: "#9ec5ff",
  },
};

const ORDER = Object.keys(LOOKS) as Look[];

export const nextLook = (now: Look): Look => ORDER[(ORDER.indexOf(now) + 1) % ORDER.length];
export function savedLook(): Look {
  const saved = localStorage.getItem(SAVED) as Look;
  return ORDER.includes(saved) ? saved : ORDER[0];
}
export const useLook = (look: Look) => localStorage.setItem(SAVED, look);
