# API documentation

Base URL: `http://localhost:8080/api/v1`. The frontend reverse proxy exposes the same API at port 3000. Errors return `{"message":"..."}` with 400 (validation), 401 (unauthenticated), 403 (role/CSRF), 404 (absent), 409 (version conflict), 413 (multipart size), 422 (node corruption), or 503 (quorum/transport unavailable), as applicable. Unexpected failures log details server-side and return a generic 500.

## Authenticate

All API reads except `/public/topology` and `/auth/session` require ADMIN or VIEWER. All mutations require ADMIN. Session login and logout are the authentication exceptions. Unsafe methods require a CSRF token, including login. Cookies are same-origin; no wildcard CORS is configured.

PowerShell example:

```powershell
$base = 'http://localhost:8080/api/v1'
$auth = Invoke-RestMethod "$base/auth/session" -SessionVariable cookieJar
$headers = @{ 'X-CSRF-TOKEN' = $auth.csrfToken }
Invoke-RestMethod "$base/auth/login" -Method Post -WebSession $cookieJar `
  -Headers $headers -ContentType 'application/x-www-form-urlencoded' `
  -Body @{ username='admin'; password='storix-local-admin' }
$auth = Invoke-RestMethod "$base/auth/session" -WebSession $cookieJar
$headers['X-CSRF-TOKEN'] = $auth.csrfToken

$file = Get-Item './examples/recovery-notes.md'
$object = Invoke-RestMethod "$base/objects" -Method Post -WebSession $cookieJar `
  -Headers $headers -Form @{ file=$file }
