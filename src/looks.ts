// How Nora looks. Every drawing carries the same data-part names, which face.ts moves.
const SAVED = "ielts-trainer-look";
export type Look = "elf" | "cat" | "human";

const SKIN = "#f1c3a0", SHADE = "#dda180", HAIR = "#8f3f27", DARK = "#6f2d1b";
const HUMAN = `<svg viewBox="20 10 280 276" preserveAspectRatio="xMidYMax meet">
  <defs><clipPath id="nora-lips"><path data-part="clip"/></clipPath><clipPath id="nora-round"><circle cx="160" cy="150" r="132"/></clipPath></defs>
  <circle cx="160" cy="150" r="132" fill="#262c4b"/>
  <g clip-path="url(#nora-round)"><g data-part="body">
    <path d="M52 300C54 246 96 232 132 224L160 250L188 224C224 232 266 246 268 300Z" fill="#1c46c4"/>
    <path d="M128 224L160 268L192 224L184 212H136Z" fill="#fff"/>
    <path d="M126 222L112 236L142 284L160 262ZM194 222L208 236L178 284L160 262Z" fill="#15369b"/>
    <path d="M139 190H181V222Q160 244 139 222Z" fill="${SHADE}"/>
  </g></g>
  <g data-part="head">
    <path d="M92 118C88 58 124 32 162 32C204 32 234 62 229 120C227 150 236 176 226 196C214 214 190 206 184 196H136C128 208 106 212 95 196C86 178 95 150 92 118Z" fill="${DARK}"/>
    <ellipse cx="105" cy="136" rx="9" ry="14" fill="${SHADE}"/><ellipse cx="215" cy="136" rx="9" ry="14" fill="${SHADE}"/>
    <circle cx="104" cy="155" r="4.5" fill="#ffe04a"/><circle cx="216" cy="155" r="4.5" fill="#ffe04a"/>
    <path d="M108 116C108 78 132 62 160 62C188 62 212 78 212 116V142C212 180 186 208 160 208C134 208 108 180 108 142Z" fill="${SKIN}"/>
    <ellipse cx="126" cy="162" rx="11" ry="7" fill="#eaa98a"/><ellipse cx="194" cy="162" rx="11" ry="7" fill="#eaa98a"/>
    <g data-part="eyes">
      <ellipse cx="135" cy="134" rx="10" ry="10.5" fill="#fff"/><ellipse cx="185" cy="134" rx="10" ry="10.5" fill="#fff"/>
      <g data-part="look"><circle cx="135" cy="135" r="6.4" fill="#2b1a14"/><circle cx="185" cy="135" r="6.4" fill="#2b1a14"/>
      <circle cx="137" cy="133" r="1.8" fill="#fff"/><circle cx="187" cy="133" r="1.8" fill="#fff"/></g>
      <path d="M123 131V121H147V131Q135 124.500 123 131ZM173 131V121H197V131Q185 124.500 173 131Z" fill="${SKIN}"/><path d="M124 131Q135 124 146 131M174 131Q185 124 196 131" fill="none" stroke="${DARK}" stroke-width="2.4" stroke-linecap="round"/>
    </g>
    <g data-part="lids" fill="${SKIN}" stroke="${DARK}" stroke-width="2.2" stroke-linecap="round"><path d="M124 134Q135 141 146 134"/><path d="M174 134Q185 141 196 134"/></g>
    <g fill="none" stroke="#15182b" stroke-width="3"><circle cx="135" cy="135" r="18.5"/><circle cx="185" cy="135" r="18.5"/><path d="M153.500 132Q160 127 166.500 132M116.500 131L107 127M203.500 131L213 127"/></g>
    <g data-part="brows" fill="none" stroke="${DARK}" stroke-width="4" stroke-linecap="round"><path d="M122 110Q134 102 147 108"/><path d="M173 108Q186 102 198 110"/></g>
    <path d="M160 142Q154 160 158 163Q161 165 165 162" fill="none" stroke="${SHADE}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <path data-part="lips" fill="#6d1f2b" stroke="#b4503f" stroke-width="3.2" stroke-linejoin="round"/>
    <g clip-path="url(#nora-lips)"><rect data-part="teeth" x="138" width="44" height="7" fill="#fff"/><ellipse data-part="tongue" cx="160" rx="13" ry="8" fill="#d9717a"/></g>
    <path d="M100 124C98 72 128 44 166 46C204 48 224 78 220 126C214 104 204 92 190 84C166 96 128 92 114 98C106 104 102 112 100 124Z" fill="${HAIR}"/>
  </g>
</svg>`;

const mirror = (p: string) => `<g>${p}</g><g transform="matrix(-1 0 0 1 320 0)">${p}</g>`;

interface Paint { hair: [string, string, string]; iris: [string, string, string]; pupil: [number, number]; sky: string; cloth: [string, string, string]; gem: string; ears: string; extra: string }

