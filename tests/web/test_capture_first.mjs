// Capture-first Workbench (AD-8 to AD-11, AD-5) and the edge cases from the
// 2026-12-02 review: the user's capture before demos, one current tab, the frame
// list as the primary pane with a text filter, labelled timestamp reversals,
// no server views on a static host, and no rejected-only message types.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium, startServer, DOCS, waitParsed, axeViolations } from "./browser.mjs";
import { loadParser, analyze, recordClock } from "../../docs/js/core.js";

let server, base, browser, reversed, outlier, noise, lastBefore, lastPlusDay, damaged, skewed;
before(async () => {
  ({ server, base } = await startServer());
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  // A real .tlog with one record time moved earlier: one timestamp reversal.
  const sample = new Uint8Array(fs.readFileSync(path.join(DOCS, "sample/sample-flight.tlog")));
  const r = await analyze(sample, { parser: await loadParser(fs.readFileSync(path.join(DOCS, "mavframe.wasm"))) });
  reversed = Buffer.from(sample);
  const at = (i) => r.frames.off[i] - 8;
  reversed.copy(reversed, at(40), at(10), at(10) + 8);
  // A damaged .tlog: one record time corrupted about 31 years into the future (a second reversal follows it).
  outlier = Buffer.from(reversed);
  outlier.writeBigUInt64BE(outlier.readBigUInt64BE(at(60)) + 10n ** 15n, at(60));
  // The last record 1 s before the first, and 1 day after the one before it.
  const last = r.frameCount - 1;
  lastBefore = Buffer.from(sample); lastBefore.writeBigUInt64BE(lastBefore.readBigUInt64BE(at(0)) - 1_000_000n, at(last));
  lastPlusDay = Buffer.from(sample); lastPlusDay.writeBigUInt64BE(lastPlusDay.readBigUInt64BE(at(last - 1)) + 86_400_000_000n, at(last));
  // A damaged .tlog: one payload byte flipped in every 7th frame, so those frames fail CRC.
  damaged = Buffer.from(sample);
  for (let i = 3; i < r.frameCount; i += 7) damaged[r.frames.off[i] + 10] ^= 0x5a;
  // The damaged log with its first half slowed 4x, so record time and byte position disagree.
  skewed = Buffer.from(damaged);
  const t0 = skewed.readBigUInt64BE(at(0)), half = Math.floor(r.frameCount / 2), th = skewed.readBigUInt64BE(at(half));
  for (let i = 0; i < r.frameCount; i++) {
    const t = skewed.readBigUInt64BE(at(i));
    skewed.writeBigUInt64BE(i < half ? t0 + (t - t0) * 4n : t + (th - t0) * 3n, at(i));
  }
  // Deterministic random bytes (not MAVLink).
  noise = Buffer.alloc(4096); let s = 12345;
  for (let i = 0; i < noise.length; i++) { s = (s * 1103515245 + 12345) >>> 0; noise[i] = s >>> 24; }
});
after(async () => { await browser?.close(); server?.close(); });

async function page(width = 1440, height = 900, opts = {}) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", ...opts });
  const p = await context.newPage();
  p.requests = []; p.errors = [];
  p.on("request", (q) => p.requests.push(new URL(q.url()).pathname));
  p.on("pageerror", (e) => p.errors.push(String(e)));
  return { context, p };
}
const parserReady = (p) => p.waitForFunction(() => /Parser ready|loaded\./.test(document.querySelector("#status")?.textContent || ""));
const statusIs = (p, re) => p.waitForFunction((s) => new RegExp(s).test(document.querySelector("#status").textContent), re.source);
async function demo(p) {
  await p.goto(base); await parserReady(p);
  await p.locator("#overview-demo").click(); await waitParsed(p, "sample-flight.tlog");
  await p.waitForFunction(() => document.querySelector("#frame-table tr.selected") || /\/frames\/\d+|row=/.test(location.href));
}
const listFacts = (p) => p.evaluate(() => {
  const w = document.querySelector("#frame-region"); const r = w.getBoundingClientRect();
  const inView = (x) => x.bottom > r.top + 4 && x.top < Math.min(r.bottom, innerHeight) - 4;
  const sel = document.querySelector("#frame-table tr.selected")?.getBoundingClientRect();
  return { rows: [...document.querySelectorAll("#frame-table tbody tr")].filter((tr) => inView(tr.getBoundingClientRect())).length,
    scrollW: w.scrollWidth, clientW: w.clientWidth, selVisible: !!sel && sel.top >= r.top - 1 && sel.bottom <= Math.min(r.bottom, innerHeight) + 1 };
});

