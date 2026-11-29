// Smoke test of a hosted copy of docs/ (Vercel production, or `vercel dev`).
//   MAVFRAME_LIVE_URL=https://mavframe.vercel.app node --test tests/web/smoke_live.mjs
// Not part of the local gates: it needs the URL and network access.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./browser.mjs";

const BASE = (process.env.MAVFRAME_LIVE_URL || "").replace(/\/$/, "");
let browser;
before(async () => {
  assert.ok(BASE, "set MAVFRAME_LIVE_URL");
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
});
after(async () => browser?.close());

async function open(width, path = "/") {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE + path, { waitUntil: "load" });
  await page.waitForFunction(() => /Parser ready|loaded\./.test(document.querySelector("#status")?.textContent || ""), null, { timeout: 20000 });
  return { context, page, errors };
}

for (const width of [320, 768, 1440]) {
  test(`${width} px: boots with the Wasm parser and runs the synthetic demo with no console errors`, async () => {
    const { context, page, errors } = await open(width);
    assert.match(await page.locator("#status").textContent(), /Parser ready/);
    await page.locator("#overview-demo").click();
    await page.waitForFunction(() => /\.tlog loaded\./.test(document.querySelector("#status")?.textContent || ""), null, { timeout: 20000 });
    assert.equal(new URL(page.url()).pathname, "/workbench");
    assert.ok(await page.locator("#frames-table tbody tr, table tbody tr").count() > 0, "frame rows shown");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 1, `horizontal overflow ${overflow}px`);
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test("product paths load the app on refresh; API, health and missing assets stay 404", async () => {
  for (const path of ["/", "/overview", "/workbench", "/reports", "/settings"]) {
    const r = await fetch(BASE + path);
    assert.equal(r.status, 200, path);
    assert.match(await r.text(), /<title>/, path);
  }
  for (const path of ["/api/system", "/healthz", "/readyz", "/metrics", "/js/missing.js"]) {
    assert.equal((await fetch(BASE + path)).status, 404, path);
  }
});

test("headers: Wasm MIME type, nosniff and Referrer-Policy", async () => {
  const wasm = await fetch(BASE + "/mavframe.wasm");
  assert.equal(wasm.status, 200);
  assert.equal(wasm.headers.get("content-type"), "application/wasm");
  const page = await fetch(BASE + "/");
  assert.equal(page.headers.get("x-content-type-options"), "nosniff");
  assert.equal(page.headers.get("referrer-policy"), "no-referrer");
});

test("the offline service worker installs: every cached file has the content type sw.js expects", async () => {
  const context = await browser.newContext({ serviceWorkers: "allow" });
  const page = await context.newPage();
  await page.goto(BASE + "/workbench", { waitUntil: "load" });
  await page.waitForFunction(() => /^(ready|error)$/.test(document.querySelector("#offline-status")?.dataset.state || ""), null, { timeout: 30000 });
  assert.equal(await page.locator("#offline-status").getAttribute("data-state"), "ready",
    await page.locator("#offline-status").textContent());
  await context.close();
});
