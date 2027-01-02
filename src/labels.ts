import { type Attempt, type Cause, causeOf } from "./session";

export const CAUSE: Record<Cause, string> = {
  spelling: "拼錯",
  inflection: "字尾錯（單複數、時態）",
  misheard: "認識，但沒聽出來",
  vocab: "不認識這個字",
  grammar: "文法",
  distractor: "咬中誘餌（先講又改口）",
  over_limit: "超過字數",
};

export function describe(a: Attempt): string {
  const cause = causeOf(a);
  if (cause === null) return "答對了";
  if (a.result === "blank" && a.knewWord === null) return "沒有作答";
  if (a.result === "distractor") return CAUSE.distractor;
  if (a.result === "confusable" && a.knewWord === null) return "和相近的字搞混了";
  return cause === "misheard" && a.knewWord === null ? "和答案差很多" : CAUSE[cause];
}
