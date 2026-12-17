/** Builds final_presentation.pdf from this file, the load test results and the screenshots. Usage: node presentation/deck.ts */
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const root = new URL("..", import.meta.url).pathname;
type Tier = { users: number; p95: number; errorRate: number };
const TIERS = [1000, 5000, 10000, 25000, 50000, 75000, 100000];
const series = (name: string): Tier[] =>
  TIERS.map((users) =>
    JSON.parse(readFileSync(`${root}docs/load-testing/results/${name}/${users}.json`, "utf8")),
  );
const [before, after] = [series("before"), series("after")];
const shot = (name: string) =>
  `data:image/png;base64,${readFileSync(`${root}presentation/shots/${name}.png`, "base64")}`;

function latencyChart(): string {
  const [width, height, left, bottom] = [760, 400, 56, 40];
  const top = 11_000;
  const x = (users: number) => left + (users / 100_000) * (width - left - 135);
  const y = (ms: number) => 14 + (1 - ms / top) * (height - bottom - 14);
  const line = (tiers: Tier[], name: string, label: string) => {
    const points = tiers.map((tier) => `${x(tier.users)},${y(tier.p95)}`).join(" ");
    const dots = tiers.map((t) => `<circle cx="${x(t.users)}" cy="${y(t.p95)}" r="4"/>`).join("");
    const last = tiers.at(-1) as Tier;
    const seconds = (last.p95 / 1000).toFixed(1);
    return `<g class="${name}"><polyline points="${points}"/>${dots}<text x="${x(last.users) + 12}" y="${y(last.p95) + 5}">${label} ${seconds} s</text></g>`;
  };
  const grid = [0, 2500, 5000, 7500, 10_000]
    .map(
      (ms) =>
        `<line x1="${left}" x2="${x(100_000)}" y1="${y(ms)}" y2="${y(ms)}"/><text x="${left - 10}" y="${y(ms) + 5}" text-anchor="end">${ms / 1000} s</text>`,
    )
    .join("");
  const ticks = [10_000, 25_000, 50_000, 75_000, 100_000]
    .map((n) => `<text x="${x(n)}" y="${height - 12}" text-anchor="middle">${n / 1000}K</text>`)
    .join("");
  return `<svg viewBox="0 0 ${width} ${height}"><g class="grid">${grid}${ticks}</g>${line(before, "was", "Before")}${line(after, "now", "After")}</svg>`;
}

const bars = [
  ["Price or subscription", 44],
  ["Daily limit on new expenses", 34],
  ["Advertising", 13],
  ["Forced wait before saving", 7],
]
  .map(
    ([name, share]) =>
      `<div class="bar"><span>${name}</span><i style="width:${Number(share) * 1.9}%"></i><b>${share}%</b></div>`,
  )
  .join("");

const flow = (...steps: [string, string][]) =>
  `<ol class="flow">${steps.map(([name, note]) => `<li><b>${name}</b><span>${note}</span></li>`).join("")}</ol>`;

