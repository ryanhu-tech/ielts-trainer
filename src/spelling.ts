// British stem -> American stem, matched at the start of a word so that endings
// come along (colour/colours/coloured). Applied to the reference answer only:
// write `accepted` in British spelling, and "check" is then allowed for "cheque"
// without "cheque" ever being allowed for the verb "check".
const STEMS: readonly [string, string][] = [
  ["centre", "center"], ["theatre", "theater"], ["metre", "meter"], ["litre", "liter"], ["fibre", "fiber"],
  ["kilometre", "kilometer"], ["centimetre", "centimeter"], ["millimetre", "millimeter"],
  ["colour", "color"], ["favour", "favor"], ["flavour", "flavor"], ["harbour", "harbor"], ["honour", "honor"],
  ["humour", "humor"], ["labour", "labor"], ["neighbour", "neighbor"], ["behaviour", "behavior"], ["rumour", "rumor"],
  ["organis", "organiz"], ["realis", "realiz"], ["recognis", "recogniz"], ["specialis", "specializ"],
  ["summaris", "summariz"], ["criticis", "criticiz"], ["apologis", "apologiz"], ["minimis", "minimiz"],
  ["maximis", "maximiz"], ["emphasis", "emphasiz"], ["utilis", "utiliz"], ["analys", "analyz"],
  ["travell", "travel"], ["cancell", "cancel"], ["labell", "label"], ["modell", "model"], ["counsell", "counsel"],
  ["jewellery", "jewelry"], ["defence", "defense"], ["offence", "offense"], ["licence", "license"],
  ["catalogue", "catalog"], ["dialogue", "dialog"], ["programme", "program"], ["cheque", "check"],
  ["grey", "gray"], ["tyre", "tire"], ["mould", "mold"], ["plough", "plow"], ["aluminium", "aluminum"],
  ["enrolment", "enrollment"], ["fulfilment", "fulfillment"], ["skilful", "skillful"], ["ageing", "aging"],
  ["aeroplane", "airplane"], ["sceptic", "skeptic"], ["pyjamas", "pajamas"],
];

// Nouns that share a stem above but have only one spelling
const SAME = new Set(["emphasis", "analysis", "analyses", "analyst", "analysts", "cancellation", "cancellations"]);

export function american(text: string): string {
  return text.split(" ").map(word => {
    if (SAME.has(word)) return word;
    const pair = STEMS.find(([uk]) => word.startsWith(uk));
    return pair ? pair[1] + word.slice(pair[0].length) : word;
  }).join(" ");
}
