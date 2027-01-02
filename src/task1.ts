import { countWords, slips } from "./checks";
import { connectParts } from "./connect";
import { attempt as guarded, h, message, toast } from "./dom";
import { band, CRITERIA, type Criterion, mark, type Review, savedKey } from "./gemini";
import { clock, copy, finish, frame } from "./skills";
import type { TaskRow } from "./tasks";

// Six original Academic Writing Task 1 overview drills (80 words each) with pure white inline SVG/HTML visuals.
export interface Task1Prompt {
  id: string;
  kind: string;
  title: string;
  topic: string;
  instruction: string;
  min: number;
  visual: string;
  tips: string[];
  sample: string;
}

const INST = "Write a 2-sentence Overview summarizing the main trends or changes, plus one specific comparison. Write at least 80 words.";

export const TASK1: Task1Prompt[] = [
  {
    id: "line",
    kind: "折線圖 Line Graph",
    title: "Library Visits vs E-book Downloads",
    topic: "The line graph below shows average weekly visits to a city library and weekly e-book downloads between 2015 and 2025 (in thousands).",
    instruction: INST,
    min: 80,
    visual: `<svg viewBox="0 0 340 200" width="100%" role="img" aria-label="Line graph of library visits and e-book downloads" style="background:#fff">
      <line x1="42" y1="22" x2="42" y2="160" stroke="#15182b" stroke-width="1.5"/>
      <line x1="42" y1="160" x2="318" y2="160" stroke="#15182b" stroke-width="1.5"/>
      <line x1="42" y1="125" x2="318" y2="125" stroke="#d6d9e6" stroke-dasharray="3 3"/>
      <line x1="42" y1="90" x2="318" y2="90" stroke="#d6d9e6" stroke-dasharray="3 3"/>
      <line x1="42" y1="55" x2="318" y2="55" stroke="#d6d9e6" stroke-dasharray="3 3"/>
      <text x="36" y="164" text-anchor="end" font-size="11" fill="#565c74">0</text>
      <text x="36" y="129" text-anchor="end" font-size="11" fill="#565c74">20</text>
      <text x="36" y="94" text-anchor="end" font-size="11" fill="#565c74">40</text>
      <text x="36" y="59" text-anchor="end" font-size="11" fill="#565c74">60</text>
      <text x="36" y="26" text-anchor="end" font-size="11" fill="#565c74">80k</text>
      <polyline points="56,64 118,74 180,96 242,112 304,122" fill="none" stroke="#1c46c4" stroke-width="3"/>
      <polyline points="56,144 118,128 180,99 242,68 304,42" fill="none" stroke="#b3202c" stroke-width="3"/>
      <text x="56" y="177" text-anchor="middle" font-size="11" fill="#15182b">2015</text>
      <text x="118" y="177" text-anchor="middle" font-size="11" fill="#15182b">2017</text>
      <text x="180" y="177" text-anchor="middle" font-size="11" fill="#15182b">2020</text>
      <text x="242" y="177" text-anchor="middle" font-size="11" fill="#15182b">2022</text>
      <text x="304" y="177" text-anchor="middle" font-size="11" fill="#15182b">2025</text>
      <rect x="64" y="8" width="12" height="4" fill="#1c46c4"/><text x="80" y="14" font-size="11" fill="#15182b">Library visits</text>
      <rect x="176" y="8" width="12" height="4" fill="#b3202c"/><text x="192" y="14" font-size="11" fill="#15182b">E-book downloads</text>
    </svg>`,
    tips: [
      "Overview 第一句講相反趨勢：實體到訪下降、電子書下載大幅上升。",
      "第二句點出交叉點（2020 年附近兩者幾乎相等）。",
      "比較 2015 與 2025 兩端的數字，避免逐年報流水帳。",
    ],
    sample: "Overall, the graph shows opposite trends over the ten-year period. Physical visits to the city library fell steadily, whereas weekly e-book downloads rose sharply and overtook visits around 2020. In 2015, library visits were far higher, standing at roughly 55,000 per week compared with only about 9,000 e-book downloads. By 2025, this pattern had reversed completely. E-book downloads reached nearly 68,000 per week, which was more than triple the figure for physical visits at around 22,000.",
  },
  {
    id: "bar",
    kind: "柱狀圖 Bar Chart",
    title: "Commute Modes in Three UK Cities",
    topic: "The bar chart compares the percentage of adults commuting by car, bus, and bicycle in Bristol, Leeds, and Oxford.",
    instruction: INST,
    min: 80,
    visual: `<svg viewBox="0 0 340 200" width="100%" role="img" aria-label="Bar chart of commute modes in three UK cities" style="background:#fff">
      <line x1="40" y1="24" x2="40" y2="158" stroke="#15182b" stroke-width="1.5"/>
      <line x1="40" y1="158" x2="322" y2="158" stroke="#15182b" stroke-width="1.5"/>
      <line x1="40" y1="124" x2="322" y2="124" stroke="#d6d9e6" stroke-dasharray="3 3"/>
      <line x1="40" y1="90" x2="322" y2="90" stroke="#d6d9e6" stroke-dasharray="3 3"/>
      <line x1="40" y1="56" x2="322" y2="56" stroke="#d6d9e6" stroke-dasharray="3 3"/>
      <text x="34" y="162" text-anchor="end" font-size="11" fill="#565c74">0%</text>
      <text x="34" y="128" text-anchor="end" font-size="11" fill="#565c74">20</text>
      <text x="34" y="94" text-anchor="end" font-size="11" fill="#565c74">40</text>
      <text x="34" y="60" text-anchor="end" font-size="11" fill="#565c74">60</text>
      <rect x="60" y="76" width="18" height="82" fill="#1c46c4"/><rect x="80" y="100" width="18" height="58" fill="#0f6b3d"/><rect x="100" y="128" width="18" height="30" fill="#d97706"/>
      <rect x="152" y="56" width="18" height="102" fill="#1c46c4"/><rect x="172" y="104" width="18" height="54" fill="#0f6b3d"/><rect x="192" y="144" width="18" height="14" fill="#d97706"/>
      <rect x="244" y="104" width="18" height="54" fill="#1c46c4"/><rect x="264" y="114" width="18" height="44" fill="#0f6b3d"/><rect x="284" y="100" width="18" height="58" fill="#d97706"/>
      <text x="89" y="176" text-anchor="middle" font-size="11" fill="#15182b">Bristol</text>
      <text x="181" y="176" text-anchor="middle" font-size="11" fill="#15182b">Leeds</text>
      <text x="273" y="176" text-anchor="middle" font-size="11" fill="#15182b">Oxford</text>
      <rect x="62" y="8" width="10" height="10" fill="#1c46c4"/><text x="76" y="17" font-size="11" fill="#15182b">Car</text>
      <rect x="122" y="8" width="10" height="10" fill="#0f6b3d"/><text x="136" y="17" font-size="11" fill="#15182b">Bus</text>
      <rect x="182" y="8" width="10" height="10" fill="#d97706"/><text x="196" y="17" font-size="11" fill="#15182b">Bicycle</text>
    </svg>`,
    tips: [
      "Overview 先講哪種交通工具最常見（Car 在 Bristol 與 Leeds 領先），再點出例外城市（Oxford 腳踏車最高）。",
      "比較最高與最低落差最大的類別（Bicycle：Oxford 34% vs Leeds 8%）。",
    ],
    sample: "Overall, driving is the most common way to commute in Bristol and Leeds, whereas Oxford stands out as the only city where cycling takes first place. Bus travel accounts for a steady middle share across all three cities, staying between roughly 25 and 35 percent. The sharpest contrast appears in cycling rates. Roughly 34 percent of commuters in Oxford travel by bicycle, which is over four times the proportion in Leeds at only 8 percent, while Bristol falls in between at about 18 percent.",
  },
  {
    id: "pie",
    kind: "圓餅圖 Pie Charts",
    title: "Household Energy Use (2000 vs 2025)",
    topic: "The two pie charts show the share of household energy used for heating, appliances, lighting, and cooling in 2000 and 2025.",
    instruction: INST,
    min: 80,
    visual: `<svg viewBox="0 0 340 190" width="100%" role="img" aria-label="Dual pie charts of household energy use" style="background:#fff">
      <text x="88" y="20" text-anchor="middle" font-size="12" font-weight="700" fill="#15182b">2000</text>
      <circle cx="88" cy="86" r="52" fill="#d97706"/>
      <path d="M88,86 L88,34 A52,52 0 1,1 38,102 Z" fill="#1c46c4"/>
      <path d="M88,86 L38,102 A52,52 0 0,1 55,46 Z" fill="#0f6b3d"/>
      <path d="M88,86 L55,46 A52,52 0 0,1 72,36 Z" fill="#b3202c"/>
      <text x="252" y="20" text-anchor="middle" font-size="12" font-weight="700" fill="#15182b">2025</text>
      <circle cx="252" cy="86" r="52" fill="#d97706"/>
      <path d="M252,86 L252,34 A52,52 0 0,1 285,127 Z" fill="#1c46c4"/>
      <path d="M252,86 L285,127 A52,52 0 0,1 200,88 Z" fill="#0f6b3d"/>
      <path d="M252,86 L200,88 A52,52 0 0,1 224,42 Z" fill="#b3202c"/>
      <rect x="26" y="156" width="10" height="10" fill="#1c46c4"/><text x="40" y="165" font-size="10.5" fill="#15182b">Heating (58→39%)</text>
      <rect x="172" y="156" width="10" height="10" fill="#0f6b3d"/><text x="186" y="165" font-size="10.5" fill="#15182b">Appliances (22→35%)</text>
      <rect x="26" y="174" width="10" height="10" fill="#b3202c"/><text x="40" y="183" font-size="10.5" fill="#15182b">Cooling (6→18%)</text>
      <rect x="172" y="174" width="10" height="10" fill="#d97706"/><text x="186" y="183" font-size="10.5" fill="#15182b">Lighting (14→8%)</text>
    </svg>`,
    tips: [
      "Overview 講最大項仍是 Heating，但佔比明顯下滑；Appliances 與 Cooling 明顯擴張。",
      "用倍數表達變化（Cooling 三倍成長，從 6% 到 18%）。",
    ],
    sample: "Overall, heating remained the largest category of household energy use in both years, but its share dropped substantially over the period. By contrast, appliances and cooling both expanded, making the overall energy mix far more balanced by 2025. Specifically, heating fell from 58 percent in 2000 to 39 percent in 2025, while lighting also declined from 14 percent to 8 percent. Meanwhile, cooling tripled from 6 percent to 18 percent, and appliances grew sharply from 22 percent to 35 percent.",
  },
  {
    id: "table",
    kind: "表格 Table",
    title: "University Sports Centre Membership",
    topic: "The table shows active members and average weekly training hours at a university sports centre across four age groups.",
    instruction: INST,
    min: 80,
    visual: `<table class="t1-table">
      <thead><tr><th>Age group</th><th>Members</th><th>Hours / week</th><th>Main activity</th></tr></thead>
      <tbody>
        <tr><td>18–24</td><td>1,420</td><td>5.4</td><td>Gym &amp; team sports</td></tr>
        <tr><td>25–34</td><td>680</td><td>4.1</td><td>Running &amp; gym</td></tr>
        <tr><td>35–49</td><td>340</td><td>3.2</td><td>Swimming</td></tr>
        <tr><td>50+</td><td>190</td><td>2.8</td><td>Swimming &amp; yoga</td></tr>
      </tbody>
    </table>`,
    tips: [
      "Overview 先講「年齡越大、人數與每週時數都下降」的雙重趨勢。",
      "補充活動偏好差異：年輕族群重團練與健身，年長族群重游泳與瑜珈。",
    ],
    sample: "Overall, both membership numbers and average weekly training hours decline steadily with age. There is also a clear shift in preferred activities, from high-energy team sports among younger members to lower-impact exercise among older users. The 18 to 24 group dominates the centre with 1,420 members, which is more than double the figure for the 25 to 34 group at 680. Older members aged 50 and above represent only 190 users and train for roughly half as many hours per week as the youngest group.",
  },
  {
    id: "map",
    kind: "地圖變遷 Map",
    title: "Riverside Park: 1995 vs Today",
    topic: "The two maps illustrate how Riverside Park has changed between 1995 and today.",
    instruction: INST,
    min: 80,
    visual: `<svg viewBox="0 0 340 165" width="100%" role="img" aria-label="Maps of Riverside Park in 1995 and today" style="background:#fff">
      <rect x="8" y="24" width="150" height="128" fill="#fff" stroke="#15182b" stroke-width="1.5"/>
      <text x="83" y="16" text-anchor="middle" font-size="12" font-weight="700" fill="#15182b">1995</text>
      <rect x="8" y="122" width="150" height="30" fill="#cfe2ff"/>
      <text x="83" y="141" text-anchor="middle" font-size="10" fill="#1c46c4">River</text>
      <rect x="20" y="38" width="52" height="38" fill="#d9ead3" stroke="#0f6b3d"/><text x="46" y="61" text-anchor="middle" font-size="9.5" fill="#15182b">Trees</text>
      <rect x="92" y="42" width="54" height="28" fill="#eceef5" stroke="#565c74"/><text x="119" y="60" text-anchor="middle" font-size="9" fill="#15182b">Car park</text>
      <rect x="44" y="88" width="76" height="24" fill="#d9ead3" stroke="#0f6b3d"/><text x="82" y="104" text-anchor="middle" font-size="9.5" fill="#15182b">Open lawn</text>

      <rect x="182" y="24" width="150" height="128" fill="#fff" stroke="#15182b" stroke-width="1.5"/>
      <text x="257" y="16" text-anchor="middle" font-size="12" font-weight="700" fill="#15182b">Today</text>
      <rect x="182" y="122" width="150" height="30" fill="#cfe2ff"/>
      <text x="257" y="141" text-anchor="middle" font-size="10" fill="#1c46c4">River</text>
      <rect x="242" y="114" width="24" height="38" fill="#d97706" opacity=".85"/><text x="254" y="137" text-anchor="middle" font-size="8.5" fill="#fff">Bridge</text>
      <rect x="194" y="38" width="52" height="38" fill="#ffe04a" stroke="#15182b"/><text x="220" y="61" text-anchor="middle" font-size="9" fill="#15182b">Play area</text>
      <rect x="264" y="40" width="56" height="30" fill="#ffd9dc" stroke="#b3202c"/><text x="292" y="59" text-anchor="middle" font-size="9.5" fill="#15182b">Cafe</text>
      <line x1="190" y1="98" x2="324" y2="98" stroke="#1c46c4" stroke-width="3" stroke-dasharray="6 3"/>
      <text x="257" y="92" text-anchor="middle" font-size="9" fill="#1c46c4">Cycle path</text>
    </svg>`,
    tips: [
      "Overview 講核心轉變：公園從單純綠地與停車場轉型為休閒設施更完整的公共空間。",
      "使用方位詞與被動語態（was replaced by、was added across the river）。",
    ],
    sample: "Overall, Riverside Park has changed from a simple green space with parking into a more developed leisure area with improved access. Although the river along the southern edge remains unchanged, several natural features were replaced by visitor facilities. In the northwest, the trees from 1995 were removed and replaced by a play area, while the car park in the northeast was converted into a cafe. In addition, a new cycle path runs across the park, and a bridge was added over the river.",
  },
  {
    id: "process",
    kind: "流程圖 Process",
    title: "Glass Bottle Recycling Process",
    topic: "The diagram shows the six main stages in recycling used glass bottles into new bottles.",
    instruction: INST,
    min: 80,
    visual: `<svg viewBox="0 0 340 160" width="100%" role="img" aria-label="Six-stage glass bottle recycling flowchart" style="background:#fff">
      <defs><marker id="arr" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="#15182b"/></marker></defs>
      <rect x="10" y="18" width="90" height="44" rx="8" fill="#e8edff" stroke="#1c46c4" stroke-width="1.5"/>
      <text x="55" y="38" text-anchor="middle" font-size="10.5" font-weight="700" fill="#15182b">1. Collection</text><text x="55" y="52" text-anchor="middle" font-size="9.5" fill="#565c74">Waste bins</text>
      <path d="M100 40 L122 40" stroke="#15182b" stroke-width="1.5" marker-end="url(#arr)"/>
      <rect x="125" y="18" width="90" height="44" rx="8" fill="#e8edff" stroke="#1c46c4" stroke-width="1.5"/>
      <text x="170" y="38" text-anchor="middle" font-size="10.5" font-weight="700" fill="#15182b">2. Cleaning</text><text x="170" y="52" text-anchor="middle" font-size="9.5" fill="#565c74">High-pressure</text>
      <path d="M215 40 L237 40" stroke="#15182b" stroke-width="1.5" marker-end="url(#arr)"/>
      <rect x="240" y="18" width="90" height="44" rx="8" fill="#e8edff" stroke="#1c46c4" stroke-width="1.5"/>
      <text x="285" y="38" text-anchor="middle" font-size="10.5" font-weight="700" fill="#15182b">3. Sorting</text><text x="285" y="52" text-anchor="middle" font-size="9.5" fill="#565c74">By colour</text>
      <path d="M285 62 L285 93" stroke="#15182b" stroke-width="1.5" marker-end="url(#arr)"/>
      <rect x="240" y="96" width="90" height="44" rx="8" fill="#c9f2d9" stroke="#0f6b3d" stroke-width="1.5"/>
      <text x="285" y="116" text-anchor="middle" font-size="10.5" font-weight="700" fill="#15182b">4. Crushing</text><text x="285" y="130" text-anchor="middle" font-size="9.5" fill="#565c74">Into pieces</text>
      <path d="M240 118 L218 118" stroke="#15182b" stroke-width="1.5" marker-end="url(#arr)"/>
      <rect x="125" y="96" width="90" height="44" rx="8" fill="#c9f2d9" stroke="#0f6b3d" stroke-width="1.5"/>
      <text x="170" y="116" text-anchor="middle" font-size="10.5" font-weight="700" fill="#15182b">5. Melting</text><text x="170" y="130" text-anchor="middle" font-size="9.5" fill="#565c74">Hot furnace</text>
      <path d="M125 118 L103 118" stroke="#15182b" stroke-width="1.5" marker-end="url(#arr)"/>
      <rect x="10" y="96" width="90" height="44" rx="8" fill="#ffe04a" stroke="#15182b" stroke-width="1.5"/>
      <text x="55" y="116" text-anchor="middle" font-size="10.5" font-weight="700" fill="#15182b">6. Moulding</text><text x="55" y="130" text-anchor="middle" font-size="9.5" fill="#565c74">New bottles</text>
    </svg>`,
    tips: [
      "Overview 講共有 6 步驟、屬於閉環循環，起點是收集舊瓶、終點是壓模成新瓶。",
      "流程圖大量使用被動語態與順序連接詞（First、Next、After sorting、Finally）。",
    ],
    sample: "Overall, recycling glass bottles is a six-stage circular process that turns used containers back into new products. The procedure begins with collection from waste bins and ends once clean glass has been melted and moulded into fresh bottles. First, discarded bottles are collected and cleaned with high-pressure water before being sorted by colour. After that, the sorted glass is crushed into small pieces and melted inside a hot furnace. Finally, the liquid glass is poured into moulds to form new bottles ready for use.",
  },
];

