import { h, monthDay } from "./dom";
import { estimate, NEW_PER_DAY, type Plan, type Question, weekOf } from "./session";

export interface HomeData { plan: Plan; today: string; practised: Set<string>; nextDue: string | null }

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
      h("h1", {}, "今天做完了"),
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

  const names = ["一", "二", "三", "四", "五", "六", "日"];
  const week = weekOf(today);
  const days = week.filter(d => practised.has(d)).length;
  return h("div", {}, band,
    h("section", { class: "block" },
      h("h2", {}, `這週練了 ${days} 天`),
      h("ol", { class: "week" }, ...week.map((d, i) => h("li", {
        class: [practised.has(d) && "done", d === today && "today"].filter(Boolean).join(" "),
        "aria-label": `星期${names[i]}${practised.has(d) ? "，有練" : ""}`,
      }, names[i])))),
    h("section", { class: "block" },
      h("h2", {}, "每一題怎麼做"),
      h("p", {}, "先讀句子，再按播放。音檔只播一次，和考試一樣。邊聽邊打，選你有多確定就會交卷。")));
}
