import { attempt as guarded, h, monthDay, toast } from "./dom";
import type { Episode } from "./episode";
import { copy } from "./skills";
import { codeFor, readCode } from "./tasks";

interface Options { previous: Episode; player: string; opens: string | null; open: (episode: number, player: string) => Promise<void> }

// Shown between two episodes. `opens` is null when the next one is not made yet.
export function lockCard({ previous, player, opens, open }: Options): HTMLElement {
  const code = codeFor(previous.number, player);
  const text = `我做完 ${previous.series} 第 ${previous.number} 集的聽說讀寫了，換你。\n把這則訊息貼到「今天」那一頁，下一集就會開：${code}\n${location.origin}${location.pathname}`;
  const share = h("button", { id: "share-code", class: "share", type: "button", onclick: guarded("分享", async () => {
    if (!navigator.share) return copy(text);
    await navigator.share({ text }).catch((err: unknown) => { if (!(err instanceof DOMException && err.name === "AbortError")) throw err; });
  }) }, "傳給一起練的人");

  const words = h("div", { class: "words" }, h("p", {}, `第 ${previous.number} 集，四關都完成了`));
  if (!opens) {
    words.append(h("h2", {}, "下一集還在製作"), h("p", {}, "可以回頭重說一次、重寫一次，看看和第一次差多少。"), share);
  } else {
    const box = h("input", { id: "code", type: "text", autocomplete: "off", autocapitalize: "characters", spellcheck: "false" });
    words.append(
      h("h2", { id: "opens" }, `下一集 ${monthDay(opens)}開`),
      h("p", {}, previous.next),
      h("p", {}, "一起練的人也做完的話，現在就能開。你的代碼："),
      h("p", { class: "code" }, code), share,
      h("label", {}, "貼上對方傳來的訊息", box),
      h("button", { id: "use-code", class: "start", type: "button", onclick: guarded("解鎖", async () => {
        const got = readCode(box.value);
        if (!got) return toast("找不到代碼，請把對方的整則訊息貼上來。");
        if (got.player === player) return toast("這是你自己的代碼，要貼對方傳來的。");
        if (got.episode < previous.number) return toast(`這是第 ${got.episode} 集的代碼，要等對方做完第 ${previous.number} 集。`);
        await open(got.episode, got.player);
      }) }, "打開下一集"));
  }
  return h("section", { class: "block" }, h("div", { id: "lock", class: "night card lock" }, words));
}

export function pastEpisodes(list: Episode[], open: (ep: Episode) => void): HTMLElement {
  return h("section", { class: "block" }, h("h2", {}, "做過的集數"),
    h("ul", { id: "past", class: "past" }, ...list.map(ep => h("li", {},
      h("button", { type: "button", onclick: () => open(ep) }, `第 ${ep.number} 集：`, h("span", { lang: "en" }, ep.title))))));
}
