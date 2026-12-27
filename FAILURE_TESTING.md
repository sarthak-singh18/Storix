# Failure testing and verification

## Automated checks

```powershell
.\mvnw.cmd verify
cd frontend
npm ci
npm test
npm run build
```

Java tests use the production disk engine behind independently controlled loopback HTTP servers, plus a real Spring Boot HTTP API for authentication/upload/download/SSE. This is not a mocked in-memory object store. The separate local launcher starts four complete Spring Boot storage JVMs for process-level smoke tests.

| Area | Evidence |
|---|---|
| Consistent hashing | Stable owners independent of member order; unique physical owners; 64 virtual nodes; only new-owner primary keys move on join |
| Filesystem storage | Bytes survive disk-engine restart; checksum rejection; path validation; logical quota |
| Object lifecycle | Three physical copies; verified read; retained historical versions; stale-writer conflict; tombstone prevents public resurrection |
| Write quorum | Three unavailable nodes yield 503 and no committed object |
| Read quorum | One good copy with R=2 yields 503; restored quorum serves correct bytes |
| Hinted handoff | Stop an owner, replace an object, verify fallback hint bytes, reconnect, replay, and release fallback |
| Corruption/read repair | Alter real replica bytes, read from healthy copies, detect corruption, verify rewritten checksum |
| Scrub | Detect and repair a corrupt disk copy through the shared repair engine |
| Rebalance | Join a new member; compare actual holders to ring owners; graceful removal verifies replacement copies first |
| Authorization | Anonymous denial, valid session login, missing-CSRF denial, viewer mutation denial |
| Concurrent writers | Two simultaneous replacements using the same expected version produce one commit and one conflict |
| Failure detector | A terminated HTTP node transitions through SUSPECT to OFFLINE after three failed probes |
| API and SSE | Multipart HTTP upload, verified HTTP attachment download, checksum header, authenticated event-stream connection |
| Frontend API | CSRF headers, multipart boundary preservation, token refresh after login, quorum errors, proxy errors, empty responses |

## Manual 90-second walkthrough

1. Start the cluster and sign in as administrator.
2. Upload `examples/recovery-notes.md` in Object explorer. Inspect three replica holders and the SHA-256 checksum.
3. In Replication, select the object and identify an actual owner.
4. In Failure laboratory, select that node and stop its data plane. The node becomes OFFLINE. Other owners keep their placement.
5. Download the object. With two healthy copies and R=2, bytes should match the original file; inspect the DOWNLOAD event and degraded header.
6. Upload a new version of the same object while the owner is down. The fourth member should hold a durable hint for the unavailable owner.
7. Restart/recover the failed node. Wait for heartbeat and reconciliation, or press Reconcile replicas. Inspect HINT_REPLAYED and the restored three-owner placement.
8. Select a healthy owner holding the object and inject corruption. This really changes bytes on disk. Until a read/scrub runs, the replica catalog still reflects its last verification, which is intentional.
9. Run integrity scrub. Inspect CORRUPTION_DETECTED and REPLICA_REPAIRED. Download and compare the bytes again.
10. Recover all nodes before finishing. The event stream retains the complete recent experiment history.

When both a node failure and corruption leave fewer than R verified replicas, the read returns 503 even if repair can recover from one good copy. Retry after the repair completes. Storix never serves corrupt bytes to satisfy quorum.

## Real process failure

```sh
docker compose stop node1
# Observe SUSPECT after a failed probe, OFFLINE after three consecutive failures.
docker compose start node1
# Observe RECOVERING, HEALTHY, and background replica reconciliation.
```

The console's Start button only opens an existing process's data gate; it cannot start a terminated container/JVM. For a local process test, stop one managed node process and restart the same JAR with the same node ID, port, directory, and token. Keep the coordinator and other members running.

## Quorum and migration tests

- Stop enough members that fewer than W distinct holders remain. Upload must return 503 and no new metadata head should appear.
- Set N=3, W=3, R=1. A write needs three holders. Hints can use a spare member; account for that when choosing the number of failures.
- Attempt W+R<=N or N greater than membership. The API rejects it and the policy remains unchanged.
- Add a fifth running node and register it. Compare the per-object owner list with physical holders after reconciliation.
- Remove a member with N remaining replacements available. Existing and historical versions must migrate before old copies are released. Removal with fewer than N remaining members fails.
- Restart the complete local cluster without deleting `data/`. Objects, versions, policy, event history, hints, and node simulation modes should persist.

The running-process smoke and persistence checks are repeatable:

```powershell
python scripts/smoke-test.py
# Use --keep to retain its uploaded examples for console inspection.
python scripts/check-persistence.py snapshot
.\scripts\stop-local.ps1
.\scripts\start-local.ps1 -SkipBuild
python scripts/check-persistence.py verify
```

The smoke test also alters a second object's disk replica and waits for the scheduled repair pass, without a manual scrub or download triggering repair. It restores policy and reachable node modes and tombstones only objects it created, unless `--keep` is requested.

## Verification boundaries

Compose syntax can be validated without a running engine via `docker compose config --quiet`. A full image build, container health checks, Nginx proxying, and PostgreSQL deployment require a running Docker daemon. The CI Compose job performs that deployment smoke test. Do not infer a successful Docker run from successful local Java tests. Review the final verification report for what was actually run in the current environment.
