import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Upload,
  Search,
  Database,
  FileText,
  FileImage,
  FileCode2,
  FileArchive,
  Download,
  Trash2,
  ArrowUpDown,
  ArrowUpRight,
  FolderOpen,
  ShieldCheck,
} from 'lucide-react';
import { useCluster } from '../ClusterContext';
import { api, downloadObject } from '../api';
import { bytes, ago, short } from '../utils';
import type { StorageObject } from '../types';
import { PageHeading, Panel, Badge, Empty, Modal, Spinner } from '../components/UI';
import UploadDialog from '../components/UploadDialog';
import ObjectDetails from '../components/ObjectDetails';
export default function Objects() {
  const { objects, run, busy, session, overview } = useCluster();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(''),
    [type, setType] = useState('all'),
    [health, setHealth] = useState('all'),
    [upload, setUpload] = useState(false),
    [selected, setSelected] = useState<StorageObject | null>(null),
    [deleting, setDeleting] = useState<StorageObject | null>(null),
    [ascending, setAscending] = useState(false);
  useEffect(() => {
    const id = params.get('object');
    if (id) {
      const object = objects.find((o) => o.metadata.id === id);
      if (object) setSelected(object);
    }
  }, [params, objects]);
  const filtered = objects
    .filter(
      (o) =>
        (o.metadata.name.toLowerCase().includes(search.toLowerCase()) ||
          o.metadata.id.includes(search)) &&
        (health === 'all' || o.health === health) &&
        (type === 'all' || o.metadata.contentType.startsWith(type)),
    )
    .sort((a, b) =>
      ascending
        ? a.metadata.name.localeCompare(b.metadata.name)
        : b.metadata.createdAt.localeCompare(a.metadata.createdAt),
    );
  function close() {
    setSelected(null);
    setParams({}, { replace: true });
  }
  return (
    <>
      <PageHeading
        eyebrow="A PLACE FOR EVERYTHING"
        title="Object explorer"
        description="Every object, its history, and the nodes keeping it safe."
        actions={
          session.role === 'ADMIN' && (
            <button className="button primary" onClick={() => setUpload(true)}>
              <Upload size={16} /> Upload objects
            </button>
          )
        }
      />
      <div className="object-summary">
        <span>
          <Database size={16} />
          <b>{objects.length}</b> objects
        </span>
        <span>
          <FolderOpen size={16} />
          <b>{bytes(overview?.logicalBytes || 0)}</b> logical storage
        </span>
        <span>
          <ShieldCheck size={16} />
          <b>{overview?.policy.n}×</b> target replication
        </span>
      </div>
      <Panel
        title="All objects"
        action={<span className="count-chip">{filtered.length} results</span>}
      >
        <div className="table-toolbar">
          <div className="search-input">
            <Search size={17} />
            <input
              aria-label="Search objects"
              placeholder="Search by name or object ID…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <kbd>/</kbd>
          </div>
          <div className="table-filters">
            <select
              aria-label="Filter object type"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <option value="all">All file types</option>
              <option value="image/">Images</option>
              <option value="text/">Text</option>
              <option value="application/">Applications & archives</option>
              <option value="video/">Video</option>
            </select>
            <select
              aria-label="Filter object health"
              value={health}
              onChange={(e) => setHealth(e.target.value)}
            >
              <option value="all">All statuses</option>
              {['HEALTHY', 'HINTED', 'DEGRADED', 'UNAVAILABLE'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <button
              className="icon-button"
              title="Toggle name / newest sorting"
              aria-label="Toggle sorting"
              onClick={() => setAscending(!ascending)}
            >
              <ArrowUpDown size={16} />
            </button>
          </div>
        </div>
        {filtered.length ? (
          <div className="table-scroll">
            <table className="object-table">
              <thead>
                <tr>
                  <th>Object name</th>
                  <th>Size</th>
                  <th>Replicas</th>
                  <th>Status</th>
                  <th>Added</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((o) => {
                  const v = o.metadata;
                  const Icon = v.contentType.startsWith('image/')
                    ? FileImage
                    : v.contentType.includes('json') || v.contentType.includes('javascript')
                      ? FileCode2
                      : v.contentType.startsWith('text/')
                        ? FileText
                        : v.contentType.includes('zip')
                          ? FileArchive
                          : Database;
                  return (
                    <tr key={v.id}>
                      <td>
                        <button className="object-name" onClick={() => setSelected(o)}>
                          <span className="file-icon">
                            <Icon size={20} />
                          </span>
                          <span>
                            <b>{v.name}</b>
                            <small>
                              {short(v.id)} <i>·</i> v{v.version}
                            </small>
                          </span>
                        </button>
                      </td>
                      <td className="mono">{bytes(v.size)}</td>
                      <td>
                        <div className="replica-dots">
                          {o.replicas.map((r) => (
                            <i
                              key={r.nodeId}
                              className={r.state === 'VERIFIED' ? '' : 'bad'}
                              title={`${r.nodeId}: ${r.state}${r.hintTarget ? ' (hint)' : ''}`}
                            />
                          ))}
                          <span>
                            {o.healthyReplicas}/{overview?.policy.n}
                          </span>
                        </div>
                      </td>
                      <td>
                        <Badge state={o.health} />
                      </td>
                      <td>{ago(v.createdAt)}</td>
                      <td>
                        <div className="row-actions">
                          <button
                            className="icon-button"
                            aria-label={`View details for ${v.name}`}
                            onClick={() => setSelected(o)}
                          >
                            <ArrowUpRight size={16} />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={`Download ${v.name}`}
                            disabled={busy}
                            onClick={() =>
                              run(() => downloadObject(v.id, v.name), 'Object downloaded')
                            }
                          >
                            <Download size={16} />
                          </button>
                          {session.role === 'ADMIN' && (
                            <button
                              className="icon-button danger-hover"
                              aria-label={`Delete ${v.name}`}
                              onClick={() => setDeleting(o)}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            icon={<FolderOpen size={30} />}
            title={objects.length ? 'No matching objects.' : 'Your next object starts here.'}
            detail={
              objects.length
                ? 'Try another name, file type, or health filter.'
                : 'Upload any file. Storix will find its owners and keep the replicas in sync.'
            }
            action={
              !objects.length && session.role === 'ADMIN' ? (
                <button className="button primary small" onClick={() => setUpload(true)}>
                  <Upload size={15} /> Upload your first object
                </button>
              ) : undefined
            }
          />
        )}
        <div className="table-footer">
          <span>
            {filtered.length} of {objects.length} objects
          </span>
          <span>Metadata is persistent · Payloads live on storage nodes</span>
        </div>
      </Panel>
      {upload && <UploadDialog onClose={() => setUpload(false)} />}
      {selected && <ObjectDetails object={selected} onClose={close} />}
      {deleting && (
        <Modal title="Delete this object?" onClose={() => setDeleting(null)}>
          <p className="modal-description">
            <b>{deleting.metadata.name}</b> will be removed from the explorer. A versioned tombstone
            prevents stale replicas from restoring it; retained versions remain on disk.
          </p>
          <div className="modal-actions">
            <button className="button secondary" disabled={busy} onClick={() => setDeleting(null)}>
              Keep object
            </button>
            <button
              className="button danger"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api(`/objects/${deleting.metadata.id}`, {
                    method: 'DELETE',
                    headers: { 'If-Match': `"${deleting.metadata.version}"` },
                  });
                  setDeleting(null);
                }, 'Deletion tombstone committed')
              }
            >
              {busy ? <Spinner /> : <Trash2 size={16} />} Delete object
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
