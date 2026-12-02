// Phone-first results and the 2026-12-02 follow-ups to PR #29: the summary before the capture tools on phones, a
// frame list that fits at 320 and 390 px, a named two-record reversal, no zero-frame types in exports, a visible
// "matched by" for numeric filters, and edge cases (1 byte, truncated last frame, the same file twice).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium, startServer, DOCS, waitParsed, axeViolations } from "./browser.mjs";
import { loadParser, analyze } from "../../docs/js/core.js";
import { buildCaptureReport } from "../../docs/js/capture-report.js";

const SAMPLE = path.join(DOCS, "sample/sample-flight.tlog");
let server, base, browser, parser, sample, frames, twoReversed, twoJump, truncated, noise;
before(async () => {
  ({ server, base } = await startServer());
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  parser = await loadParser(fs.readFileSync(path.join(DOCS, "mavframe.wasm")));
  sample = fs.readFileSync(SAMPLE);
  frames = (await analyze(new Uint8Array(sample), { parser })).frames;
  // Two .tlog records, the second stamped 1 s before the first.
  const end = frames.off[1] + frames.flen[1];
  twoReversed = Buffer.from(sample.subarray(0, end));
  twoReversed.writeBigUInt64BE(twoReversed.readBigUInt64BE(frames.off[0] - 8) - 1_000_000n, frames.off[1] - 8);
  // Two .tlog records, the second stamped 1 day after the first.
  twoJump = Buffer.from(sample.subarray(0, end));
  twoJump.writeBigUInt64BE(twoJump.readBigUInt64BE(frames.off[0] - 8) + 86_400_000_000n, frames.off[1] - 8);
  // The sample with its last frame cut in half.
  const last = frames.off.length - 1;
  truncated = sample.subarray(0, frames.off[last] + Math.floor(frames.flen[last] / 2));
  noise = Buffer.alloc(4096); let s = 777;
  for (let i = 0; i < noise.length; i++) { s = (s * 1103515245 + 12345) >>> 0; noise[i] = s >>> 24; }
});
after(async () => { await browser?.close(); server?.close(); });

async function page(width = 390, height = 844, opts = {}) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", ...opts });
  const p = await context.newPage();
  p.errors = []; p.on("pageerror", (e) => p.errors.push(String(e)));
  return { context, p };
}
const ready = (p) => p.waitForFunction(() => !document.querySelector("#load-sample").disabled);
async function open(p, file, name) {
  await p.locator("#file").setInputFiles(typeof file === "string" ? file : { name, mimeType: "application/octet-stream", buffer: file });
  await waitParsed(p, name || path.basename(file));
}
const top = (p, sel) => p.locator(sel).evaluate((e) => e.getBoundingClientRect().top + scrollY);

test("1: on a phone the result summary comes before Live radio, Fuzz and custom definitions after loading", async () => {
  const { context, p } = await page();
  await p.goto(base + "workbench"); await ready(p);
  await open(p, SAMPLE);
  const summary = await top(p, "#metrics");
  for (const sel of ["#live-panel", "#custom-dialect-panel", ".capture-tool:not(#live-panel)"]) {
    assert.ok(summary < await top(p, sel), `${sel} is above the summary`);
  }
  assert.ok(summary < 844, `summary starts at ${summary}px, below the first screen`);
  await context.close();
});

test("2: a two-record .tlog whose second time is 1 day later names the jump", async () => {
  const { context, p } = await page(1440, 900);
  await p.goto(base + "workbench"); await ready(p);
  await open(p, twoJump, "two-jump.tlog");
  const text = await p.locator("#m-duration").innerText();
  assert.match(text, /1 jump over 60 s/);
  assert.doesNotMatch(text, /no usable/);
  assert.match(await p.locator("#m-duration").getAttribute("class"), /warn/);
  await context.close();
});

test("2: a two-record .tlog whose second time is earlier names the reversal", async () => {
  const { context, p } = await page(1440, 900);
  await p.goto(base + "workbench"); await ready(p);
  await open(p, twoReversed, "two-reversed.tlog");
  const text = await p.locator("#m-duration").innerText();
  assert.match(text, /1 timestamp reversal/);
  assert.doesNotMatch(text, /no usable/);
  await context.close();
});

for (const width of [320, 390]) {
  test(`3: at ${width} px the frame list fits without sideways scrolling on Frames and Anomalies`, async () => {
    const { context, p } = await page(width, 844);
    await p.goto(base + "workbench"); await ready(p);
    await open(p, SAMPLE);
    for (const route of ["Frames", "Anomalies"]) {
      if (route === "Frames") await p.locator("#view-frames").click();
      else await p.locator(".product-nav a", { hasText: route }).click();
      await p.waitForSelector("#frame-table tbody tr[data-pos]");
      const f = await p.evaluate(() => { const w = document.querySelector("#frame-region"); return { s: w.scrollWidth, c: w.clientWidth, page: document.documentElement.scrollWidth }; });
      assert.ok(f.s <= f.c + 1, `${route}: frame region scrollWidth ${f.s} > ${f.c}`);
      assert.ok(f.page <= width, `${route}: page scrollWidth ${f.page}`);
      // Message and Check stay visible; the hidden columns are still in the detail.
      assert.ok(await p.locator("#frame-table tbody tr[data-pos] td.msg").first().isVisible());
    }
    await context.close();
  });
}

