// Council items logged on 2026-12-02 (handbook/AUDIT.md, third pass): the first frame row within 3 key presses of the
// Frames heading on short screens, one name for the Workbench screen on every route, and an opt-in "More columns"
// toggle on phones that is remembered.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium, startServer, waitParsed } from "./browser.mjs";

let server, base, browser;
before(async () => {
  ({ server, base } = await startServer());
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
});
after(async () => { await browser?.close(); server?.close(); });

async function page(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block" });
  return { context, p: await context.newPage() };
}
const inRows = (p) => p.evaluate(() => !!document.activeElement.closest("#frame-table tbody"));

for (const [w, h] of [[1280, 800], [1024, 768], [390, 844]]) {
  test(`1: at ${w}x${h} the first frame row is at most 3 key presses from the Frames heading`, async () => {
    const { context, p } = await page(w, h);
    await p.goto(base + "#/frames"); await waitParsed(p, "sample-flight.tlog");
    await p.locator("#h-frames").focus();
    let presses = 0;
    while (presses < 3 && !(await inRows(p))) {
      // A visible "Skip to rows" control is followed with Enter, as a keyboard user would.
      const skip = await p.evaluate(() => document.activeElement?.id === "skip-to-rows");
      await p.keyboard.press(skip ? "Enter" : "Tab"); presses++;
    }
    assert.equal(await inRows(p), true, `not in the rows after ${presses} presses; focus on ${await p.evaluate(() => document.activeElement.outerHTML.slice(0, 80))}`);
    // The skip control is visible while focused (WCAG 2.4.7) and says where it goes.
    await p.locator("#h-frames").focus(); await p.keyboard.press("Tab");
    assert.equal(await p.evaluate(() => document.activeElement.id), "skip-to-rows");
    assert.equal(await p.locator("#skip-to-rows").isVisible(), true);
    await context.close();
  });
}

test("1: at 1280x800, from Inspect frames on the Workbench, the first row is at most 3 key presses away", async () => {
  const { context, p } = await page(1280, 800);
  await p.goto(base + "#/capture"); await waitParsed(p, "sample-flight.tlog");
  await p.locator("#view-frames").focus(); await p.keyboard.press("Enter");
  await p.waitForFunction(() => document.activeElement?.id === "h-frames");
  let presses = 0;
  while (presses < 3 && !(await inRows(p))) {
    const skip = await p.evaluate(() => document.activeElement?.id === "skip-to-rows");
    await p.keyboard.press(skip ? "Enter" : "Tab"); presses++;
  }
  assert.equal(await inRows(p), true, `not in the rows after ${presses} presses`);
  // With a filter that matches nothing, the skip control still moves focus to the (empty) frame list region.
  await p.locator("#frame-filter").fill("NO_SUCH_MESSAGE"); await p.keyboard.press("Enter"); await p.waitForFunction(() => !document.querySelector("#frame-table tbody tr[data-pos]"));
  await p.locator("#skip-to-rows").focus(); await p.keyboard.press("Enter");
  assert.equal(await p.evaluate(() => document.activeElement.id), "frame-region");
  await context.close();
});

for (const [w, h] of [[1440, 900], [1280, 800], [390, 844]]) {
  test(`1: at ${w}x${h} the focused Skip to rows sits just under the Frames heading`, async () => {
    const { context, p } = await page(w, h);
    await p.goto(base + "#/frames"); await waitParsed(p, "sample-flight.tlog");
    await p.locator("#h-frames").focus(); await p.keyboard.press("Tab");
    const [hb, sb] = await p.evaluate(() => ["h-frames", "skip-to-rows"].map((id) => document.getElementById(id).getBoundingClientRect().toJSON()));
    assert.ok(sb.top >= hb.bottom - 1 && sb.top <= hb.bottom + 60, `heading bottom ${hb.bottom}, button top ${sb.top}`);
    assert.ok(sb.width < w / 2, `button width ${sb.width}`);
    await context.close();
  });
}

test("2: the capture screen is called Workbench on the hash route, the path route and in the breadcrumb", async () => {
  const { context, p } = await page(1280, 800);
  for (const url of ["#/capture", "workbench", "#/login"]) {
    await p.goto(base + url); await p.waitForFunction(() => !document.querySelector("#load-sample").disabled);
    assert.equal(await p.locator("h1:visible").textContent(), "Workbench", url);
    assert.equal(await p.title(), "Workbench – Mavframe", url);
    assert.doesNotMatch(await p.locator("#crumbs").innerText(), /Capture/, url);
  }
  // Old links still open the same screen.
  await p.goto(base + "#/capture"); assert.equal(new URL(p.url()).hash, "#/capture");
  await p.goto(base + "#/no-such-page");
  await p.locator("#screen-notfound").getByRole("link", { name: "Workbench" }).click();
  await p.waitForFunction(() => document.title === "Workbench – Mavframe");
  await context.close();
});

test("3: on a phone, More columns shows Time, Offset, Sys:Comp and Seq, is remembered, and can be turned off", async () => {
  const { context, p } = await page(390, 844);
  await p.goto(base + "#/frames"); await waitParsed(p, "sample-flight.tlog");
  const offsetVisible = () => p.locator("#frame-table tbody tr[data-pos] td:nth-child(4)").first().isVisible();
  assert.equal(await offsetVisible(), false);
  const toggle = p.getByRole("button", { name: "More columns" });
  assert.equal(await toggle.getAttribute("aria-pressed"), "false");
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-pressed"), "true");
  for (const n of [3, 4, 5, 6]) assert.equal(await p.locator(`#frame-table tbody tr[data-pos] td:nth-child(${n})`).first().isVisible(), true, `column ${n}`);
  // The wide table scrolls inside its own region, never the page, and the last column can be scrolled into view.
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390);
  const reach = await p.evaluate(() => {
    const w = document.querySelector("#frame-region"); const wide = w.scrollWidth > w.clientWidth;
    w.scrollLeft = w.scrollWidth;
    const box = w.getBoundingClientRect(), last = document.querySelector("#frame-table tbody tr[data-pos] td:last-child").getBoundingClientRect();
    const seq = document.querySelector("#frame-table tbody tr[data-pos] td:nth-child(6)"); seq.scrollIntoView({ inline: "nearest", block: "nearest" });
    const s = seq.getBoundingClientRect(), b2 = w.getBoundingClientRect();
    return { wide, lastIn: last.right <= box.right + 1 && last.left >= box.left - 1, seqIn: s.left >= b2.left - 1 && s.right <= b2.right + 1 };
  });
  assert.deepEqual(reach, { wide: true, lastIn: true, seqIn: true });
  await p.evaluate(() => { document.querySelector("#frame-region").scrollLeft = 0; });
  await p.reload(); await waitParsed(p, "sample-flight.tlog");
  assert.equal(await offsetVisible(), true, "the choice is remembered");
  await p.getByRole("button", { name: "More columns" }).click();
  assert.equal(await offsetVisible(), false);
  const f = await p.evaluate(() => { const w = document.querySelector("#frame-region"); return [w.scrollWidth, w.clientWidth]; });
  assert.ok(f[0] <= f[1] + 1, `${f}`);
  // At 600 px and wider every column shows and the toggle is not offered.
  await p.setViewportSize({ width: 1024, height: 768 });
  assert.equal(await p.locator("#more-columns").isVisible(), false);
  assert.equal(await offsetVisible(), true);
  await context.close();
});