const ENOUGH = 50;

export function task1List(tasks: TaskRow[], open: (t: Task1Prompt) => void): HTMLElement {
  return h("section", { id: "task1-list", class: "block" },
    h("h2", {}, "圖表寫作 Task 1（80 字總覽）"),
    h("p", {}, "專練寫出清楚的 Overview 和一組關鍵比較，補上學術寫作缺口。"),
    h("ul", { class: "past" }, ...TASK1.map(t => {
      const done = tasks.filter(r => r.itemId === `task1-${t.id}`).at(-1);
      const state = done ? (done.review ? `約 ${band(done.review.scores).toFixed(1)} 分` : `已寫 ${countWords(done.input)} 字`) : `${t.min} 字`;
      return h("li", {}, h("button", { type: "button", onclick: () => open(t) },
        h("small", {}, `${t.kind} · ${state}`),
        h("span", { lang: "en" }, t.title)));
    })));
}

export function task1Screen({ task, past, save, done }: { task: Task1Prompt; past: TaskRow[]; save: (row: TaskRow) => Promise<void>; done: () => void }): HTMLElement {
  const { root, draw } = frame(`Task 1 · ${task.kind}`, done);
  const DRAFT = `ielts-trainer-draft-task1-${task.id}`;
  let text = localStorage.getItem(DRAFT) ?? past.at(-1)?.input ?? "";
  let marked = [...past].reverse().find(p => p.review)?.review ?? null;
  let timer: ReturnType<typeof setInterval> | undefined;
  const leave = () => { clearInterval(timer); done(); };
  root.querySelector("#leave")!.addEventListener("click", () => clearInterval(timer));

  const chartBox = () => {
    const box = h("div", { class: "t1-visual" });
    box.innerHTML = task.visual;
    return box;
  };

  function edit(): void {
    let spent = 0, last = performance.now();
    const limit = 600;
    const watch = h("span", { id: "write-clock", class: "tag" }, `建議 ${clock(limit)}`);
    clearInterval(timer);
    timer = setInterval(() => {
      if (!root.isConnected) return clearInterval(timer);
      const now = performance.now();
      if (!document.hidden) spent += Math.min(2, (now - last) / 1000);
      last = now;
      const left = limit - Math.floor(spent);
      watch.textContent = left >= 0 ? `建議剩 ${clock(left)}` : `已超過 ${clock(-left)}`;
    }, 1000);

    const count = h("p", { id: "count", role: "status" });
    const box = h("textarea", { id: "essay", rows: 9, lang: "en", "aria-label": "你的文章", autocapitalize: "sentences" });
    box.value = text;
    const send = h("button", { id: "send", class: "primary", type: "button", onclick: guarded("存檔", async () => {
      clearInterval(timer);
      send.disabled = true;
      const row: TaskRow = {
        id: crypto.randomUUID(), milestone: "task", itemId: `task1-${task.id}`, skill: "write",
        input: text, seconds: Math.round(spent), createdAt: new Date().toISOString(),
      };
      try {
        await save(row);
      } catch (err) {
        send.disabled = false;
        throw err;
      }
      localStorage.removeItem(DRAFT);
      result(row);
    }) }, "寫好了");
    const update = () => {
      const n = countWords(text);
      count.textContent = n >= task.min ? `${n} 字，夠了` : `${n} 字，目標 ${task.min} 字`;
      send.disabled = n < ENOUGH;
    };
    box.addEventListener("input", () => { text = box.value; localStorage.setItem(DRAFT, text); update(); });
    update();

    draw(
      h("h1", {}, task.title), watch,
      chartBox(),
      h("div", { class: "notice", lang: "en" }, h("p", {}, h("b", {}, task.topic)), h("p", {}, task.instruction)),
      h("details", {}, h("summary", {}, "Overview 怎麼寫"), h("ol", { class: "points" }, ...task.tips.map(t => h("li", {}, t)))),
      box, count, send);
  }

  function result(row: TaskRow): void {
    const found = slips(row.input), n = countWords(row.input), key = savedKey();
    const report = h("section", { id: "review", class: "advice", role: "status" });
    const ask = async () => {
      report.replaceChildren(h("p", {}, "Gemini 正在看你的圖表描述，請等一下。"));
      try {
        const got = await mark(key!, task, row.input, { isTask1: true });
        row.review = marked = got;
        try { await save(row); } catch (err) { toast(`存檔失敗：${message(err)}`); }
        report.replaceChildren(...task1Review(got));
      } catch (err) {
        report.replaceChildren(h("p", {}, message(err)), h("button", { id: "retry-review", class: "primary", type: "button", onclick: () => void ask() }, "再試一次"));
      }
    };
    if (key) report.append(h("button", { id: "mark", class: "primary", type: "button", onclick: () => void ask() }, "請 Gemini 批改"));
    const copyText = `請當我的雅思 Task 1 寫作老師，檢查我有沒有寫出清楚的 Overview 和關鍵比較，並挑出兩個最影響分數的問題。\n\n題目：${task.topic}\n\n我寫的（${n} 字）：\n${row.input}`;
    draw(
      h("h1", { id: "score" }, `寫了 ${n} 字`),
      found.length > 0 ? h("ul", { id: "slips", class: "missed" }, ...found.map(s => h("li", {}, h("b", { lang: "en" }, s.found), h("span", {}, s.fix)))) : h("p", {}, "沒抓到常見機械小錯。"),
      key ? report : h("div", { class: "notice" }, h("h2", {}, "想看 AI 估分？"), h("p", {}, "接上 Gemini 後會檢查你的 Overview 與數據比較。"),
        h("button", { id: "connect", class: "primary", type: "button", onclick: () => draw(...connectParts(() => result(row), () => result(row))) }, "接上 Gemini")),
      h("button", { id: "edit", type: "button", onclick: edit }, "改一改再交一次"),
      h("button", { id: "copy", type: "button", onclick: guarded("複製", () => copy(copyText)) }, "複製，拿去別的地方批改"),
      h("details", { id: "sample" }, h("summary", {}, "看示範"), h("p", { class: "passage", lang: "en" }, task.sample)),
      finish(leave));
    void marked;
  }

  edit();
  return root;
}

function task1Review({ scores, good, idea, fixes, small }: Review): (Node | string)[] {
  return [
    h("p", { id: "band", class: "estimate" }, "約 ", h("b", {}, band(scores).toFixed(1)), " 分"),
    h("dl", { class: "status" }, ...(Object.keys(CRITERIA) as Criterion[]).flatMap(c => [h("dt", {}, CRITERIA[c]), h("dd", {}, scores[c].toFixed(1))])),
    ...(good ? [h("p", {}, h("b", {}, "做得好："), good)] : []),
    h("p", { id: "idea" }, idea),
    ...(fixes.length === 0 ? [] : [h("ol", { class: "fixes" }, ...fixes.map(f => h("li", {},
      h("p", {}, h("small", {}, "你寫的"), h("span", { lang: "en" }, f.said)), h("p", {}, f.why),
      h("details", {}, h("summary", {}, "看改法"), h("p", { class: "better" }, h("b", { lang: "en" }, f.better))))))]),
    ...(small.length === 0 ? [] : [h("ul", { id: "small", class: "missed", lang: "en" }, ...small.map(f => h("li", {}, h("s", {}, f.said), h("b", {}, f.better))))]),
  ];
}
