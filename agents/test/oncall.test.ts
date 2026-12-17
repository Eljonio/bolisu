import assert from "node:assert/strict";
import { test } from "node:test";
import { collect } from "../oncall/evidence.ts";
import { report } from "../oncall/responder.ts";

const ALERT = {
  fingerprint: "1",
  labels: { alertname: "API is down", environment: "prod" },
  annotations: { summary: "The readiness check has failed for a minute." },
  startsAt: "2026-12-17T18:25:20Z",
};
const line = (level: number, message: string) =>
  JSON.stringify({ level, msg: "request failed", err: { message } });

test("evidence groups repeated log lines and names the source that is silent", async () => {
  const get = async (path: string) => {
    const query = decodeURIComponent(path);
    if (query.includes("loki")) {
      const values = ["no database", "no database", "timeout"].map((m) => ["1", line(50, m)]);
      return { data: { result: [{ values }] } };
    }
    if (query.includes("histogram_quantile")) throw new Error("Grafana answered 502");
    assert.ok(!query.includes("job=") || query.includes('job="prod/bolisu-api"'));
    return { data: { result: [{ metric: {}, value: [0, "2"] }] } };
  };
  const facts = await collect(get, "prod", async () => ["abc1234 a change"]);
  assert.deepEqual(facts["API log, warnings and errors"], [
    "2 x request failed: no database",
    "1 x request failed: timeout",
  ]);
  assert.deepEqual(facts["API pods"], ["all: 2"]);
  assert.deepEqual(facts["slowest endpoints, p95"], ["not available: Grafana answered 502"]);
  assert.deepEqual(facts["last merged changes"], ["abc1234 a change"]);
});

test("the report carries the diagnosis, and only facts when the model is away", async () => {
  const facts = { "API pods": ["all: 0"] };
  const diagnosis = { cause: "нет подов", endpoint: "all", action: "откатить", confidence: "high" };
  const full = await report(ALERT, facts, async () => JSON.stringify(diagnosis));
  assert.match(full, /Причина \(high\): нет подов[\s\S]*all: 0/);
  const bare = await report(ALERT, facts, async () => Promise.reject(new Error("503")));
  assert.match(bare, /Диагноза нет[\s\S]*all: 0/);
});
