# Data model

Source of truth: `apps/api/migrations`. Migrations only go forward and run as a job before each release.

```mermaid
erDiagram
  users ||--o{ sessions : has
  users ||--o{ members : "is in"
  groups ||--o{ members : has
  groups ||--o{ entries : has
  entries ||--|{ postings : "is made of"
  members ||--o{ postings : "owes or is owed"
  entries |o--o| entries : reverses
```

## Rules the database enforces itself

| Rule                                            | How                                                                          |
| ----------------------------------------------- | ---------------------------------------------------------------------------- |
| Money is whole minor units                      | `bigint` amounts, no fractional type anywhere                                |
| Every entry sums to zero                        | Deferred trigger `postings_balanced`, checked at commit                      |
| A posting belongs to a member of the same group | Composite foreign keys on `(group_id, member_id)` and `(group_id, entry_id)` |
| An entry is undone once                         | `reverses_id` is unique                                                      |
| One retry key gives one entry                   | Primary key `(user_id, key)` in `idempotency_keys`                           |
| A Telegram update is handled once               | Primary key `update_id`                                                      |

## A worked example

Aida pays 12,000.50 ₸ for herself and Bek. Amounts are stored in tiyn.

| Member |  Posting |
| ------ | -------: |
| Aida   | +600,025 |
| Bek    | −600,025 |

Aida is owed 6,000.25 ₸. When Bek pays, a settlement adds the opposite postings and both reach zero.

## Personal data

| Table          | Holds                                            | Kept                                                                |
| -------------- | ------------------------------------------------ | ------------------------------------------------------------------- |
| `users`        | A name the person typed, a Telegram id if linked | Until the account is deleted. Deletion on request is manual for now |
| `sessions`     | A hash of the cookie, never the cookie           | Until it expires                                                    |
| `visits`       | A random id, campaign and day                    | No limit set yet                                                    |
| `interviews`   | Answers without names                            | Published without contacts                                          |
| Receipt photos | Not stored                                       | Sent to Gemini with storage switched off, then dropped              |
