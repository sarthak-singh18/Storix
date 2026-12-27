# System architecture

## Repository and responsibilities

The original Java 21 / Spring Boot 4.1.2 Maven project and `/hello` endpoint are preserved. No existing storage or frontend modules existed. The application now has two runtime roles, using the same JAR:

| Module | Responsibility |
|---|---|
| `api` | Versioned REST contracts, DTO validation, centralized errors, streaming responses |
| `security` | Session login, roles, CSRF, internal shared-token filter |
| `metadata` | SQL schema, authoritative heads, immutable versions, replicas, hints, events |
| `cluster` | Membership, heartbeat transitions, virtual-node ring, policy validation, metrics |
| `storage` | Bounded file copying, checksums, HTTP node client |
| `node` | Independent filesystem engine and internal transport endpoints; `node` profile |
| `replication` | Write quorum, read quorum, replica catalog, repair and safe migration |
| `events` | Persistent event creation and live SSE fan-out |
| `config` | Optional scheduled tasks, disabled in deterministic integration tests |
| `frontend` | React/TypeScript/Vite, Tailwind, Framer Motion, Recharts, Lucide |

```mermaid
flowchart TB
  Browser -->|same-origin cookie + CSRF| Gateway[Nginx / local Java static files]
  Gateway --> API[API / Spring Security]
  API --> Write[Write coordinator]
  API --> Read[Read coordinator]
  API --> Admin[Membership and laboratory]
  Write --> Ring[64 virtual nodes / member]
  Write --> SQL[(Authoritative metadata)]
  Read --> SQL
  Write --> HTTP[Token-authenticated HTTP transport]
  Read --> HTTP
  HTTP --> Nodes[Independent Java processes / persistent disks]
  Maintenance[Repair / scrub / handoff / rebalance] --> HTTP
  Maintenance --> SQL
  SQL --> Events[Persistent events]
  Events -->|SSE| Browser
```

## Upload lifecycle

1. Spring Security checks the administrator session and CSRF token.
2. Multipart bytes spool to a temporary file with a 256 MiB bound. Eight uploads can enter the coordinator at once after multipart parsing; the servlet container also has request-size limits.
3. A per-process cluster mutex serializes writes, repair, membership mutations, and policy changes. Replacements require the current version through `If-Match`.
4. Hash the object UUID. Select N distinct owners clockwise, including unavailable owners in stable placement.
5. Each available owner receives a streamed HTTP PUT. A storage node bounds capacity, verifies SHA-256, forces the data file, and atomically renames it into its versioned path.
6. For unavailable owners, attempt fallback holders outside the owner set. Store hint bytes as a normal versioned disk copy, with the intended destination in SQL.
7. With at least W distinct disk acknowledgements, commit the new version, authoritative head, and replica catalog in one SQL transaction. Otherwise delete staged copies on a best-effort basis and return 503. Uncommitted copies are never exposed by the API.
8. Persist operation events and publish them to connected SSE clients.

RPCs currently run sequentially and all placement attempts finish before the response. W is the commit threshold, not an early-return parallel optimization.

## Read and repair lifecycle

```mermaid
sequenceDiagram
  participant C as Client
  participant A as Control plane
  participant D as Metadata
  participant N as Storage nodes
  C->>A: GET object
  A->>D: Resolve committed version and locations
  loop Available replica holders
    A->>N: GET immutable version
    N->>N: Snapshot and validate disk bytes
    N-->>A: Verified bytes / error
    A->>A: Compare authoritative checksum
  end
  alt At least R verified copies
    A->>N: Repair missing or corrupt owners if needed
    A-->>C: Verified file with checksum, version and degraded headers
  else Insufficient quorum
    A->>N: Attempt repair from any good source
    A-->>C: 503; client may retry after repair
  end
```

Verified temporary snapshots prevent concurrent fault injection from mutating a response stream. Temporary files are released after streaming or failed operations. Repairs use the same committed version; they never invent a newer version or accept a corrupt source.

## Metadata model

- `objects`: one authoritative current-version pointer per object UUID.
- `object_versions`: immutable name/type/size/checksum/version/timestamp/deleted records.
- `replicas`: per-version physical holder, verification state/time, optional hint destination.
- `cluster_nodes`: configured identity/endpoint, observed state, heartbeat, latency, capacity, usage.
- `cluster_policy`: persistent N/W/R configuration.
- `cluster_events`: durable timestamps, severity, component, node/object IDs, operation type, byte count.

JDBC transactions cover metadata commits and replica catalog replacement. Network I/O is outside database transactions. There is no distributed two-phase commit. A crash after disk acknowledgement and before metadata commit may leave invisible orphan files; no orphan collector is implemented.

## Topology, observability, and security boundaries

The public topology endpoint exposes only node identifiers/states, policy, and object count. Endpoints, checksums, events, payloads, and mutations require authentication. Node endpoints require a shared internal token; the registration host allowlist limits endpoints to explicitly configured hosts. Compose does not publish node ports.

Dashboard gauges use SQL and heartbeat snapshots. Transfer charts aggregate at most the latest 2,000 events into 24 hourly buckets. This is operational visibility, not a benchmark or uptime SLA. Network latency is measured control-plane health-probe latency, not inter-node RTT.

Stop/isolation are node-side data protocol gates with a retained control channel. Nodes do not communicate directly with peers. All actual data movement is coordinator-to-node HTTP. See [DISTRIBUTED_SYSTEMS.md](DISTRIBUTED_SYSTEMS.md) for the precise consistency model.
