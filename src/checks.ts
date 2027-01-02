// Only slips that a fixed rule can find for certain. Grammar and ideas need a reader.
export const countWords = (text: string) => text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;

const UNCOUNTABLE: Record<string, string> = {
  informations: "information", advices: "advice", equipments: "equipment", furnitures: "furniture",
  homeworks: "homework", knowledges: "knowledge", luggages: "luggage",
};
const LONG_SENTENCE = 35;

export interface Slip { found: string; fix: string }

export function slips(text: string): Slip[] {
  const out: Slip[] = [];
  const all = (re: RegExp, fix: (m: RegExpMatchArray) => string | null) => {
    for (const m of text.matchAll(re)) {
      const advice = fix(m);
      if (advice && !out.some(s => s.found === m[0].trim() && s.fix === advice)) out.push({ found: m[0].trim(), fix: advice });
    }
  };
  // "i.e." and list numbers such as "(i)" are not the pronoun
  all(/(?<![\p{L}\p{N}.('’-])i(?=\s|['’][a-z])/gu, () => "「我」要大寫：I");
  all(/\b([a-z]+)\s+\1\b/gi, m => ["had", "that"].includes(m[1].toLowerCase()) ? null : "同一個字重複了");
  all(/(?:^|(?<!\b(?:e\.g|i\.e|etc|vs))[.?!]\s+)[a-z]\w*/g, () => "句子開頭要大寫");
  all(/\p{L}+[,;?!]\p{L}+/gu, () => "標點後面要空一格");
  all(/\p{L}{2,}\.\p{Lu}\p{L}+/gu, () => "句點後面要空一格");
  all(/\p{L}+\s+[,.;?!]/gu, () => "標點前面不用空格");
  all(/\b\w+(?:n['’]t|['’](?:re|ve|ll|m))\b/gi, () => "正式作文寫完整，例如 don't 寫成 do not");
  all(/\ba\s+(?!one\b|once\b|eu)[aeio]\w*/gi, () => "母音開頭前面用 an");
  all(/\b(?:although|though|even though)\b[^.?!]{1,120}\bbut\b/gi, () => "although 和 but 不能同時用，刪掉其中一個");
  all(/\bbecause\b[^.?!]{1,120}\bso\b/gi, () => "because 和 so 不能同時用，刪掉其中一個");
  all(/\bvery\s+(?:like|love|enjoy|hate|want|need|agree|disagree)\b/gi, () => "very 不能直接修飾動詞，改用 really 或 strongly");
  all(/\b(?:learn|study)\s+(?:a\s+lot\s+of\s+|more\s+|new\s+)?knowledge\b/gi, () => "英文不說 learn knowledge，改用 gain knowledge 或 learn skills");
  all(/\b(?:open|close)\s+the\s+(?:light|lights|tv|television|computer|air\s+conditioner)\b/gi, () => "開關電器用 turn on / turn off，不用 open / close");
  all(/\b\w+s\b/gi, m => {
    const right = UNCOUNTABLE[m[0].toLowerCase()];
    return right ? `不可數，寫成 ${right}` : null;
  });
  for (const s of text.split(/(?<=[.?!])\s+|\n+/)) {
    const n = countWords(s);
    if (n > LONG_SENTENCE) out.push({ found: `${s.split(/\s+/).slice(0, 5).join(" ")} ...`, fix: `這句有 ${n} 個字，拆成兩句比較清楚` });
  }
  return out;
}
