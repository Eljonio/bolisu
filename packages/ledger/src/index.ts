/** Amounts are integers in minor units (tiyn, cents). Floats never enter the ledger. */
export type Posting = { memberId: string; amount: number };
export type Transfer = { from: string; to: string; amount: number };
export type Share = { memberId: string; weight: number };

/** Above this many unsettled members the exact search gets too expensive. */
export const EXACT_LIMIT = 15;

export class LedgerError extends Error {}

function assertPositive(amount: number): void {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new LedgerError("amount must be a positive integer in minor units");
  }
}

/** Splits a total by weight. Leftover units go to the largest remainders, so nothing is lost. */
export function split(total: number, shares: Share[]): Posting[] {
  assertPositive(total);
  if (shares.length === 0) throw new LedgerError("at least one participant is required");
  if (new Set(shares.map((s) => s.memberId)).size !== shares.length) {
    throw new LedgerError("a participant is listed twice");
  }
  if (shares.some((s) => !Number.isSafeInteger(s.weight) || s.weight <= 0)) {
    throw new LedgerError("weights must be positive integers");
  }
  const weightSum = shares.reduce((sum, s) => sum + BigInt(s.weight), 0n);
  const parts = shares.map((s) => {
    const scaled = BigInt(total) * BigInt(s.weight);
    return {
      memberId: s.memberId,
      amount: Number(scaled / weightSum),
      remainder: scaled % weightSum,
    };
  });
  let left = total - parts.reduce((sum, p) => sum + p.amount, 0);
  const order = [...parts].sort((a, b) => {
    if (a.remainder !== b.remainder) return a.remainder > b.remainder ? -1 : 1;
    return a.memberId < b.memberId ? -1 : 1;
  });
  for (const part of order) {
    if (left === 0) break;
    part.amount += 1;
    left -= 1;
  }
  return parts.map(({ memberId, amount }) => ({ memberId, amount }));
}

export type Item = { amount: number; memberIds: string[] };

/**
 * One bill whose lines belong to different people: a salad for one, juice for all. Each line is
 * split equally among its people and the parts are added up per person. The weights returned are
 * those amounts, so splitting the bill by them gives each person exactly their lines.
 */
export function itemShares(items: Item[]): Share[] {
  if (items.length === 0) throw new LedgerError("at least one line is required");
  const owed = new Map<string, number>();
  for (const item of items) {
    const parts = split(
      item.amount,
      item.memberIds.map((memberId) => ({ memberId, weight: 1 })),
    );
    for (const part of parts) {
      owed.set(part.memberId, (owed.get(part.memberId) ?? 0) + part.amount);
    }
  }
  return [...owed]
    .filter(([, amount]) => amount > 0)
    .map(([memberId, amount]) => ({ memberId, weight: amount }));
}

function merge(postings: Posting[]): Posting[] {
  const byMember = new Map<string, number>();
  for (const p of postings) byMember.set(p.memberId, (byMember.get(p.memberId) ?? 0) + p.amount);
  return [...byMember]
    .filter(([, amount]) => amount !== 0)
    .map(([memberId, amount]) => ({ memberId, amount }));
}

export function assertBalanced(postings: Posting[]): void {
  if (postings.some((p) => !Number.isSafeInteger(p.amount))) {
    throw new LedgerError("postings must be integers");
  }
  if (postings.reduce((sum, p) => sum + p.amount, 0) !== 0) {
    throw new LedgerError("postings must sum to zero");
  }
}

/** The payer is credited with the total, every participant is debited with their share. */
export function expensePostings(payerId: string, total: number, shares: Share[]): Posting[] {
  const debits = split(total, shares).map((p) => ({ memberId: p.memberId, amount: -p.amount }));
  const postings = merge([{ memberId: payerId, amount: total }, ...debits]);
  assertBalanced(postings);
  return postings;
}

export function settlementPostings(from: string, to: string, amount: number): Posting[] {
  assertPositive(amount);
  if (from === to) throw new LedgerError("cannot settle with yourself");
  return [
    { memberId: from, amount },
    { memberId: to, amount: -amount },
  ];
}

/** Positive balance: the member is owed money. Negative: the member owes. One currency at a time. */
export function balances(postings: Posting[]): Posting[] {
  assertBalanced(postings);
  return merge(postings).sort((a, b) => (a.memberId < b.memberId ? -1 : 1));
}

function settleGreedy(group: Posting[]): Transfer[] {
  const open = group.map((p) => ({ ...p }));
  const transfers: Transfer[] = [];
  for (;;) {
    open.sort((a, b) => b.amount - a.amount || (a.memberId < b.memberId ? -1 : 1));
    const creditor = open[0];
    const debtor = open.at(-1);
    if (!creditor || !debtor || creditor.amount <= 0) return transfers;
    const amount = Math.min(creditor.amount, -debtor.amount);
    transfers.push({ from: debtor.memberId, to: creditor.memberId, amount });
    creditor.amount -= amount;
    debtor.amount += amount;
  }
}

/**
 * A group of n members whose balances cancel out needs n - 1 transfers, so the fewest
 * transfers come from cutting the members into as many self-cancelling groups as possible.
 */
function zeroSumGroups(open: Posting[]): Posting[][] {
  const size = 1 << open.length;
  const sums = new Float64Array(size);
  const best = new Uint8Array(size);
  for (let mask = 1; mask < size; mask++) {
    const low = mask & -mask;
    sums[mask] = (sums[mask ^ low] ?? 0) + (open[31 - Math.clz32(low)]?.amount ?? 0);
    let most = 0;
    for (let rest = mask; rest; rest &= rest - 1) {
      most = Math.max(most, best[mask ^ (rest & -rest)] ?? 0);
    }
    best[mask] = most + (sums[mask] === 0 ? 1 : 0);
  }
  const groups: Posting[][] = [];
  let mask = size - 1;
  while (mask) {
    if (sums[mask] === 0) groups.push([]);
    const target = (best[mask] ?? 0) - (sums[mask] === 0 ? 1 : 0);
    let bit = 0;
    for (let rest = mask; rest; rest &= rest - 1) {
      bit = rest & -rest;
      if (best[mask ^ bit] === target) break;
    }
    const member = open[31 - Math.clz32(bit)];
    if (member) groups.at(-1)?.push(member);
    mask ^= bit;
  }
  return groups;
}

/** Fewest transfers up to EXACT_LIMIT open balances, at most n - 1 transfers above it. */
export function simplify(all: Posting[]): Transfer[] {
  assertBalanced(all);
  const open = merge(all);
  if (open.length === 0) return [];
  const groups = open.length <= EXACT_LIMIT ? zeroSumGroups(open) : [open];
  return groups.flatMap(settleGreedy);
}