test("F1/AD-8: the user's capture comes before the sample scenarios, which sit closed in one disclosure", async () => {
  const { context, p } = await page();
  await p.goto(base + "workbench"); await parserReady(p);
  await p.locator("#file").setInputFiles(path.join(DOCS, "sample/sample-flight.tlog"));
  await waitParsed(p, "sample-flight.tlog");
  const headings = await p.evaluate(() => [...document.querySelectorAll("#screen-capture h1, #screen-capture h2, #screen-capture summary")]
    .filter((h) => h.getClientRects().length).map((h) => h.textContent.trim()));
  assert.equal(headings[0], "Workbench");
  assert.ok(!headings.slice(0, 3).includes("Try a packet scenario"), headings.join(" | "));
  assert.equal(await p.locator("#scenario-drawer").evaluate((d) => d.open), false);
  assert.equal(await p.evaluate(() => !!(document.querySelector("#capture-result").compareDocumentPosition(document.querySelector("#scenario-drawer")) & Node.DOCUMENT_POSITION_FOLLOWING)), true);
  for (const tab of ["Anomalies", "Packet bytes", "Frames"]) {
    await p.locator(".product-nav a", { hasText: tab }).click();
    await p.waitForFunction((t) => document.querySelector('.product-nav [aria-current="page"]')?.textContent === t, tab);
    assert.deepEqual(await p.locator('.product-nav [aria-current="page"]').allTextContents(), [tab], `${tab}: one current tab (AD-9)`);
    assert.equal(await p.locator("#scenario-drawer").evaluate((d) => d.open), false, tab);
  }
  await context.close();
});

test("F1/AD-8: random bytes get advice about the file, not about a demo scenario", async () => {
  const { context, p } = await page();
  await p.goto(base + "workbench"); await parserReady(p);
  await p.locator("#scenario-drawer > summary").click();
  await p.locator("#scenario-select").selectOption("crc"); await p.locator("#run-scenario").click();
  await statusIs(p, /scenario-crc\.tlog/);
  await p.locator("#file").setInputFiles({ name: "noise.bin", mimeType: "application/octet-stream", buffer: noise });
  await statusIs(p, /noise\.bin/);
  const status = await p.locator("#status").textContent();
  assert.doesNotMatch(status, /Normal heartbeat|original capture/);
  assert.match(status, /No supported MAVLink frames found in noise\.bin/);
  assert.doesNotMatch(await p.locator("#scenario-telemetry").textContent(), /Normal heartbeat/);
  await context.close();
});

test("F3/AD-11: a .tlog with one timestamp reversal keeps time, duration and rates, labelled", async () => {
  const { context, p } = await page();
  await p.goto(base + "workbench"); await parserReady(p);
  await p.locator("#file").setInputFiles({ name: "reversed.tlog", mimeType: "application/octet-stream", buffer: reversed });
  await waitParsed(p, "reversed.tlog");
  const duration = await p.locator("#m-duration").innerText();
  assert.doesNotMatch(duration, /n\/a|raw stream/);
  assert.match(duration, /1 timestamp reversal/);
  const rates = await p.evaluate(() => [...document.querySelectorAll("#msg-table tbody td:nth-child(4)")].map((t) => t.textContent));
  assert.ok(rates.some((x) => /\d/.test(x)), rates.join(","));
  assert.match(await p.locator("#msg-rates-note").innerText(), /1 timestamp reversal/);
  await p.locator("#view-frames").click();
  assert.match(await p.locator("#frame-table tbody tr").first().locator("td").nth(2).textContent(), /^\d+\.\d{3}$/);
  await p.goto(base + "workbench"); await parserReady(p);
  await p.locator("#file").setInputFiles({ name: "outlier.tlog", mimeType: "application/octet-stream", buffer: outlier });
  await waitParsed(p, "outlier.tlog");
  const span = Number.parseFloat(await p.locator("#m-duration").innerText());
  assert.ok(span > 0 && span < 3600, `one corrupted record time must not stretch the duration: ${span} s`);
  assert.match(await p.locator("#m-duration").innerText(), /2 timestamp reversals/);
  await context.close();
});

