# Why a chat prompt cannot replace this

Validation method 1 from the assignment. Claim to test: "I will paste our expenses into ChatGPT and it will tell us who owes whom."

It can, once. For a finished list and one person asking, use the chat. Bolisu is for what happens after that.

| What a household needs               | One prompt                           | Bolisu                                              | Where to check                                |
| ------------------------------------ | ------------------------------------ | --------------------------------------------------- | --------------------------------------------- |
| Four people add expenses for a month | One person collects and pastes       | Everyone writes to the same ledger                  | Invite and Telegram flows, `e2e/core.spec.ts` |
| Nobody can quietly change the past   | The list is whatever was pasted last | Entries cannot be edited, an undo is visible to all | `apps/api/migrations/001_init.sql`            |
| The same total every time            | Arithmetic by a language model       | Integer arithmetic, tested on random groups         | `packages/ledger/test`                        |
| Two people tap at once               | Not applicable                       | One entry                                           | Race tests in `apps/api/test`                 |
| Only members see it                  | Depends on who holds the chat        | Checked on each request                             | Access tests in `apps/api/test`               |

Where the model is better, we use it: reading the total from a receipt photo. A person confirms the number before it becomes a debt.

**Not proven here:** that people want the running ledger at all. Only interviews and returning groups can show that.
