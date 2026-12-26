import { band } from "./gemini";
import { type Backup, merge, readBackup, toBackup } from "./backup";
import { practice, save } from "./db";
import { attempt as guarded, h, monthDay, toast } from "./dom";
import { CAUSE } from "./labels";
import { causeCounts, type KeyboardMode, scored, taipeiDay } from "./session";
import { countWords } from "./checks";
import { rescued, taskRows } from "./tasks";

interface Options { data: Backup; keyboard: KeyboardMode; setKeyboard: (mode: KeyboardMode) => void; reload: () => Promise<void>; status: HTMLElement }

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

export function recordsScreen({ data, keyboard, setKeyboard, reload, status }: Options): HTMLElement {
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
  const essays = of("write");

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
        h("i", { style: `width:${Math.round(n / missed * 100)}%`, "aria-hidden": "true" }))))),
    saved.length > 0 && h("section", { class: "block" },
      h("h2", {}, `救回來的字 ${saved.length} 個`),
      h("p", {}, "以前寫錯，最近一次複習寫對了。"),
      h("ul", { id: "rescued", class: "rescued", lang: "en" }, ...saved.map(e => h("li", {},
        e.wrong.trim() ? h("s", {}, e.wrong) : h("span", { lang: "zh-Hant" }, "沒聽出來"), h("b", {}, e.right))))),
    tasks.length > 0 && h("section", { class: "block" },
      h("h2", {}, "讀、說、寫"),
      h("dl", { id: "skills", class: "status" },
        h("dt", {}, "讀"), h("dd", {}, `${sum(of("read"), "total")} 題，答對 ${sum(of("read"), "correct")} 題`),
        h("dt", {}, "說"), h("dd", {}, `${of("speak").length} 次，共 ${Math.round(sum(of("speak"), "seconds") / 60)} 分鐘`),
        h("dt", {}, "寫"), h("dd", {}, `${essays.length} 篇，共 ${essays.reduce((n, t) => n + countWords(t.input), 0)} 字`)),
      ...essays.slice(-10).reverse().map(t => h("details", {},
        h("summary", {}, `${monthDay(taipeiDay(t.createdAt))}寫的，${countWords(t.input)} 字${t.review ? `，約 ${band(t.review.scores).toFixed(1)} 分` : ""}`), h("p", { class: "essay", lang: "en" }, t.input)))),
    data.error.length > 0 && h("section", { class: "block" },
      h("h2", {}, `還沒修好的錯 ${open.length} 個${fixed > 0 ? `，已修好 ${fixed} 個` : ""}`),
      h("ul", { id: "errors", class: "missed" }, ...open.map(e => h("li", {},
        h("b", { lang: "en" }, e.right), h("span", {}, `${CAUSE[e.type]}，${monthDay(e.due)}複習`))))),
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
    h("section", { class: "block" }, h("h2", {}, "這支手機"), status));
}