test("F2/AD-10: at 1440x900 the frame list shows many rows, every column and the selected row", async () => {
  const { context, p } = await page(1440, 900);
  await demo(p);
  const f = await listFacts(p);
  assert.ok(f.rows >= 9, `rows in view ${f.rows} (5 on main)`);
  assert.ok(f.scrollW <= f.clientW + 1, `scrollWidth ${f.scrollW} > ${f.clientW}`);
  assert.equal(f.selVisible, true);
  await context.close();
});

test("F2/AD-10: clicking anywhere on a row selects it; Arrow keys move the selection", async () => {
  const { context, p } = await page(1440, 900);
  await demo(p);
  const row = p.locator("#frame-table tbody tr:not(.selected)").nth(2);
  const pos = await row.getAttribute("data-pos");
  await row.locator("td").nth(3).click();
  await p.waitForFunction((x) => document.querySelector("#frame-table tr.selected")?.dataset.pos === x, pos);
  await p.keyboard.press("ArrowDown");
  await p.waitForFunction((x) => Number(document.querySelector("#frame-table tr.selected")?.dataset.pos) > Number(x), pos);
  await context.close();
});

test("F2/AD-10: the text filter matches name, sys:comp and offset, survives reload and Back", async () => {
  const { context, p } = await page(1440, 900);
  await p.goto(base + "#/frames"); await waitParsed(p, "sample-flight.tlog");
  const filter = p.getByLabel("Filter rows");
  await filter.fill("heartbeat"); await filter.press("Enter");
  await p.waitForFunction(() => new URLSearchParams(location.hash.split("?")[1]).get("q") === "heartbeat");
  const names = await p.locator("#frame-table tbody td.msg").allTextContents();
  assert.ok(names.length > 0 && names.every((n) => n === "HEARTBEAT"), names.slice(0, 5).join(","));
  await p.reload(); await waitParsed(p, "sample-flight.tlog");
  assert.equal(await p.getByLabel("Filter rows").inputValue(), "heartbeat");
  assert.ok((await p.locator("#frame-table tbody td.msg").allTextContents()).every((n) => n === "HEARTBEAT"));
  await p.getByLabel("Filter rows").fill("1:1"); await p.getByLabel("Filter rows").press("Enter");
  await p.waitForFunction(() => /q=1%3A1/.test(location.hash));
  const senders = await p.locator("#frame-table tbody td:nth-child(5)").allTextContents();
  assert.ok(senders.length > 0 && senders.every((x) => x === "1:1"), senders.join(","));
  const off = await p.locator("#frame-table tbody td:nth-child(4)").first().textContent();
  await p.getByLabel("Filter rows").fill(`0x${Number(off).toString(16).toUpperCase()}`); await p.getByLabel("Filter rows").press("Enter");
  await p.waitForFunction((o) => [...document.querySelectorAll("#frame-table tbody td:nth-child(4)")].map((t) => t.textContent).join() === o, off);
  // A bare number is a message id (0 is HEARTBEAT; no .tlog frame starts at byte 0).
  await p.getByLabel("Filter rows").fill("0"); await p.getByLabel("Filter rows").press("Enter");
  await p.waitForFunction(() => /q=0(&|$)/.test(location.hash));
  const ids = await p.locator("#frame-table tbody td.msg").allTextContents();
  assert.ok(ids.length > 0 && ids.every((n) => n === "HEARTBEAT"), ids.slice(0, 5).join(","));
  await p.getByLabel("Filter rows").fill("no-such-thing"); await p.getByLabel("Filter rows").press("Enter");
  await p.waitForFunction(() => /No rows match/.test(document.querySelector("#frame-table tbody").textContent));
  await p.goBack();
  await p.waitForFunction(() => document.querySelector("#frame-filter").value !== "no-such-thing");
  await context.close();
});

