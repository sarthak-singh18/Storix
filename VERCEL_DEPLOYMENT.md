# Publish at storixsarthak.vercel.app

The intended public URL is **https://storixsarthak.vercel.app**. Preparation is committed as source; a successful remote deployment is not implied by these files.

## Deployment layout

```text
Browser -> storixsarthak.vercel.app (Vercel React frontend)
        -> /api/* same-origin HTTPS proxy -> Java control plane
                                           -> PostgreSQL
                                           -> four independent Java nodes with persistent disks
```

Vercel can run HTTP containers, but its container Functions scale down, and its daemon beta does not provide persistent storage or inbound traffic. Vercel Drives currently target Sandbox mounts. Storix's independent filesystem replicas therefore need a persistent backend host. This preserves the existing Java implementation; no operations are simulated in the frontend.

## Vercel project configuration

Connect the Vercel account owning this domain and select the existing project. Link `sarthak-singh18/Storix`, branch `main`, with the **repository root** as Root Directory. Do not select `frontend/`, because the deployment configuration and build-output generator live at the repository root.

`vercel.json` selects a custom build:

1. Install frontend dependencies using the committed lockfile.
2. Type-check and build the React frontend.
3. Generate `.vercel/output` with static files, SPA deep-link routing, and an external API proxy.

Set these Vercel build environment variables:

| Variable | Value |
|---|---|
| `STORIX_API_ORIGIN` | The actual public HTTPS origin of the running Java control plane; no path, query, or embedded credentials |
| `STORIX_PUBLIC_ORIGIN` | `https://storixsarthak.vercel.app` (also the generator's default) |

The build deliberately fails if the API origin is missing, local/private, unencrypted, or points back at the frontend. A public landing page alone is not a deployed storage system.

All API methods retain `/api/*` on the public Vercel domain. Session cookies, CSRF requests, downloads, and event-stream traffic use the same browser origin. `/internal/*` is not forwarded. API responses are not publicly cached. Only static hashed assets receive immutable caching.

## Backend deployment requirements

Run the existing Docker services on a host with durable volumes, or map them to a provider's independent container services and volumes. Expose only the control plane through HTTPS; keep storage-node endpoints and PostgreSQL private. No hosting account, billable resources, or backend URL is created by the Vercel build script.

Use `SPRING_PROFILES_ACTIVE=production` for the control plane and `node,production` for storage nodes. Production startup requires distinct non-development credentials:

- `STORIX_ADMIN_PASSWORD`: at least 16 characters.
- `STORIX_VIEWER_PASSWORD`: at least 16 characters, different from the administrator password.
- `STORIX_CLUSTER_TOKEN`: at least 32 characters and identical across the control plane and nodes.

Set these as private runtime variables in the backend host, never as browser `VITE_*` variables. Set the database JDBC configuration, node endpoints, node host allowlist, node identities, and independent persistent storage paths as documented in [DEPLOYMENT.md](DEPLOYMENT.md).

The production profile uses secure HttpOnly session cookies, SameSite=Lax, and forwarded-header handling for the trusted HTTPS proxy. The sign-in page shows local credential hints only when the backend confirms the default local setup. Share viewer access for read-only visitors; administrator access also permits uploads, deletes, and fault injection.

## Verify before sharing

### Temporary backend on this Windows computer

When explicitly selected, `scripts/start-public-demo.ps1` creates a separate cluster at port 8180 with four nodes on 8191–8194. It uses isolated metadata/disks under `.local-cluster/public-demo`, fresh deployment credentials, and only the examples seeded by `scripts/seed-public-demo.py`. It does not publish the objects in the normal local development cluster.

The official Cloudflare quick-tunnel executable must be present under `.local-cluster/tools/cloudflared.exe`. The tunnel's actual public origin is written to `.local-cluster/public-demo/origin.txt`. Administrator and viewer credentials are kept in an ignored file whose inherited Windows ACL is removed and whose access is restricted to the current user.

```powershell
.\scripts\start-public-demo.ps1 -SkipBuild
python scripts/seed-public-demo.py
# Build and deploy the Vercel frontend using the returned API origin.
.\scripts\stop-public-demo.ps1
```

Keep the computer awake and connected. The tunnel hostname changes on restart, so update `STORIX_API_ORIGIN` and redeploy the frontend afterward. Quick Tunnels do not support SSE; the existing six-second dashboard polling remains available. Share only viewer credentials publicly. This is a temporary presentation link, not an always-on cloud storage deployment.

`scripts/vercel-release.py` supports publishing a verified, prebuilt frontend through the Vercel API when Vercel's GitHub login connection is not configured. Its manifest contains only frontend assets and routing configuration, never local credentials or object data.

1. Confirm the backend health check and all four node heartbeats.
2. Set `STORIX_API_ORIGIN` to that backend's actual HTTPS origin in Vercel.
3. Deploy and retain the requested `storixsarthak.vercel.app` alias.
4. Check `/`, `/docs`, `/app`, and `/api/v1/public/topology` on the public domain.
5. Verify sign-in, an actual upload/download, SHA-256, live events, and viewer restrictions through Vercel.
6. Confirm data survives a backend redeployment before calling the link persistent.

Local checks:

```powershell
node --test scripts/vercel-config.test.mjs
.\mvnw.cmd test
cd frontend
npm test
npm run build
```

The routing tests use example hostnames to verify configuration generation only. They do not claim a working hosted backend or successful remote deployment. Remote upload size, proxy timeouts, and event-stream behavior must be verified against the selected hosting plans.

References: [Vercel build output](https://vercel.com/docs/build-output-api), [route configuration](https://vercel.com/docs/build-output-api/configuration), [container runtime](https://vercel.com/docs/functions/runtimes/container), [daemon limits](https://vercel.com/docs/daemons#what-does-the-daemons-beta-support), [Drives](https://vercel.com/docs/drives).
