# Alert drill, 2026-12-17

Where: local k3s cluster, not production. The phone channel was not connected, so this measures detection only.

| Step                         | Time                   |
| ---------------------------- | ---------------------- |
| All API pods stopped         | 16:04:15 UTC           |
| "API is down" fired          | 46 s later             |
| Pods restored, alert cleared | 59 s after the restore |

The web page itself kept loading while the API was gone. Target: under 2 minutes from failure to phone. To be repeated in the cloud with Telegram connected.