test("F4/AD-5: on a static host, server views fall back to Workbench without health or API requests", async () => {
  const { context, p } = await page();
  for (const hash of ["#/login", "#/signup", "#/profile", "#/saved", "#/reports", "#/settings"]) {
    await p.goto(base + hash); await parserReady(p);
    assert.equal(new URL(p.url()).hash, "#/capture", hash);
    assert.equal(await p.locator("#screen-auth, #screen-profile, #screen-saved").filter({ visible: true }).count(), 0, hash);
  }
  for (const route of ["settings", "system", "reports"]) {
    p.requests.length = 0;
    await p.goto(base + route); await parserReady(p);
    assert.equal(new URL(p.url()).pathname, "/workbench", route);
    assert.equal(await p.locator("h1:visible").textContent(), "Workbench", route);
    await p.waitForTimeout(300);
    assert.deepEqual(p.requests.filter((x) => /^\/(api\/|healthz|readyz|metrics)/.test(x)), [], route);
    assert.doesNotMatch(await p.locator("body").innerText(), /this server/i, route);
  }
  await context.close();
});

test("F5: rejected-only candidates are not message types or Message filter options", async () => {
  const { context, p } = await page();
  await p.goto(base + "workbench"); await parserReady(p);
  await p.locator("#file").setInputFiles({ name: "noise.bin", mimeType: "application/octet-stream", buffer: noise });
  await statusIs(p, /noise\.bin/);
  const counts = await p.evaluate(() => [...document.querySelectorAll("#msg-table tbody tr")].map((tr) => tr.children[2]?.textContent));
  assert.ok(!counts.includes("0"), counts.join(","));
  assert.deepEqual(await p.locator("#msg-filter option").allTextContents(), ["All messages"]);
  assert.match(await p.locator("#m-crc").innerText(), /\d/);
  await context.close();
});

test("F8/F9: no filler tile or demo label; the frame table has a caption and a total row count", async () => {
  const { context, p } = await page();
  await p.goto(base); await parserReady(p);
  assert.doesNotMatch(await p.locator("#overview-values").innerText(), /Parser/);
  await demo(p);
  assert.notEqual((await p.locator("#run-scenario").textContent()).trim(), "Run Interactive Demo");
  assert.match(await p.locator("#frame-table caption").textContent(), /\S/);
  const total = Number(await p.locator("#frame-table").getAttribute("aria-rowcount"));
  assert.ok(total > 100, `aria-rowcount ${total}`);
  assert.ok(Number(await p.locator("#frame-table tbody tr").first().getAttribute("aria-rowindex")) >= 2);
  await context.close();
});

