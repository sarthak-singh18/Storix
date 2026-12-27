# Storix

**Store Anything. Survive Everything.**

An observable distributed object store built on the existing **Java 21 / Spring Boot 4.1.2** application. Four independent storage processes persist real files. A Java control plane coordinates consistent hashing, quorum writes and reads, checksum verification, hinted handoff, repair, and safe placement migration. The React console makes those operations visible.

**Live demo:** [storixsarthak.vercel.app](https://storixsarthak.vercel.app/). The Vercel frontend connects to an isolated temporary Java cluster on the owner's computer; API availability requires that computer and its tunnel to remain running. Ask the owner for viewer access. See [VERCEL_DEPLOYMENT.md](VERCEL_DEPLOYMENT.md) for deployment and restart instructions.

## Run

```sh
docker compose up --build
```

Open **[localhost:3000](http://localhost:3000)**. Backend: [localhost:8080](http://localhost:8080/actuator/health).

| Account | Development password | Access |
|---|---|---|
| `admin` | `storix-local-admin` | Objects, policy, nodes, failure laboratory |
| `viewer` | `storix-local-viewer` | Read-only telemetry and downloads |

Copy `.env.example` to `.env` and change credentials and the internal cluster token before deployment. Compose binds exposed ports to loopback. Storage-node ports and PostgreSQL remain on the Compose network.

**Windows without Docker** — Java 21+ and Node 22.20+:

```powershell
.\scripts\start-local.ps1
# http://localhost:8080 (Java serves the built frontend)
.\scripts\stop-local.ps1
```

**Linux/macOS without Docker**:

```sh
bash scripts/start-local.sh
bash scripts/stop-local.sh
```

Local runs use persistent H2 metadata under `data/`; Compose uses PostgreSQL. Stop with `docker compose down` to preserve volumes. `down -v` removes all stored data.

## What works

- Streamed, disk-spooled uploads up to 256 MiB; verified downloads; immutable object versions; optimistic replacement and deletion; durable tombstones.
- SHA-256 consistent hash ring with 64 virtual nodes per member and N distinct owners.
- Persistent N/W/R settings; overlapping quorums required; HTTP 503 when acknowledgements are insufficient.
- Real HTTP storage nodes, independent disks, capacity accounting, heartbeat probes, suspect/offline detection, reconnection, registration, and verified member removal.
- Hinted bytes on fallback storage nodes, destination metadata in SQL, automatic replay after recovery.
- Checksum validation on node reads **and** coordinator reads, read repair, periodic scrub, background replica reconciliation, and historical-version migration.
- Administrator stop/isolation/corruption/recovery controls, persistent event history, authenticated SSE, and a failure laboratory.
- Landing page with real public topology; responsive light/dark console; object explorer; node inspection; replication workflow; policy controls; live event filtering and export.
- Session authentication, administrator/viewer authorization, CSRF protection for API mutations, and a shared secret for internal node requests.

## Architecture

```mermaid
flowchart LR
  UI[React console / API client] --> API[Spring Boot control plane]
  API --> DB[(PostgreSQL / local H2)]
  API --> Ring[Consistent hash ring]
  API --> Q[Quorum coordinators]
  Q --> N1[Java node 1 / disk]
  Q --> N2[Java node 2 / disk]
  Q --> N3[Java node 3 / disk]
  Q --> N4[Java node 4 / disk]
  Repair[Scrub / handoff / repair / rebalance] --> Q
  DB --> Events[Persistent events / SSE]
  Events --> UI
```

This is a **single metadata coordinator with distributed storage**, not a leaderless Dynamo implementation. Storage nodes fail independently; loss of the coordinator/database interrupts the API. Quorum overlap alone is not a claim of consensus or multi-coordinator linearizability.

## Develop and verify

```powershell
.\mvnw.cmd verify
cd frontend
npm ci
npm test
npm run build
npm run dev
```

Vite proxies `/api` to port 8080. The local launcher starts four full Java node processes on 8091–8094. After building, `scripts/start-local.ps1 -SkipBuild` reuses the artifact. Sample files for the laboratory live in `examples/`. They are ordinary files; no dashboard data is fabricated or pre-seeded by the application.

Tests exercise deterministic placement, real on-disk replicas over separate loopback HTTP endpoints, version conflicts, tombstones, quorum failures, corruption, read repair, scrub, durable hints, recovery, join/removal migration, authenticated HTTP upload/download, CSRF, viewer restrictions, and SSE. See [FAILURE_TESTING.md](FAILURE_TESTING.md).

## Documentation

- [System architecture](SYSTEM_ARCHITECTURE.md)
- [API contracts and examples](API_DOCUMENTATION.md)
- [Distributed systems decisions](DISTRIBUTED_SYSTEMS.md)
- [Deployment and configuration](DEPLOYMENT.md)
- [Vercel domain deployment](VERCEL_DEPLOYMENT.md)
- [Failure testing and verification](FAILURE_TESTING.md)
- [Observed verification results and remaining limits](VERIFICATION.md)
- [In-app field notes](http://localhost:3000/docs)

## Limits worth understanding

This is an engineering project with real distributed storage, not an audited production storage service. It has one metadata coordinator, sequential quorum RPCs, full-inventory reconciliation, and no retention garbage collector. Historical versions, tombstones, and events are retained. Stop/isolation controls are reversible protocol gates; corruption changes real bytes. Arbitrary peer-to-peer network partitions, S3, gossip, Raft, erasure coding, and multi-region replication are not implemented. Back up metadata and node volumes together, terminate TLS at a proxy, and set deployment credentials.

Architectural inspiration: [Athanor](https://github.com/Arjun-Walia/Athanor). Storix is an independent Java implementation with a different metadata strategy and original interface.
