import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { CASES } from "../cases.ts";
import { judge, type Result, verdict } from "../score.ts";

test("every case has its picture", () => {
  for (const { id } of CASES) {
    assert.ok(existsSync(new URL(`../receipts/${id}.jpg`, import.meta.url)), id);
  }
});

test("a wrong sum and a missing sum are told apart", () => {
  const expected = { total: 70000, currency: "KZT" };
  assert.equal(judge(expected, { amount: 70000, currency: "KZT" }), "correct");
  assert.equal(judge(expected, { amount: 70000, currency: "USD" }), "wrong");
  assert.equal(judge(expected, { amount: 700, currency: "KZT" }), "wrong");
  assert.equal(judge(expected, null), "refused");
  assert.equal(judge(null, null), "correct");
  assert.equal(judge(null, { amount: 120000, currency: "KZT" }), "invented");
});

test("one invented sum in twelve fails the model, one refusal does not", () => {
  const run = (odd: Result["outcome"]) =>
    verdict(CASES.map(({ id }, i) => ({ id, outcome: i ? "correct" : odd, ms: 900 })));
  assert.equal(run("refused").passed, true);
  assert.equal(run("invented").passed, false);
  const slow = CASES.map(({ id }) => ({ id, outcome: "correct" as const, ms: 9_000 }));
  assert.equal(verdict(slow).passed, false);
});
