import { useEffect, useState } from 'react';
import { Save, ShieldCheck, Info, Network, Server } from 'lucide-react';
import { useCluster } from '../ClusterContext';
import { PageHeading, Panel, Spinner } from '../components/UI';
import { api } from '../api';
export default function Settings() {
  const { overview, run, busy, session } = useCluster();
  const [n, setN] = useState(3),
    [w, setW] = useState(2),
    [r, setR] = useState(2);
  useEffect(() => {
    if (overview) {
      setN(overview.policy.n);
      setW(overview.policy.w);
      setR(overview.policy.r);
    }
  }, [overview?.policy.n, overview?.policy.w, overview?.policy.r]);
  if (!overview) return null;
  const valid = w <= n && r <= n && w + r > n && n <= overview.totalNodes;
  const changed = n !== overview.policy.n || w !== overview.policy.w || r !== overview.policy.r;
  return (
    <>
      <PageHeading
        eyebrow="MAKE YOUR TRADEOFFS EXPLICIT"
        title="A policy for resilience."
        description="Tune durability, availability, and the cost of keeping your data safe."
      />
      <div className="settings-layout">
        <Panel
          title="Replication & quorum"
          sub="Changes persist in metadata and trigger background placement reconciliation."
        >
          <div className="policy-presets">
            {[
              { label: 'Balanced', n: 3, w: 2, r: 2 },
              { label: 'Fast reads', n: 3, w: 3, r: 1 },
              { label: 'Fast writes', n: 3, w: 1, r: 3 },
            ].map((p) => (
              <button
                className={n === p.n && w === p.w && r === p.r ? 'selected' : ''}
                key={p.label}
                disabled={p.n > overview.totalNodes}
                onClick={() => {
                  setN(p.n);
                  setW(p.w);
                  setR(p.r);
                }}
              >
                <b>{p.label}</b>
                <small>
                  {p.n} / {p.w} / {p.r}
                </small>
              </button>
            ))}
          </div>
          <div className="policy-sliders">
            {[
              {
                key: 'N',
                label: 'Replication factor',
                detail: 'Distinct physical nodes holding each object.',
                value: n,
                max: overview.totalNodes,
                set: setN,
              },
              {
                key: 'W',
                label: 'Write quorum',
                detail: 'Disk acknowledgements required before a commit.',
                value: w,
                max: Math.max(n, w),
                set: setW,
              },
              {
                key: 'R',
                label: 'Read quorum',
                detail: 'Verified copies required before serving an object.',
                value: r,
                max: Math.max(n, r),
                set: setR,
              },
            ].map((s) => (
              <div key={s.key}>
                <div>
                  <span className="policy-letter">{s.key}</span>
                  <span>
                    <b>{s.label}</b>
                    <small>{s.detail}</small>
                  </span>
                  <strong>{s.value}</strong>
                </div>
                <input
                  type="range"
                  min="1"
                  max={s.max || 1}
                  value={s.value}
                  aria-label={s.label}
                  onChange={(e) => s.set(Number(e.target.value))}
                />
                <div className="range-bounds">
                  <span>1</span>
                  <span>{s.max}</span>
                </div>
              </div>
            ))}
          </div>
          <div className={`quorum-validation ${valid ? '' : 'invalid'}`}>
            <ShieldCheck size={20} />
            <div>
              <b>{valid ? 'Quorums overlap. Policy is valid.' : 'This policy needs adjustment.'}</b>
              <p>
                {valid
                  ? `W + R = ${w + r} > N = ${n}. Metadata remains authoritative for versions.`
                  : 'Require 1 ≤ W,R ≤ N ≤ registered members, and W + R > N.'}
              </p>
            </div>
          </div>
          <div className="settings-save">
            <span>
              {changed ? 'You have unapplied changes.' : 'Policy matches the running cluster.'}
            </span>
            <button
              className="button primary"
              disabled={!valid || !changed || busy || session.role !== 'ADMIN'}
              onClick={() =>
                run(
                  () =>
                    api('/cluster/config', { method: 'PUT', body: JSON.stringify({ n, w, r }) }),
                  'Replication policy saved; placement reconciliation scheduled',
                )
              }
            >
              {busy ? <Spinner /> : <Save size={15} />} Apply policy
            </button>
          </div>
        </Panel>
        <div className="settings-aside">
          <Panel title="What this means">
            <div className="policy-meaning">
              <div>
                <b>{n}×</b>
                <span>target physical storage cost</span>
              </div>
              <div>
                <b>{Math.max(0, n - w)}</b>
                <span>owner failures tolerated for writes*</span>
              </div>
              <div>
                <b>{Math.max(0, n - r)}</b>
                <span>owner failures tolerated for reads*</span>
              </div>
            </div>
            <p className="policy-footnote">
              *Assumes N replicas exist and surviving copies are healthy. Hinted writes may use
              additional available members.
            </p>
          </Panel>
          <div className="settings-note">
            <Info size={19} />
            <h3>Changing N moves real bytes.</h3>
            <p>
              Existing and historical versions converge to the new ring owners. Old copies are
              retained until every new owner has been verified.
            </p>
          </div>
          <Panel title="Cluster environment">
            <div className="environment-row">
              <Network size={16} />
              <span>Metadata strategy</span>
              <b>Single coordinator</b>
            </div>
            <div className="environment-row">
              <Server size={16} />
              <span>Registered members</span>
              <b>{overview.totalNodes}</b>
            </div>
            <div className="environment-row">
              <ShieldCheck size={16} />
              <span>Integrity</span>
              <b>SHA-256</b>
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
