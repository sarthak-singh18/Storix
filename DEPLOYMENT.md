# Deployment

## Docker Compose

Prerequisites: a running Docker engine, Docker Compose v2, ports 3000/8080, and enough memory for five JVMs, PostgreSQL, and Nginx (roughly 2 GiB available is a reasonable development starting point; not a benchmark).

```sh
cp .env.example .env
# Change deployment credentials in .env.
docker compose config --quiet
docker compose up --build
```

The frontend is at [localhost:3000](http://localhost:3000). Backend health is at [localhost:8080/actuator/health](http://localhost:8080/actuator/health). Node ports are internal; the token-authenticated node protocol is not published. Compose waits for database/node health before starting the backend, then waits for backend health before starting Nginx.

```sh
docker compose ps
docker compose logs -f backend node1
docker compose stop node1       # a real process failure
docker compose start node1      # process recovery; heartbeat notices it
docker compose down            # preserve all data volumes
```

**`docker compose down -v` permanently removes cluster metadata and node volumes.** It is not needed for normal shutdown. Metadata and object disks must be backed up together; no automated backup/restore procedure is implemented.

The Java image is built with Maven and Java 21, then runs under an unprivileged account. Each node receives a distinct persistent volume. PostgreSQL persists control metadata. The frontend uses a multi-stage Node build and Nginx, with same-origin API proxying and SSE buffering disabled.

## Local development on Windows

Java 21+ (this workspace also supports JDK 25), Node 22.20+, npm, and the committed Maven wrapper are required.

```powershell
.\scripts\start-local.ps1
# Four independent storage JVMs: 8091–8094
# Java coordinator and built frontend: 8080
.\scripts\stop-local.ps1
```

Build once and reuse:

```powershell
.\mvnw.cmd verify
cd frontend
npm ci
npm test
npm run build
cd ..
.\scripts\start-local.ps1 -SkipBuild
```

The launcher rejects occupied ports, resolves the actual JVM executable (bypassing Oracle launcher wrappers), records only processes it starts, and opens no visible helper windows. `stop-local.ps1` verifies recorded process start times before stopping them. A separate runtime JAR under `.local-cluster/` prevents running Java processes from locking the Maven build artifact on Windows. Logs live in `.local-cluster/`; persistent metadata and node disks live in `data/`. H2 file metadata is the local equivalent of Compose's PostgreSQL deployment.

For hot reload, leave Java running and execute `npm run dev` in `frontend`, then open the Vite URL (normally localhost:5173). Requests under `/api` proxy to port 8080.

## Local development on Linux/macOS

```sh
bash scripts/start-local.sh
# First invocation builds frontend and Java.
bash scripts/stop-local.sh
# Reuse builds: bash scripts/start-local.sh --skip-build
```

## Configuration

| Environment variable | Default / meaning |
|---|---|
| `PORT` | 8080 |
| `SPRING_PROFILES_ACTIVE` | `node` for storage role; otherwise control plane |
| `STORIX_ADMIN_USER` | admin |
| `STORIX_ADMIN_PASSWORD` | storix-local-admin; change before exposure |
| `STORIX_VIEWER_PASSWORD` | storix-local-viewer; change before exposure |
| `STORIX_CLUSTER_TOKEN` | shared node-transport secret; all members must match |
| `STORIX_NODE_ID` | unique configured member ID |
| `STORIX_NODE_DIR` | independent writable directory per node |
| `STORIX_NODE_CAPACITY` | 10737418240 bytes logical quota |
| `STORIX_NODES` | comma-separated `id=http://host:port` seed membership on an empty database |
| `STORIX_ALLOWED_NODE_HOSTS` | localhost, 127.0.0.1, node1–node5 |
| `DATABASE_URL` | local H2 file; Compose supplies PostgreSQL JDBC URL |
| `DATABASE_USER` / `DATABASE_PASSWORD` | JDBC credentials |
| `STORIX_HEARTBEAT_DELAY` | 5000 ms |
| `STORIX_MAINTENANCE_DELAY` | 15000 ms |
| `STORIX_SCRUB_DELAY` | 60000 ms |

Compose loads `.env`; the standalone Java launchers inherit actual environment variables and do not parse `.env`. Set `$env:STORIX_ADMIN_PASSWORD=...` in PowerShell or export variables in a shell for local overrides. The node profile uses an unused in-memory datasource and skips control-plane SQL schema initialization.

Membership persists in SQL. Changing `STORIX_NODES` after initialization does not replace persisted membership. Use the console/API to register and remove members. N/W/R persists in SQL. External PostgreSQL can be used for local runs by setting JDBC environment variables before starting.

## Add a fifth local member

```powershell
java -jar target/storix-0.0.1-SNAPSHOT.jar --spring.profiles.active=node `
  --server.port=8095 --storix.node-id=stx-05 --storix.node-dir=./data/stx-05
```

In the console, register `stx-05` with endpoint `http://localhost:8095`. Keep its token consistent with the coordinator. Reconciliation moves only versions whose desired ownership changed. For a fifth Compose member, add a service with the same node template and a separate volume, then register its internal endpoint.

## Deployment boundaries

Set credentials, restrict network access, terminate TLS at a reverse proxy, configure secure session cookies behind HTTPS, and keep internal node traffic on a trusted network. This project has no secret manager integration, audit certification, account lockout, or distributed coordinator failover. Spring Security protects sessions and unsafe requests; it does not make the whole storage service production-audited.

See [Spring Security CSRF guidance](https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html) and [Compose startup ordering](https://docs.docker.com/compose/how-tos/startup-order/).
