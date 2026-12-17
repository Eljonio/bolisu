# Unit economics

Calculated on 2026-12-17. Prices are sourced, behaviour is assumed and marked so. To be replaced with measurements.

## Inputs

| Input                              | Value                             | Source                                                  |
| ---------------------------------- | --------------------------------- | ------------------------------------------------------- |
| Gemini 4 Hydrogen                  | $1.50 in, $7.50 out per 1M tokens | [Google](https://ai.google.dev/gemini-api/docs/pricing) |
| Exchange rate                      | 467.52 ₸ per $1                   | National Bank, 2026-12-17                               |
| Telegram Bot API                   | Free                              | Telegram                                                |
| One receipt                        | 1,500 tokens in, 400 out          | Assumption                                              |
| Receipts per active user a month   | 3                                 | Assumption                                              |
| Server for up to 10K users a month | $60                               | Assumption, a rented 4 vCPU / 8 GB server in Kazakhstan |
| Servers for 100K users a month     | $600                              | Assumption: three larger nodes, a replica and backups   |

One receipt: 1,500 × $1.50 / 1M + 400 × $7.50 / 1M = **$0.0053**, about 2.5 ₸.

## Cost per active user a month

|                    |   1K users |  10K users | 100K users |
| ------------------ | ---------: | ---------: | ---------: |
| Receipts           |     $0.016 |     $0.016 |     $0.016 |
| Servers            |     $0.060 |     $0.006 |     $0.006 |
| **Total per user** | **$0.076** | **$0.022** | **$0.022** |
| Total a month      |        $76 |       $218 |     $2,175 |

## Against revenue

Hypothesis, not validated: adding expenses stays free forever, a household pays 990 ₸ ($2.12) a month for receipt photos without a daily cap and a monthly summary. With 3% of users paying, revenue per active user is $0.064.

|                         |     1K |    10K |   100K |
| ----------------------- | -----: | -----: | -----: |
| Revenue per active user | $0.064 | $0.064 | $0.064 |
| Gross margin            |   −19% |    66% |    66% |

**CAC payback.** At 10K users each active user brings $0.042 a month after costs. A paid user acquisition cost of $0.50 would return in 12 months, which is too slow. So growth has to come from the invite: every group brings its own people.

## What the numbers say

- Below roughly 1,250 active users the server costs more than the product earns.
- Receipts are the only cost that grows with use. The cap is 20 photos a day per person, so one person on the cap costs about $3.20 a month. It should drop to 5 before the product is opened to strangers.
- Nobody has been asked to pay. Until the interviews say otherwise, 990 ₸ and 3% are guesses.

## Growth loop

A person creates a group, the group is useless alone, the invite link brings the others. Each of them can start another group. Measured by the share of groups with a second member.
