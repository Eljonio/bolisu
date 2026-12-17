# What people complain about in Splitwise

Validation method 4 from the assignment: pain mining. Data: Apple's public review feed for the US, UK, Canada, India, Australia and Germany, read on 2026-12-17. Repeat it with `tools/pain_mining.py`.

Reviews read: 2900. With 1-3 stars: 1670, of them since 2026-01-01: 653.

All 1-3 star reviews:

| Theme                          | Reviews | Share |
| ------------------------------ | ------: | ----: |
| Price or subscription          |     740 |   44% |
| Daily limit on new expenses    |     562 |   34% |
| Advertising                    |     209 |   13% |
| Forced wait before saving      |     122 |    7% |
| Wrong or confusing balances    |      98 |    6% |
| Sign-in and account trouble    |      41 |    2% |
| Currencies                     |      31 |    2% |
| Receipts and splitting by item |      24 |    1% |

Since 2026-01-01:

| Theme                          | Reviews | Share |
| ------------------------------ | ------: | ----: |
| Price or subscription          |     277 |   42% |
| Daily limit on new expenses    |     144 |   22% |
| Advertising                    |      55 |    8% |
| Wrong or confusing balances    |      42 |    6% |
| Forced wait before saving      |      37 |    6% |
| Sign-in and account trouble    |      25 |    4% |
| Currencies                     |      13 |    2% |
| Receipts and splitting by item |      12 |    2% |

A review can mention several themes. Themes are found by keywords, a sample of each was read by hand. "Daily limit" is slightly overcounted: words like "limited features" also match.

## In their words

- "It was the absolute best way to figure out the splitting of expenses." From a review titled "Great app gone bad" (US, 2 stars, July 2026)
- "Now that this cost $5 I'm going back to pen and paper" (US, 1 star, June 2026)
- "I'm not a fan of how if you don't get pro, you can't add more than 3 expenses per day" (US, 2 stars, June 2026)

## What it means for us

| Finding                                                 | Decision                                                   |
| ------------------------------------------------------- | ---------------------------------------------------------- |
| Limits on adding expenses anger people most after price | Adding an expense is never limited, delayed or interrupted |
| People go back to paper and Excel                       | The rival is a note, so entry has to be as fast as a note  |
| Receipts appear in 1% of complaints                     | No further work on receipts                                |

## Limits of this evidence

Reviews come from people angry enough to write. Kazakhstan is not in the sample. It shows that the category has a pain, not that Bolisu solves it.
