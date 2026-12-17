---

name: ledger-review
description: Reviews a change to Bolisu for broken money rules. Use for any diff that touches packages/ledger, migrations, apps/api/src/store.ts, telegram.ts, or anything that creates, undoes or sums entries. Also use before merging a change that adds a new kind of entry.
---

# Ledger review

A wrong balance costs people money and friends. Look for the ways this code could produce one.

## Steps

1. Run `.claude/skills/ledger-review/check.sh <database url>`. It looks for broken rules in stored data.
2. Read the diff and answer each question with a file and line, or "not touched":

| Question                                   | A wrong answer looks like                                      |
| ------------------------------------------ | -------------------------------------------------------------- |
| Can an amount become a fraction?           | `parseFloat`, `/ 100` before storage, `numeric` in a migration |
| Can postings of one entry not sum to zero? | Postings built outside `packages/ledger`                       |
| Can two currencies meet in one sum?        | A `sum(amount)` without `group by currency`                    |
| Can history change?                        | `update` or `delete` on `entries` or `postings`                |
| Can a retry write twice?                   | A new write path without an idempotency key                    |
| Can two people act at once?                | Read, decide, write without a unique constraint or a lock      |
| Can an outsider reach it?                  | A query by entry id without the group and the member           |

3. For each "yes", write a failing test first. Races are tested with `Promise.all`, not in sequence.
4. Report only what you can demonstrate. "Might be an issue" is not a finding.

## Done when

`npm test` passes, the script prints `ok`, and every question has an answer with a location.
