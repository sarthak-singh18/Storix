import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  HardDrive,
  Database,
  Server,
  ShieldCheck,
  ArrowUpRight,
  Upload,
  ArrowDownToLine,
  Activity,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { useCluster } from '../ClusterContext';
import { PageHeading, Panel, Badge, Empty, TextLink } from '../components/UI';
import ClusterMap from '../components/ClusterMap';
import { bytes, ago } from '../utils';
import UploadDialog from '../components/UploadDialog';
export default function Overview() {
  const { overview: o, objects, events, ring, session, refresh } = useCluster();
  const [upload, setUpload] = useState(false);
  const navigate = useNavigate();
  if (!o) return null;
  const stats = [
    {
      label: 'Physical storage',
      value: bytes(o.usedBytes),
      detail: `of ${bytes(o.capacity)} provisioned`,
      icon: HardDrive,
      tag: `${o.capacity ? ((o.usedBytes / o.capacity) * 100).toFixed(1) : 0}% used`,
    },
    {
      label: 'Objects stored',
      value: o.totalObjects.toLocaleString(),
      detail: `${bytes(o.logicalBytes)} logical data`,
      icon: Database,
      tag: `${o.uploads} uploads`,
    },
    {
      label: 'Active nodes',
      value: `${o.activeNodes}`,
      suffix: `/ ${o.totalNodes}`,
      detail: 'Independent storage processes',
      icon: Server,
      tag: o.offlineNodes ? `${o.offlineNodes} unavailable` : 'All connected',
    },
    {
      label: 'Replication health',
      value: `${o.replicationHealth}%`,
      detail: `${o.policy.n} copies · ${o.policy.n}× target overhead`,
      icon: ShieldCheck,
      tag: o.pendingHints ? `${o.pendingHints} pending hints` : 'Quorum protected',
    },
  ];
  return (
    <>
      <PageHeading
        eyebrow="YOUR STORAGE, IN PERSPECTIVE"
        title="Your data. Everywhere."
        description="A clear view of your distributed storage, down to the last replica."
        actions={
          <>
            <button className="button secondary" onClick={refresh}>
              <RefreshCw size={15} /> Refresh
            </button>
            {session.role === 'ADMIN' && (
              <button className="button primary" onClick={() => setUpload(true)}>
                <Upload size={16} /> Upload object
              </button>
            )}
          </>
        }
      />
      <div className="overview-status">
        <span>
          <span className={`status-dot ${o.status === 'HEALTHY' ? '' : 'warning'}`} />
          {o.status === 'HEALTHY' ? 'All systems operational' : `Cluster ${o.status.toLowerCase()}`}
        </span>
        <span className="mono">
          LOCAL CLUSTER <i>/</i> N{o.policy.n} W{o.policy.w} R{o.policy.r}
        </span>
      </div>
      <div className="stat-grid">
        {stats.map((s) => (
          <div className="stat-card" key={s.label}>
            <div>
              <span>{s.label}</span>
              <s.icon size={17} />
            </div>
            <strong>
              {s.value}
              <small>{s.suffix}</small>
            </strong>
            <p>{s.detail}</p>
            <span className="stat-tag">
              <i />
              {s.tag}
            </span>
          </div>
        ))}
      </div>
      <div className="overview-main-grid">
        <Panel
          title="A cluster in balance."
          sub="Real nodes. Real connections. One resilient system."
          action={<Badge state={o.status} />}
          className="topology-panel"
        >
          <ClusterMap
            nodes={o.nodes}
            ring={ring}
            onSelect={(id) => navigate('/app/nodes?node=' + id)}
          />
          <div className="map-legend">
            <span>
              <i className="legend-dot" />
              Available
            </span>
            <span>
              <i className="legend-dot offline" />
              Unavailable
            </span>
            <span className="mono">{o.totalNodes * 64} virtual positions</span>
            <TextLink to="/app/nodes">Inspect nodes</TextLink>
          </div>
        </Panel>
        <Panel
          title="Storage activity"
          sub="Actual transfer volume over the last 24 hours."
          action={
            <span className="period-chip">
              24 hours
              <ChevronTiny />
            </span>
          }
          className="activity-panel"
        >
          <div className="activity-totals">
            <div>
              <span>
                <i />
                Uploaded
              </span>
              <b>{bytes(o.activity.reduce((s, a) => s + a.uploads, 0))}</b>
            </div>
            <div>
              <span>
                <i className="muted" />
                Downloaded
              </span>
              <b>{bytes(o.activity.reduce((s, a) => s + a.downloads, 0))}</b>
            </div>
          </div>
          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={o.activity} margin={{ top: 12, right: 5, left: -22, bottom: 0 }}>
                <defs>
                  <linearGradient id="upload-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#7e9f76" stopOpacity={0.25} />
                    <stop offset="1" stopColor="#7e9f76" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="3 5" />
                <XAxis
                  dataKey="timestamp"
                  tickFormatter={(v) => new Date(v).toLocaleTimeString([], { hour: '2-digit' })}
                  minTickGap={40}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: 'var(--muted)' }}
                />
                <YAxis
                  tickFormatter={(v) => (v ? bytes(v) : '0')}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: 'var(--muted)' }}
                />
                <Tooltip
                  contentStyle={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                    color: 'var(--text)',
                    fontSize: 12,
                  }}
                  labelFormatter={(v) => new Date(String(v)).toLocaleTimeString()}
                  formatter={(v) => bytes(Number(v))}
                />
                <Area
                  type="monotone"
                  dataKey="uploads"
                  name="Uploaded"
                  stroke="#7e9f76"
                  strokeWidth={2}
                  fill="url(#upload-fill)"
                />
                <Area
                  type="monotone"
                  dataKey="downloads"
                  name="Downloaded"
                  stroke="#b0bbb3"
                  strokeWidth={1.8}
                  fill="transparent"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="activity-footer">
            <div>
              <Upload size={15} />
              <b>{o.uploads}</b> uploads
            </div>
            <div>
              <ArrowDownToLine size={15} />
              <b>{o.downloads}</b> reads
            </div>
            <div>
              <ShieldCheck size={15} />
              <b>{o.repairs}</b> repairs
            </div>
          </div>
          <p className="chart-note">Recent history: up to 2,000 persistent events.</p>
        </Panel>
      </div>
      <div className="overview-bottom-grid">
        <Panel
          title="Your latest objects"
          sub="A home for everything you need to keep."
          action={<TextLink to="/app/objects">View all objects</TextLink>}
        >
          {objects.length ? (
            <div className="compact-object-list">
              {objects.slice(0, 4).map((o) => (
                <Link
                  to="/app/objects?object="
                  key={o.metadata.id}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/app/objects?object=' + o.metadata.id);
                  }}
                >
                  <span className="file-icon">
                    <Database size={18} />
                  </span>
                  <div>
                    <b>{o.metadata.name}</b>
                    <small>
                      {bytes(o.metadata.size)} <i>·</i> {ago(o.metadata.createdAt)}
                    </small>
                  </div>
                  <div className="replica-dots">
                    {o.replicas.map((r) => (
                      <i
                        key={r.nodeId}
                        title={`${r.nodeId}: ${r.state}`}
                        className={r.state === 'VERIFIED' ? '' : 'bad'}
                      />
                    ))}
                  </div>
                  <Badge state={o.health} />
                  <ArrowUpRight size={14} />
                </Link>
              ))}
            </div>
          ) : (
            <Empty
              icon={<Upload size={25} />}
              title="A fresh start for your data."
              detail="Upload your first object to watch replication in action."
              action={
                session.role === 'ADMIN' ? (
                  <button className="button secondary small" onClick={() => setUpload(true)}>
                    Upload an object
                    <ArrowRight size={14} />
                  </button>
                ) : undefined
              }
            />
          )}
        </Panel>
        <Panel
          title="Inside the engine"
          sub="The latest signals from your cluster."
          action={<TextLink to="/app/logs">All events</TextLink>}
        >
          <div className="event-preview">
            {events.slice(0, 4).map((e) => (
              <div key={e.id}>
                <span className={`event-icon ${e.severity === 'ERROR' ? 'bad' : ''}`}>
                  {e.type.includes('REPAIR') ? <ShieldCheck size={15} /> : <Activity size={15} />}
                </span>
                <div>
                  <b>{e.type.toLowerCase().replaceAll('_', ' ')}</b>
                  <p>{e.description}</p>
                </div>
                <time>{ago(e.timestamp)}</time>
              </div>
            ))}
            {!events.length && <p className="muted-text">Waiting for the first cluster event.</p>}
          </div>
        </Panel>
      </div>
      <div className="insight-banner">
        <span className="small-icon">
          <ShieldCheck size={21} />
        </span>
        <div>
          <b>Resilience is worth seeing.</b>
          <p>Introduce a controlled failure and watch your storage recover.</p>
        </div>
        <Link to="/app/laboratory">
          Try the failure laboratory
          <ArrowUpRight size={16} />
        </Link>
      </div>
      {upload && <UploadDialog onClose={() => setUpload(false)} />}
    </>
  );
}
function ChevronTiny() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10">
      <path d="m2 4 3 3 3-3" stroke="currentColor" fill="none" />
    </svg>
  );
}