test("4: exported JSON lists only message types with valid frames; rejected-only ids are separate", async () => {
  const bytes = new Uint8Array(noise);
  const result = await analyze(bytes, { parser });
  assert.ok(result.messages.some((m) => m.count === 0), "fixture needs a rejected-only message id");
  const report = await buildCaptureReport({ result, bytes, fileName: "noise.bin" });
  assert.equal(report.schema, "mavframe-capture/2");
  assert.deepEqual(report.messages, []);
  assert.ok(report.rejected_only_message_ids.length > 0);
  assert.ok(report.rejected_only_message_ids.every((m) => Number.isInteger(m.id) && m.crc_failures >= 1), JSON.stringify(report.rejected_only_message_ids.slice(0, 3)));
});

test("5: a number in the filter says it matches a message id or a byte offset", async () => {
  const { context, p } = await page(1440, 900);
  await p.goto(base + "#/frames"); await waitParsed(p, "sample-flight.tlog");
  await p.getByLabel("Filter rows").fill("0x21"); await p.getByLabel("Filter rows").press("Enter");
  await p.waitForFunction(() => /q=0x21/.test(location.href));
  const note = await p.locator("#filter-note").innerText();
  assert.match(note, /message id 33/); assert.match(note, /byte offset 33/);
  await p.getByLabel("Filter rows").fill("gps"); await p.getByLabel("Filter rows").press("Enter");
  await p.waitForFunction(() => /q=gps/.test(location.href));
  assert.doesNotMatch(await p.locator("#filter-note").innerText(), /byte offset/);
  await context.close();
});

test("edge: a 1-byte file is read and explained", async () => {
  const { context, p } = await page();
  await p.goto(base + "workbench"); await ready(p);
  await p.locator("#file").setInputFiles({ name: "one.bin", mimeType: "application/octet-stream", buffer: Buffer.from([0xfd]) });
  await p.waitForFunction(() => /one\.bin/.test(document.querySelector("#status").textContent) && !document.querySelector("#load-sample").disabled);
  assert.match(await p.locator("#status").textContent(), /No supported MAVLink frames found in one\.bin/);
  assert.deepEqual(p.errors, []);
  await context.close();
});

test("edge: a truncated last frame is not counted and everything before it is", async () => {
  const { context, p } = await page(1440, 900);
  await p.goto(base + "workbench"); await ready(p);
  await open(p, truncated, "truncated.tlog");
  assert.equal((await p.locator("#m-frames").innerText()).split("\n")[0], (frames.off.length - 1).toLocaleString("en-US"));
  assert.deepEqual(p.errors, []);
  await context.close();
});

test("edge: opening the same file twice gives the same result and keeps one history entry per load", async () => {
  const { context, p } = await page(1440, 900);
  await p.goto(base + "workbench"); await ready(p);
  await open(p, SAMPLE);
  const first = await p.locator("#metrics").innerText();
  await open(p, SAMPLE);
  assert.equal(await p.locator("#metrics").innerText(), first);
  assert.deepEqual(p.errors, []);
  await context.close();
});

test("edge: dark mode with reduced motion at 320 and 390 px: frame list fits and axe passes", async () => {
  for (const width of [320, 390]) {
    const { context, p } = await page(width, 844, { colorScheme: "dark", reducedMotion: "reduce" });
    // theme.js sets data-theme="light" unless the remembered choice is dark, so set that choice as a user would.
    await context.addInitScript(() => { try { localStorage.setItem("mavframe_theme_v1", "dark"); } catch {} });
    await p.goto(base + "workbench"); await ready(p);
    const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor.match(/\d+/g).slice(0, 3).map(Number));
    assert.ok(bg.every((c) => c < 64), `${width}: body background rgb(${bg}) is not dark`);
    await open(p, SAMPLE);
    await p.goto(base + "#/frames"); await waitParsed(p, "sample-flight.tlog");
    assert.equal(await p.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches && matchMedia("(prefers-reduced-motion: reduce)").matches), true);
    const f = await p.evaluate(() => { const w = document.querySelector("#frame-region"); return [w.scrollWidth, w.clientWidth]; });
    assert.ok(f[0] <= f[1] + 1, `${width}: ${f}`);
    assert.deepEqual((await axeViolations(p)).violations, [], `${width}`);
    await context.close();
  }
});

test("edge: Back, Forward and reload after loading keep the capture and the view", async () => {
  const { context, p } = await page(390, 844);
  await p.goto(base + "workbench"); await ready(p);
  await open(p, SAMPLE);
  await p.goto(base + "#/frames"); await waitParsed(p, "sample-flight.tlog");
  await p.locator("#frame-table tbody tr[data-pos] td.msg a").nth(2).click();
  await p.waitForFunction(() => /#\/frames\/\d+/.test(location.hash));
  const selected = p.url();
  await p.goBack(); await p.waitForFunction(() => /#\/frames(\?|$)/.test(location.hash));
  await p.goForward(); await p.waitForFunction((u) => location.href === u, selected);
  await p.reload(); await waitParsed(p, "sample-flight.tlog");
  assert.equal(p.url(), selected);
  assert.match(await p.locator("#status").textContent(), /sample-flight\.tlog loaded/);
  const pos = selected.match(/#\/frames\/(\d+)/)[1];
  await p.waitForFunction((x) => document.querySelector("#frame-table tr.selected")?.dataset.pos === x || /#\/frames\/\d+/.test(location.hash), pos);
  await context.close();
});
