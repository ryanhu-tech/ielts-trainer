import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { chromium, devices, expect, test } from "@playwright/test";
import { episodes, fill, items, listen, openApp, put, right, rows, shots, tracks } from "./helpers.js";

const [episode] = episodes;
test.describe("practice", () => {
  test.use({ serviceWorkers: "block" });

  test("full session: miss, hear again, compare letters, retry, score", async ({ page }) => {
    await openApp(page);
    await expect(page.getByRole("heading", { name: "今天 5 題" })).toBeVisible();
    await page.locator("#start").click();

    // 1: correct
    await listen(page);
    await expect(page.locator("#play")).toBeHidden();
    await fill(page, "315");
    await page.locator("#send-3").click();
    await expect(page.locator("#verdict")).toHaveText("答對了");
    await expect(page.locator("#replay-focus")).toBeVisible();
    await expect(page.locator("#zh")).toHaveText(items[0].zh);
    await expect(page.locator("#word-zh")).toHaveCount(0); // a number needs no translation
    await right(page);

    // 2: American spelling
    await listen(page);
    await fill(page, "center");
    await page.locator("#send-3").click();
    await expect(page.locator("#verdict")).toHaveText("答對了");
    await right(page);

    // 3: wrong ending, fixed on the second listen
    await listen(page);
    await fill(page, "participant");
    await page.locator("#send-3").click();
    await expect(page.locator("#note")).toContainText("還不對");
    await expect(page.locator("#transcript")).toHaveCount(0);
    await listen(page);
    await fill(page, "participants");
    await page.locator("#send-again").click();
    await expect(page.locator("#verdict")).toHaveText("第二次答對了");
    await expect(page.locator(".compare")).toHaveCount(0);
    await expect(page.locator("#next")).toBeDisabled();
    await expect(page.locator("#meaning")).toBeHidden(); // it would give away the question
    await page.locator("#knew").click();
    await expect(page.locator("#zh")).toHaveText(items[2].zh);
    await expect(page.locator("#word-zh")).toHaveText(`participants ${items[2].wordZh}`);
    await expect(page.locator("#verdict")).toHaveText("第二次答對了");
    await right(page);

    // 4: misspelt twice
    await listen(page);
    await fill(page, "temparatures");
    await page.locator("#send-2").click();
    await listen(page);
    await page.locator("#send-again").click();
    await expect(page.locator("#verdict")).toHaveText("拼錯");
    await expect(page.locator("#typed mark")).toHaveText(["a"]);
    await expect(page.locator("#right mark")).toHaveText(["e"]);
    await page.locator("#knew").click();
    await right(page);

    // 5: blank, word unknown
    await listen(page);
    await page.locator("#send-blank").click();
    await listen(page);
    await page.locator("#send-blank").click();
    await page.locator("#unknown").click();
    await expect(page.locator("#verdict")).toHaveText("不認識這個字");
    await right(page);

    // the three missed items come back and do not count
    for (const word of ["participants", "temperatures", "receipt"]) {
      await expect(page.locator(".tag")).toContainText("再試一次");
      await listen(page);
      await fill(page, word);
      await page.locator("#send-3").click();
      await expect(page.locator("#verdict")).toHaveText("答對了");
      await right(page);
    }
    await expect(page.locator("#score")).toHaveText("5 題，第一次就答對 2 題");
    await expect(page.locator(".missed li")).toHaveCount(3);
    await page.locator("#finish").click();
    await expect(page.getByRole("heading", { name: "單句做完了" })).toBeVisible();
    await expect(page.locator("#more")).toContainText("5 題新的");

    const errors = await rows(page, "error");
    expect(errors.map(e => [e.type, e.step, e.highConfidence]).sort()).toEqual([["inflection", -1, true], ["spelling", -1, false], ["vocab", -1, false]]);
    expect((await rows(page, "attempt")).filter(a => a.kind === "retry")).toHaveLength(3);

    await page.locator("#tab-records").click();
    await expect(page.locator("#total")).toHaveText("做了 5 題，第一次就答對 2 題。");
    await expect(page.locator("#causes li")).toHaveCount(3);
    await expect(page.locator("#errors li")).toHaveCount(3);
  });

  test("the result shows the second answer, and the first one is scored", async ({ page }) => {
    await openApp(page);
    await page.locator("#start").click();
    await listen(page); await fill(page, "315"); await page.locator("#send-3").click(); await right(page);

    await listen(page); await fill(page, "sentre"); await page.locator("#send-3").click();
    await listen(page); await fill(page, "centres"); await page.locator("#send-again").click();
    await expect(page.locator("#verdict")).toContainText("字尾錯");
    await expect(page.locator("#typed")).toHaveText("centres");
    await expect(page.locator("#typed mark")).toHaveText(["s"]);
    await page.locator("#knew").click();
    await right(page);

    await listen(page); await fill(page, "participant"); await page.locator("#send-3").click();
    await listen(page); await fill(page, ""); await page.locator("#send-blank").click();
    await expect(page.locator("#verdict")).toHaveText("沒有作答");
    await expect(page.locator(".compare")).toHaveCount(0);
    await page.locator("#knew").click();

    const errors = await rows(page, "error");
    expect(errors.map(e => [e.itemId, e.type, e.wrong]).sort()).toEqual([["m1-002", "spelling", "sentre"], ["m1-003", "inflection", "participant"]]);
  });

  test("questions without a translation still show their result", async ({ page }) => {
    await page.route("**/items.json", r => r.fulfill({ json: items.map(({ zh, wordZh, ...item }) => item) }));
    await openApp(page);
    await page.locator("#start").click();
    await listen(page); await fill(page, "315"); await page.locator("#send-3").click();
    await expect(page.locator("#transcript")).toHaveText(items[0].transcript);
    await expect(page.locator("#meaning")).toHaveCount(0);
    await right(page);
    await listen(page); await fill(page, "sentre"); await page.locator("#send-3").click();
    await listen(page); await page.locator("#send-again").click();
    await page.locator("#knew").click();
    await right(page);
    await expect(page.locator("#position")).toContainText("3 /");
  });

  test("a due error is reviewed and moves to the next interval", async ({ page }) => {
    await openApp(page);
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
    const at = "2026-12-01T04:00:00.000Z";
    await put(page, "error", [{ id: "e1", itemId: "m1-004", type: "spelling", wrong: "x", right: "temperatures", passed: ["dictation"], step: 3,
      due: today, nextForm: "dictation", repaired: false, highConfidence: false, createdAt: at, updatedAt: at }]);
    await page.reload();
    await expect(page.getByRole("heading", { name: "今天 6 題" })).toBeVisible();
    await page.locator("#start").click();
    await expect(page.locator(".tag")).toHaveText("複習");
    await listen(page);
    await fill(page, "temperatures");
    await page.locator("#send-2").click();
    await expect(page.locator("#due")).toHaveText("這個錯修好了。");
    expect((await rows(page, "error"))[0]).toMatchObject({ step: 4, repaired: true });
  });

  test("on-page keyboard types at the caret; system keyboard is a setting", async ({ page }) => {
    await openApp(page);
    await page.locator("#start").click();
    const input = page.locator("#answer");
    await expect(input).toHaveAttribute("inputmode", "none");
    await listen(page);
    for (const c of ["c", "a", "r", "back", "t"]) await page.locator(`#keyboard [data-key="${c}"]`).tap();
    await expect(input).toHaveValue("cat");
    await page.locator("#leave").click();
    await page.locator("#tab-records").click();
    await page.getByLabel("手機鍵盤").check();
    await page.reload();
    await page.locator("#start").click();
    await expect(page.locator("#keyboard")).toBeHidden();
    for (const [name, value] of [["autocomplete", "off"], ["autocorrect", "off"], ["spellcheck", "false"], ["autocapitalize", "none"], ["inputmode", "text"]])
      await expect(input).toHaveAttribute(name, value);
  });

  test("leaving midway keeps finished answers", async ({ page }) => {
    await openApp(page);
    await page.locator("#start").click();
    await listen(page);
    await fill(page, "350");
    await page.locator("#send-1").click();
    await expect(page.locator("#note")).toContainText("還不對");
    await page.reload();
    await expect(page.getByRole("heading", { name: "今天 4 題" })).toBeVisible();
    expect(await rows(page, "error")).toHaveLength(1);
  });

  test("backup restores into an empty browser; other files are refused", async ({ page, browser, baseURL }) => {
    await openApp(page);
    await page.locator("#start").click();
    await listen(page);
    await page.locator("#send-blank").click();
    await expect(page.locator("#note")).toContainText("還不對");
    await page.locator("#leave").click();
    await page.locator("#tab-records").click();
    const pending = page.waitForEvent("download");
    await page.locator("#export").click();
    const file = await pending;
    expect(file.suggestedFilename()).toMatch(/^ielts-backup-\d{4}-\d\d-\d\d\.json$/);
    const body = readFileSync(await file.path());

    const other = await browser.newContext({ baseURL, serviceWorkers: "block" });
    const fresh = await other.newPage();
    await openApp(fresh);
    await fresh.locator("#tab-records").click();
    await fresh.locator("#restore").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") });
    await expect(fresh.locator("#toast")).toContainText("還原失敗：這不是這個網頁的備份檔");
    await fresh.locator("#restore").setInputFiles({ name: "b.json", mimeType: "application/json", buffer: body });
    await expect(fresh.locator("#toast")).toContainText("新增 1 筆作答，更新 1 個錯誤");
    await expect(fresh.locator("#errors li")).toHaveCount(1);
    expect(await rows(fresh, "attempt")).toEqual(await rows(page, "attempt"));
    await other.close();
  });

  test("keeps records from the M0 test page", async ({ page }) => {
    await page.goto("./manifest.webmanifest");
    await page.evaluate(() => new Promise(resolve => {
      const req = indexedDB.open("ielts-trainer", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("attempt", { keyPath: "id" }).put({ id: "old", milestone: "m0", itemId: "m0-001", input: "a", createdAt: "2026-12-24T10:00:00.000Z" });
      req.onsuccess = () => { req.result.close(); resolve(); };
    }));
    await openApp(page);
    await expect(page.getByRole("heading", { name: "今天 5 題" })).toBeVisible();
    expect((await rows(page, "attempt")).map(r => r.id)).toEqual(["old"]);
    await page.locator("#tab-records").click();
    await expect(page.getByRole("heading", { name: "還沒有紀錄" })).toBeVisible();
  });

  test("the number question says so and accepts words; the old unfair miss is void", async ({ page }) => {
    await openApp(page);
    await put(page, "attempt", [{ id: "old", milestone: "m1", kind: "new", itemId: "m1-001", errorId: null, form: "dictation", listenNo: 1,
      input: "three hundred", result: "over_limit", confidence: 2, knewWord: null, createdAt: new Date().toISOString() }]);
    await page.reload();
    await expect(page.getByRole("heading", { name: "今天 5 題" })).toBeVisible();
    await expect(page.locator("#ios-tip")).toHaveCount(0);
    await page.locator("#start").click();
    await expect(page.locator("#note")).toHaveText("填數字，例如 48。");
    await listen(page);
    await fill(page, "three hundred and fifteen");
    await page.locator("#send-2").click();
    await expect(page.locator("#verdict")).toHaveText("答對了");
    await page.locator("#next").click();
    await expect(page.locator("#note")).toHaveText("填 1 個英文單字。");
    await page.locator("#leave").click();
    await page.locator("#tab-records").click();
    await expect(page.locator("#total")).toHaveText("做了 1 題，第一次就答對 1 題。");
  });

  test("iPhone tabs are told to use the home screen", async ({ page }) => {
    await page.addInitScript(() => { navigator.standalone = false; });
    await openApp(page);
    await expect(page.locator("#ios-tip")).toContainText("加入主畫面");
  });

  const early = "I think we should interview fewer ____ but ask more detailed questions, because the last survey was far too short to tell us anything useful about how first-year students actually choose their courses.";
  const late = "I think we should ask more detailed questions, because the last survey was far too short to tell us anything useful about how first-year students actually choose their courses, and we should interview fewer ____.";
  for (const [width, height, gap] of [[360, 560, "early"], [360, 560, "late"], [360, 640, "early"], [393, 660, "late"], [374, 715, "late"], [412, 760, "early"]]) {
    test(`keyboard stays on screen with a long question at ${width}x${height}, ${gap} gap`, async ({ page }) => {
      const item = { ...items[2], id: "long", prompt: gap === "early" ? early : late };
      await page.route("**/items.json", r => r.fulfill({ json: [item] }));
      await page.setViewportSize({ width, height });
      await openApp(page);
      await page.locator("#start").click();
      const visible = async (selector, name) => {
        await expect(page.locator(selector), name).toBeVisible();
        const box = await page.locator(selector).boundingBox();
        expect(box.y, name).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, name).toBeLessThanOrEqual(height);
      };
      await expect(page.locator("#play")).toBeEnabled();
      await visible("#play", "play");
      await visible("#keyboard", "keyboard before playing");
      const before = await page.locator("#keyboard").boundingBox();
      await listen(page);
      for (const c of "partisipant") await page.locator(`#keyboard [data-key="${c}"]`).tap();
      await expect(page.locator("#answer")).toHaveValue("partisipant");
      await visible("#answer", "answer");
      const unclipped = name => expect.poll(async () => {
        const area = await page.locator(".reading").boundingBox(), field = await page.locator("#answer").boundingBox();
        return field.y >= area.y && field.y + field.height <= area.y + area.height + 1;
      }, name).toBe(true);
      await unclipped("answer not clipped");
      await visible("#send-3", "submit");
      expect(await page.locator("#keyboard").boundingBox()).toEqual(before);
      await page.screenshot({ path: `${shots}/long-${width}x${height}-${gap}.png` });
      await page.locator("#send-3").click();
      await expect(page.locator("#note")).toContainText("還不對");
      await visible("#note", "feedback");
      await unclipped("answer not clipped after a miss");
      await visible("#play", "second play");
      await page.screenshot({ path: `${shots}/miss-${width}x${height}-${gap}.png` });
      await listen(page);
      await visible("#send-again", "second submit");
      await visible("#keyboard", "keyboard after a miss");
    });
  }

  test("story: leave and resume, a mistake, the full episode, and the review", async ({ page }) => {
    await page.setViewportSize({ width: 374, height: 715 });
    await openApp(page);
    await page.route("**/audio/ep1.mp3", r => r.continue());
    const shot = name => page.screenshot({ path: `${shots}/story-${name}.png` });
    const fits = async name => expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(374);
    await fits("home");
    await shot("1-home");
    const button = await page.locator("#open-episode").boundingBox(), nav = await page.locator("#nav").boundingBox();
    expect(button.y + button.height, "story button above the menu").toBeLessThanOrEqual(nav.y);
    await page.locator("#open-episode").click();
    await fits("intro");
    await shot("2-intro");
    await page.locator("#begin").click();

    await expect(page.locator(".tag")).toHaveText("第 1 集，第 1 段");
    await listen(page);
    await fill(page, "quite");
    await page.locator("#send-3").click();
    await listen(page);
    await fill(page, "quiet");
    await page.locator("#send-again").click();
    await expect(page.locator("#heard li")).toHaveCount(episode.items[0].lines.length);
    await expect(page.locator("#verdict")).toHaveText("第二次答對了");
    const next = await page.locator("#next").boundingBox();
    expect(next.y + next.height, "next button without scrolling").toBeLessThanOrEqual(715);
    await fits("answer");
    await shot("3-answer");
    await page.locator("#knew").click();
    await right(page);
    await expect(page.locator("#position")).toHaveText("2 / 5");
    await page.locator("#leave").click();

    await expect(page.locator("#open-episode")).toHaveText("繼續聽，還有 4 段");
    await page.reload();
    await page.locator("#open-episode").click();
    await page.locator("#begin").click();
    for (const [n, answer] of ["eighty-five", "cupboard", "thursday", "neighbor"].entries()) {
      await expect(page.locator(".tag")).toHaveText(`第 1 集，第 ${n + 2} 段`);
      await listen(page);
      await fill(page, answer);
      if (n === 0) await shot("4-question");
      await page.locator("#send-3").click();
      await expect(page.locator("#verdict")).toHaveText("答對了");
      await right(page);
    }

    await expect(page.locator("#score")).toHaveText("5 段，第一次就聽對 4 段");
    await expect(page.locator("#play-all")).toHaveText("從頭聽完整集");
    await fits("finale");
    await shot("5-finale");
    await page.locator("#play-all").click();
    await expect(page.locator("#script li").first()).toHaveClass(/now/, { timeout: 15_000 });
    await page.locator("#script li").nth(9).locator("button").click();
    await expect(page.locator("#script li").nth(9)).toHaveClass(/now/);
    await expect(page.locator("#script .now")).toHaveCount(1);
    await expect(page.locator("#play-all")).toHaveText("暫停");
    await page.waitForTimeout(600);
    await shot("6-playing");
    await page.locator("#play-all").click();
    await expect(page.locator("#play-all")).toHaveText("繼續");
    await page.locator("#finish").click();
    await expect(page.locator("#open-episode")).toHaveText("還有時間，現在就做");
    await expect(page.locator("#stage-listen")).toContainText("完成");

    // The missed word comes back as a review with its part of the call
    const errors = await rows(page, "error");
    expect(errors.map(e => [e.itemId, e.right])).toEqual([["ep1-1", "quiet"]]);
    await put(page, "error", errors.map(e => ({ ...e, due: "2026-01-01" })));
    await page.reload();
    await expect(page.locator(".band p").first()).toContainText("複習 1 題");
    await page.locator("#start").click();
    await expect(page.locator(".tag")).toHaveText("複習");
    await listen(page);
    await fill(page, "quiet");
    await page.locator("#send-3").click();
    await expect(page.locator("#heard li")).toHaveCount(episode.items[0].lines.length);
  });

  test("fits a narrow phone", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openApp(page);
    const check = async name => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(360);
      await page.screenshot({ path: `${shots}/${name}.png` });
    };
    await check("1-home");
    await expect(page.locator("#version")).toHaveText(/^版本 \d+\/\d+ \d\d:\d\d$/);
    await page.locator("#start").click();
    await expect(page.locator("#play")).toBeEnabled();
    await check("2-ask");
    await listen(page);
    await fill(page, "350");
    await check("3-submit");
    expect(await page.locator("#keyboard").evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(740);
    await page.locator("#send-3").click();
    await listen(page);
    await page.locator("#send-again").click();
    await expect(page.locator("#verdict")).toHaveText("認識，但沒聽出來");
    await expect(page.locator("#knew")).toHaveCount(0);
    await page.locator("#next").click();
    await listen(page); await fill(page, "centre"); await page.locator("#send-3").click(); await page.locator("#next").click();
    await listen(page); await fill(page, "particepant"); await page.locator("#send-3").click();
    await listen(page); await page.locator("#send-again").click();
    await check("4-wrong");
    await page.locator("#knew").click();
    await page.locator("#next").click();
    await page.locator("#leave").click();
    await check("5-home-later");
    await page.locator("#tab-records").click();
    await check("6-records");
    await page.screenshot({ path: `${shots}/7-records-full.png`, fullPage: true });
  });
});

