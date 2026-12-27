import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FlaskConical,
  Power,
  Unplug,
  Fingerprint,
  ShieldCheck,
  Play,
  RotateCcw,
  ArrowUpRight,
  Upload,
  Download,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { useCluster } from '../ClusterContext';
import { PageHeading, Panel, Badge, Spinner, Empty } from '../components/UI';
import { api, downloadObject } from '../api';
import UploadDialog from '../components/UploadDialog';
export default function Laboratory() {
  const { overview, objects, events, maintenance, run, busy, session } = useCluster();
  const [nodeId, setNodeId] = useState(''),
    [objectId, setObjectId] = useState(''),
    [upload, setUpload] = useState(false);
  if (!overview) return null;
  const node = overview.nodes.find((n) => n.id === nodeId) || overview.nodes[0];
  const object = objects.find((o) => o.metadata.id === objectId) || objects[0];
  const admin = session.role === 'ADMIN';
  const scenarios = [
    {
      icon: Power,
      title: 'Stop a node',
      text: 'Reject reads and writes on one node while its control endpoint remains available.',
      label: 'Stop data plane',
      action: () =>
        api('/admin/simulations/node-failure', {
          method: 'POST',
          body: JSON.stringify({ nodeId: node?.id }),
        }),
      disabled: !node,
    },
    {
      icon: Unplug,
      title: 'Cut the connection',
      text: 'Isolate a node from control-plane data traffic. Other nodes continue handling objects.',
      label: 'Isolate node',
      action: () =>
        api('/admin/simulations/partition', {
          method: 'POST',
          body: JSON.stringify({ nodeId: node?.id }),
        }),
      disabled: !node,
    },
    {
      icon: Fingerprint,
      title: 'Introduce a bad byte',
      text: 'Change actual replica bytes on disk. The next read or scrub detects the mismatch.',
      label: 'Corrupt a replica',
      action: () =>
        api('/admin/simulations/corruption', {
          method: 'POST',
          body: JSON.stringify({ nodeId: node?.id, objectId: object?.metadata.id }),
        }),
      disabled: !object || !node || !object.replicas.some((r) => r.nodeId === node.id),
    },
    {
      icon: ShieldCheck,
      title: 'Find it. Fix it.',
      text: 'Hash all retained replicas, reject corruption, and restore placement from verified sources.',
      label: 'Run integrity scrub',
      action: () => api('/integrity/scrub', { method: 'POST' }),
      disabled: false,
    },
  ];
  return (
    <>
      <PageHeading
        eyebrow="A SAFE SPACE FOR BAD DAYS"
        title="Break a little. Learn a lot."
        description="Controlled fault injection against real files and real Java storage processes."
        actions={
          admin && (
            <button
              className="button primary"
              disabled={busy}
              onClick={() =>
                run(
                  () => api('/admin/simulations/recover', { method: 'POST' }),
                  'Reachable nodes restored; integrity pass completed',
                )
              }
            >
              {busy ? <Spinner /> : <RotateCcw size={16} />} Recover all nodes
            </button>
          )
        }
      />
      <div className="lab-notice">
        <FlaskConical size={20} />
        <div>
          <b>This laboratory changes your running cluster.</b>
          <p>
            Stop and isolation are reversible protocol gates. Corruption alters a selected replica
            on disk. A healthy source is required for repair.
          </p>
        </div>
        <span className="mono">ADMIN ONLY</span>
      </div>
      <div className="lab-targets">
        <div>
          <label>Target storage node</label>
          <select
            aria-label="Failure target node"
            value={node?.id || ''}
            onChange={(e) => setNodeId(e.target.value)}
          >
            {overview.nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.id} · {n.state.toLowerCase()}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label>Target object</label>
          <select
            aria-label="Failure target object"
            value={object?.metadata.id || ''}
            onChange={(e) => setObjectId(e.target.value)}
          >
            {!objects.length && <option>No objects yet — upload one first</option>}
            {objects.map((o) => (
              <option key={o.metadata.id} value={o.metadata.id}>
                {o.metadata.name}
              </option>
            ))}
          </select>
        </div>
        {node && <Badge state={node.state} />}
      </div>
      <div className="lab-scenarios">
        {scenarios.map((s, i) => (
          <section key={s.title}>
            <div>
              <span className="lab-icon">
                <s.icon size={24} strokeWidth={1.4} />
              </span>
              <span className="mono">FAULT / 0{i + 1}</span>
            </div>
            <h2>{s.title}</h2>
            <p>{s.text}</p>
            <button
              className={`button ${i === 3 ? 'primary' : 'secondary'}`}
              disabled={busy || s.disabled || !admin}
              onClick={() => run(s.action, s.title + ' — operation completed')}
            >
              {busy ? <Spinner /> : <s.icon size={15} />} {s.label}
              <ArrowUpRight size={14} />
            </button>
            {i === 2 && object && !object.replicas.some((r) => r.nodeId === node?.id) && (
              <small className="form-error">Choose a node holding this object.</small>
            )}
          </section>
        ))}
      </div>
      <div className="lab-workflow">
        <Panel
          title="The resilience walkthrough"
          sub="Use your own objects. Observe each result in the event trail."
        >
          <ol>
            {[
              'Upload an object and inspect its replica owners.',
              'Stop an owner. Upload again and observe quorum and hints.',
              'Download the first object from its healthy replicas.',
              'Corrupt a copy, then scrub to detect and repair it.',
              'Restart the failed node and watch hints return home.',
            ].map((s, i) => (
              <li key={s}>
                <span>0{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
          <div className="lab-workflow-actions">
            {admin && (
              <button className="button secondary small" onClick={() => setUpload(true)}>
                <Upload size={15} /> Upload object
              </button>
            )}
            <button
              className="button secondary small"
              disabled={!object || busy}
              onClick={() =>
                object &&
                run(
                  () => downloadObject(object.metadata.id, object.metadata.name),
                  'Object read with verified quorum',
                )
              }
            >
              <Download size={15} /> Test read
            </button>
            {admin && (
              <button
                className="button primary small"
                disabled={!node || busy}
                onClick={() =>
                  run(
                    () =>
                      api('/admin/simulations/recover', {
                        method: 'POST',
                        body: JSON.stringify({ nodeId: node?.id }),
                      }),
                    'Node reconnected and replicas reconciled',
                  )
                }
              >
                <Play size={15} /> Restart target
              </button>
            )}
          </div>
        </Panel>
        <Panel
          title="Integrity report"
          sub="Results from the actual background and manual repair engine."
        >
          <div className="integrity-stats">
            <div>
              <Fingerprint size={19} />
              <strong>{maintenance?.corruptionEvents ?? 0}</strong>
              <span>mismatches detected</span>
            </div>
            <div>
              <ShieldCheck size={19} />
              <strong>{maintenance?.repairEvents ?? 0}</strong>
              <span>replicas repaired</span>
            </div>
          </div>
          <div className="scrub-progress">
            <span>{maintenance?.running ? 'Integrity pass running' : 'Last integrity pass'}</span>
            <b>
              {maintenance?.processed ?? 0} / {maintenance?.total ?? 0} versions
            </b>
            <div className="storage-meter">
              <i
                style={{
                  width: `${maintenance?.total ? (maintenance.processed / maintenance.total) * 100 : 0}%`,
                }}
              />
            </div>
            <small>
              {maintenance?.lastRun
                ? new Date(maintenance.lastRun).toLocaleString()
                : 'No completed pass yet'}
            </small>
          </div>
          <Link className="text-link" to="/app/replication">
            Inspect replica placement
            <ArrowRight size={15} />
          </Link>
        </Panel>
      </div>
      <Panel
        title="The live experiment trail"
        sub="Operations and consequences, as recorded by the cluster."
        action={
          <span className="live-label">
            <i />
            LIVE
          </span>
        }
      >
        <div className="lab-timeline">
          {events.slice(0, 18).map((e) => (
            <div key={e.id}>
              <span className={`timeline-marker ${e.severity === 'ERROR' ? 'bad' : ''}`}>
                {e.severity === 'ERROR' ? <AlertTriangle size={13} /> : <ShieldCheck size={13} />}
              </span>
              <time>{new Date(e.timestamp).toLocaleTimeString()}</time>
              <Badge state={e.severity} label={e.type.toLowerCase().replaceAll('_', ' ')} />
              <p>{e.description}</p>
              <code>{e.nodeId || 'control'}</code>
            </div>
          ))}
          {!events.length && (
            <Empty
              icon={<FlaskConical size={25} />}
              title="The experiment starts with you."
              detail="Upload a file or run an operation to populate this timeline."
            />
          )}
        </div>
      </Panel>
      {upload && <UploadDialog onClose={() => setUpload(false)} />}
    </>
  );
}