test("edge: empty and over-limit files are refused with a reason and keep the previous capture", async () => {
  const { context, p } = await page();
  await p.goto(base + "#/capture"); await waitParsed(p, "sample-flight.tlog");
  await p.locator("#file").setInputFiles({ name: "empty.tlog", mimeType: "application/octet-stream", buffer: Buffer.alloc(0) });
  await statusIs(p, /empty\.tlog is empty \(0 bytes\)/);
  // A 257 MiB file built in the page from one shared 1 MiB chunk.
  await p.evaluate(() => {
    const chunk = new Uint8Array(1 << 20); const file = new File(Array(257).fill(chunk), "huge.tlog");
    const dt = new DataTransfer(); dt.items.add(file); const input = document.querySelector("#file");
    input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await statusIs(p, /huge\.tlog is 257 MB; browser limit is 256 MB/);
  assert.match(await p.locator("#source").innerText(), /sample-flight\.tlog/);
  await context.close();
});

test("edge: unknown paths, unknown hashes and old links land on a defined view", async () => {
  const { context, p } = await page();
  await p.goto(base + "#/no-such-view"); await parserReady(p);
  assert.equal(await p.locator("h1:visible").textContent(), "Not found");
  await p.goto(base + "#view=issues&msg=30"); await waitParsed(p, "sample-flight.tlog");
  await p.waitForFunction(() => location.hash.startsWith("#/frames"));
  assert.match(p.url(), /check=issues/);
  await p.goto(base + "#/frames/999999999"); await waitParsed(p, "sample-flight.tlog");
  assert.ok((await p.locator("h1:visible").textContent()).length > 0);
  assert.equal((await p.request.get(base + "no-such-page")).status(), 404);
  await context.close();
});

test("edge: Back, Forward and reload mid-flow keep the capture and the view", async () => {
  const { context, p } = await page(1440, 900);
  await demo(p);
  const selected = await p.locator("#frame-table tr.selected").getAttribute("data-pos");
  await p.locator(".product-nav a", { hasText: "Anomalies" }).click();
  await p.waitForURL(/\/anomalies/);
  await p.goBack(); await p.waitForURL(/\/workbench|#\/frames/);
  assert.equal(await p.locator("#status").textContent(), "sample-flight.tlog loaded.");
  await p.goForward(); await p.waitForURL(/\/anomalies/);
  await p.reload(); await parserReady(p);
  assert.equal(await p.locator('.product-nav [aria-current="page"]').textContent(), "Anomalies");
  assert.ok(selected !== null);
  await context.close();
});

test("edge: 320 px dark mode with reduced motion: no overflow, no axe violations, rows in the first two screens", async () => {
  const { context, p } = await page(320, 700, { colorScheme: "dark", reducedMotion: "reduce" });
  await p.goto(base + "#/frames"); await waitParsed(p, "sample-flight.tlog");
  await p.evaluate(() => { if (document.documentElement.dataset.theme !== "dark") document.querySelector("#theme-toggle").click(); });
  assert.ok(await p.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth + 1));
  assert.deepEqual((await axeViolations(p)).violations, []);
  const top = await p.locator("#frame-table tbody tr").first().evaluate((tr) => tr.getBoundingClientRect().top + scrollY);
  assert.ok(top < 2 * 700, `first row at ${top}px`);
  assert.equal(await p.evaluate(() => document.getAnimations().length), 0);
  await context.close();
});

test("edge: keyboard only reaches the filter and the rows from the Frames heading", async () => {
  const { context, p } = await page(1440, 900);
  await p.goto(base + "#/frames"); await waitParsed(p, "sample-flight.tlog");
  await p.locator("#h-frames").focus();
  let n = 0;
  for (; n < 25 && !(await p.evaluate(() => !!document.activeElement.closest("#frame-table"))); n++) await p.keyboard.press("Tab");
  assert.ok(n < 25, `Tab presses to the first row: ${n}`);
  await context.close();
});

test("F2/AD-10: at 390x844 a frame row is in the first screen on Frames and Anomalies", async () => {
  const { context, p } = await page(390, 844);
  await p.goto(base + "workbench#/frames"); await waitParsed(p, "sample-flight.tlog");
  for (const tab of ["Frames", "Anomalies"]) {
    if (tab !== "Frames") { await p.locator(".product-nav a", { hasText: tab }).click(); await p.waitForURL(/anomalies/); await p.waitForSelector("#frame-table tbody tr"); }
    const top = await p.locator("#frame-table tbody tr").first().evaluate((tr) => tr.getBoundingClientRect().top);
    assert.ok(top + 22 < 844, `${tab}: first row at ${Math.round(top)} px`);
  }
  await context.close();
});

test("edge: re-rendering (closing and reopening Sample scenarios) keeps the scenario the user picked", async () => {
  const { context, p } = await page();
  await p.goto(base + "workbench"); await parserReady(p);
  const summary = p.locator("#scenario-drawer > summary");
  await summary.click(); await p.locator("#scenario-select").selectOption("gps");
  await summary.click(); await summary.click();
  assert.equal(await p.locator("#scenario-select").inputValue(), "gps");
  await context.close();
});

test("finding 5: the message-type count under Valid frames counts only types with valid frames", async () => {
  const { context, p } = await page();
  await p.goto(base + "workbench"); await parserReady(p);
  await p.locator("#file").setInputFiles({ name: "noise.bin", mimeType: "application/octet-stream", buffer: noise });
  await statusIs(p, /noise\.bin/);
  assert.match(await p.locator("#m-frames").innerText(), /\b0 message types\b/);
  await p.locator("#file").setInputFiles({ name: "damaged.tlog", mimeType: "application/octet-stream", buffer: damaged });
  await waitParsed(p, "damaged.tlog");
  const types = Number((await p.locator("#m-frames").innerText()).match(/(\d+) message type/)[1]);
  assert.equal(types, await p.locator("#msg-table tbody tr").count());
  await context.close();
});

test("AD-8: opening your own file after a URL scenario ends the demo: status, forced Format and ?scenario= go", async () => {
  const { context, p } = await page();
  await p.goto(base + "workbench?scenario=crc"); await statusIs(p, /scenario-crc\.tlog/);
  await p.waitForFunction(() => /Demo complete/.test(document.querySelector("#scenario-status").textContent));
  assert.equal(await p.locator("#format").inputValue(), "tlog");
  await p.locator("#file").setInputFiles({ name: "noise.bin", mimeType: "application/octet-stream", buffer: noise });
  await statusIs(p, /noise\.bin/);
  assert.doesNotMatch(await p.locator("#scenario-status").textContent(), /Demo complete|Normal heartbeat/);
  assert.equal(await p.locator("#format").inputValue(), "auto");
  assert.equal(new URL(p.url()).searchParams.has("scenario"), false, p.url());
  assert.doesNotMatch(await p.locator("#scenario-drawer").innerText(), /Normal heartbeat to compare/);
  await context.close();
});

test("F3/AD-11: a last record before the first, or a day after the rest, keeps a robust, labelled duration and matching rates", async () => {
  const { context, p } = await page();
  for (const [name, buffer, label] of [["last-before.tlog", lastBefore, /1 timestamp reversal/], ["last-plus-day.tlog", lastPlusDay, /1 jump over 60 s/]]) {
    await p.goto(base + "workbench"); await parserReady(p);
    await p.locator("#file").setInputFiles({ name, mimeType: "application/octet-stream", buffer });
    await waitParsed(p, name);
    const text = await p.locator("#m-duration").innerText();
    const span = Number.parseFloat(text);
    assert.ok(span > 1 && span < 3600, `${name}: ${text}`);
    assert.match(text, label, name);
    assert.match(await p.locator("#m-duration").getAttribute("class"), /warn/, name);
    // Rates use the same clock as the duration: the busiest type's (count - 1) / rate is within the duration.
    const top = await p.evaluate(() => [...document.querySelectorAll("#msg-table tbody tr")].map((tr) => [Number(tr.children[2].textContent.replace(/,/g, "")), Number.parseFloat(tr.children[3].textContent)]).sort((a, b) => b[0] - a[0])[0]);
    const covered = (top[0] - 1) / top[1];
    assert.ok(covered > span * 0.8 && covered <= span * 1.01, `${name}: ${top} covers ${covered} s of ${span} s`);
    assert.match(await p.locator("#msg-rates-note").innerText(), label, name);
  }
  await context.close();
});

test("follow-ups: Note stays two lines, a text drag does not select a row, Next issue keeps the filter", async () => {
  const { context, p } = await page(1440, 900);
  await p.goto(base + "workbench"); await parserReady(p);
  await p.locator("#file").setInputFiles({ name: "damaged.tlog", mimeType: "application/octet-stream", buffer: damaged });
  await waitParsed(p, "damaged.tlog");
  await p.locator("#view-frames").click();
  await p.locator('.chip[data-check="issues"]').click();
  await p.waitForFunction(() => /check=issues/.test(location.href));
  const notes = await p.evaluate(() => [...document.querySelectorAll("#frame-table tbody tr:not(.selected) .note-text")].map((n) => n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight)));
  assert.ok(notes.length > 0 && notes.every((h) => h <= 2.05), notes.join(","));
  await p.locator("#frame-table tbody tr:not(.selected)").first().click();
  await p.waitForFunction(() => document.querySelector("#frame-table tr.selected .note-text"));
  assert.equal(await p.locator("#frame-table tr.selected .note-text").evaluate((n) => n.scrollHeight <= n.clientHeight + 1), true);
  // Drag across the Offset cell's text: the selection stays and the selected row does not move.
  const before = await p.locator("#frame-table tr.selected").getAttribute("data-pos");
  const cell = p.locator("#frame-table tbody tr:not(.selected)").nth(1).locator("td").nth(3);
  const box = await cell.boundingBox();
  await p.mouse.move(box.x + 2, box.y + box.height / 2); await p.mouse.down();
  await p.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 5 }); await p.mouse.up();
  await p.waitForTimeout(200);
  assert.notEqual(await p.evaluate(() => String(getSelection())), "");
  assert.equal(await p.locator("#frame-table tr.selected").getAttribute("data-pos"), before);
  // Next issue with a filter on steps within the filter and keeps it.
  await p.getByLabel("Filter rows").fill("heartbeat"); await p.getByLabel("Filter rows").press("Enter");
  await p.waitForFunction(() => /q=heartbeat/.test(location.href));
  for (let i = 0; i < 3; i++) {
    await p.locator("#next-issue").click(); await p.waitForTimeout(150);
    assert.match(p.url(), /q=heartbeat/);
    assert.equal(await p.getByLabel("Filter rows").inputValue(), "heartbeat");
  }
  await p.getByLabel("Filter rows").fill("no-such-thing"); await p.getByLabel("Filter rows").press("Enter");
  await p.waitForFunction(() => /q=no-such-thing/.test(location.href));
  await p.locator("#next-issue").click();
  await statusIs(p, /No issues match the current filter/);
  assert.match(p.url(), /q=no-such-thing/);
  await context.close();
});

