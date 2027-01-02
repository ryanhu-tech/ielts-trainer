import { attempt as guarded, h, toast } from "./dom";

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type Platform = "ios" | "android" | "macos-safari" | "desktop";

export interface InstallGuide {
  title: string;
  steps: string[];
  note?: string;
}

export interface ShareDeps {
  share?: (data: ShareData) => Promise<void>;
  writeText?: (text: string) => Promise<void>;
  url?: string;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => boolean>();

function notify(): void {
  for (const fn of [...listeners]) {
    if (!fn()) listeners.delete(fn);
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installed = true;
    notify();
    toast("已安裝完成，之後可以直接從手機主畫面或桌面開啟。");
  });
}

export function resetPwaStateForTest(): void {
  deferredPrompt = null;
  installed = false;
  listeners.clear();
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return installed;
  const standaloneMedia = window.matchMedia?.("(display-mode: standalone)").matches === true;
  const iosStandalone = (navigator as { standalone?: boolean }).standalone === true;
  return standaloneMedia || iosStandalone || installed;
}

export function detectPlatform(
  ua = typeof navigator !== "undefined" ? navigator.userAgent : "",
  maxTouchPoints = typeof navigator !== "undefined" ? navigator.maxTouchPoints : 0,
  iosStandaloneFlag = typeof navigator !== "undefined" ? (navigator as { standalone?: boolean }).standalone : undefined,
): Platform {
  if (/iPhone|iPad|iPod/i.test(ua) || (ua.includes("Macintosh") && maxTouchPoints > 1) || iosStandaloneFlag !== undefined) {
    return "ios";
  }
  if (/Android/i.test(ua)) return "android";
  if (ua.includes("Macintosh") && ua.includes("Safari") && !/Chrome|Chromium|Edg|Firefox|OPR/i.test(ua)) {
    return "macos-safari";
  }
  return "desktop";
}

export function installGuide(platform: Platform): InstallGuide {
  if (platform === "ios") {
    return {
      title: "加入 iPhone／iPad 主畫面",
      steps: [
        "點 Safari 工具列的「分享」圖示（方框加向上箭頭）",
        "往下滑選「加入主畫面」",
        "點右上角「新增」即可當作 App 使用",
      ],
      note: "若是在 LINE 或其他 App 內開啟，請先選「用 Safari 開啟」。",
    };
  }
  if (platform === "macos-safari") {
    return {
      title: "加入 Mac Dock",
      steps: [
        "點 Safari 上方選單「檔案」→「加入 Dock」",
        "或點網址列右側「分享」圖示選「加入 Dock」",
      ],
    };
  }
  if (platform === "android") {
    return {
      title: "安裝到 Android 手機",
      steps: [
        "點瀏覽器右上角選單（⋮）",
        "選「安裝應用程式」或「加到主畫面」",
      ],
      note: "若是在 LINE 內開啟，請先點「以預設瀏覽器開啟」（建議用 Chrome）。",
    };
  }
  return {
    title: "安裝到電腦桌面",
    steps: [
      "點網址列右側的「安裝」圖示（電腦加向下箭頭）",
      "或點右上角選單（⋮）→「投放、儲存和分享」→「安裝應用程式」",
    ],
    note: "若找不到安裝選項，代表可能已安裝過，或可改用 Chrome／Edge 開啟。",
  };
}

export function appShareUrl(href = typeof location !== "undefined" ? location.href : ""): string {
  try {
    return new URL("./", href).href;
  } catch {
    return href;
  }
}

function legacyCopy(text: string): boolean {
  if (typeof document === "undefined") return false;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

export async function shareApp(deps?: ShareDeps): Promise<"shared" | "copied" | "cancelled" | "failed"> {
  const url = deps?.url ?? appShareUrl();
  const payload: ShareData = {
    title: "雅思練習",
    text: "免費離線雅思聽、讀、說、寫練習，還有日系動漫口說陪練，一起來練！",
    url,
  };
  const shareFn = deps && "share" in deps
    ? deps.share
    : (typeof navigator !== "undefined" && typeof navigator.share === "function" ? navigator.share.bind(navigator) : undefined);

  if (shareFn) {
    try {
      await shareFn(payload);
      return "shared";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return "cancelled";
      // Fall back to clipboard copy on non-abort share errors
    }
  }

  const writeText = deps && "writeText" in deps
    ? deps.writeText
    : (typeof navigator !== "undefined" ? navigator.clipboard?.writeText?.bind(navigator.clipboard) : undefined);

  let copied = false;
  if (writeText) {
    try {
      await writeText(url);
      copied = true;
    } catch {
      copied = legacyCopy(url);
    }
  } else {
    copied = legacyCopy(url);
  }

  if (copied) {
    if (typeof document !== "undefined") toast("已複製網站連結，貼給朋友就能打開。");
    return "copied";
  }
  if (typeof document !== "undefined") toast(`請手動複製連結：${url}`);
  return "failed";
}

export function pwaActionsBlock(heading?: string): HTMLElement {
  const installBtn = h("button", { id: "install-app", type: "button" });
  const shareBtn = h("button", { id: "share-app", type: "button", onclick: guarded("分享", async () => { await shareApp(); }) }, "分享給朋友");
  const guide = installGuide(detectPlatform());
  const help = h("div", { id: "install-help", class: "notice", hidden: true },
    h("p", {}, h("strong", {}, guide.title)),
    h("ol", {}, ...guide.steps.map(step => h("li", {}, step))),
    guide.note ? h("p", { class: "tag" }, guide.note) : null,
  );

  const sync = (): void => {
    const done = isStandalone();
    installBtn.disabled = done;
    installBtn.className = done ? "" : "primary";
    installBtn.textContent = done ? "已安裝為 App" : "安裝到手機／桌面";
    if (done) {
      help.hidden = true;
      installBtn.removeAttribute("aria-expanded");
    } else if (deferredPrompt) {
      installBtn.removeAttribute("aria-expanded");
    } else {
      installBtn.setAttribute("aria-expanded", String(!help.hidden));
    }
  };

  installBtn.addEventListener("click", guarded("安裝", async () => {
    if (isStandalone()) {
      sync();
      return;
    }
    if (deferredPrompt) {
      const promptEvent = deferredPrompt;
      deferredPrompt = null;
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === "accepted") {
        installed = true;
        help.hidden = true;
        sync();
        toast("安裝中，完成後可從主畫面或桌面直接開啟。");
      } else {
        sync();
        toast("已取消安裝，之後隨時可以再按。");
      }
      return;
    }
    help.hidden = !help.hidden;
    installBtn.setAttribute("aria-expanded", String(!help.hidden));
  }));

  sync();
  listeners.add(() => {
    if (!installBtn.isConnected) return false;
    sync();
    return true;
  });

  const tag = heading ? "section" : "div";
  return h(tag, { class: heading ? "block pwa-actions" : "pwa-actions" },
    heading ? h("h2", {}, heading) : null,
    h("div", { class: "two" }, installBtn, shareBtn),
    help,
  );
}