const ELF: Paint = {
  hair: ["#e9d9a6", "#b8965c", "#fff6d6"], iris: ["#0f5a4c", "#2fae8a", "#b5f5d6"], pupil: [5.5, 9], sky: "#3d6b74", cloth: ["#2d6f61", "#1d4d44", "#e8d48a"], gem: "#6fe0c0",
  ears: `<path d="M98 138C76 122 44 112 22 114C34 138 66 164 100 164Z" fill="#fde6d8" stroke="#4a2f3a" stroke-width="2"/><path d="M92 142C74 130 54 122 40 121C52 138 74 152 94 155Z" fill="#f2bfae"/><path d="M62 146L60 158L64 164L68 158Z" fill="#6fe0c0" stroke="#4a2f3a"/>`,
  extra: `<path d="M104 86Q160 62 216 86" fill="none" stroke="#d8b04a" stroke-width="3"/>${mirror(`<path d="M108 83Q116 70 128 74Q122 84 108 83Z" fill="#7cc49a"/><path d="M130 76Q138 64 150 68Q144 77 130 76Z" fill="#a4dbb4"/>`)}<path d="M160 66L167 77L160 92L153 77Z" fill="#6fe0c0" stroke="#d8b04a" stroke-width="2"/>`,
};
const CAT: Paint = {
  hair: ["#5b4b8a", "#352a5c", "#9a88cf"], iris: ["#7a3b00", "#e39a1c", "#ffe9a0"], pupil: [3.2, 12], sky: "#5a4f96", cloth: ["#2b2f63", "#1b1e45", "#f0c8d8"], gem: "#ffd95a",
  ears: `<path d="M84 92C76 58 80 30 88 14C108 26 128 44 138 64Z" fill="#5b4b8a" stroke="#352a5c" stroke-width="2.5"/><path d="M94 80C90 58 91 42 95 32C107 42 116 52 122 62Z" fill="#f7b9c4"/><path d="M96 84C98 70 104 62 112 58M106 80C108 72 113 66 119 63" stroke="#9a88cf" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  extra: `<g transform="translate(214 96)">${[0, 72, 144, 216, 288].map(a => `<ellipse cy="-8" rx="4.5" ry="6.5" fill="#ffc7d6" transform="rotate(${a})"/>`).join("")}<circle r="4" fill="#ffd95a"/></g>`,
};

function anime(id: string, { hair: [hair, dark, light], iris, pupil, sky, cloth, gem, ears, extra }: Paint): string {
  const SKIN = "#fde6d8", SHADE = "#f2bfae", LINE = "#4a2f3a";
  const fade = (name: string, stops: [number, string][]) => `<linearGradient id="${id}-${name}" x1="0" y1="0" x2="0" y2="1">${stops.map(([at, c]) => `<stop offset="${at}" stop-color="${c}"/>`).join("")}</linearGradient>`;
  const strands = `url(#${id}-hair)`;
  const white = `<path d="M108 140C112 122 143 120 149 141C149 157 139 165 128 165C116 165 108 156 108 140Z" fill="#fff"/>`;
  const iris1 = `<ellipse cx="130" cy="145" rx="13" ry="18" fill="url(#${id}-iris)"/><ellipse cx="130" cy="145" rx="${pupil[0]}" ry="${pupil[1]}" fill="#1c1020" opacity=".8"/>`;
  const lash = `<path d="M108 141C112 121 143 119 149 139L149 122H108Z" fill="${SKIN}"/><path d="M101 144C109 123 141 117 151 139C141 128 117 129 108 143L97 149Q103 146 101 144Z" fill="${LINE}"/><path d="M107 137L99 135" stroke="${LINE}" stroke-width="2.4" stroke-linecap="round"/><path d="M112 121Q126 112 143 119" fill="none" stroke="${SHADE}" stroke-width="2"/><path d="M119 166Q128 169 137 165" fill="none" stroke="${LINE}" stroke-width="1.6" stroke-linecap="round"/>`;
  return `<svg viewBox="8 6 304 290" preserveAspectRatio="xMidYMax meet">
  <defs>${fade("iris", [[0, iris[0]], [0.55, iris[1]], [1, iris[2]]])}${fade("hair", [[0, light], [0.35, hair], [1, dark]])}
    <radialGradient id="${id}-blush"><stop offset="0" stop-color="#ff8f95" stop-opacity=".5"/><stop offset="1" stop-color="#ff8f95" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}-sky"><stop offset="0" stop-color="${sky}"/><stop offset="1" stop-color="#20264a"/></radialGradient>
    <clipPath id="${id}-round"><circle cx="160" cy="154" r="140"/></clipPath><clipPath id="${id}-lips"><path data-part="clip"/></clipPath></defs>
  <circle cx="160" cy="154" r="140" fill="url(#${id}-sky)"/>
  ${[[48, 86, 2], [70, 60, 1.5], [266, 74, 2.2], [284, 190, 1.8], [36, 196, 2], [248, 48, 1.4]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity=".6"/>`).join("")}
  <g clip-path="url(#${id}-round)"><g data-part="body">
    <path d="M92 100C64 150 74 210 54 310H266C246 210 256 150 228 100Z" fill="${strands}"/>
    ${mirror(`<path d="M84 160C76 210 80 250 66 296M96 190C92 230 96 260 88 296" stroke="${dark}" stroke-width="2" fill="none" opacity=".6"/>`)}
    <path d="M62 310C70 256 108 242 138 234H182C212 242 250 256 258 310Z" fill="${cloth[0]}"/>
    <path d="M143 190H177V232Q178 240 188 242L160 262L132 242Q142 240 143 232Z" fill="${SKIN}"/><path d="M143 206Q160 224 177 206V222Q160 238 143 222Z" fill="${SHADE}"/>
    <path d="M130 236L160 266L190 236L204 246L166 310H154L116 246Z" fill="${cloth[1]}"/><path d="M130 236L160 266L190 236" fill="none" stroke="${cloth[2]}" stroke-width="3"/>
    <circle cx="160" cy="270" r="7" fill="${gem}" stroke="${cloth[2]}" stroke-width="2"/>
  </g></g>
  <g data-part="head">
    <g data-part="ears">${mirror(ears)}</g>
    <path d="M100 110C100 78 126 64 160 64C194 64 220 78 220 110C222 146 214 170 196 190C182 204 170 212 160 212C150 212 138 204 124 190C106 170 98 146 100 110Z" fill="${SKIN}" stroke="${LINE}" stroke-width="1.5"/>
    ${mirror(`<ellipse cx="118" cy="176" rx="16" ry="9" fill="url(#${id}-blush)"/>`)}
    <g data-part="eyes">${mirror(white)}<g data-part="look">${mirror(iris1)}<g fill="#fff"><ellipse cx="125" cy="139" rx="4" ry="5"/><circle cx="135" cy="154" r="2.4"/><ellipse cx="185" cy="139" rx="4" ry="5"/><circle cx="195" cy="154" r="2.4"/></g></g>${mirror(lash)}</g>
    <g data-part="lids">${mirror(`<path d="M104 147Q127 163 149 147" fill="none" stroke="${LINE}" stroke-width="3.6" stroke-linecap="round"/><path d="M107 150L100 153" stroke="${LINE}" stroke-width="2.4" stroke-linecap="round"/>`)}</g>
    <path d="M160 172L158.500 175.500H161" fill="none" stroke="#d99a88" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    <g transform="translate(60.800 77.200) scale(.62)">
      <path data-part="lips" fill="#8a2b3a" stroke="#c25a66" stroke-width="3.6" stroke-linejoin="round"/>
      <g clip-path="url(#${id}-lips)"><rect data-part="teeth" x="138" width="44" height="7" fill="#fff"/><ellipse data-part="tongue" cx="160" rx="13" ry="8" fill="#e98a92"/></g>
    </g>
    <path d="M94 152C78 84 112 38 160 38C208 38 242 84 226 152C222 130 216 112 206 98C206 112 202 122 198 128C194 112 186 98 176 88C176 104 170 118 160 128C156 114 152 102 150 90C140 102 130 114 120 130C118 118 117 110 118 100C106 114 98 132 94 152Z" fill="${strands}" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/>
    ${mirror(`<path d="M98 110C84 140 90 180 84 222C98 204 106 176 101 146Z" fill="${strands}" stroke="${dark}" stroke-width="1.8"/>`)}
    <g data-part="brows">${mirror(`<path d="M113 110Q127 103 143 108" fill="none" stroke="${dark}" stroke-width="2.6" stroke-linecap="round" opacity=".75"/>`)}</g>
    <path d="M112 74Q134 56 158 58Q134 64 118 82ZM172 58Q196 60 210 78Q192 66 172 64Z" fill="#fff" opacity=".4"/>
    <path d="M160 40C152 56 150 72 150 88M172 42C180 58 178 74 177 86M134 48C122 64 118 82 118 98M194 50C204 66 206 82 206 96" stroke="${dark}" stroke-width="1.6" fill="none" opacity=".55"/>
    ${extra}
  </g>
</svg>`;
}

export const LOOKS: Record<Look, { name: string; svg: string }> = {
  elf: { name: "妖精", svg: anime("elf", ELF) },
  cat: { name: "貓族", svg: anime("cat", CAT) },
  human: { name: "眼鏡老師", svg: HUMAN },
};
const ORDER = Object.keys(LOOKS) as Look[];

export const nextLook = (now: Look): Look => ORDER[(ORDER.indexOf(now) + 1) % ORDER.length];
export function savedLook(): Look {
  const saved = localStorage.getItem(SAVED) as Look;
  return ORDER.includes(saved) ? saved : ORDER[0];
}
export const useLook = (look: Look) => localStorage.setItem(SAVED, look);
