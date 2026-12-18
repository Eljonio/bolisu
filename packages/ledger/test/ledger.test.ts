import assert from "node:assert/strict";
import { test } from "node:test";
import {
  balances,
  EXACT_LIMIT,
  expensePostings,
  itemShares,
  LedgerError,
  type Posting,
  settlementPostings,
  simplify,
  split,
  type Transfer,
} from "../src/index.ts";

/** Seeded generator: a failing case can be replayed. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

function applyTransfers(start: Posting[], transfers: Transfer[]): Posting[] {
  return balances([
    ...start,
    ...transfers.flatMap((t) => settlementPostings(t.from, t.to, t.amount)),
  ]);
}

test("100.00 between three people loses nothing", () => {
  const parts = split(
    10000,
    ["a", "b", "c"].map((memberId) => ({ memberId, weight: 1 })),
  );
  assert.deepEqual(
    parts.map((p) => p.amount),
    [3334, 3333, 3333],
  );
});

test("weights are respected", () => {
  const parts = split(9000, [
    { memberId: "a", weight: 2 },
    { memberId: "b", weight: 1 },
  ]);
  assert.deepEqual(
    parts.map((p) => p.amount),
    [6000, 3000],
  );
});

test("the payer is owed everyone else's share", () => {
  const shares = ["a", "b", "c"].map((memberId) => ({ memberId, weight: 1 }));
  assert.deepEqual(balances(expensePostings("a", 12000, shares)), [
    { memberId: "a", amount: 8000 },
    { memberId: "b", amount: -4000 },
    { memberId: "c", amount: -4000 },
  ]);
});

test("a payer who takes no share is owed the whole amount", () => {
  assert.deepEqual(balances(expensePostings("a", 500, [{ memberId: "b", weight: 1 }])), [
    { memberId: "a", amount: 500 },
    { memberId: "b", amount: -500 },
  ]);
});

test("separate circles settle in three transfers, where largest-first needs four", () => {
  const start = [
    { memberId: "a", amount: 6 },
    { memberId: "b", amount: 5 },
    { memberId: "c", amount: 4 },
    { memberId: "d", amount: -9 },
    { memberId: "e", amount: -6 },
  ];
  const transfers = simplify(start);
  assert.equal(transfers.length, 3);
  assert.deepEqual(applyTransfers(start, transfers), []);
});

test("bad input is rejected", () => {
  assert.throws(() => split(0, [{ memberId: "a", weight: 1 }]), LedgerError);
  assert.throws(() => split(10.5, [{ memberId: "a", weight: 1 }]), LedgerError);
  assert.throws(() => split(10, []), LedgerError);
  assert.throws(() => settlementPostings("a", "a", 10), LedgerError);
  assert.throws(() => simplify([{ memberId: "a", amount: 1 }]), LedgerError);
});

test("random groups: splits add up, transfers clear every debt", () => {
  const next = random(17);
  for (let round = 0; round < 300; round++) {
    const size = 2 + Math.floor(next() * (round % 10 === 0 ? EXACT_LIMIT + 5 : 8));
    const members = Array.from({ length: size }, (_, i) => `m${i}`);
    const postings: Posting[] = [];
    for (let i = 0; i < 12; i++) {
      const total = 1 + Math.floor(next() * 5_000_000);
      const shares = members
        .filter(() => next() > 0.4)
        .map((memberId) => ({ memberId, weight: 1 + Math.floor(next() * 4) }));
      if (shares.length === 0) continue;
      assert.equal(
        split(total, shares).reduce((sum, p) => sum + p.amount, 0),
        total,
      );
      const payer = members[Math.floor(next() * size)] ?? "m0";
      postings.push(...expensePostings(payer, total, shares));
    }
    const start = balances(postings);
    const transfers = simplify(start);
    assert.ok(transfers.length <= Math.max(0, start.length - 1));
    assert.ok(transfers.every((t) => t.amount > 0));
    assert.deepEqual(applyTransfers(start, transfers), []);
  }
});

test("a bill split by its lines: my salad, your steak, our juice", () => {
  const shares = itemShares([
    { amount: 250000, memberIds: ["nadir"] },
    { amount: 900000, memberIds: ["bek"] },
    { amount: 900000, memberIds: ["aida"] },
    { amount: 300000, memberIds: ["nadir", "bek", "aida"] },
  ]);
  const postings = expensePostings("aida", 2350000, shares);
  assert.deepEqual(Object.fromEntries(postings.map((p) => [p.memberId, p.amount])), {
    aida: 1350000,
    nadir: -350000,
    bek: -1000000,
  });
});

test("lines with leftovers stay exact and add up to the bill", () => {
  const next = random(7);
  const people = ["a", "b", "c", "d", "e"];
  for (let round = 0; round < 500; round++) {
    const items = Array.from({ length: 1 + Math.floor(next() * 6) }, () => ({
      amount: 1 + Math.floor(next() * 100000),
      memberIds: people
        .filter(() => next() < 0.5)
        .concat("a")
        .filter((v, i, all) => all.indexOf(v) === i),
    }));
    const total = items.reduce((sum, item) => sum + item.amount, 0);
    const shares = itemShares(items);
    assert.equal(
      shares.reduce((sum, s) => sum + s.weight, 0),
      total,
    );
    // The weights are the amounts, so the split gives them back unchanged.
    const debits = split(total, shares);
    assert.deepEqual(
      debits.map((d) => d.amount),
      shares.map((s) => s.weight),
    );
  }
});

test("one tiyn for three people: two owe nothing and are left out", () => {
  assert.deepEqual(itemShares([{ amount: 1, memberIds: ["a", "b", "c"] }]), [
    { memberId: "a", weight: 1 },
  ]);
  assert.throws(() => itemShares([]), LedgerError);
  assert.throws(() => itemShares([{ amount: 100, memberIds: [] }]), LedgerError);
  assert.throws(() => itemShares([{ amount: 1.5, memberIds: ["a"] }]), LedgerError);
});
