# DNS and TLS, 2026-12-17

Measured from a laptop at 23:52 Almaty time. Raw output, nothing rounded up.

## bolisu.kz

Bought at PS.kz on 2026-12-17 until 2027-12-17. The registrar shows the Cloudflare name servers.

```text
Cloudflare answers for the zone:  everton.ns.cloudflare.com. poppy.ns.cloudflare.com. 
.kz registry (ns.nic.kz):         status: NXDOMAIN
```

Until the registry publishes the domain, `https://bolisu.kz` does not open, so there is **no TLS grade for it**. Check again with `dig NS bolisu.kz @ns.nic.kz`.

## The temporary address

```text
https://bolisu.gf-ops.com  ->  200, HTTP/2
subject=CN = gf-ops.com
issuer=C = US, O = Google Trust Services, CN = WE1
New, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384
Verify return code: 0 (ok)

TLS 1: 
TLS 1.1: 000
TLS 1.2: 200
TLS 1.3: 200
```

000 means the connection was refused. This certificate and the protocol limits belong to the temporary zone. `bolisu.kz` gets TLS 1.2 as its minimum from [edge.tf](../../infra/terraform/edge.tf).
