import type { TalkMode } from "./gemini";

// Global target band dial controlling speed, timers, preview windows, and examiner strictness.
export type TargetBand = "6.0" | "7.0" | "8.0";

const SAVED = "ielts-trainer-band";

export interface BandProfile {
  band: TargetBand;
  label: string;
  desc: string;
  dictationRate: number;
  trackPreview: number;
  readWholeMin: number;
  readHalfMin: number;
  allowSecondListen: boolean;
  defaultTalkMode: TalkMode;
}

export const BANDS: Record<TargetBand, BandProfile> = {
  "6.0": {
    band: "6.0",
    label: "6.0 打底",
    desc: "聽力 0.94x、閱讀 22 分、溫和口說",
    dictationRate: 0.94,
    trackPreview: 30,
    readWholeMin: 22,
    readHalfMin: 11,
    allowSecondListen: true,
    defaultTalkMode: "friendly",
  },
  "7.0": {
    band: "7.0",
    label: "7.0 實戰",
    desc: "聽力原速 1.0x、閱讀 20 分、標準預覽",
    dictationRate: 1.0,
    trackPreview: 30,
    readWholeMin: 20,
    readHalfMin: 10,
    allowSecondListen: true,
    defaultTalkMode: "friendly",
  },
  "8.0": {
    band: "8.0",
    label: "8.0 壓測",
    desc: "聽力 1.08x 無補聽、閱讀 18 分、連續聽預覽 15 秒",
    dictationRate: 1.08,
    trackPreview: 15,
    readWholeMin: 18,
    readHalfMin: 9,
    allowSecondListen: false,
    defaultTalkMode: "exam7",
  },
};

export const BAND_ORDER: TargetBand[] = ["6.0", "7.0", "8.0"];

export function savedBand(): TargetBand {
  const got = localStorage.getItem(SAVED) as TargetBand;
  return BAND_ORDER.includes(got) ? got : "7.0";
}

export const useBand = (band: TargetBand): void => localStorage.setItem(SAVED, band);
export const bandProfile = (): BandProfile => BANDS[savedBand()];

// Adjust single-sentence playback speed based on fast-correct streaks and miss streaks
export function adaptiveRate(baseRate: number, fastStreak: number, missStreak: number): number {
  let delta = 0;
  if (fastStreak >= 10) delta += 0.1;
  else if (fastStreak >= 5) delta += 0.06;
  if (missStreak >= 2) delta -= 0.05;
  return Number(Math.max(0.85, Math.min(1.2, baseRate + delta)).toFixed(2));
}
