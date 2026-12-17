# Funnel

| Step                         | Counted when                                               | Stored                     |
| ---------------------------- | ---------------------------------------------------------- | -------------------------- |
| Visited                      | The first page opens, with `utm_source` and `utm_campaign` | A random id, campaign, day |
| Signed up                    | A name is entered                                          | The same random id         |
| In a group                   | The person created or joined one                           | Membership                 |
| Shared an expense, the "aha" | An expense exists in a group of at least two               | The entry                  |
| Back after a week            | Any use between day 7 and day 13                           | The day, nothing else      |

Report: `DATABASE_URL=... node apps/api/src/funnel.ts`. Links for sharing look like `https://bolisu.kz/?utm_source=telegram&utm_campaign=sdu-dorm`.

## Numbers

None. The product has not been opened to users yet. Day-7 return can appear a week after the first sign-up at the earliest, which is after the submission deadline.
