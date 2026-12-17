# Working in this repository

## Commands

| Task               | Command                                            |
| ------------------ | -------------------------------------------------- |
| Install            | `npm ci`                                           |
| Everything CI runs | `npm run check`                                    |
| Lint / fix         | `npm run lint` / `npm run format`                  |
| Types              | `npm run typecheck`                                |
| Tests              | `npm test`                                         |
| Databases for them | `docker compose -f compose.test.yaml up -d --wait` |

## Change flow

1. Start from a labeled GitHub issue. No issue, no change.
2. Branch as `<issue>-<topic>`. Never push to `main`.
3. For a bug, write the failing test first.
4. Run `npm run check` before opening a PR.
5. The PR body says `Closes #<issue>` and shows the proof: tests, screenshots or traces.

## Boundaries

- `packages/ledger` is pure: no I/O, no clock, no dependencies.
- The API contract lives in `docs/specs/openapi.yaml`. Change it before the code.
- Nothing outside `packages/ledger` computes balances or splits.

## Invariants

- Amounts are integers in minor units. Floats never reach the ledger.
- Postings of one entry sum to zero in one currency. Currencies are never mixed.
- Ledger entries are append-only. A correction is a reversing entry.
- Only group members can read or change a group.

## Never

- Commit `.env`, tokens, keys or customer data.
- Log names, emails, phone numbers, receipt contents or tokens.
- Put invented interviews, users or measurements into `docs/`. Missing data is marked as missing.
- Call live third-party APIs from tests.