test("AD-8: Load sample after a URL scenario also ends the demo", async () => {
  const { context, p } = await page();
  await p.goto(base + "workbench?scenario=crc"); await statusIs(p, /scenario-crc\.tlog/);
  await p.waitForFunction(() => /Demo complete/.test(document.querySelector("#scenario-status").textContent));
  await p.locator("#load-sample").click(); await waitParsed(p, "sample-flight.tlog");
  assert.doesNotMatch(await p.locator("#scenario-status").textContent(), /Demo complete|Normal heartbeat/);
  assert.equal(await p.locator("#format").inputValue(), "auto");
  assert.equal(new URL(p.url()).searchParams.has("scenario"), false, p.url());
  await context.close();
});

test("AD-11: a selected rejected candidate is marked on the timeline at its row time", async () => {
  const { context, p } = await page(1440, 900);
  await p.goto(base + "workbench"); await parserReady(p);
  await p.locator("#file").setInputFiles({ name: "skewed.tlog", mimeType: "application/octet-stream", buffer: skewed });
  await waitParsed(p, "skewed.tlog");
  const duration = Number.parseFloat(await p.locator("#m-duration").innerText());
  await p.locator("#view-frames").click();
  await p.locator('.chip[data-check="crc"]').click();
  await p.waitForFunction(() => /check=crc/.test(location.href));
  const row = p.locator("#frame-table tbody tr").nth(20);
  const t = Number(await row.locator("td").nth(2).textContent());
  await row.locator("td").nth(3).click();
  await p.waitForFunction(() => document.querySelector("#frame-table tr.selected") && document.querySelector("#timeline line.cursor"));
  const { x, w } = await p.evaluate(() => ({ x: Number(document.querySelector("#timeline line.cursor").getAttribute("x1")), w: Number(document.querySelector("#timeline").getAttribute("viewBox").split(" ")[2]) }));
  const expected = (t / duration) * (w - 8) + 4;
  assert.ok(Math.abs(x - expected) <= 2, `cursor at ${x}, row time ${t} s of ${duration} s puts it at ${expected.toFixed(1)}`);
  await context.close();
});

