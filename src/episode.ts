import { h, message, toast } from "./dom";
import { loadAudio } from "./practice";
import type { Attempt, Item, Kind, Question } from "./session";
import { LEAD } from "./sound";
import { nextPart, PARTS, type Reading, type Skill, SKILLS, type Speaking, stages, type TaskRow, type Writing } from "./tasks";

export interface Line { who: string; text: string; start: number; end: number }
export interface Person { id: string; name: string; role: string }
export interface Episode {
  id: string; number: number; series: string; title: string; intro: string; next: string;
  cast: Person[]; audio: string; items: (Item & { lines: Line[] })[];
  read: Reading; speak: Speaking; write: Writing;
}

const firstsOf = (ep: Episode, attempts: Attempt[]) =>
  ep.items.map(i => attempts.find(a => a.itemId === i.id && a.kind === "new" && a.listenNo === 1));

export function progress(ep: Episode, attempts: Attempt[]): { left: Question[]; correct: number } {
  const firsts = firstsOf(ep, attempts);
  return {
    left: ep.items.filter((_, n) => !firsts[n]).map(item => ({ item, kind: "new" as Kind, retries: 0 })),
    correct: firsts.filter(a => a?.result === "correct").length,
  };
}

// The words in braces are the answer
function speech(text: string): (Node | string)[] {
  const [before, answer, after] = text.split(/[{}]/);
  return answer === undefined ? [text] : [before, h("span", { class: "gap" }, answer), after];
}

const say = (line: Line, cast: Person[], onclick?: () => void) => {
  const mine = line.who === cast[0].id;
  const inside = [h("small", {}, cast.find(p => p.id === line.who)!.name), h("span", { lang: "en" }, ...speech(line.text))];
  return h("li", { class: mine ? "mine" : "" },
    onclick ? h("button", { type: "button", onclick }, ...inside) : h("div", {}, ...inside));
};

export const dialogue = (lines: Line[], cast: Person[]) => h("ol", { class: "talk" }, ...lines.map(l => say(l, cast)));

// The house at night. Its one lit window is the same yellow as the gap to fill.
function house(someone: boolean): HTMLElement {
  const box = h("div", { class: "house", "aria-hidden": "true" });
  box.innerHTML = `<svg viewBox="0 0 320 170" preserveAspectRatio="xMidYMax meet">
    <circle cx="262" cy="38" r="17" fill="#e8ebf7"/><circle cx="254" cy="33" r="15" fill="#15182b"/>
    <g fill="#8d95b8"><circle cx="30" cy="30" r="1.3"/><circle cx="74" cy="58" r="1"/><circle cx="96" cy="20" r="1.4"/><circle cx="214" cy="22" r="1"/><circle cx="294" cy="80" r="1.3"/><circle cx="48" cy="88" r="1"/></g>
    <path d="M-600 148H0Q80 134 160 142T320 138H920V172H-600Z" fill="#232842"/>
    <path d="M196 44h12v26h-12z" fill="#343b5e"/>
    <path d="M100 82L160 38L220 82V150H100Z" fill="#343b5e"/><path d="M92 86L160 34L228 86L222 91L160 44L98 91Z" fill="#4a5280"/>
    <g fill="#1d2138"><path d="M116 112h20v22h-20zM184 112h20v22h-20z"/><path d="M150 116h20v34h-20z"/></g>
    <path d="M148 66h24v26h-24z" fill="#ffe04a"/>
    ${someone ? '<path d="M154 92v-6q0-5 4-6a4.6 4.6 0 1 1 4 0q4 1 4 6v6z" fill="#15182b"/>' : ""}
    <path d="M160 66v26M148 79h24" stroke="#4a5280" stroke-width="1.6"/>
    <circle cx="166" cy="134" r="1.3" fill="#8d95b8"/>
  </svg>`;
  return box;
}

const NAMES: Record<Skill, string> = { listen: "聽", read: "讀", speak: "說", write: "寫" };

// `rested` is true once today's share is done: going on is then an extra, not the plan
export function episodeCard(ep: Episode, attempts: Attempt[], tasks: TaskRow[], rested: boolean, open: (skill: Skill) => void): HTMLElement {
  const { left } = progress(ep, attempts);
  const done = stages(ep, attempts, tasks), next = nextPart(ep, attempts, tasks);
  const skill = next?.split("-")[0] as Skill | undefined;
  const size: Record<Skill, string> = {
    listen: `${PARTS.listen.minutes} 分鐘`, read: next === "read-2" ? "剩 10 分" : "10 分 ×2",
    speak: `${PARTS.speak.minutes} 分鐘`, write: `${PARTS.write.minutes} 分鐘`,
  };
  const label = next === null ? "" : next === "listen" && left.length < ep.items.length ? `繼續聽，還有 ${left.length} 段` : `${PARTS[next].name}，約 ${PARTS[next].minutes} 分鐘`;
  return h("section", { class: "block" }, h("div", { id: "episode", class: "night card" }, house(done.listen !== null),
    h("div", { class: "words" },
      h("p", {}, `連續劇，第 ${ep.number} 集`),
      h("h2", { lang: "en" }, ep.title),
      next !== null && rested ? h("p", { id: "rested" }, h("b", {}, "今天這一關做完了，"), `下次：${label}。`) : h("p", {}, ep.intro),
      next !== null && h("button", { id: "open-episode", class: rested ? "later" : "start", type: "button", onclick: () => open(skill!) }, rested ? "還有時間，現在就做" : label),
      h("div", { class: "stages" }, ...SKILLS.map(s => h("button", {
        id: `stage-${s}`, type: "button", class: done[s] ? "done" : "", onclick: () => open(s),
      }, h("b", {}, NAMES[s]), h("small", {}, done[s] ? "完成" : size[s])))))));
}

