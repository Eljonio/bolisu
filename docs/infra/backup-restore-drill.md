# Restore drill, 2026-12-17

Where: local cluster, data left over from the load test. The backup store was a throwaway S3 server in the same cluster, not a bucket outside of it. Script: [restore.sh](../../infra/drills/restore.sh).

| Step                                        | Time, UTC |
| ------------------------------------------- | --------- |
| Backup requested                            | 18:02:58  |
| Backup completed                            | 18:03:16  |
| A marker row written **after** the backup   | 18:03:17  |
| Restore into a second, empty cluster begins | 18:03:37  |
| The copy accepts queries                    | 18:04:07  |

**Restored in 30 seconds.** Then both databases were compared:

| Check                               | Source                             | Restored copy                      |
| ----------------------------------- | ---------------------------------- | ---------------------------------- |
| Postings                            | 69,896                             | 69,896                             |
| Entries                             | 34,948                             | 34,948                             |
| Fingerprint of every posting        | `38c060edd6bbc7f12e652e4148e4da4d` | `38c060edd6bbc7f12e652e4148e4da4d` |
| Entries that do not sum to zero     | 0                                  | 0                                  |
| The marker written after the backup | present                            | present                            |

The marker matters most. It proves that changes made after the nightly backup come back from the archived log.

## What the drill does not show

- Losing the whole server. That needs the bucket outside the server, which has not been created yet.
- Time for a large database. This one was about half a gigabyte.

## Found on the way

CloudNativePG removes the built-in backup method in version 1.32. Before upgrading from 1.31 the chart has to move to the Barman Cloud plugin.
