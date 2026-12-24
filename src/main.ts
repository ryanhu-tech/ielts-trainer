import type { Backup } from "./backup";
import { load, practice } from "./db";
import { h, message, toast } from "./dom";
import { homeScreen } from "./home";
import { practiceScreen } from "./practice";
import { recordsScreen } from "./records";
import { type Item, type KeyboardMode, planToday, type Question, taipeiDay } from "./session";

declare const __BUILT__: string;

const KEYBOARD = "ielts-trainer-keyboard";
const view = document.getElementById("view")!;
const nav = document.getElementById("nav")!;
const tabs = { home: document.getElementById("tab-home")!, records: document.getElementById("tab-records")! };

let items: Item[] = [];
let data: Backup = { attempt: [], error: [] };
let keyboard: KeyboardMode = localStorage.getItem(KEYBOARD) === "system" ? "system" : "builtin";
let practising = false;
let updated = false;
const offline = h("dd", { id: "s-offline" }, "檢查中");

function open(tab: keyof typeof tabs): void {
  practising = false;
  if (updated) return location.reload();
  nav.hidden = false;
  for (const [name, el] of Object.entries(tabs)) {
    if (name === tab) el.setAttribute("aria-current", "page");
    else el.removeAttribute("aria-current");
  }
  view.replaceChildren(tab === "home" ? home() : records());
  window.scrollTo(0, 0);
}

function home(): HTMLElement {
  const today = taipeiDay();
  const attempts = practice(data.attempt);
  const plan = planToday(items, attempts, data.error, today);
  const later = data.error.filter(e => e.due > today).map(e => e.due).sort();
  return homeScreen({ plan, today, practised: new Set(attempts.map(a => taipeiDay(a.createdAt))), nextDue: later[0] ?? null }, start);
}

function start(queue: Question[]): void {
  practising = true;
  nav.hidden = true;
  // Chrome weighs a user gesture and installation when deciding this
  void navigator.storage?.persist?.();
  view.replaceChildren(practiceScreen({ queue, data, keyboard, done: () => open("home") }));
}

function records(): HTMLElement {
  const persist = h("dd", { id: "s-persist" }, "檢查中");
  void Promise.resolve(navigator.storage?.persisted?.()).then(yes => { persist.textContent = yes ? "是" : "尚未取得"; });
  const status = h("dl", { class: "status" },
    h("dt", {}, "離線可用"), offline,
    h("dt", {}, "資料長期保留"), persist,
    h("dt", {}, "開啟方式"), h("dd", {}, matchMedia("(display-mode: standalone)").matches ? "從主畫面開啟" : "瀏覽器分頁"),
    h("dt", {}, "版本"), h("dd", { id: "s-version" }, new Date(__BUILT__).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })));
  return recordsScreen({
    data, keyboard, status,
    setKeyboard: mode => { keyboard = mode; localStorage.setItem(KEYBOARD, mode); },
    reload: async () => { data = await load(); open("records"); },
  });
}

async function setupOffline(): Promise<void> {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) {
    offline.textContent = "否";
    return;
  }
  // The old version is on screen while a new one downloads: switch as soon as
  // it is ready, but never in the middle of a practice session
  let controlled = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!controlled) { controlled = true; return; } // first install, already current
    updated = true;
    if (!practising && tabs.home.hasAttribute("aria-current")) location.reload();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void navigator.serviceWorker.getRegistration().then(r => r?.update()).catch(() => { /* offline */ });
  });
  try {
    await navigator.serviceWorker.register("./sw.js", { scope: "./" });
    await navigator.serviceWorker.ready;
    offline.textContent = "是";
  } catch (err) {
    offline.textContent = "否";
    if (navigator.onLine) toast(`離線設定失敗：${message(err)}`);
  }
}

async function boot(): Promise<void> {
  const res = await fetch("items.json");
  if (!res.ok) throw new Error(`題目 HTTP ${res.status}`);
  items = await res.json() as Item[];
  data = await load();
  open("home");
}

tabs.home.addEventListener("click", () => open("home"));
tabs.records.addEventListener("click", () => open("records"));
// A page left open overnight must not keep yesterday's list
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !practising && tabs.home.hasAttribute("aria-current")) open("home");
});
void boot().catch((err: unknown) => { view.replaceChildren(h("p", { class: "block" }, `無法開啟：${message(err)}。請重新整理。`)); });
void setupOffline();
