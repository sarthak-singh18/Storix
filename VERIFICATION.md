# Verification report

Completed in the existing Storix repository on 27 December 2026. The original Java 21 target, Spring Boot 4.1.2, Maven wrapper, and `/hello` behavior were preserved. Verification used the installed JDK 25 with Java 21 compilation target and Node 22.20.

| Check | Observed result |
|---|---|
| Maven `verify` | Passed: 18 tests, zero failures/errors; executable JAR packaged |
| Frontend `npm test` | Passed: 7 tests across 2 files |
| Frontend `npm run build` | Passed: TypeScript checking and Vite production build |
| `npm audit --audit-level=moderate` | Passed: zero reported vulnerabilities in the installed dependency tree |
| `docker compose config --quiet` | Passed: Compose configuration validates |
| Python smoke/persistence scripts | Compile and execute successfully using the standard library |
| PowerShell launch/stop scripts | Actual executable resolution, loopback listeners, health waiting, PID/start-time tracking, and stop behavior verified |
| Repository whitespace check | `git diff --check` passed |

## Real process verification

The local launcher started **four complete Spring Boot storage JVMs** and one Java control-plane JVM. These are independent HTTP servers, not the integration suite's lightweight node adapters. Every node used its own persistent directory. The control plane used file-backed H2 metadata.

`scripts/smoke-test.py` demonstrated:

1. Authenticated multipart upload, three physical replica acknowledgements, verified download, and matching SHA-256.
2. A stopped owner, successful replacement under W=2, a real fallback hint on another disk, and degraded reads.
3. Actual byte corruption, exclusion of the bad copy, and automatic read repair.
4. Node recovery, hint delivery to the intended owner, and fallback release after verification.
5. W=3 with only two available holders: HTTP 503 and no committed object.
6. Background detection and repair of a separate corrupt replica **without** a read or manual scrub triggering the repair.

A storage JVM was then actually terminated. The coordinator observed HEALTHY → SUSPECT → OFFLINE. Restarting the processes produced RECOVERING → HEALTHY.

`scripts/check-persistence.py` verified that two retained example objects, their historical version metadata, payload checksums, replication policy, and recorded event IDs survived a complete process restart. Disposable objects created by the second smoke run were tombstoned; the two example objects retained by the initial `--keep` run remain available for inspecting the console.

The Windows launcher was corrected during verification to bypass Oracle's `javapath` wrapper, which otherwise leaves child JVMs running when only the wrapper is stopped. Processes now execute the resolved JVM directly. A separate runtime JAR avoids locking Maven's build output while the cluster runs.

## Browser verification

Observed in the live application:

- Landing page with actual four-member topology.
- Administrator session login and live overview metrics.
- Object search, metadata, SHA-256, replica locations, and retained versions.
- Node inventory, capacity, probe latency, and heartbeat timestamps.
- Replica workflow and current ownership.
- Failure-laboratory isolation action, changed backend node state, live event, and successful recovery.
- Quorum configuration controls and validation state.
- Filtered persistent event history with authenticated live updates.
- Light and dark themes, a 390×844 mobile layout, and mobile navigation.
- No browser warning/error logs observed during these checks.

## Public deployment verification

The public frontend was deployed to [storixsarthak.vercel.app](https://storixsarthak.vercel.app/) on Vercel. The production deployment reached `READY`. It proxies API requests through a temporary Cloudflare tunnel to a separate four-node Java demo cluster with its own metadata, disks, random production credentials, and sample objects. The normal local development cluster remains separate.

Deployment preparation passed 22 Java tests, 7 frontend tests, 6 deployment-routing tests, and the frontend production build. The production profile rejects default credentials and sets secure session cookies. No administrator credentials or internal cluster token were included in the frontend release or committed to Git.

`python scripts/check-public-site.py` passed against the actual public HTTPS origin:

- Public landing and SPA deep links returned HTML; topology reported four healthy nodes.
- Internal node routes returned 404, and unauthenticated object access returned 401.
- Viewer login, fresh CSRF token, checksum-verified downloads, and three-replica response headers succeeded; an administrator-only mutation returned 403.
- An administrator uploaded a disposable multipart object with three acknowledgements, downloaded the correct bytes, deleted it with an optimistic version condition, and confirmed its tombstone and event history.

Browser verification also confirmed viewer login and the live dashboard with the two seeded objects, four healthy nodes, and complete replication. This temporary backend requires the owner's computer and tunnel to remain running. The Vercel release was uploaded through the deployment API; automatic deployments from GitHub require adding the account's GitHub login connection in Vercel.

## Remaining verification limits

The Docker CLI is installed, but the Docker daemon is unavailable in this environment. **No successful Docker image build, container startup, Nginx container run, or PostgreSQL deployment is claimed.** The complete Compose configuration, Dockerfiles, persistent volumes, health checks, proxy configuration, and CI deployment smoke job are provided. Local multi-process verification uses H2 as the documented metadata equivalent.

This is not a production certification, security audit, load benchmark, or proof of high availability for the metadata coordinator. Arbitrary peer-to-peer partitions, multi-coordinator consensus, S3, gossip, erasure coding, retention garbage collection, and automated backups are not implemented. See [DISTRIBUTED_SYSTEMS.md](DISTRIBUTED_SYSTEMS.md) for the exact guarantees and limits.
