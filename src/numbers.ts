// Turn numbers written as words into digits, so that "three hundred and
// fifteen" and "twenty-third" can be compared with 315 and 23rd.
const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const ORDINALS: Record<string, string> = { first: "one", second: "two", third: "three", fifth: "five", eighth: "eight", ninth: "nine", twelfth: "twelve" };

function cardinal(word: string): string {
  if (ORDINALS[word]) return ORDINALS[word];
  if (word.endsWith("ieth")) return word.slice(0, -4) + "y";
  const stem = word.replace(/th$/, "");
  return ONES.includes(stem) || stem === "hundred" || stem === "thousand" ? stem : word;
}

export function wordsToDigits(text: string): string {
  const words = text.split(/[\s-]+/).filter(Boolean);
  const out: string[] = [];
  let total = 0, group = 0, last: "none" | "one" | "teen" | "ten" | "big" = "none";
  const flush = () => {
    if (last !== "none") out.push(String(total + group));
    total = 0; group = 0; last = "none";
  };
  words.forEach((raw, i) => {
    const word = cardinal(raw), one = ONES.indexOf(word), ten = TENS.indexOf(word);
    if (one >= 0) {
      if (last === "one" || last === "teen" || (last === "ten" && (one === 0 || one > 9))) flush();
      group += one;
      last = one < 10 ? "one" : "teen";
    } else if (ten > 1) {
      if (last === "one" || last === "teen" || last === "ten") flush();
      group += ten * 10;
      last = "ten";
    } else if (word === "hundred" && last !== "none" && last !== "big") {
      group *= 100;
      last = "big";
    } else if (word === "thousand" && last !== "none") {
      total = group * 1000;
      group = 0;
      last = "big";
    } else if (raw === "and" && last === "big" && i + 1 < words.length) {
      // part of the number: three hundred and fifteen
    } else {
      flush();
      out.push(raw);
    }
  });
  flush();
  return out.join(" ");
}
