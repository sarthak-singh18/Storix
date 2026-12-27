import { Link } from 'react-router-dom';
import { ArrowUpRight, Terminal, Network, ShieldCheck, BookOpen } from 'lucide-react';
import { Logo } from '../components/UI';
export default function Docs() {
  return (
    <div className="docs-page">
      <header className="landing-nav">
        <Logo />
        <Link className="button primary small" to="/app">
          Open console
          <ArrowUpRight size={15} />
        </Link>
      </header>
      <main>
        <span className="eyebrow">STORIX / FIELD NOTES</span>
        <h1>Understand the engine.</h1>
        <p className="docs-lead">
          A practical guide to a Java object store that makes replication, failure, and recovery
          visible.
        </p>
        <section>
          <h2>
            <Terminal size={22} /> Start your cluster
          </h2>
          <pre>docker compose up --build</pre>
          <p>
            Open <a href="http://localhost:3000">localhost:3000</a>. Sign in with{' '}
            <code>admin / storix-local-admin</code>. Override credentials and the cluster token
            using <code>.env</code> before deployment. A read-only viewer account is also available.
          </p>
          <p>
            Without Docker, build the frontend with <code>cd frontend; npm ci; npm run build</code>,
            then from the repository root run <code>.\scripts\start-local.ps1</code> on Windows. The
            Java control plane serves the built frontend at port 8080.
          </p>
        </section>
        <section>
          <h2>
            <Network size={22} /> How a request travels
          </h2>
          <div className="docs-flow">
            <b>Browser / API client</b>
            <span>→</span>
            <b>Java control plane</b>
            <span>→</span>
            <b>N independent storage nodes</b>
          </div>
          <p>
            The control plane hashes an object’s UUID onto a ring with 64 virtual positions per
            member. The next N distinct physical nodes own the object. Uploads are spooled to disk,
            checksummed, and streamed over authenticated HTTP to the owners.
          </p>
          <p>
            Metadata commits after W distinct storage nodes acknowledge. Unavailable owners can be
            represented by hints: actual bytes on a fallback node, with the pending destination
            recorded in the database. Reads require R matching, verified copies of the committed
            version.
          </p>
        </section>
        <section>
          <h2>
            <ShieldCheck size={22} /> Consistency and recovery
          </h2>
          <p>
            Storix uses a single authoritative metadata coordinator and monotonically increasing
            per-object versions. Replacements and deletes require the current version through{' '}
            <code>If-Match</code>. Concurrent stale writers receive HTTP 409. This provides
            serialized metadata updates without pretending to implement leaderless consensus.
          </p>
          <p>
            Reads and scrubs verify SHA-256 before trusting bytes. A healthy copy can repair corrupt
            or missing replicas. Reconciliation follows ring membership and copies retained versions
            to new owners. Old copies are released only after all target owners verify their
            replicas.
          </p>
          <p>
            Admin stop and isolation are controlled data-plane gates in independently running Java
            nodes. They preserve the control channel so the console can recover them. Use{' '}
            <code>docker compose stop node1</code> to test an actual process failure.
          </p>
        </section>
        <section>
          <h2>
            <BookOpen size={22} /> API essentials
          </h2>
          <div className="docs-api">
            {[
              ['POST', '/api/v1/objects', 'Multipart upload using the file field'],
              ['GET', '/api/v1/objects/{id}', 'Download verified bytes; optional ?version='],
              ['PUT', '/api/v1/objects/{id}', 'Multipart replacement with If-Match'],
              ['DELETE', '/api/v1/objects/{id}', 'Commit a tombstone with If-Match'],
              ['GET', '/api/v1/cluster/overview', 'Live metrics, nodes, and activity'],
              ['PUT', '/api/v1/cluster/config', 'Persist N/W/R; require W + R > N'],
              ['POST', '/api/v1/integrity/scrub', 'Verify and repair retained versions'],
              ['GET', '/api/v1/events/stream', 'Authenticated Server-Sent Events'],
            ].map(([method, path, description]) => (
              <div key={method + path}>
                <code>{method}</code>
                <b>{path}</b>
                <span>{description}</span>
              </div>
            ))}
          </div>
          <p>
            API mutations require an administrator session and a CSRF token. Fetch{' '}
            <code>/api/v1/auth/session</code>, send the returned token as <code>X-CSRF-TOKEN</code>,
            and keep the session cookie. Log in by posting form-encoded username and password to{' '}
            <code>/api/v1/auth/login</code>, then fetch a fresh token.
          </p>
        </section>
        <section className="docs-limits">
          <h2>Know the boundaries.</h2>
          <p>
            This is an educational distributed storage implementation with real independent storage
            processes. The control plane and metadata database are single points of failure. It does
            not implement S3, gossip, Raft, multi-coordinator writes, erasure coding, or arbitrary
            peer-to-peer partitions. TLS is expected at a deployment proxy.
          </p>
          <p>
            Uploads are limited to 256 MiB. Quorum RPCs are sequential. Retained versions and
            tombstones need a future retention policy. Reconciliation scans the full version
            inventory. Database state is persistent; node capacity reports are refreshed by
            heartbeat. Transfer charts cover at most the latest 2,000 events.
          </p>
          <p>
            The repository includes README.md, SYSTEM_ARCHITECTURE.md, API_DOCUMENTATION.md,
            DISTRIBUTED_SYSTEMS.md, DEPLOYMENT.md, and FAILURE_TESTING.md with diagrams, examples,
            tests, and operational limits.
          </p>
        </section>
        <Link className="button primary" to="/app">
          See the system for yourself
          <ArrowUpRight size={16} />
        </Link>
      </main>
      <footer className="landing-footer">
        <Logo />
        <span>Store Anything. Survive Everything.</span>
        <Link to="/">Back to home</Link>
      </footer>
    </div>
  );
}
