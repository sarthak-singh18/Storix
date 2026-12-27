# Distributed systems decisions

## Placement and movement

Storix hashes `nodeId:virtualIndex` with SHA-256 and uses the first 64 bits as an unsigned ring position. Every member contributes 64 positions. An object UUID maps to a point; walking clockwise yields N distinct physical members. Node list order does not affect placement. Temporary failure does not remove a member, avoiding unnecessary ring churn.

Joining or explicitly removing a member changes ownership. The repair engine reconciles every retained version to the new owner set. Copies on previous owners and hint holders are removed only after every new owner has acknowledged and independently verified the bytes. Failed removal restores membership; partially migrated extra copies remain usable. Reconciliation is serialized and bounded by node RPC timeouts, but not rate-limited by bandwidth.

## Quorums

Defaults: **N=3, W=2, R=2**, four storage nodes. Policy validation requires:

```text
1 <= W <= N <= registered member count
1 <= R <= N
W + R > N
```

Writes require W acknowledgements from distinct physical holders, including fallback hint holders. With a missing owner, a fourth healthy member can hold the third copy. Reads consult recorded locations and accept only bytes matching the committed metadata checksum. At least R verified copies must be observed for that read. Corrupt, missing, offline, or isolated replicas do not acknowledge reads. If only one good copy is found, repair may run, but the original read still returns 503 when R=2; retry after repair.

`N-W` and `N-R` are simplified owner-failure budgets only when N healthy replicas exist. Hint holders, incomplete replication, capacity failures, and corruption affect actual availability. Increasing N does not synchronously guarantee more durable replicas; inspect convergence first.

**Quorum overlap is not a consensus protocol.** In Storix, the authoritative database and a single coordinator serialize metadata. Sloppy/hinted quorums do not independently prove overlapping physical read/write sets. The metadata head and expected checksum keep reads on the committed version, and insufficient copies cause unavailability rather than stale-data fallback.

## Versions, conflicts, and tombstones

Object IDs are UUIDs. A successful mutation increments that object's version by one under the coordinator mutex. New writes commit version 1. Replacement and deletion require `If-Match: "currentVersion"`; absent/stale values return 409. The loser of concurrent updates must fetch the current head and retry explicitly. This is optimistic concurrency with a single writer authority, not last-writer-wins, vector clocks, or automatic sibling merging.

Historical versions and physical payloads are retained. A deletion commits a new version with `deleted=true` and an empty payload. Tombstones remain authoritative in SQL; node files are immutable version-addressed payloads rather than autonomous object heads. Public download rejects a deleted object's head, including requests for its retained historical payloads. Deletion never silently resurrects an old version during repair. There is no restore API or retention garbage collector yet.

## Hinted handoff

If a selected owner cannot receive a write:

1. Record a missing owner in the proposed replica catalog.
2. Select an available non-owner physical member not already holding the version.
3. Store real bytes on that member and record its intended destination in `hint_target`.
4. Commit the hint metadata with the object only if the overall write reaches W.
5. Reconciliation verifies the hint copy and sends it to the owner when it returns.
6. After every current owner verifies its replica, remove the fallback disk copy and hint metadata; record `HINT_REPLAYED`.

Hint bytes survive holder restarts. Hint routing metadata survives coordinator restarts in SQL. Loss of the database loses authoritative version/location/hint information; node disks alone do not rebuild the control plane.

## Failure detection and recovery

Heartbeats use authenticated HTTP every five seconds. The first failed probe marks **SUSPECT**; three consecutive failed probes mark **OFFLINE**. A newly observed return transitions through **RECOVERING**, then **HEALTHY** on a successful subsequent probe. A controlled isolated node reports **DEGRADED** and refuses data I/O. Administrative stop marks **OFFLINE** immediately.

These are coordinator observations, not gossip or a perfect failure detector. `RECOVERING` means the transport has returned; it does not promise every replica is already restored. Object replication health is displayed separately. Actual process termination is supported operationally through Docker or the local launcher; the dashboard cannot restart an externally killed JVM.

## Integrity and convergence

Nodes save per-version SHA-256 sidecars and validate a temporary snapshot before returning bytes. The coordinator hashes returned bytes again and compares to authoritative metadata. Read repair and periodic/manual integrity passes restore corrupt/missing owners from a valid source. Every repair is verified after writing. If no valid source remains, no guessed data is written and repair records a blocked event.

The 15-second maintenance pass currently verifies full inventories as part of placement reconciliation; a separate 60-second scrub records explicit integrity-pass events. This redundant scanning favors a clear, testable small-cluster implementation over scale. Retained historical versions and tombstones are included.

## Deliberate limits

- Single coordinator and SQL metadata database: not highly available without further architecture.
- Node-side stop and isolation are reversible simulations of data unavailability, not OS process termination or arbitrary pairwise network partitions.
- Sequential transfer RPCs and global mutation serialization limit throughput. No measured performance claims are made.
- Acknowledged data files are forced before atomic rename. Sidecar/directory durability is not a fully audited crash-consistent filesystem protocol.
- No transactional coupling of disk state, event publication, and SQL. Uncommitted/orphan replicas may remain after crashes or failed cleanup.
- No S3 compatibility, gossip, Raft, vector clocks, Merkle trees, erasure coding, per-tenant isolation, encryption-at-rest service, object retention, or backup automation.
- Capacity is a configured logical quota, not a host filesystem free-space reservation. Historical versions and temporary files consume additional disk.
- A complete pass scans all versions; events and tombstones are retained without pruning. Suitable for a small educational cluster, not millions of objects.
