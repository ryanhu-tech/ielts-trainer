import type { Backup } from "./backup";
import { load, practice, save, type StoredRow } from "./db";
import { h, message, toast } from "./dom";
import { type Episode, episodeCard, finaleScreen, introScreen, progress } from "./episode";
import { lockCard, pastEpisodes } from "./next";
import { homeScreen } from "./home";
import { practiceScreen } from "./practice";
import { readingList, readScreen } from "./read";
import { recordsScreen } from "./records";
import { type Item, type KeyboardMode, planToday, type Question, taipeiDay } from "./session";
import { speakScreen, writeScreen } from "./skills";
import { type Talks, talkCard, talkScreen } from "./talk";
import { planTracks, type Track, trackScreen } from "./track";
import { didShare, finishedAt, lockAfter, newPlayerId, partnerRow, type Skill, stages, talkRows, taskRows } from "./tasks";

declare const __BUILT__: string;

const KEYBOARD = "ielts-trainer-keyboard";
const PLAYER = "ielts-trainer-player";
const player = localStorage.getItem(PLAYER) ?? newPlayerId();
localStorage.setItem(PLAYER, player);
const view = document.getElementById("view")!;
const nav = document.getElementById("nav")!;
const tabs = { home: document.getElementById("tab-home")!, records: document.getElementById("tab-records")! };

let items: Item[] = [];
let episodes: Episode[] = [];
let tracks: Track[] = [];
let talks: Talks;
let data: Backup = { attempt: [], error: [] };
let keyboard: KeyboardMode = localStorage.getItem(KEYBOARD) === "system" ? "system" : "builtin";
const version = new Date(__BUILT__).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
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
  const practised = new Set([...attempts, ...taskRows(data.attempt)].map(a => taipeiDay(a.createdAt)));
  return homeScreen({ version, story: story(today), talk: talkCard(openTalk), track: planTracks(tracks, attempts, today, openTrack), openTrack, plan, today, practised, nextDue: later[0] ?? null }, start);
}

// The first unfinished episode, or the door in front of it
function story(today: string): HTMLElement[] {
  const attempts = practice(data.attempt), tasks = taskRows(data.attempt);
  const rested = didShare(episodes, attempts, tasks, today);
  const card = (ep: Episode) => episodeCard(ep, attempts, tasks, rested, skill => openSkill(ep, skill));
  const at = episodes.findIndex(ep => !finishedAt(ep, attempts, tasks));
  const past = at < 0 ? episodes : episodes.slice(0, at);
  const previous = past.at(-1), current = episodes[at] as Episode | undefined;
  const lock = lockAfter(previous, attempts, data.attempt, today);
  const front = current && lock.open ? card(current)
    : lockCard({ previous: previous!, player, opens: current && !lock.open ? lock.opens : null, open: async (number, who) => {
      await store(partnerRow(number, who));
      open("home");
    } });
  return [front, readingList(episodes, tasks, ep => openSkill(ep, "read", true)), ...(past.length > 0 ? [pastEpisodes(past, ep => enter(h("div", { class: "practice" },
    h("header", {}, h("button", { id: "leave", class: "quiet", type: "button", onclick: goHome }, "離開")), card(ep))))] : [])];
}

async function store(row: StoredRow): Promise<void> {
  await save({ attempt: [row] });
  data.attempt = [...data.attempt.filter(a => a.id !== row.id), row];
}

function openSkill(ep: Episode, skill: Skill, whole = false): void {
  if (skill === "listen") return openEpisode(ep);
  void navigator.storage?.persist?.();
  const tasks = taskRows(data.attempt);
  const options = { ep, past: tasks.filter(t => t.itemId === `${ep.id}-${skill}`), save: store, done: goHome };
  if (skill !== "read") return enter((skill === "speak" ? speakScreen : writeScreen)(options));
  const reading = !stages(ep, practice(data.attempt), tasks).read;
  // Doing it again later is good for a timed run of the whole passage
  const half = whole || !reading ? undefined : tasks.some(t => t.itemId === `${ep.id}-read-1`) ? 2 : 1;
  enter(readScreen({ ...options, half }));
}

const goHome = () => open("home");
const cast = () => [...episodes, ...tracks].flatMap(s => s.cast);

function openTrack(track: Track): void {
  void navigator.storage?.persist?.();
  enter(trackScreen({ track, data, keyboard, done: goHome }));
}

function openTalk(): void {
  void navigator.storage?.persist?.();
  enter(talkScreen({ talks, past: talkRows(taskRows(data.attempt)), save: store, done: goHome }));
}

function enter(screen: HTMLElement): void {
  practising = true;
  nav.hidden = true;
  view.replaceChildren(screen);
  window.scrollTo(0, 0);
}

function openEpisode(ep: Episode): void {
  const finale = () => enter(finaleScreen(ep, practice(data.attempt), goHome));
  const { left } = progress(ep, practice(data.attempt));
  if (left.length === 0) return finale();
  const play = () => {
    void navigator.storage?.persist?.();
    enter(practiceScreen({ queue: left, data, keyboard, cast: ep.cast, done: goHome, story: { number: ep.number, end: finale } }));
  };
  enter(introScreen(ep, play, goHome));
}

function start(queue: Question[]): void {
  // Chrome weighs a user gesture and installation when deciding this
  void navigator.storage?.persist?.();
  enter(practiceScreen({ queue, data, keyboard, cast: cast(), done: goHome }));
}

function records(): HTMLElement {
  const persist = h("dd", { id: "s-persist" }, "檢查中");
  void Promise.resolve(navigator.storage?.persisted?.()).then(yes => { persist.textContent = yes ? "是" : "尚未取得"; });
  const status = h("dl", { class: "status" },
    h("dt", {}, "離線可用"), offline,
    h("dt", {}, "資料長期保留"), persist,
    h("dt", {}, "開啟方式"), h("dd", {}, matchMedia("(display-mode: standalone)").matches ? "從主畫面開啟" : "瀏覽器分頁"));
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
  const json = async (file: string) => {
    const res = await fetch(file);
    if (!res.ok) throw new Error(`題目 HTTP ${res.status}`);
    return res.json();
  };
  const [single, stories, longer, questions] = await Promise.all([json("items.json") as Promise<Item[]>, json("episodes.json") as Promise<Episode[]>, json("tracks.json") as Promise<Track[]>, json("talks.json") as Promise<Talks>]);
  episodes = stories;
  tracks = longer;
  talks = questions;
  items = [...single, ...[...stories, ...longer].flatMap(s => s.items)];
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
