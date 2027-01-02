import { attempt as guarded, h, monthDay } from "./dom";
import { pwaActionsBlock } from "./pwa";
import { estimate, NEW_PER_DAY, type Plan, type Question, weekOf } from "./session";
import { WEEK_GOAL } from "./tasks";
import { type Track, TRACK_MINUTES, type TrackPlan } from "./track";

export interface HomeData { version: string; story: HTMLElement; talk: HTMLElement; track: TrackPlan; openTrack: (t: Track) => void; shareCard: () => Promise<void>; plan: Plan; today: string; practised: Set<string>; nextDue: string | null }

export function libraryScreen({ reading, tracks, blitz, spot, task1, past }: { reading: HTMLElement; tracks: HTMLElement; blitz: HTMLElement; spot: HTMLElement | null; task1: HTMLElement; past: HTMLElement | null }): HTMLElement {
  return h("div", { class: "library" },
    h("section", { class: "block" },
      h("h1", {}, "題庫"),
      h("p", { class: "tag" }, "隨時自由加練，不影響今天的排程。")),
    spot, blitz, task1, reading, tracks, past);
}

export function homeScreen(data: HomeData, start: (queue: Question[]) => void): HTMLElement {
  const { plan, today, practised, nextDue } = data;
  const queue = [...plan.due, ...plan.fresh];
  const band = h("section", { class: "band" });

  if (queue.length > 0) {
    const parts = [plan.due.length > 0 && `複習 ${plan.due.length} 題`, plan.fresh.length > 0 && `新題 ${plan.fresh.length} 題`];
    band.append(
      h("h1", {}, `今天 ${queue.length} 題`),
      h("p", {}, `約 ${plan.minutes} 分鐘。${parts.filter(Boolean).join("，")}。`),
      h("button", { id: "start", class: "start", type: "button", onclick: () => start(queue) }, "開始"),
    );
  } else {
    band.append(
      h("h1", {}, data.track.next && !data.track.rested ? "單句做完了" : "今天做完了"),
      h("p", {}, nextDue ? `下次複習是 ${monthDay(nextDue)}。` : "目前沒有要複習的錯。"),
    );
    if (plan.unseen.length > 0) {
      const more = plan.unseen.slice(0, NEW_PER_DAY);
      band.append(h("button", { id: "more", class: "start", type: "button", onclick: () => start(more) },
        `再做 ${more.length} 題新的，約 ${estimate(more.length)} 分鐘`));
    } else if (plan.seen.length > 0) {
      band.append(h("button", { id: "again", class: "start", type: "button", onclick: () => start(plan.seen) },
        `重練做過的 ${plan.seen.length} 題，不計分`));
    }
  }

  const { next, rested } = data.track;
  if (next && !rested) band.append(h("button", { id: "open-track", class: "also", type: "button", onclick: () => data.openTrack(next) },
    `連續聽第 ${next.number} 段，約 ${TRACK_MINUTES} 分鐘`));

  // Only iOS browsers have navigator.standalone. Safari there may clear a site
  // after a week without visits, and a home-screen app has its own storage.
  const iosTab = (navigator as { standalone?: boolean }).standalone === false;
  const names = ["一", "二", "三", "四", "五", "六", "日"];
  const week = weekOf(today);
  const days = week.filter(d => practised.has(d)).length;
  return h("div", {}, band, data.story, data.talk,
    iosTab && h("section", { class: "block" }, h("div", { id: "ios-tip", class: "notice" },
      h("h2", {}, "用 iPhone 的話，先加到主畫面"),
      h("p", {}, "點 Safari 的分享按鈕，選「加入主畫面」，之後都從主畫面打開。直接在 Safari 裡練，太久沒開紀錄可能會被清掉。"))),
    h("section", { class: "block" },
      h("h2", { id: "week" }, days >= WEEK_GOAL ? `這週練了 ${days} 天，達標了` : `這週練了 ${days} 天，再 ${WEEK_GOAL - days} 天達標`),
      h("ol", { class: "week" }, ...week.map((d, i) => h("li", {
        class: [practised.has(d) && "done", d === today && "today"].filter(Boolean).join(" "),
        "aria-label": `星期${names[i]}${practised.has(d) ? "，有練" : ""}`,
      }, names[i]))),
      practised.size > 0 && h("p", {}, `一週練 ${WEEK_GOAL} 天就好，哪幾天都可以。忙的時候做一題也算。`),
      h("button", { id: "home-share-card", type: "button", onclick: guarded("匯出小卡", data.shareCard) }, "匯出今日打卡小卡")),
    pwaActionsBlock("安裝與分享"),
    h("section", { class: "block" },
      practised.size === 0 && h("h2", {}, "每一題怎麼做"),
      practised.size === 0 && h("p", {}, "先讀句子，再按播放。音檔只播一次，和考試一樣。邊聽邊打，選你有多確定就會交卷。"),
      h("p", { id: "version" }, `版本 ${data.version}`)));
}