const slides = [
  `<section class="cover"><div><h1>Bolisu</h1><p>One shared ledger for people who live or travel together. It ends with the fewest transfers that settle everything.</p></div><img src="${shot("balance")}" alt=""></section>`,

  `<section><h2>The market leader is losing people over price and limits</h2><div class="two"><div class="bars">${bars}<small>Share of 1,670 Splitwise reviews with 1 to 3 stars, App Store, six countries, read on 2026-12-17</small></div><div><p>We mined reviews first, then ran four gstack reviews on the idea.</p><p><strong>They changed the product.</strong> Tricount is already free, so price alone cannot be our reason to exist.</p><p>We moved to one flat, one month, expenses written from Telegram, and cut splitting restaurant bills because Kaspi does it.</p></div></div></section>`,

  `<section><h2>What we know and what we do not</h2><table><tr><th>Question</th><th>Evidence</th><th>State</th></tr><tr><td>Do people pay for this category and complain?</td><td>2,900 reviews read</td><td class="yes">Shown</td></tr><tr><td>Can a chat prompt replace it?</td><td>Five needs compared. A chat wins only for one finished list</td><td class="yes">Argued</td></tr><tr><td>Does a flat want a running ledger?</td><td>Interview form and Mom Test script are ready, answers are not collected</td><td class="no">Open</td></tr><tr><td>Will they pay 990 ₸ a month?</td><td>Cost model only. Breaks even near 1,250 active users</td><td class="no">Open</td></tr></table></section>`,

  `<section><h2>The contract comes first, the database has the last word</h2>${flow(["Phone", "React page or Telegram bot"], ["Edge", "HTTPS, limits, security headers"], ["API", "Checks every request against OpenAPI"], ["Ledger", "Pure functions, whole tenge and tiyn only"], ["PostgreSQL", "Refuses an entry that does not sum to zero"])}<div class="three"><p><strong>Entries never change.</strong> A mistake is undone by a reversing entry that everyone sees.</p><p><strong>A retry is safe.</strong> The same key returns the same entry, even for two taps at once.</p><p><strong>Failures are contained.</strong> Receipt photos depend on Gemini, typing an expense does not.</p></div></section>`,

  `<section><h2>How a wish becomes a pull request</h2>${flow(["Intake", "Refuses weak ideas with a reason"], ["Specification", "Criteria a test can prove"], ["Engineer review", "Can send it back once"], ["Development", "Own worktree, up to 3 attempts"], ["Checks", "Tests, contract, browser, attack review"], ["PR", "CI, then dev. A person opens prod"])}<div class="three"><p><strong>Limits.</strong> $5 a run. Time, tokens and dollars of every step are logged.</p><p><strong>Guard rails.</strong> An agent that edits workflows or its own rules is stopped. A test proves it.</p><p><strong>State.</strong> Proven with a fake agent. No live run yet, so no cost per feature.</p></div></section>`,

  `<section><h2>The one feature: everyone adds, nobody does the math</h2><div class="phones"><figure><img src="${shot("invite")}" alt=""><figcaption>One link joins the group, no password</figcaption></figure><figure><img src="${shot("expense")}" alt=""><figcaption>Each person adds what they paid</figcaption></figure><figure><img src="${shot("balance")}" alt=""><figcaption>The fewest transfers that clear it</figcaption></figure></div></section>`,

  `<section><h2>Infrastructure is one server we can rebuild from the repository</h2>${flow(["Cloudflare", "DNS, TLS, a tunnel. No open ports"], ["Traefik", "Routing and rate limits"], ["k3s", "2 to 6 API pods, scaled by CPU"], ["PgBouncer", "Pooled connections"], ["PostgreSQL", "Nightly backup and archived log"])}<div class="three"><p><strong>Release.</strong> GitHub signs in without stored keys. A failed smoke test rolls back.</p><p><strong>Watching.</strong> OpenTelemetry to Grafana. An outage was detected in 46 seconds.</p><p><strong>State.</strong> All of it runs on a local cluster. The server and the .kz domain are pending.</p></div></section>`,

  `<section><h2>10,000 users an hour within limits, no failures at 100,000</h2><div class="two wide">${latencyChart()}<div><p>95% of answers are faster than this, by users an hour.</p><p><strong>Fixed:</strong> one query per group view, a cheap membership check, a second CPU core for the database.</p><p><strong>Failed requests at 100K:</strong> 26.6% before, 0% after.</p><p><strong>Next limit:</strong> requests queue for 20 database connections.</p><small>One laptop ran the cluster and the load generator. Not production numbers.</small></div></div></section>`,

  `<section><h2>We broke it on purpose, and it told us something</h2><table><tr><th>What we did</th><th>What happened</th><th>What changed</th></tr><tr><td>Killed the database</td><td>Back in 37 seconds. For 12 of them people looked signed out</td><td>Fixed the same evening, the test was written first</td></tr><tr><td>Restored a backup into a new cluster</td><td>30 seconds, all 69,896 postings identical</td><td>The script repeats it any time</td></tr><tr><td>Sent 100,000 users an hour</td><td>The monitoring ran out of memory and died</td><td>10% of requests traced, more memory, a runbook</td></tr></table></section>`,

  `<section><h2>Next</h2><ol class="next"><li><b>Talk to fifteen people who share a flat</b>Their answers decide whether the rest is worth building.</li><li><b>Open the .kz domain and the server</b>Both are described as code and wait for access.</li><li><b>Connect Gemini and Telegram</b>Then ship the first feature requested from a phone.</li></ol></section>`,
];

