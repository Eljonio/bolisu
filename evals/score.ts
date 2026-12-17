import type { Case } from "./cases.ts";

export type Draft = { amount: number; currency: string | null };
export type Result = {
  id: string;
  outcome: "correct" | "wrong" | "refused" | "invented";
  ms: number;
};

/**
 * A wrong sum is worse than no sum: a person types a missing one, but may not notice a wrong one.
 * "invented" is a sum read from something that is not a receipt.
 */
export function judge(expected: Case["expected"], got: Draft | null): Result["outcome"] {
  if (!expected) return got ? "invented" : "correct";
  if (!got) return "refused";
  const sameCurrency = got.currency === expected.currency;
  return got.amount === expected.total && sameCurrency ? "correct" : "wrong";
}

export const LIMITS = { correct: 0.9, wrong: 0.05, p95Ms: 8_000 };

export function verdict(results: Result[]) {
  const share = (...outcomes: Result["outcome"][]) =>
    results.filter(({ outcome }) => outcomes.includes(outcome)).length / results.length;
  const times = results.map(({ ms }) => ms).sort((a, b) => a - b);
  const p95Ms = times[Math.ceil(times.length * 0.95) - 1] ?? 0;
  const [correct, wrong] = [share("correct"), share("wrong", "invented")];
  const passed = correct >= LIMITS.correct && wrong <= LIMITS.wrong && p95Ms <= LIMITS.p95Ms;
  return { correct, wrong, p95Ms, passed };
}
