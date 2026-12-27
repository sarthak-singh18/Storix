import { useState, useRef, useEffect } from 'react';
import { Search, Download, ArrowDown, Pause, Play, ScrollText } from 'lucide-react';
import { useCluster } from '../ClusterContext';
import { PageHeading, Panel, Badge, Empty } from '../components/UI';
export default function Logs() {
  const { events, streamConnected } = useCluster();
  const [search, setSearch] = useState(''),
    [severity, setSeverity] = useState('all'),
    [component, setComponent] = useState('all'),
    [auto, setAuto] = useState(true);
  const end = useRef<HTMLDivElement>(null);
  const filtered = events
    .filter(
      (e) =>
        (severity === 'all' || e.severity === severity) &&
        (component === 'all' || e.component === component) &&
        `${e.description} ${e.nodeId || ''} ${e.type} ${e.objectId || ''}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .slice()
    .reverse();
  useEffect(() => {
    if (auto) end.current?.scrollIntoView({ block: 'nearest' });
  }, [events, auto]);
  function exportLogs() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(filtered, null, 2)], { type: 'application/json' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'storix-events.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <PageHeading
        eyebrow="EVERY SIGNAL HAS A STORY"
        title="Inside the engine."
        description="Persistent cluster events. Live transport. A complete trail of recent operations."
        actions={
          <button className="button secondary" onClick={exportLogs}>
            <Download size={15} /> Export visible events
          </button>
        }
      />
      <Panel
        title="Cluster event stream"
        sub="Newest events arrive at the bottom. Up to 500 recent events loaded."
        action={
          <span className="stream-indicator">
            <i />
            {streamConnected ? 'SSE connected' : 'Polling fallback'}
          </span>
        }
      >
        <div className="table-toolbar">
          <div className="search-input">
            <Search size={16} />
            <input
              aria-label="Search events"
              placeholder="Search events, nodes, or object IDs…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="table-filters">
            <select
              aria-label="Filter event severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
            >
              <option value="all">All severities</option>
              {['INFO', 'WARN', 'ERROR'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <select
              aria-label="Filter component"
              value={component}
              onChange={(e) => setComponent(e.target.value)}
            >
              <option value="all">All components</option>
              {Array.from(new Set(events.map((e) => e.component)))
                .sort()
                .map((c) => (
                  <option key={c}>{c}</option>
                ))}
            </select>
            <button
              className={`button secondary small ${auto ? 'active-button' : ''}`}
              onClick={() => setAuto(!auto)}
            >
              {auto ? <Pause size={13} /> : <Play size={13} />}Auto-scroll {auto ? 'on' : 'off'}
            </button>
          </div>
        </div>
        <div className="log-viewport">
          <div className="log-table">
            <div className="log-header">
              <span>TIME</span>
              <span>LEVEL</span>
              <span>COMPONENT</span>
              <span>EVENT</span>
              <span>NODE</span>
            </div>
            {filtered.map((e) => (
              <div className="log-row" key={e.id}>
                <time title={e.timestamp}>
                  {new Date(e.timestamp).toLocaleTimeString([], { hour12: false })}
                  <small>{new Date(e.timestamp).toLocaleDateString()}</small>
                </time>
                <Badge state={e.severity} label={e.severity} />
                <code>{e.component}</code>
                <div>
                  <b>{e.type.toLowerCase().replaceAll('_', ' ')}</b>
                  <p>{e.description}</p>
                  {e.objectId && <small>object: {e.objectId}</small>}
                </div>
                <code>{e.nodeId || '—'}</code>
              </div>
            ))}
            {!filtered.length && (
              <Empty
                icon={<ScrollText size={25} />}
                title="Nothing in this view."
                detail="Try another filter, or perform a storage operation."
              />
            )}
            <div ref={end} />
          </div>
        </div>
        <div className="table-footer">
          <span>{filtered.length} matching events</span>
          <button
            className="link-button"
            onClick={() => end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })}
          >
            Jump to latest
            <ArrowDown size={13} />
          </button>
        </div>
      </Panel>
    </>
  );
}
