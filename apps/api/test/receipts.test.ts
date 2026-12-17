import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { geminiReader, toDraft } from "../src/receipts.ts";
import { resilientClient } from "../src/resilient.ts";

const POLICY = {
  name: "Provider",
  timeoutMs: 50,
  attempts: 3,
  backoffMs: 100,
  breakAfter: 2,
  breakMs: 1000,
};
const receipt = (fields: object) =>
  JSON.stringify({
    is_receipt: true,
    merchant: "Magnum",
    total: "12450.5",
    currency: "KZT",
    ...fields,
  });

/** Plays back a list of statuses and records every wait. */
function provider(statuses: (number | "down")[]) {
  const waits: number[] = [];
  let calls = 0;
  let clock = 0;
  const call = resilientClient(POLICY, {
    fetch: async () => {
      const status = statuses[calls++] ?? 200;
      if (status === "down") throw new TypeError("connection refused");
      return new Response("{}", { status });
    },
    sleep: async (ms) => void waits.push(ms),
    now: () => clock,
    random: () => 1,
  });
  return {
    call: () => call("https://provider.test", {}),
    waits,
    calls: () => calls,
    pass: (ms: number) => {
      clock += ms;
    },
  };
}

test("temporary faults are retried with growing waits", async () => {
  const p = provider(["down", 503, 200]);
  assert.equal((await p.call()).status, 200);
  assert.deepEqual(p.waits, [100, 200]);
});

test("a refusal that will not change is not retried", async () => {
  const p = provider([400]);
  assert.equal((await p.call()).status, 400);
  assert.equal(p.calls(), 1);
});

test("the circuit opens after repeated failures and closes again", async () => {
  const p = provider([500, 500, 500, 500, 500, 500]);
  await assert.rejects(p.call(), { status: 503 });
  await assert.rejects(p.call(), { status: 503 });
  assert.equal(p.calls(), 6);
  await assert.rejects(p.call(), { status: 503 });
  assert.equal(p.calls(), 6, "no request while the circuit is open");
  p.pass(POLICY.breakMs);
  assert.equal((await p.call()).status, 200);
});

test("a provider that never answers is cut off", async () => {
  const hang = resilientClient(
    { ...POLICY, attempts: 1 },
    {
      fetch: (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    },
  );
  const keepAlive = setTimeout(() => {}, 1000);
  await assert.rejects(hang("https://provider.test", {}), { code: "provider_unavailable" });
  clearTimeout(keepAlive);
});

test("model output is checked before it reaches the form", () => {
  assert.deepEqual(toDraft(receipt({})), { title: "Magnum", amount: 1245050, currency: "KZT" });
  assert.equal(toDraft(receipt({ currency: "JPY" })).currency, null);
  assert.equal(toDraft(receipt({ merchant: `A\n\u0000${"b".repeat(200)}` })).title.length, 80);
  assert.equal(toDraft(receipt({ merchant: "" })).title, "Чек");
  for (const bad of [{ is_receipt: false }, { total: "-5" }, { total: "1e9" }, { total: "0" }]) {
    assert.throws(() => toDraft(receipt(bad)), { code: "receipt_unreadable" });
  }
  assert.throws(() => toDraft("sorry, I cannot"), { code: "receipt_unreadable" });
});

test("the photo goes to Gemini without being stored there", async () => {
  let seen: { path?: string; key?: string; body?: Record<string, unknown> } = {};
  const server = createServer(async (request, response) => {
    const body = JSON.parse(Buffer.concat(await request.toArray()).toString());
    seen = { path: request.url ?? "", key: String(request.headers["x-goog-api-key"]), body };
    const content = [{ type: "text", text: receipt({}) }];
    response.setHeader("content-type", "application/json");
    response.end(
      JSON.stringify({ steps: [{ type: "thought" }, { type: "model_output", content }] }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const read = geminiReader({ apiKey: "test", model: "m", url: `http://127.0.0.1:${port}` });
  const draft = await read(Buffer.from("photo"));
  server.close();
  assert.equal(draft.amount, 1245050);
  assert.equal(seen.path, "/v1beta/interactions");
  assert.equal(seen.key, "test");
  assert.equal(seen.body?.store, false);
});