test("works offline after the browser is closed, with the real audio", async ({ baseURL, browserName }) => {
  test.skip(browserName !== "chromium", "uses a Chromium profile on disk");
  test.setTimeout(120_000); // the live site can take a while to send all audio
  const dir = mkdtempSync(join(tmpdir(), "ielts-e2e-"));
  const launch = () => chromium.launchPersistentContext(dir, { ...devices["Pixel 7"], baseURL });
  try {
    let context = await launch();
    let page = await context.newPage();
    await page.goto("./");
    await page.locator("#tab-records").click();
    await expect(page.locator("#s-offline")).toHaveText("是", { timeout: 90_000 });
    await context.close();

    context = await launch();
    await context.setOffline(true);
    page = await context.newPage();
    await page.goto("./");
    await page.locator("#start").click();
    await listen(page);
    await fill(page, "315");
    await page.locator("#send-3").click();
    await expect(page.locator("#verdict")).toHaveText("答對了");
    await page.reload();
    await expect(page.getByRole("heading", { name: "今天 4 題" })).toBeVisible();
    await context.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a new version replaces the old one by itself, but not during practice", async ({ page }) => {
  // Serve dist, with a version number that this test can raise
  let version = 1, drop = null;
  const served = [];
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".mp3": "audio/mpeg", ".webp": "image/webp", ".png": "image/png" };
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    const file = path === "/" ? "/index.html" : path;
    served.push(file);
    if (file === drop) { drop = null; req.socket.destroy(); return; }
    let body;
    try { body = readFileSync(join("dist", file)); } catch { res.writeHead(404).end(); return; }
    if (file === "/index.html") body = body.toString().replace("<body", `<body data-version="${version}"`);
    if (file === "/sw.js") body = `// ${version}\n` + body.toString().replace('PREFIX + "', `PREFIX + "v${version}-`).replace(/(\.\/|icon-192\.png)\?v=/g, `$1?v=${version}`);
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(body);
  });
  await new Promise(done => server.listen(0, "localhost", done));
  const shown = n => expect(page.locator("body")).toHaveAttribute("data-version", String(n), { timeout: 15_000 });
  try {
    const url = `http://localhost:${server.address().port}/`;
    await page.goto(url);
    await page.locator("#tab-records").click();
    await expect(page.locator("#s-offline")).toHaveText("是");
    await shown(1);

    version = 2;
    drop = "/icon-192.png"; // one lost connection must not stop the update
    served.length = 0;
    await page.goto(url); // opened once, no second visit
    await shown(2);
    expect(served.filter(f => f === "/icon-192.png").length).toBeGreaterThanOrEqual(2);
    expect(served.filter(f => f.endsWith(".mp3")), "unchanged audio is not downloaded again").toEqual([]);

    await page.locator("#start").click();
    version = 3;
    await page.evaluate(() => new Promise(done => {
      navigator.serviceWorker.addEventListener("controllerchange", () => done());
      void navigator.serviceWorker.getRegistration().then(r => r.update());
    }));
    await expect(page.locator("#play")).toBeVisible();
    await shown(2);
    await page.locator("#leave").click();
    await shown(3);
    await expect(page.locator("#start")).toBeVisible();
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("every clip is served and decodes", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("./");
  const seconds = await page.evaluate(urls => Promise.all(urls.map(async u => {
    const res = await fetch(u);
    const ctx = new OfflineAudioContext(1, 1, 24000);
    return res.ok ? (await ctx.decodeAudioData(await res.arrayBuffer())).duration : 0;
  })), [...items, ...tracks.flatMap(t => [...t.items, t]), ...episodes.flatMap(e => [...e.items, e.speak, e])].map(i => i.audio));
  for (const s of seconds) expect(s).toBeGreaterThan(1); // the shortest sentence takes 1.5 s
  expect(seconds.at(-1)).toBeGreaterThan(episodes.at(-1).items.at(-1).lines.at(-1).end);
});
