/** Draws the receipts from cases.ts. Run again only when the cases change: node evals/draw.ts */
import { chromium } from "@playwright/test";
import { CASES } from "./cases.ts";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 480, height: 620 } });
for (const [index, { id, lines }] of CASES.entries()) {
  // Each one is tilted and faded a little differently, the way a phone sees paper on a table.
  const tilt = ((index * 37) % 9) - 4;
  await page.setContent(`<style>body{margin:0;height:100vh;display:grid;place-items:center;background:#8a7a66}
    pre{background:#f6f3ea;color:#${index % 3 ? "333" : "777"};font:20px/1.7 monospace;padding:40px 24px;transform:rotate(${tilt}deg)}</style><pre></pre>`);
  await page.locator("pre").evaluate((node, text) => {
    node.textContent = text;
  }, lines.join("\n"));
  await page.screenshot({
    path: new URL(`receipts/${id}.jpg`, import.meta.url).pathname,
    type: "jpeg",
    quality: 60,
  });
}
await browser.close();
