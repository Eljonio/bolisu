/**
 * Reads every drawn receipt with the real model and fails when it got worse.
 * Usage: GEMINI_API_KEY=... [GEMINI_MODEL=...] node evals/run.ts. Costs about 12 requests.
 */
import { readFile } from "node:fs/promises";
import { ApiError } from "../apps/api/src/errors.ts";
import { geminiReader } from "../apps/api/src/receipts.ts";
import { CASES } from "./cases.ts";
import { judge, type Result, verdict } from "./score.ts";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
const model = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
const read = geminiReader({ apiKey, model, url: "https://generativelanguage.googleapis.com" });

const results: Result[] = [];
for (const { id, expected } of CASES) {
  const photo = await readFile(new URL(`receipts/${id}.jpg`, import.meta.url));
  const started = Date.now();
  const draft = await read(photo).catch((error: unknown) => {
    // Only "I see no total" is an answer. An outage must not count as one.
    if (error instanceof ApiError && error.code === "receipt_unreadable") return null;
    throw error;
  });
  results.push({ id, outcome: judge(expected, draft), ms: Date.now() - started });
}
const { correct, wrong, p95Ms, passed } = verdict(results);
console.log(`Model: ${model}\n\n| Receipt | Result | Time |\n| --- | --- | ---: |`);
for (const { id, outcome, ms } of results) console.log(`| ${id} | ${outcome} | ${ms} ms |`);
console.log(
  `\nCorrect ${Math.round(correct * 100)}%, wrong ${Math.round(wrong * 100)}%, p95 ${p95Ms} ms: ${passed ? "PASSED" : "FAILED"}`,
);
process.exitCode = passed ? 0 : 1;