test("AD-10: every example in the filter placeholder finds rows in the bundled sample", async () => {
  const { context, p } = await page(1440, 900);
  await p.goto(base + "#/frames"); await waitParsed(p, "sample-flight.tlog");
  const examples = (await p.getByLabel("Filter rows").getAttribute("placeholder")).split(/,\s*|\s+or\s+/).map((x) => x.trim()).filter(Boolean);
  assert.ok(examples.length >= 3, examples.join("|"));
  for (const q of examples) {
    await p.getByLabel("Filter rows").fill(q); await p.getByLabel("Filter rows").press("Enter");
    await p.waitForFunction((v) => new URLSearchParams(location.hash.split("?")[1]).get("q") === v, q);
    assert.ok(await p.locator("#frame-table tbody tr[data-pos]").count() >= 1, `placeholder example "${q}" finds no rows`);
  }
  await context.close();
});

test("AD-11: the clock cannot tell a restart from bad record times (the documented 100, 130, 131, 101, 102 s case)", () => {
  const ts = Float64Array.from([100, 130, 131, 101, 102], (x) => x * 1e6);
  const c = recordClock({ frameCount: ts.length, frames: { ts } });
  assert.equal(c.duration.toFixed(1), "32.0");
  assert.equal(c.jumps, 0);
});