const css = `
@page { size: 1280px 720px; margin: 0 } * { box-sizing: border-box; margin: 0 }
body { font: 400 23px/1.45 "Onest Variable", Onest, system-ui, sans-serif; color: #16203a }
section { width: 1280px; height: 720px; padding: 64px 72px; background: #fff; break-after: page; display: flex; flex-direction: column; gap: 44px; overflow: hidden }
h2 { font-size: 42px; line-height: 1.15; letter-spacing: -.02em; max-width: 1050px; text-wrap: balance } strong { font-weight: 700 } small { color: #5a6580; font-size: 17px; display: block }
.cover { background: #2340d9; box-shadow: 0 3px 0 #2340d9; color: #fff; flex-direction: row; align-items: center; justify-content: space-between; padding-right: 130px }
.cover h1 { font-size: 112px; letter-spacing: -.04em; line-height: 1 } .cover p { font-size: 30px; max-width: 600px; margin-top: 28px } .cover img { height: 600px; border-radius: 28px }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 64px; align-items: center; flex: 1 } .two.wide { grid-template-columns: 760px 1fr; gap: 40px } .two > div { display: grid; gap: 22px }
.three { display: grid; grid-template-columns: repeat(3, 1fr); gap: 44px } .three strong { display: block }
.bar { display: grid; grid-template-columns: 210px 1fr 56px; align-items: center; gap: 14px; font-size: 20px; line-height: 1.25 } .bar i { background: #2340d9; height: 34px; border-radius: 4px }
.flow { list-style: none; padding: 0; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 30px } .flow li { position: relative; background: #f2f4f8; border-radius: 14px; padding: 24px 18px; display: grid; gap: 8px; align-content: start; min-height: 190px; font-size: 19px; line-height: 1.35 }
.flow b { font-size: 22px } .flow li + li::before { content: "→"; position: absolute; left: -26px; top: 78px; color: #2340d9; font-size: 24px }
table { border-collapse: collapse; width: 100% } th { text-align: left; color: #5a6580; font-weight: 500; font-size: 19px } td, th { padding: 19px 28px 19px 0; border-bottom: 1px solid #d8deea; vertical-align: top } .yes { color: #0a7350; font-weight: 700 } .no { color: #b8321a; font-weight: 700 }
.phones { display: grid; grid-template-columns: repeat(3, 1fr); gap: 40px; justify-items: center } figure { display: grid; gap: 14px; justify-items: center } .phones img { height: 455px; border: 1px solid #d8deea; border-radius: 18px } figcaption { font-size: 20px }
.next { padding: 0; list-style: none; display: grid; gap: 34px; font-size: 28px; max-width: 980px } .next b { display: block; font-size: 32px }
svg { width: 100%; font-size: 17px } .grid line { stroke: #d8deea } .grid text { fill: #5a6580 } polyline { fill: none; stroke-width: 3.5 } .was polyline { stroke: #8f99b3 } .was { fill: #5a6580 } .was circle { fill: #8f99b3 } .now polyline { stroke: #2340d9 } .now { fill: #2340d9; font-weight: 700 }`;
const font = readFileSync(
  `${root}node_modules/@fontsource-variable/onest/files/onest-latin-wght-normal.woff2`,
  "base64",
);
const html = `<!doctype html><meta charset="utf-8"><title>Bolisu</title><style>@font-face{font-family:"Onest Variable";font-weight:100 900;src:url(data:font/woff2;base64,${font})}${css}</style>${slides.join("")}`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.pdf({
  path: `${root}presentation/final_presentation.pdf`,
  width: "1280px",
  height: "720px",
  printBackground: true,
});
await browser.close();
