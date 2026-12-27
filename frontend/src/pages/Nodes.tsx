import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Server,
  Plus,
  Power,
  Play,
  ArrowUpRight,
  HardDrive,
  Network,
  Clock,
  Trash2,
  ShieldCheck,
} from 'lucide-react';
import { useCluster } from '../ClusterContext';
import { PageHeading, Panel, Badge, Modal, Spinner } from '../components/UI';
import ClusterMap from '../components/ClusterMap';
import { api } from '../api';
import { bytes, ago, healthy } from '../utils';
import type { StorageNode } from '../types';
export default function Nodes() {
  const { overview, objects, ring, run, busy, session, events } = useCluster();
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(null),
    [register, setRegister] = useState(false),
    [id, setId] = useState('stx-05'),
    [endpoint, setEndpoint] = useState('http://localhost:8095'),
    [removing, setRemoving] = useState(false);
  useEffect(() => {
    const id = params.get('node');
    if (id) setSelected(id);
  }, [params]);
  if (!overview) return null;
  const node = overview.nodes.find((n) => n.id === selected);
  const admin = session.role === 'ADMIN';
  const nodeReplicas = (n: StorageNode) =>
    objects.flatMap((o) => o.replicas).filter((r) => r.nodeId === n.id).length;
  return (
    <>
      <PageHeading
        eyebrow="INDEPENDENT, CONNECTED, RESILIENT"
        title="Storage nodes"
        description="Each node is its own Java process, filesystem, and failure boundary."
        actions={
          admin && (
            <button className="button primary" onClick={() => setRegister(true)}>
              <Plus size={16} /> Register node
            </button>
          )
        }
      />
      <div className="nodes-layout">
        <Panel
          title="The placement ring"
          sub={`${ring?.virtualNodesPerNode || 64} virtual positions per member. Select a node to inspect it.`}
          action={<span className="count-chip">{overview.totalNodes} members</span>}
        >
          <ClusterMap nodes={overview.nodes} ring={ring} onSelect={setSelected} />
          <div className="map-legend">
            <span>
              <i className="legend-dot" /> Available
            </span>
            <span>
              <i className="legend-dot offline" /> Unavailable
            </span>
            <span>Heartbeat every 5 seconds</span>
          </div>
        </Panel>
        <div className="node-stack">
          {overview.nodes.map((n) => (
            <button
              className={`node-card ${selected === n.id ? 'selected' : ''}`}
              key={n.id}
              onClick={() => setSelected(n.id)}
            >
              <div className="node-card-top">
                <span className="small-icon">
                  <Server size={20} />
                </span>
                <div>
                  <h3>{n.id}</h3>
                  <small>{n.endpoint}</small>
                </div>
                <Badge state={n.state} />
                <ArrowUpRight size={16} />
              </div>
              <div className="node-storage-line">
                <span>
                  {bytes(n.usedBytes)} <small>/ {bytes(n.capacity)}</small>
                </span>
                <b>{n.capacity ? ((n.usedBytes / n.capacity) * 100).toFixed(1) : 0}%</b>
              </div>
              <div className="storage-meter">
                <i
                  style={{
                    width: `${Math.min(100, n.capacity ? (n.usedBytes / n.capacity) * 100 : 0)}%`,
                  }}
                />
              </div>
              <div className="node-card-foot">
                <span>
                  <HardDrive size={12} />
                  {nodeReplicas(n)} current copies
                </span>
                <span>
                  <Clock size={12} />
                  {n.latency} ms probe
                </span>
                <span>{ago(n.heartbeat)}</span>
              </div>
            </button>
          ))}
        </div>
      </div>
      <div className="insight-banner">
        <span className="small-icon">
          <Network size={22} />
        </span>
        <div>
          <b>Membership changes. Ownership follows.</b>
          <p>
            New members trigger placement reconciliation. Removing a member first verifies
            replacement replicas.
          </p>
        </div>
        <span className="mono">CONSISTENT HASHING</span>
      </div>
      {node && !removing && (
        <Modal
          title={node.id + ' / node details'}
          onClose={() => {
            setSelected(null);
            setParams({}, { replace: true });
          }}
          wide
        >
          <div className="node-detail-header">
            <span className="large-file-icon">
              <Server size={30} />
            </span>
            <div>
              <code>{node.endpoint}</code>
              <p>
                <Badge state={node.state} />
              </p>
            </div>
          </div>
          <div className="detail-grid">
            <div>
              <label>Capacity</label>
              <b>{bytes(node.capacity)}</b>
            </div>
            <div>
              <label>Physical bytes used</label>
              <b>{bytes(node.usedBytes)}</b>
            </div>
            <div>
              <label>Last heartbeat</label>
              <b>{node.heartbeat ? new Date(node.heartbeat).toLocaleString() : 'Not received'}</b>
            </div>
            <div>
              <label>Probe latency / missed probes</label>
              <b>
                {node.latency} ms / {node.failures}
              </b>
            </div>
          </div>
          <h3 className="detail-section-title">
            <ShieldCheck size={16} /> Current object replicas
          </h3>
          <div className="replica-location-list">
            {objects
              .filter((o) => o.replicas.some((r) => r.nodeId === node.id))
              .map((o) => (
                <div key={o.metadata.id}>
                  <b>{o.metadata.name}</b>
                  <span>v{o.metadata.version}</span>
                  <Badge state={o.replicas.find((r) => r.nodeId === node.id)!.state} />
                  <small>{bytes(o.metadata.size)}</small>
                </div>
              ))}
            {!nodeReplicas(node) && (
              <p className="muted-text">No current object replicas on this member.</p>
            )}
          </div>
          <h3 className="detail-section-title">Recent node activity</h3>
          <div className="node-event-list">
            {events
              .filter((e) => e.nodeId === node.id)
              .slice(0, 5)
              .map((e) => (
                <div key={e.id}>
                  <span>{e.description}</span>
                  <small>{ago(e.timestamp)}</small>
                </div>
              ))}
          </div>
          {admin && (
            <div className="modal-actions">
              <button
                className="button secondary danger-hover"
                disabled={busy}
                onClick={() => setRemoving(true)}
              >
                <Trash2 size={15} /> Remove member
              </button>
              <button
                className={`button ${healthy(node.state) ? 'danger' : 'primary'}`}
                disabled={busy}
                onClick={() =>
                  run(
                    () =>
                      api(`/nodes/${node.id}/${healthy(node.state) ? 'stop' : 'start'}`, {
                        method: 'POST',
                      }),
                    healthy(node.state)
                      ? 'Node data plane stopped'
                      : 'Node restarted; recovery scheduled',
                  )
                }
              >
                {busy ? (
                  <Spinner />
                ) : healthy(node.state) ? (
                  <Power size={15} />
                ) : (
                  <Play size={15} />
                )}{' '}
                {healthy(node.state) ? 'Stop node' : 'Start node'}
              </button>
            </div>
          )}
        </Modal>
      )}
      {register && (
        <Modal title="Register a storage node" onClose={() => setRegister(false)}>
          <p className="modal-description">
            Start an independent Storix node process first, then connect its endpoint. The host must
            be in STORIX_ALLOWED_NODE_HOSTS.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await api('/nodes', { method: 'POST', body: JSON.stringify({ id, endpoint }) });
                setRegister(false);
              }, 'Node registered; rebalancing scheduled');
            }}
          >
            <label>
              Node identifier
              <input
                value={id}
                onChange={(e) => setId(e.target.value)}
                pattern="[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}"
                required
              />
            </label>
            <label>
              HTTP endpoint
              <input
                type="url"
                value={endpoint}
                onChange={(e) => setEndpoint(e.target.value)}
                required
              />
            </label>
            <div className="modal-actions">
              <button type="button" className="button secondary" onClick={() => setRegister(false)}>
                Cancel
              </button>
              <button className="button primary" disabled={busy}>
                {busy ? <Spinner /> : <Plus size={15} />} Register node
              </button>
            </div>
          </form>
        </Modal>
      )}
      {node && removing && (
        <Modal title="Migrate and remove member?" onClose={() => setRemoving(false)}>
          <p className="modal-description">
            Storix will move every retained version to its new ring owners. Removal succeeds only
            after replacement copies are verified. At least N members must remain.
          </p>
          <div className="modal-actions">
            <button className="button secondary" onClick={() => setRemoving(false)}>
              Cancel
            </button>
            <button
              className="button danger"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api(`/nodes/${node.id}`, { method: 'DELETE' });
                  setRemoving(false);
                  setSelected(null);
                  setParams({});
                }, 'Member removed after verified migration')
              }
            >
              {busy ? <Spinner /> : <Trash2 size={15} />} Migrate & remove
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
