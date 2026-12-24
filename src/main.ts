import { allAttempts, putAttempt, type Attempt } from "./db";
import { mountKeyboard } from "./keyboard";
import { KeyLog } from "./keylog";

interface Item { id: string; audio: string; prompt: string; transcript: string }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const play = $<HTMLButtonElement>("play");
const answer = $<HTMLInputElement>("answer");
const submit = $<HTMLButtonElement>("submit");
const mode = $<HTMLFieldSetElement>("mode");

let item: Item;
let audio: HTMLAudioElement;
let log = new KeyLog();
let audioEndedAt: number | null = null;
let last: Attempt | null = null;

const say = (text: string) => { $("message").textContent = text; };
const fail = (what: string) => (err: unknown) => say(`${what}失敗：${err instanceof Error ? err.message : String(err)}`);
const keyboard = () => document.querySelector<HTMLInputElement>("input[name=kb]:checked")!.value as Attempt["keyboard"];

function applyKeyboard(): void {
  const builtin = keyboard() === "builtin";
  answer.inputMode = builtin ? "none" : "text";
  $("keyboard").hidden = !builtin;
}

function newRound(): void {
  log = new KeyLog();
  audioEndedAt = null;
  answer.value = "";
  answer.disabled = true;
  submit.disabled = true;
  mode.disabled = false;
  play.disabled = false;
  play.textContent = "播放（只有一次）";
}

async function start(): Promise<void> {
  play.disabled = true;
  mode.disabled = true;
  $("after").hidden = true;
  say("");
  answer.disabled = false;
  answer.focus();
  // Chrome weighs a user gesture and installation when deciding this
  void navigator.storage?.persist?.().then(showStatus);
  try {
    audio.currentTime = 0;
    await audio.play();
    play.textContent = "播放中";
  } catch (err) {
    newRound(); // never started, so it does not count as the single play
    fail("播放")(err);
  }
}

async function save(): Promise<void> {
  if (audioEndedAt === null) return;
  submit.disabled = true;
  answer.disabled = true;
  const attempt: Attempt = {
    id: crypto.randomUUID(),
    milestone: "m0",
    itemId: item.id,
    input: answer.value,
    keyboard: keyboard(),
    suggestionsSeen: null,
    firstKeyMs: log.firstKeyMs(audioEndedAt),
    typingMs: log.typingMs(),
    backspaces: log.deletions,
    maxInsert: log.maxInsert,
    createdAt: new Date().toISOString(),
  };
  try {
    await putAttempt(attempt);
  } catch (err) {
    submit.disabled = false;
    answer.disabled = false;
    throw err;
  }
  last = attempt;
  $("transcript").textContent = item.transcript;
  $("after").hidden = false;
  newRound();
  await showRecords();
}

async function setSeen(seen: boolean): Promise<void> {
  if (!last) return;
  last.suggestionsSeen = seen;
  await putAttempt(last);
  $("after").hidden = true;
  await showRecords();
  say("已存檔。換另一種鍵盤再測一次。");
}

async function showRecords(): Promise<void> {
  const rows = await allAttempts();
  $("count").textContent = String(rows.length);
  $("records").replaceChildren(...rows.slice(-6).reverse().map(r => {
    const li = document.createElement("li");
    const seen = r.suggestionsSeen === null ? "建議字未回答" : r.suggestionsSeen ? "有建議字" : "沒有建議字";
    li.textContent = `${r.keyboard === "system" ? "A 手機鍵盤" : "B 網頁鍵盤"}：${r.input || "（空白）"}，${seen}`;
    return li;
  }));
}

async function backup(ext: "json" | "txt"): Promise<File> {
  const now = new Date();
  const body = { app: "ielts-trainer", version: 1, exportedAt: now.toISOString(), attempt: await allAttempts() };
  const day = now.toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
  return new File([JSON.stringify(body, null, 2)], `ielts-backup-${day}.${ext}`,
    { type: ext === "json" ? "application/json" : "text/plain" });
}

async function download(): Promise<void> {
  const file = await backup("json");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  say(`已下載 ${file.name}`);
}

async function share(): Promise<void> {
  // Some Chrome versions refuse to share .json, so fall back to .txt
  for (const ext of ["json", "txt"] as const) {
    const file = await backup(ext);
    if (!navigator.canShare?.({ files: [file] })) continue;
    try {
      await navigator.share({ files: [file] });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) throw err;
    }
    return;
  }
  say("這個瀏覽器不能分享檔案，請用下載備份。");
}

async function showStatus(): Promise<void> {
  const persisted = await navigator.storage?.persisted?.();
  $("s-persist").textContent = persisted ? "是" : "尚未取得";
  $("s-mode").textContent = matchMedia("(display-mode: standalone)").matches ? "從主畫面開啟" : "瀏覽器分頁";
}

async function setupOffline(): Promise<void> {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) {
    $("s-offline").textContent = "否";
    return;
  }
  try {
    await navigator.serviceWorker.register("./sw.js", { scope: "./" });
    await navigator.serviceWorker.ready;
    $("s-offline").textContent = "是";
  } catch (err) {
    $("s-offline").textContent = "否";
    if (navigator.onLine) fail("離線設定")(err);
  }
}

async function getOk(url: string): Promise<Response> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} HTTP ${res.status}`);
  return res;
}

async function loadItem(): Promise<void> {
  item = ((await (await getOk("items.json")).json()) as Item[])[0];
  // A blob avoids Range requests, which the offline cache cannot serve
  audio = new Audio(URL.createObjectURL(await (await getOk(item.audio)).blob()));
  audio.addEventListener("ended", () => {
    audioEndedAt = performance.now();
    play.textContent = "已播放";
    submit.disabled = false;
  });
  $("prompt").textContent = item.prompt;
  newRound();
}

mountKeyboard($("keyboard"), answer);
applyKeyboard();
mode.addEventListener("change", applyKeyboard);
answer.addEventListener("input", () => log.record(answer.value, performance.now()));
play.addEventListener("click", () => void start());
submit.addEventListener("click", () => void save().catch(fail("存檔")));
$("seen-yes").addEventListener("click", () => void setSeen(true).catch(fail("存檔")));
$("seen-no").addEventListener("click", () => void setSeen(false).catch(fail("存檔")));
$("export").addEventListener("click", () => void download().catch(fail("下載")));
$("share").addEventListener("click", () => void share().catch(fail("分享")));

void loadItem().catch(fail("載入題目"));
void showRecords().catch(fail("讀取紀錄"));
void showStatus();
void setupOffline();