export function introScreen(ep: Episode, begin: () => void, leave: () => void): HTMLElement {
  return h("div", { class: "practice night cover" },
    h("header", {}, h("button", { id: "leave", class: "quiet", type: "button", onclick: leave }, "離開")),
    house(false),
    h("div", { class: "words" },
      h("p", { lang: "en" }, ep.series),
      h("h1", { lang: "en" }, ep.title),
      h("p", {}, ep.intro),
      h("ul", { class: "cast" }, ...ep.cast.map(p => h("li", {}, h("b", { lang: "en" }, p.name), p.role))),
      h("p", {}, `這一集分成 ${ep.items.length} 段，每段填一個空格，約 5 分鐘。戴耳機比較有氣氛。`),
      h("button", { id: "begin", class: "start", type: "button", onclick: begin }, "開始")));
}

// Plays a whole clip and follows it in the script; a tap on a line starts there
export function scriptPlayer(url: string, lines: Line[], cast: Person[], first: string): { play: HTMLButtonElement; list: HTMLElement; rate: (r: number) => void; stop: () => void } {
  let audio: HTMLAudioElement | null = null, speed = 1, stopped = false;
  let target: number | null = null, timer: ReturnType<typeof setTimeout> | undefined; // where to go after the lead
  const play = h("button", { id: "play-all", class: "start", type: "button", disabled: true, onclick: () => { void toggle(); } }, "音檔載入中");
  const list = h("ol", { id: "script", class: "talk" }, ...lines.map(l => say(l, cast, () => { void from(l.start); })));

  const label = () => { play.textContent = audio && !audio.paused ? "暫停" : audio && !audio.ended && (audio.currentTime > 0 || target !== null) ? "繼續" : first; };
  const start = async () => {
    try {
      audio!.playbackRate = speed;
      await audio?.play();
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) toast(`播放失敗：${message(err)}`);
    }
  };
  const toggle = async () => {
    if (!audio) return prepare();
    if (!audio.paused) return audio.pause();
    const at = target ?? audio.currentTime;
    if (at > LEAD && !audio.ended) await lead(at); else await start();
  };
  // From a pause the output is asleep again: play the lead first, then jump
  const lead = async (at: number) => {
    clearTimeout(timer);
    target = at;
    audio!.currentTime = 0;
    await start();
    timer = setTimeout(() => {
      if (!audio || audio.paused || target === null) return;
      audio.currentTime = target;
      target = null;
    }, (LEAD - 0.3) * 1000 / Math.max(1, speed));
  };
  const from = async (second: number) => {
    if (!audio) return;
    const at = LEAD + Math.max(0, second - 0.15);
    if (audio.paused) return lead(at);
    if (target !== null) target = at; else audio.currentTime = at;
  };
  const follow = () => {
    const now = audio!.currentTime - LEAD;
    lines.forEach((l, n) => {
      const li = list.children[n], on = !audio!.ended && now >= l.start - 0.2 && now < l.end + 0.2;
      if (on && !li.classList.contains("now")) li.scrollIntoView({ block: "nearest", behavior: "smooth" });
      li.classList.toggle("now", on);
    });
  };
  const prepare = async () => {
    play.disabled = true;
    try {
      const got = await loadAudio(url);
      if (stopped) return;
      audio = got;
      for (const type of ["play", "pause", "ended"]) audio.addEventListener(type, label);
      for (const type of ["timeupdate", "ended"]) audio.addEventListener(type, follow);
      label();
    } catch (err) {
      play.textContent = "重新載入音檔";
      toast(`載入失敗：${message(err)}`);
    }
    play.disabled = false;
  };
  void prepare();
  return {
    play, list,
    rate: r => { speed = r; if (audio) audio.playbackRate = r; },
    stop: () => { stopped = true; clearTimeout(timer); audio?.pause(); },
  };
}

export function finaleScreen(ep: Episode, attempts: Attempt[], done: () => void): HTMLElement {
  const { play, list, stop } = scriptPlayer(ep.audio, ep.items.flatMap(i => i.lines), ep.cast, "從頭聽完整集");
  return h("div", { class: "practice finale" },
    h("section", { class: "night" }, house(true),
      h("div", { class: "words" },
        h("p", {}, `第 ${ep.number} 集聽完了`),
        h("h1", { id: "score" }, `${ep.items.length} 段，第一次就聽對 ${progress(ep, attempts).correct} 段`),
        h("p", {}, "現在從頭聽一次，順便看看漏掉了什麼。點任何一句，就從那句開始播。"))),
    h("div", { class: "player" }, play),
    h("section", { class: "block" }, list),
    h("section", { class: "block" }, h("div", { id: "next-episode", class: "notice" }, h("h2", {}, "下集預告"), h("p", {}, ep.next)),
      h("button", { id: "finish", class: "primary", type: "button", onclick: () => { stop(); done(); } }, "回首頁")));
}
