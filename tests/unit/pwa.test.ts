import { expect, test } from "vitest";
import { appShareUrl, detectPlatform, installGuide, shareApp } from "../../src/pwa";

test("detectPlatform identifies iOS, iPadOS, Android, macOS Safari, and desktop browsers", () => {
  expect(detectPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1", 5, false)).toBe("ios");
  expect(detectPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15", 5, undefined)).toBe("ios");
  expect(detectPlatform("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36", 5, undefined)).toBe("android");
  expect(detectPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Version/17.5 Safari/605.1.15", 0, undefined)).toBe("macos-safari");
  expect(detectPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36", 0, undefined)).toBe("desktop");
});

test("installGuide provides steps for every supported platform", () => {
  for (const platform of ["ios", "android", "macos-safari", "desktop"] as const) {
    const guide = installGuide(platform);
    expect(guide.title.length).toBeGreaterThan(0);
    expect(guide.steps.length).toBeGreaterThanOrEqual(2);
    for (const step of guide.steps) expect(step.length).toBeGreaterThan(0);
  }
  expect(installGuide("ios").steps.join(" ")).toContain("加入主畫面");
  expect(installGuide("macos-safari").steps.join(" ")).toContain("加入 Dock");
});

test("appShareUrl strips query strings and hash fragments", () => {
  expect(appShareUrl("https://example.com/ielts/?foo=1#bar")).toBe("https://example.com/ielts/");
  expect(appShareUrl("https://example.com/ielts/index.html?x=2")).toBe("https://example.com/ielts/");
});

test("shareApp prefers Web Share API and handles AbortError without copying", async () => {
  let shared: ShareData | null = null;
  let copied = false;
  const ok = await shareApp({
    url: "https://example.com/ielts/",
    share: async data => { shared = data; },
    writeText: async () => { copied = true; },
  });
  expect(ok).toBe("shared");
  expect(shared).toMatchObject({ title: "雅思練習", url: "https://example.com/ielts/" });
  expect(copied).toBe(false);

  const cancelled = await shareApp({
    url: "https://example.com/ielts/",
    share: async () => { throw new DOMException("User cancelled", "AbortError"); },
    writeText: async () => { copied = true; },
  });
  expect(cancelled).toBe("cancelled");
  expect(copied).toBe(false);
});

test("shareApp falls back to clipboard when Web Share is absent or fails", async () => {
  let copiedText = "";
  const noShare = await shareApp({
    url: "https://example.com/ielts/",
    share: undefined,
    writeText: async text => { copiedText = text; },
  });
  expect(noShare).toBe("copied");
  expect(copiedText).toBe("https://example.com/ielts/");

  copiedText = "";
  const errored = await shareApp({
    url: "https://example.com/ielts/",
    share: async () => { throw new Error("share unavailable"); },
    writeText: async text => { copiedText = text; },
  });
  expect(errored).toBe("copied");
  expect(copiedText).toBe("https://example.com/ielts/");
});
