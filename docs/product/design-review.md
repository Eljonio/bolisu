# Design review

Run on 2026-12-17 with gstack `plan-design-review`. Reviewed: screenshots of every screen on a phone and a desktop, taken by the browser tests.

| Step          | Before                               | Found                                                  | After                                                   |
| ------------- | ------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------- |
| Invite        | "You are invited"                    | The guest does not know to what                        | Shows the group's name and how many people are inside   |
| First screen  | Sign-up, then group                  | Two forms before any value                             | Name and group in one form                              |
| Result        | List of balances with plus and minus | People argue about signs                               | A sentence: "Вам должны 6 000,25 ₸", then who pays whom |
| Mistake       | No way back                          | The fear of a wrong entry stops people from adding one | Undo on every entry, the original stays visible         |
| Receipt       | Saved at once                        | A misread total becomes a debt                         | Fills the form, a person confirms                       |
| Broken invite | Seven seconds of waiting             | Looked frozen                                          | Explains at once that the link is wrong                 |

**Checked by browser tests:** no sideways scrolling on a phone, every field can be found by its label. **Checked by reading the code:** visible focus ring, errors marked as alerts for screen readers.

**Open:** nobody outside the team has been watched using it. Kazakh is missing, and the target user may prefer it.
