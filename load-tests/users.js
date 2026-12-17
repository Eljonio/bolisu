// Simulates people using Bolisu: real browsers that click, plus protocol users with the same habits.
// Run one tier: load-tests/run.sh 1000
import { check, sleep } from "k6";
import { browser } from "k6/browser";
import exec from "k6/execution";
import http from "k6/http";
import { Rate, Trend } from "k6/metrics";

const BASE = __ENV.BASE_URL || "http://localhost:8089";
const USERS = Number(__ENV.USERS || 1000);
const RAMP = __ENV.RAMP || "20s";
const HOLD = __ENV.HOLD || "40s";
const BROWSERS = Number(__ENV.BROWSERS || 2);
// Little's law. USERS people come during the peak hour and stay for SESSION seconds each.
const SESSION = Number(__ENV.SESSION || 180);
const CONCURRENT = Math.max(1, Math.round((USERS * SESSION) / 3600));

const THINK = { min: 3, max: 8 };
const PERSONAS = [
  { upTo: 0.6, act: read },
  { upTo: 0.85, act: addExpense },
  { upTo: 0.95, act: searchHistory },
  { upTo: 1, act: settleAndUndo },
];

const reads = new Trend("read_ms", true);
const writes = new Trend("write_ms", true);
const uiErrors = new Rate("ui_errors");

export const options = {
  noCookiesReset: true,
  discardResponseBodies: false,
  summaryTrendStats: ["med", "p(95)", "p(99)", "max"],
  scenarios: {
    protocol: {
      executor: "ramping-vus",
      exec: "protocol",
      startVUs: 0,
      stages: [
        { duration: RAMP, target: CONCURRENT },
        { duration: HOLD, target: CONCURRENT },
      ],
      gracefulRampDown: "5s",
      gracefulStop: "5s",
    },
    browser: {
      executor: "constant-vus",
      exec: "click",
      vus: BROWSERS,
      startTime: RAMP,
      duration: HOLD,
      options: { browser: { type: "chromium" } },
    },
  },
  // Crossing a threshold marks the tier as failed, it does not stop the measurement.
  thresholds: {
    "http_req_failed{scenario:protocol}": ["rate<0.01"],
    "http_req_duration{scenario:protocol}": ["p(95)<500"],
    ui_errors: ["rate<0.05"],
  },
};

const uuid = () => crypto.randomUUID();
let home;

function call(method, path, body, trend) {
  // Each virtual user has its own address, the way Traefik sees visitors behind the edge.
  const vu = exec.vu.idInTest;
  const headers = {
    ...(body ? { "content-type": "application/json" } : {}),
    "x-forwarded-for": `10.${(vu >> 16) & 255}.${(vu >> 8) & 255}.${vu & 255}`,
  };
  if (path.endsWith("/expenses") || path.endsWith("/settlements")) {
    headers["idempotency-key"] = uuid();
  }
  const name = path.replace(/[0-9a-f-]{36}/g, ":id").replace(/invites\/[^/]+/, "invites/:token");
  const response = http.request(method, `${BASE}${path}`, body && JSON.stringify(body), {
    headers,
    tags: { name: `${method} ${name}` },
  });
  if (trend) trend.add(response.timings.duration);
  check(response, { "answer is 2xx": (r) => r.status >= 200 && r.status < 300 });
  return response;
}

function signUp() {
  call("POST", "/v1/session", { name: `Load ${exec.vu.idInTest}` });
  const created = call("POST", "/v1/groups", { name: "Load test", currency: "KZT" }, writes);
  if (created.status !== 201) return null;
  const group = created.json();
  return { id: group.id, me: group.myMemberId, entries: 0 };
}

function read() {
  call("GET", `/v1/groups/${home.id}`, null, reads);
  call("GET", `/v1/groups/${home.id}/entries`, null, reads);
}
function addExpense() {
  const amount = 10_000 + Math.floor(Math.random() * 2_000_000);
  call("POST", `/v1/groups/${home.id}/expenses`, expense(amount), writes);
  read();
}
const expense = (amount) => ({
  title: `Покупка ${amount % 97}`,
  amount,
  currency: "KZT",
  payerId: home.me,
  shares: home.members.map((memberId) => ({ memberId, weight: 1 })),
});
function searchHistory() {
  call("GET", "/v1/groups", null, reads);
  const page = call("GET", `/v1/groups/${home.id}/entries`, null, reads);
  const before = page.status === 200 ? page.json("nextBefore") : null;
  if (before) call("GET", `/v1/groups/${home.id}/entries?before=${before}`, null, reads);
}
function settleAndUndo() {
  const added = call("POST", `/v1/groups/${home.id}/expenses`, expense(50_000), writes);
  if (added.status === 201) {
    call("POST", `/v1/groups/${home.id}/entries/${added.json("id")}/reversal`, null, writes);
  }
  read();
}

export function protocol() {
  if (!home) {
    sleep(Math.random() * THINK.min);
    home = signUp();
    if (!home) return sleep(THINK.min);
    home.members = invitePartner();
  }
  const dice = Math.random();
  PERSONAS.find((persona) => dice < persona.upTo).act();
  sleep(THINK.min + Math.random() * (THINK.max - THINK.min));
}

/** A second person joins through the invite link with their own cookies. */
function invitePartner() {
  const token = call("GET", `/v1/groups/${home.id}`, null, reads).json("inviteToken");
  const jar = new http.CookieJar();
  const tags = { name: "partner joins" };
  const headers = { "content-type": "application/json" };
  http.post(`${BASE}/v1/session`, JSON.stringify({ name: "Partner" }), { jar, tags, headers });
  const joined = http.post(`${BASE}/v1/invites/${token}`, null, { jar, tags });
  return joined.status === 200 ? [home.me, joined.json("myMemberId")] : [home.me];
}

export async function click() {
  const context = await browser.newContext();
  const page = await context.newPage();
  let failed = false;
  try {
    await page.goto(BASE);
    await page.getByLabel("Как вас зовут").fill("Нагрузка");
    await page.getByLabel("Название группы").fill("Нагрузка");
    await page.getByRole("button", { name: "Создать группу" }).click();
    await page.getByRole("heading", { name: "Нагрузка" }).waitFor({ timeout: 10_000 });
    sleep(2);
  } catch (error) {
    failed = true;
    console.error(`browser: ${error}`);
  } finally {
    uiErrors.add(failed);
    await page.close();
    await context.close();
  }
}

export function handleSummary(data) {
  const value = (name, stat) => {
    const found = data.metrics[name]?.values[stat];
    return found === undefined ? null : Math.round(found * 1000) / 1000;
  };
  const row = {
    users: USERS,
    protocolUsers: CONCURRENT,
    browsers: BROWSERS,
    requests: value("http_reqs", "count"),
    rps: value("http_reqs", "rate"),
    p50: value("http_req_duration{scenario:protocol}", "med"),
    p95: value("http_req_duration{scenario:protocol}", "p(95)"),
    p99: value("http_req_duration{scenario:protocol}", "p(99)"),
    errorRate: value("http_req_failed{scenario:protocol}", "rate"),
    writeP95: value("write_ms", "p(95)"),
    readP95: value("read_ms", "p(95)"),
    lcpP95: value("browser_web_vital_lcp", "p(95)"),
    fcpP95: value("browser_web_vital_fcp", "p(95)"),
    inpP95: value("browser_web_vital_inp", "p(95)"),
    uiErrors: value("ui_errors", "rate"),
  };
  return { [__ENV.OUT || "stdout"]: `${JSON.stringify(row, null, 2)}\n` };
}