$id = $object.metadata.id
Invoke-WebRequest "$base/objects/$id" -WebSession $cookieJar -OutFile './downloaded-notes.md'
```

Refresh CSRF after login/logout because authentication rotates it. Do not put credentials or cluster tokens in URLs. Browser sessions expire according to Spring's servlet defaults. Users are environment-provisioned; there is no sign-up, password reset, or user-management database.

## Objects

| Method | Path | Contract |
|---|---|---|
| POST | `/objects` | Multipart `file`; returns 201 `ObjectView` after W disk acks |
| GET | `/objects` | Current non-deleted objects, replica metadata, owners, health |
| GET | `/objects/{id}` | Verified octet-stream attachment, requires R copies |
| GET | `/objects/{id}?version=1` | Retained version download if current head is not deleted |
| PUT | `/objects/{id}` | Multipart replacement plus `If-Match: "1"`; returns next version |
| DELETE | `/objects/{id}` | Requires `If-Match`; commits versioned tombstone, returns `ObjectView` |
| GET | `/objects/{id}/metadata` | Current head, including a tombstone |
| GET | `/objects/{id}/replicas` | Replica locations/states for the current head |
| GET | `/objects/{id}/versions` | Immutable version metadata in descending order |

Download headers: `X-Storix-Checksum`, `X-Storix-Version`, `X-Storix-Replicas`, `X-Storix-Degraded`, `ETag`, and safe attachment `Content-Disposition`. Payload content types are recorded but downloads are intentionally served as attachments with `application/octet-stream`.

```json
{
  "metadata": {
    "id": "UUID", "version": 1, "name": "report.pdf",
    "contentType": "application/pdf", "size": 1234,
    "checksum": "64 lowercase hexadecimal characters",
    "createdAt": "ISO-8601 UTC", "deleted": false
  },
  "replicas": [{"objectId":"UUID","version":1,"nodeId":"stx-01",
    "state":"VERIFIED","hintTarget":null,"verifiedAt":"ISO-8601 UTC"}],
  "owners": ["stx-01","stx-02","stx-03"],
  "health": "HEALTHY", "healthyReplicas": 3
}
```

Health is HEALTHY, HINTED, DEGRADED, UNAVAILABLE, or DELETED. Replica state is VERIFIED, MISSING, or CORRUPT. Displayed health uses the last verified replica state and latest heartbeat; only a real read validates the current bytes for that read.

## Cluster, nodes, and replication

| Method | Path | Contract |
|---|---|---|
| GET | `/cluster/overview` | Capacity/usage, logical bytes, object/member counts, policy, events, 24 hourly transfer buckets |
| GET | `/cluster/health` | Observed cluster status and active/total nodes |
| GET | `/cluster/ring?key=UUID` | Actual virtual positions, key hash, and owner IDs |
| GET | `/cluster/config` | `{"n":3,"w":2,"r":2}` |
| PUT | `/cluster/config` | Same body; validates topology and overlap; persists policy |
| GET | `/nodes` | Member identities, endpoints, state, capacity, bytes, last heartbeat, probe latency |
| GET | `/nodes/{id}` | Single member |
| POST | `/nodes` | `{"id":"stx-05","endpoint":"http://localhost:8095"}`; does not provision a process |
| DELETE | `/nodes/{id}` | Migrates all retained versions to new owners before removal; 204 or failure |
| POST | `/nodes/{id}/stop` | Reversible node-side data-plane stop |
| POST | `/nodes/{id}/start` | Reopen node data plane; reconciliation follows |
| GET | `/replication/status` | Policy, current object placement, maintenance status |
| GET | `/replication/{objectId}` | Current per-object replica workflow data |
| POST | `/replication/repair` | Synchronous full reconciliation; returns progress summary |
| POST | `/integrity/scrub` | Synchronous verification/repair of retained versions |
| GET | `/integrity/status` | Running flag, processed/total, last run, integrity/repair counts |
| GET | `/integrity/events` | Recent integrity, repair, handoff, and rebalance events |

Registration allows only configured hostnames and HTTP(S) endpoints without paths, userinfo, queries, or fragments. Update `STORIX_ALLOWED_NODE_HOSTS` to add legitimate node hosts. Cluster status is a topology-level estimate; individual object read availability also depends on verified replicas.

## Failure laboratory

All routes below are POST under `/admin/simulations`:

| Route | Body | Effect |
|---|---|---|
| `/node-failure` | `{"nodeId":"stx-01"}` | Node refuses data reads/writes; control remains reachable |
| `/partition` | `{"nodeId":"stx-01"}` | Isolates node data plane from coordinator; not a pairwise peer partition |
| `/corruption` | `{"nodeId":"stx-01","objectId":"UUID"}` | Alters the first replica byte on disk; detection waits for real verification |
| `/recover` | Optional `{"nodeId":"stx-01"}` | Restore target, or all reachable members; run integrity reconciliation |

No endpoint kills an OS process. A genuinely terminated process must be restarted by its launcher/orchestrator.

## Events

`GET /events?limit=300` returns persistent events newest first (bounded to 2,000). `GET /events/stream` uses session-authenticated SSE. Events have `id`, `timestamp`, `severity`, `component`, `nodeId`, `objectId`, `type`, `description`, and `bytes`.

```text
event:cluster-event
id:<UUID>
data:{"type":"REPLICA_REPAIRED", ...}
```

Connections receive a `connected` event and 20-second comment keepalives. They expire around 55 seconds; EventSource reconnects. The frontend refetches durable history after live notifications and also polls every six seconds. SSE does not replay missed IDs itself; the persistent history endpoint fills the gap.

## Internal node protocol

`/internal/**` uses `X-Cluster-Token`, not user sessions or CSRF. Never expose it publicly.

- GET `/internal/health`
- POST `/internal/admin/mode` with ONLINE, STOPPED, or ISOLATED
- PUT `/internal/replicas/{uuid}/{version}` with `X-Checksum` and streamed bytes
- GET / DELETE `/internal/replicas/{uuid}/{version}`
- POST `/internal/replicas/{uuid}/{version}/corrupt`

Each node stores `nodeDir/UUID/version.blob` and its checksum sidecar. A stopped or isolated node keeps its health/control route available so simulated failures can be reversed.
