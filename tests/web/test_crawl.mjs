// First-visit crawl of the hosted UI (root paths, as Vercel serves docs/).
// From a fresh browser context it opens every view the page links to, opens
// every disclosure, and fails on server or sync requests, any 4xx response,
// account or "unavailable" wording, an offline banner on first load, nav items
// that share a view, and primary actions that lead back where the user came from.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium, startServer, axeViolations, smallTargets } from "./browser.mjs";

let server; let base; let browser;
before(async () => {
  ({ server, base } = await startServer());
  if (process.env.MAVFRAME_BASE_URL) base = process.env.MAVFRAME_BASE_URL.replace(/\/?$/, "/");
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
});
after(async () => { await browser?.close(); server?.close(); });

const FORBIDDEN_PATH = /^\/(api\/|healthz$|readyz$|metrics$)/;
const FORBIDDEN_TEXT = /\b(log ?in|log ?out|sign ?in|sign ?up|create account|accounts?|guest session|browser profiles?|team|cloud sync|other apps|portfolio|unavailable on this host|server storage is unavailable)\b/i;

async function freshPage(width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  const problems = [];
  const origin = new URL(base).origin;
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (!/^https?:$/.test(u.protocol)) return;
    if (u.origin !== origin) problems.push(`request to another origin: ${u.origin}${u.pathname}`);
    else if (FORBIDDEN_PATH.test(u.pathname)) problems.push(`server request: ${u.pathname}`);
  });
  page.on("response", (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  page.on("pageerror", (e) => problems.push(`page error: ${e}`));
  page.on("console", (m) => { if (m.type() === "error") problems.push(`console error: ${m.text()}`); });
  return { context, page, problems };
}

const ready = (page) => page.waitForFunction(() => /Parser ready|loaded\./.test(document.querySelector("#status")?.textContent || ""), null, { timeout: 20000 });
// Pages without the app (trust.html) have no parser status to wait for.
const settle = async (page) => ((await page.locator("#status").count()) ? ready(page) : page.waitForLoadState("load"));
const screenId = (page) => page.evaluate(() => [...document.querySelectorAll("section.screen, section.public-screen")].filter((s) => !s.hidden).map((s) => s.id).join(","));
async function openAllDetails(page) {
  await page.evaluate(() => { for (const d of document.querySelectorAll("details")) if (d.getClientRects().length) d.open = true; });
}
// trust.html's policy sections must keep disclosing what the unlinked local
// profile stores, so only its navigation is checked for wording.
async function visibleText(page) {
  return page.evaluate(() => location.pathname.endsWith("/trust.html")
    ? [...document.querySelectorAll("nav, header, details")].map((e) => e.innerText).join("\n")
    : document.body.innerText);
}
const FILE = /\.(tlog|bin|json|md|csv|txt|xml|webmanifest|wasm|png|svg)$/;
async function visibleLinks(page) {
  return page.evaluate(() => [...document.querySelectorAll("a[href]")]
    .filter((a) => a.getClientRects().length && !a.closest("[hidden]"))
    .map((a) => new URL(a.getAttribute("href"), location.href).href));
}
async function sameOriginLinks(page) {
  return (await visibleLinks(page)).map((h) => new URL(h))
    .filter((u) => u.origin === new URL(base).origin && !FILE.test(u.pathname))
    // One message filter stands for the rest.
    .filter((u) => !/[?&]msg=[1-9]/.test(u.hash))
    // Frame rows are one view; the first selected frame stands for the rest.
    .filter((u) => !/^#\/frames\/[1-9]/.test(u.hash))
    .map((u) => u.pathname + u.search + u.hash);
}

test("first visit: every linked view loads with no server requests, 404s or account wording", async () => {
  const { context, page, problems } = await freshPage();
  await page.goto(base); await ready(page);
  // Wait for the service worker's verdict, then check neither offline line shows as a banner.
  await page.waitForFunction(() => /^(ready|error)$/.test(document.querySelector("#offline-status")?.dataset.state || ""), null, { timeout: 30000 });
  for (const path of ["/", "/#/"]) {
    await page.goto(new URL(path, base).href); await ready(page).catch(() => page.waitForTimeout(1000));
    for (const id of ["#offline-status", "#pwa-status-public"]) assert.equal(await page.locator(id).isVisible(), false, `${id} shows on first load of ${path}`);
  }
  // "/#/" is the public landing (also the first view on the GitHub Pages copy).
  const seen = new Set(); const queue = ["/", "/#/"]; const wording = []; const from = new Map(); const files = new Set();
  while (queue.length && seen.size < 80) {
    const target = queue.shift(); if (seen.has(target)) continue; seen.add(target);
    await page.goto("about:blank"); await page.goto(new URL(target, base).href); await settle(page);
    await openAllDetails(page);
    const m = (await visibleText(page)).match(FORBIDDEN_TEXT);
    if (m) wording.push(`${target} (linked from ${from.get(target) || "start"}): "${m[0]}"`);
    for (const href of await visibleLinks(page)) { const u = new URL(href); if (u.origin === new URL(base).origin && FILE.test(u.pathname)) files.add(u.pathname); }
    for (const link of await sameOriginLinks(page)) if (!seen.has(link)) { queue.push(link); if (!from.has(link)) from.set(link, target); }
  }
  console.log("crawled:", [...seen].join(" "));
  assert.deepEqual(queue.filter((q) => !seen.has(q)), [], "crawl stopped before visiting every link");
  for (const file of files) assert.equal((await page.request.get(new URL(file, base).href)).status(), 200, file);
  console.log("linked files:", [...files].join(" "));
  await context.close();
  assert.deepEqual(wording, [], "account, sign-in or unavailable wording");
  assert.deepEqual([...new Set(problems)], [], "requests and errors while crawling " + [...seen].join(" "));
});

test("nav items each lead to a different view that has content on first visit", async () => {
  const { context, page, problems } = await freshPage();
  await page.goto(base); await ready(page);
  const items = await page.locator('nav[aria-label="Main"] a').evaluateAll((as) => as.filter((a) => a.getClientRects().length).map((a) => a.getAttribute("href")));
  assert.ok(items.length >= 2, "main nav has items");
  const screens = new Map();
  for (const href of items) {
    await page.goto(new URL(href, base).href); await ready(page);
    const id = await screenId(page);
    assert.ok(!screens.has(id), `${href} and ${screens.get(id)} both show ${id}`);
    screens.set(id, href);
    const usable = await page.locator("#workspace").locator("button:visible, a:visible, input:visible, select:visible").count();
    assert.ok(usable > 0, `${href} has something to use`);
  }
  await context.close();
  assert.deepEqual([...new Set(problems)], []);
});

test("Overview: primary action runs the synthetic demo and selects the first finding; secondary opens a capture", async () => {
  const { context, page, problems } = await freshPage();
  await page.goto(base); await ready(page);
  const primary = page.locator("#screen-overview .btn.primary");
  assert.equal(await primary.count(), 1);
  assert.equal((await primary.textContent()).trim(), "Run synthetic demo");
  const secondary = page.locator("#screen-overview .overview-actions .btn:not(.primary)");
  assert.equal((await secondary.textContent()).trim(), "Open capture");
  await primary.click();
  await page.waitForFunction(() => /\.tlog loaded\./.test(document.querySelector("#status")?.textContent || ""), null, { timeout: 20000 });
  assert.equal(new URL(page.url()).pathname, "/workbench");
  // Wide screens show the selection in the analyzer beside the list; narrow ones open Frame details.
  await page.waitForFunction(() => /#\/frames\/\d+/.test(location.hash), null, { timeout: 10000 });
  assert.match(await page.locator("#workspace").innerText(), /CRC failed/, "the first finding (a CRC failure) is selected");
  await page.goto(base); await ready(page);
  await secondary.click();
  assert.equal(new URL(page.url()).pathname, "/workbench");
  assert.equal(await page.locator("#file").count(), 1);
  await context.close();
  assert.deepEqual([...new Set(problems)], []);
});

test("no view's primary action returns to the view the user came from", async () => {
  const { context, page, problems } = await freshPage();
  await page.goto(base); await ready(page);
  const items = await page.locator('nav[aria-label="Main"] a').evaluateAll((as) => as.filter((a) => a.getClientRects().length).map((a) => a.getAttribute("href")));
  for (const href of items) {
    await page.goto(base); await ready(page);
    const from = await screenId(page);
    await page.locator(`nav[aria-label="Main"] a[href="${href}"]`).click(); await ready(page);
    const here = await screenId(page);
    const primary = page.locator(`#${here.split(",")[0]} .btn.primary:visible`).first();
    if (!(await primary.count())) continue;
    if (await primary.isDisabled()) continue;
    await primary.click(); await page.waitForTimeout(300);
    if (here !== from) assert.notEqual(await screenId(page), from, `${href}: primary action went back to ${from}`);
  }
  await context.close();
  assert.deepEqual([...new Set(problems)].filter((p) => !/^console error/.test(p)), []);
});

for (const width of [320, 768, 1440]) test(`${width} px: Overview, Workbench and Help pass axe in light and dark, fit the width and keep 44 px targets`, async () => {
  for (const theme of ["light", "dark"]) {
    const { context, page, problems } = await freshPage(width);
    await page.addInitScript((t) => localStorage.setItem("mavframe_theme_v1", t), theme);
    for (const path of ["/", "/workbench", "/workbench#/help"]) {
      await page.goto(new URL(path, base).href); await ready(page);
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme);
      const where = `${path} ${theme} ${width}px`;
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${where} overflows`);
      assert.deepEqual(await smallTargets(page), [], where);
      assert.deepEqual((await axeViolations(page)).violations, [], where);
    }
    await context.close();
    assert.deepEqual([...new Set(problems)], []);
  }
});

test("keyboard: Tab from the top reaches the nav, then the Overview demo button, with a visible focus ring", async () => {
  const { context, page } = await freshPage(1440);
  await page.goto(base); await ready(page);
  const order = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    const f = await page.evaluate(() => { const e = document.activeElement; const s = getComputedStyle(e); return { text: (e.textContent || "").trim().slice(0, 30), ring: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2 }; });
    order.push(f.text);
    assert.ok(f.ring, `focus ring on "${f.text}"`);
    if (f.text === "Run synthetic demo") break;
  }
  assert.ok(order.indexOf("Overview") >= 0 && order.indexOf("Help") > order.indexOf("Overview"), order.join(" | "));
  assert.equal(order.at(-1), "Run synthetic demo", order.join(" | "));
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => /#\/frames\/\d+/.test(location.hash), null, { timeout: 20000 });
  await context.close();
});
