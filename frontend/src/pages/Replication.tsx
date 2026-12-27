import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  GitBranch,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  Database,
  Check,
  Clock,
  Settings2,
} from 'lucide-react';
import { useCluster } from '../ClusterContext';
import { PageHeading, Panel, Badge, Empty, Spinner } from '../components/UI';
import ClusterMap from '../components/ClusterMap';
import { api } from '../api';
import { bytes, healthy } from '../utils';
export default function Replication() {
  const { objects, overview, ring, run, busy, session, events, maintenance } = useCluster();
  const [selected, setSelected] = useState('');
  if (!overview) return null;
  const p = overview.policy;
  const object = objects.find((o) => o.metadata.id === selected) || objects[0];
  return (
    <>
      <PageHeading
        eyebrow="DURABILITY, MADE VISIBLE"
        title="The life of a replica."
        description="Follow placement, acknowledgements, and the path back to consistency."
        actions={
          <>
            <Link className="button secondary" to="/app/settings">
              <Settings2 size={15} /> Configure quorum
            </Link>
            {session.role === 'ADMIN' && (
              <button
                className="button primary"
                disabled={busy}
                onClick={() =>
                  run(
                    () => api('/replication/repair', { method: 'POST' }),
                    'Placement reconciliation finished',
                  )
                }
              >
                {busy ? <Spinner /> : <RefreshCw size={15} />} Reconcile replicas
              </button>
            )}
          </>
        }
      />
      <div className="quorum-summary">
        <div>
          <span>N</span>
          <strong>{p.n}</strong>
          <p>copies per object</p>
        </div>
        <div>
          <span>W</span>
          <strong>{p.w}</strong>
          <p>write acknowledgements</p>
        </div>
        <div>
          <span>R</span>
          <strong>{p.r}</strong>
          <p>verified read copies</p>
        </div>
        <div className="quorum-rule">
          <ShieldCheck size={23} />
          <b>Overlapping quorums</b>
          <p>
            W + R = {p.w + p.r} &gt; N = {p.n}
          </p>
          <small>{p.n}× target storage cost</small>
        </div>
      </div>
      {!object ? (
        <Panel title="Replica workflow">
          <Empty
            icon={<GitBranch size={30} />}
            title="First, give the ring an object."
            detail="Upload a file to see its actual owners, replica acknowledgements, and repair history."
            action={
              <Link className="button primary small" to="/app/objects">
                Open object explorer
                <ArrowRight size={15} />
              </Link>
            }
          />
        </Panel>
      ) : (
        <>
          <div className="replication-selector">
            <span>
              <Database size={18} /> Inspect an object
            </span>
            <select
              aria-label="Select object for replication"
              value={object.metadata.id}
              onChange={(e) => setSelected(e.target.value)}
            >
              {objects.map((o) => (
                <option value={o.metadata.id} key={o.metadata.id}>
                  {o.metadata.name} · v{o.metadata.version}
                </option>
              ))}
            </select>
            <Badge state={object.health} />
          </div>
          <div className="replication-layout">
            <Panel
              title="Ownership & replica topology"
              sub={`SHA-256 ring position · ${bytes(object.metadata.size)} · v${object.metadata.version}`}
            >
              <ClusterMap nodes={overview.nodes} ring={ring} object={object} />
              <div className="map-legend">
                <span>
                  <i className="legend-dot" />
                  Ring owner highlighted
                </span>
                <span>{object.healthyReplicas} verified available copies</span>
              </div>
            </Panel>
            <Panel title="The write path" sub="Committed metadata and current replica state.">
              <div className="write-path">
                <div className="write-path-step">
                  <span>01</span>
                  <div>
                    <h3>Object request committed</h3>
                    <p>{object.metadata.name}</p>
                    <code>
                      v{object.metadata.version} / {object.metadata.id.slice(0, 8)}
                    </code>
                  </div>
                  <Check size={17} />
                </div>
                <div className="write-path-step">
                  <span>02</span>
                  <div>
                    <h3>Owners selected by the ring</h3>
                    <p>{object.owners.join(' → ')}</p>
                    <small>{p.n} distinct physical members</small>
                  </div>
                  <GitBranch size={17} />
                </div>
                <div className="write-path-step">
                  <span>03</span>
                  <div>
                    <h3>Quorum policy</h3>
                    <p>W={p.w} acknowledgements required to commit</p>
                    <small>R={p.r} verified copies required to read</small>
                  </div>
                  <ShieldCheck size={17} />
                </div>
              </div>
              <div className="replication-copy-list">
                {object.replicas.map((r) => {
                  const n = overview.nodes.find((n) => n.id === r.nodeId);
                  return (
                    <div key={r.nodeId}>
                      <span
                        className={
                          r.state === 'VERIFIED' && n && healthy(n.state)
                            ? 'copy-check'
                            : 'copy-pending'
                        }
                      >
                        {r.state === 'VERIFIED' && n && healthy(n.state) ? (
                          <Check size={14} />
                        ) : (
                          <Clock size={14} />
                        )}
                      </span>
                      <div>
                        <b>{r.nodeId}</b>
                        <small>
                          {r.hintTarget
                            ? `Hint for ${r.hintTarget}`
                            : object.owners.includes(r.nodeId)
                              ? 'Ring owner'
                              : 'Previous owner'}
                        </small>
                      </div>
                      <Badge state={n && !healthy(n.state) ? n.state : r.state} />
                    </div>
                  );
                })}
              </div>
            </Panel>
          </div>
          <Panel
            title="Object event trail"
            sub="Actual writes, integrity checks, and repair operations for this object."
          >
            <div className="object-event-trail">
              {events
                .filter((e) => e.objectId === object.metadata.id)
                .slice(0, 10)
                .map((e) => (
                  <div key={e.id}>
                    <time>{new Date(e.timestamp).toLocaleTimeString()}</time>
                    <Badge state={e.severity} label={e.component} />
                    <span>{e.description}</span>
                    <code>{e.nodeId || 'control'}</code>
                  </div>
                ))}
            </div>
          </Panel>
        </>
      )}
      <div className="maintenance-summary">
        <RefreshCw size={16} />
        <span>
          Reconciliation:{' '}
          {maintenance?.running
            ? `${maintenance.processed}/${maintenance.total} versions processed`
            : maintenance?.lastRun
              ? `last completed ${new Date(maintenance.lastRun).toLocaleTimeString()}`
              : 'waiting for first pass'}
        </span>
        <span>Old copies are retained until every new owner verifies the bytes.</span>
      </div>
    </>
  );
}
