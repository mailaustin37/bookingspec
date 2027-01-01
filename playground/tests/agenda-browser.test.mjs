import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import test from "node:test";
import { chromium } from "playwright-core";

async function checkMiddleDay(page, date, report, email, gap) {
  const table = page.getByRole("table", { name: "Report and email start times" });
  // The server button is selected before the worker returns the new results.
  await table.locator("#jobGap td").nth(1).filter({ hasText: new RegExp(`^${gap}$`) }).waitFor();
  const cells = await table.locator("tr > :nth-child(3)").allInnerTexts();
  const [day, , reportStart, emailStart, interval] = cells;
  assert.deepEqual([day.replace(/\s+/g, " "), reportStart, emailStart, interval],
    [date, report, email, gap]);
}

test("Agenda separates the server clock from the display clock", async (t) => {
  const server = spawn("python3", ["serve.py", "--port", "0"], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(() => { server.kill(); });
  const lines = createInterface({ input: server.stdout });
  const [first] = await Promise.race([
    once(lines, "line"),
    once(server, "exit").then(() => { throw new Error("Playground failed to start"); }),
  ]);
  const url = first.match(/http:\/\/127\.0\.0\.1:\d+\//)[0];
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());

  for (const width of [1160, 390]) {
    await t.test(`${width}px`, async (t) => {
      const page = await browser.newPage({ viewport: { width, height: 880 } });
      t.after(() => page.close());
      await page.goto(url + "#agenda");
      await checkMiddleDay(page, "Sun 14 Mar", "03:30", "03:30", "0 min");

      const run = page.getByRole("group", { name: "Run on", exact: true });
      const show = page.getByRole("group", { name: "Show in", exact: true });
      assert.ok(await run.getByText("Run on", { exact: true }).isVisible());
      assert.ok(await show.getByText("Show in", { exact: true }).isVisible());

      await show.getByRole("button", { name: "UTC" }).click();
      await checkMiddleDay(page, "Sat 13 Mar", "18:30", "18:30", "0 min");
      await show.getByRole("button", { name: "Tokyo" }).click();
      await checkMiddleDay(page, "Sun 14 Mar", "03:30", "03:30", "0 min");
      await run.getByRole("button", { name: "UTC" }).click();
      await checkMiddleDay(page, "Sun 14 Mar", "02:30", "03:30", "60 min");
    });
  }
});
