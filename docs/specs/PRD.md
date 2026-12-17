# Product requirements, V1

Status: built, waiting for users. Why this scope: [CEO review](../product/ceo-review.md). Who it is for: [office hours](../product/office-hours.md).

**User:** the flatmate in a rented flat of 3-5 people who pays for shared things and then has to ask for the money.
**Job:** know who owes whom right now, without an argument.

No requirement below traces to an interview yet, because none has been recorded. They trace to the [complaint analysis](../product/pain-mining.md) or to the product's own logic. After 15 interviews each one is confirmed, changed or removed.

## Requirements

| #   | A person can                                  | Accepted when                                                                  | Proof                                                                               |
| --- | --------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| R1  | Join by link with a name only                 | A stranger with the link becomes a member, a stranger without it gets nothing  | `e2e`: from an invite link to zero debts. `api`: outsiders get nothing from a group |
| R2  | Add an expense and choose who shares it       | Shares add up to the amount to the last tiyn                                   | `ledger`: 100.00 between three people loses nothing                                 |
| R3  | See the fewest transfers that clear all debts | Every transfer list brings all balances to zero                                | `ledger`: random groups                                                             |
| R4  | Mark a debt as paid                           | The group ends with no debts                                                   | `api`: invite, spend, settle                                                        |
| R5  | Undo a mistake                                | The original stays visible, a second undo is refused                           | `api`: an entry is undone once                                                      |
| R6  | Use several currencies                        | Debts in one currency never change another                                     | `api`: currencies are kept apart                                                    |
| R7  | Tap twice without harm                        | Twenty simultaneous retries record one expense                                 | `api`: twenty simultaneous retries                                                  |
| R8  | Add an expense in Telegram                    | Nothing is saved before the button is pressed, and only its owner can press it | `api`: an expense sent to the bot is saved once                                     |
| R9  | Fill an expense from a receipt photo          | A person confirms the total. An unreadable photo leads to manual entry         | `api`: a receipt photo becomes a draft                                              |
| R10 | Keep working when Gemini or Telegram is down  | Manual entry is unaffected, no request waits longer than its limit             | `receipts`: the circuit opens after repeated failures                               |

## Not in V1

Payments, currency conversion, splitting one bill by item, categories, friends, a native app. Reasons are in the CEO review.

## Measured

Visit with its campaign, sign-up, first group, second member, first expense, return on day 7. No names, amounts or contacts leave the database.
