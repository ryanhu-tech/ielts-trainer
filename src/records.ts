import { band, CRITERIA, type Criterion } from "./gemini";
import { type Backup, merge, readBackup, toBackup } from "./backup";
import { practice, save } from "./db";
import { attempt as guarded, h, monthDay, toast } from "./dom";
import { CAUSE } from "./labels";
import { BAND_ORDER, BANDS, savedBand, useBand } from "./level";
import { pwaActionsBlock } from "./pwa";
import { type Attempt, causeCounts, type Item, type KeyboardMode, scored, taipeiDay } from "./session";
import { countWords } from "./checks";
import { rescued, type TaskRow, taskRows } from "./tasks";

interface Options {
  data: Backup;
  items: Item[];
  keyboard: KeyboardMode;
  setKeyboard: (mode: KeyboardMode) => void;
  reload: () => Promise<void>;
  status: HTMLElement;
  shareCard: () => Promise<void>;
}

function backupFile(data: Backup, ext: "json" | "txt"): File {
  const now = new Date();
  return new File([toBackup(data, now)], `ielts-backup-${taipeiDay(now)}.${ext}`,
    { type: ext === "json" ? "application/json" : "text/plain" });
}

function download(data: Backup): void {
  const file = backupFile(data, "json");
  const a = h("a", { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  toast(`已下載 ${file.name}`);
}

async function share(data: Backup): Promise<void> {
  // Some Chrome versions refuse to share .json, so fall back to .txt
  for (const ext of ["json", "txt"] as const) {
    const file = backupFile(data, ext);
    if (!navigator.canShare?.({ files: [file] })) continue;
    try {
      await navigator.share({ files: [file] });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) throw err;
    }
    return;
  }
  toast("這個瀏覽器不能分享檔案，請用下載備份。");
}

const KIND_LABEL: Record<string, string> = {
  pick: "是非判斷",
  choice: "選擇題",
  match: "配對題",
  gap: "填空題",
};

function buildRadar(items: Item[], attempts: Attempt[], tasks: TaskRow[]): HTMLElement {
  const byId = new Map(items.map(i => [i.id, i]));
  const firsts = attempts.filter(scored);

  // Listening: accuracy by accent + distractor bait count + latest Blitz
  const accentMap = new Map<string, [number, number]>();
  let baited = 0;
  for (const a of firsts) {
    if (a.result === "distractor") baited += 1;
    const acc = byId.get(a.itemId)?.accent;
    if (!acc) continue;
    const prev = accentMap.get(acc) ?? [0, 0];
    accentMap.set(acc, [prev[0] + (a.result === "correct" ? 1 : 0), prev[1] + 1]);
  }
  const latestBlitz = tasks.filter(t => t.itemId === "blitz").at(-1);

  // Reading: accuracy by question kind
  const kindMap = new Map<string, [number, number]>();
  for (const t of tasks.filter(t => t.skill === "read" && t.byKind)) {
    for (const [k, [c, tot]] of Object.entries(t.byKind!)) {
      const prev = kindMap.get(k) ?? [0, 0];
      kindMap.set(k, [prev[0] + c, prev[1] + tot]);
    }
  }

  // Speaking: session count, average pauses, latest 2 fixes
  const speaks = tasks.filter(t => t.skill === "speak");
  const withPauses = speaks.filter(t => typeof t.pauses === "number");
  const avgPauses = withPauses.length > 0 ? (withPauses.reduce((s, t) => s + (t.pauses ?? 0), 0) / withPauses.length).toFixed(1) : null;
  const lastFixes = [...speaks].reverse().find(t => t.fixes?.length)?.fixes?.slice(0, 2) ?? [];

  // Writing: average across the 4 IELTS criteria
  const reviewed = tasks.filter(t => t.skill === "write" && t.review);
  const avgScores = reviewed.length > 0
    ? (Object.keys(CRITERIA) as Criterion[]).map(c => [c, reviewed.reduce((s, t) => s + t.review!.scores[c], 0) / reviewed.length] as const)
    : [];

  return h("section", { id: "radar", class: "block" },
    h("h2", {}, "四科弱點雷達"),
    h("div", { class: "radar-grid" },
      h("div", { class: "radar-card" },
        h("h3", {}, "聽（口音與誘餌）"),
        accentMap.size > 0
          ? h("ul", { class: "radar-list" }, ...[...accentMap].map(([acc, [c, tot]]) =>
            h("li", {}, h("span", {}, acc), h("b", {}, `${Math.round(c / tot * 100)}% (${c}/${tot})`))))
          : h("p", { class: "tag" }, "做完聽力後顯示口音正確率"),
        baited > 0 && h("p", { class: "tag" }, `咬中誘餌：${baited} 次`),
        latestBlitz ? h("p", { class: "tag" }, `代碼閃電：${latestBlitz.correct}/${latestBlitz.total}`) : null),
      h("div", { class: "radar-card" },
        h("h3", {}, "讀（題型正確率）"),
        kindMap.size > 0
          ? h("ul", { class: "radar-list" }, ...[...kindMap].map(([k, [c, tot]]) =>
            h("li", {}, h("span", {}, KIND_LABEL[k] ?? k), h("b", {}, `${Math.round(c / tot * 100)}% (${c}/${tot})`))))
          : h("p", { class: "tag" }, "交卷閱讀測驗後顯示題型強弱")),
      h("div", { class: "radar-card" },
        h("h3", {}, "說（流利度）"),
        speaks.length > 0
          ? h("p", { class: "tag" }, `共 ${speaks.length} 次${avgPauses !== null ? ` · 平均停頓 ${avgPauses} 次` : ""}`)
          : h("p", { class: "tag" }, "錄音或找 Nora 聊完後顯示"),
        lastFixes.length > 0 && h("ul", { class: "radar-list" }, ...lastFixes.map(f => h("li", { lang: "en" }, f.better)))),
      h("div", { class: "radar-card" },
        h("h3", {}, "寫（四維估分）"),
        avgScores.length > 0
          ? h("ul", { class: "radar-bars" }, ...avgScores.map(([c, avg]) => h("li", {},
            h("span", {}, CRITERIA[c]), h("b", {}, avg.toFixed(1)),
            h("i", { class: "mini-bar", style: `width:${Math.round(avg / 9 * 100)}%`, "aria-hidden": "true" }))))
          : h("p", { class: "tag" }, "請 Gemini 批改後顯示四項均分"))));
}

export function recordsScreen({ data, items, keyboard, setKeyboard, reload, status, shareCard }: Options): HTMLElement {
  const attempts = practice(data.attempt);
  const firsts = attempts.filter(scored);
  const correct = firsts.filter(a => a.result === "correct").length;
  const causes = causeCounts(attempts);
  const missed = causes.reduce((sum, [, n]) => sum + n, 0);
  const open = data.error.filter(e => !e.repaired).sort((a, b) => a.due.localeCompare(b.due));
  const fixed = data.error.length - open.length;
  const saved = rescued(data.error);
  const tasks = taskRows(data.attempt), of = (skill: string) => tasks.filter(t => t.skill === skill);
  const sum = (list: typeof tasks, key: "correct" | "total" | "seconds") => list.reduce((n, t) => n + (t[key] ?? 0), 0);
  const speakSeconds = of("speak").reduce((n, t) => n + (t.talkSeconds ?? t.seconds), 0);
  const essays = of("write").filter(t => t.itemId !== "spot");
  const curBand = savedBand();

  const file = h("input", { id: "restore", type: "file", accept: ".json,.txt,application/json,text/plain" });
  file.addEventListener("change", guarded("還原", async () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    try {
      const add = merge(data, readBackup(await chosen.text()));
      await save(add);
      await reload();
      toast(`已還原：新增 ${add.attempt.length} 筆作答，更新 ${add.error.length} 個錯誤。`);
    } finally {
      file.value = "";
    }
  }));

  const option = (value: KeyboardMode, label: string) => h("label", {},
    h("input", { type: "radio", name: "kb", value, checked: keyboard === value, onchange: () => setKeyboard(value) }), label);

  return h("div", { class: "records" },
    h("section", { class: "block" },
      h("h1", {}, firsts.length === 0 ? "還沒有紀錄" : missed === 0 ? "目前沒有錯" : `最常錯在：${CAUSE[causes[0][0]]}`),
      h("p", { id: "total" }, firsts.length === 0 ? "做完第一題，這裡會告訴你錯在哪一種。" : `做了 ${firsts.length} 題，第一次就答對 ${correct} 題。`),
      missed > 0 && h("ul", { id: "causes", class: "causes" }, ...causes.map(([cause, n]) => h("li", {},
        h("span", {}, CAUSE[cause]), h("b", {}, `${n} 次`),
        h("i", { style: `width:${Math.round(n / missed * 100)}%`, "aria-hidden": "true" })))),
      h("button", { id: "share-card", type: "button", onclick: guarded("匯出小卡", shareCard) }, "匯出今日打卡小卡（傳 LINE）")),
    h("section", { class: "block" },
      h("h2", {}, "目標級分難度"),
      h("div", { id: "band-dial", class: "three" }, ...BAND_ORDER.map(b => h("button", {
        type: "button",
        "data-band": b,
        "aria-pressed": String(curBand === b),
        onclick: () => { useBand(b); void reload(); },
      }, BANDS[b].label))),
      h("p", { class: "tag" }, BANDS[curBand].desc)),
    buildRadar(items, attempts, tasks),
    saved.length > 0 && h("section", { class: "block" },
      h("h2", {}, `救回來的字 ${saved.length} 個`),
      h("p", {}, "以前寫錯，最近一次複習答對（追蹤至 14 天完全修好）。"),
      h("ul", { id: "rescued", class: "rescued", lang: "en" }, ...saved.map(e => h("li", {},
        e.wrong.trim() ? h("s", {}, e.wrong) : h("span", { lang: "zh-Hant" }, "沒聽出來"), h("b", {}, e.right))))),
    tasks.length > 0 && h("section", { class: "block" },
      h("h2", {}, "讀、說、寫"),
      h("dl", { id: "skills", class: "status" },
        h("dt", {}, "讀"), h("dd", {}, `${sum(of("read"), "total")} 題，答對 ${sum(of("read"), "correct")} 題`),
        h("dt", {}, "說"), h("dd", {}, `${of("speak").length} 次，共 ${Math.round(speakSeconds / 60)} 分鐘`),
        h("dt", {}, "寫"), h("dd", {}, `${essays.length} 篇，共 ${essays.reduce((n, t) => n + countWords(t.input), 0)} 字`)),
      ...essays.slice(-10).reverse().map(t => h("details", {},
        h("summary", {}, `${monthDay(taipeiDay(t.createdAt))}寫的，${countWords(t.input)} 字${t.review ? `，約 ${band(t.review.scores).toFixed(1)} 分` : ""}`), h("p", { class: "essay", lang: "en" }, t.input)))),
    data.error.length > 0 && h("section", { class: "block" },
      h("h2", {}, `還沒修好的錯 ${open.length} 個${fixed > 0 ? `，已修好 ${fixed} 個` : ""}`),
      h("ul", { id: "errors", class: "missed" }, ...open.map(e => h("li", {},
        h("b", { lang: "en" }, e.right),
        h("span", {}, `${e.passed.includes("dictation") ? "穩固中 · " : ""}${CAUSE[e.type]}，${monthDay(e.due)}複習`))))),
    h("section", { class: "block" },
      h("h2", {}, "備份"),
      h("p", {}, "紀錄只存在這支手機。每週備份一次，換手機時用備份檔還原。"),
      h("div", { class: "two" },
        h("button", { id: "export", type: "button", onclick: () => download(data) }, "下載備份"),
        h("button", { id: "share", type: "button", onclick: guarded("分享", () => share(data)) }, "分享到雲端硬碟")),
      h("label", { class: "file" }, "從備份檔還原", file)),
    h("section", { class: "block" },
      h("h2", {}, "鍵盤"),
      h("fieldset", { id: "mode" },
        h("legend", {}, "網頁鍵盤不會跳出建議字，練拼字才有用。"),
        option("builtin", "網頁鍵盤"), option("system", "手機鍵盤"))),
    h("section", { class: "block" }, h("h2", {}, "這支手機"), status, pwaActionsBlock()));
}
