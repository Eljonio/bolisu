# Receipt evals

Twelve drawn receipts with known answers. Each covers one way to read the wrong number: a discount, cash and change, tax after the total, Kazakh words, another currency, an order written on the paper, a menu that is not a receipt.

`GEMINI_API_KEY=... node evals/run.ts` sends all of them to the real model and fails when any limit is crossed:

| Limit                    | Value                         | Why                                                         |
| ------------------------ | ----------------------------- | ----------------------------------------------------------- |
| Correct sum and currency | at least 90%                  | Below that, typing is faster                                |
| Wrong or invented sum    | at most 5%, so none of twelve | A person may not notice a wrong debt. A refusal is harmless |
| p95 time                 | at most 8 s                   | Nobody waits longer at a till                               |

Run it before changing the prompt or the model in `apps/api/src/receipts.ts`.

## Status

Measured on 2026-12-18 with `gemini-3.5-flash-lite`: **12 of 12 correct, 0 wrong, p95 5.2 s, PASSED**. [Raw output](results/2026-12-18.md).

`gemini-4-hydrogen` was tried first and answered in 21 s or with "high demand" 503, above the 8 s limit, so the default moved to `gemini-3.5-flash-lite`. CI tests the scoring and that every case has its picture, and never calls the model.

The receipts are drawn by `evals/draw.ts`, not photographed. Crumpled paper, shadows and real shop layouts are not covered until people agree to share theirs.
