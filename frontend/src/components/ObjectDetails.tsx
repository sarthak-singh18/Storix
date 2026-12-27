import { useEffect, useState } from 'react';
import { Download, Copy, Check, Upload, History, Database, GitBranch } from 'lucide-react';
import { useCluster } from '../ClusterContext';
import { api, downloadObject } from '../api';
import type { StorageObject, ObjectMetadata } from '../types';
import { bytes, ago } from '../utils';
import { Modal, Badge } from './UI';
import UploadDialog from './UploadDialog';
export default function ObjectDetails({
  object,
  onClose,
}: {
  object: StorageObject;
  onClose: () => void;
}) {
  const { run, session, objects } = useCluster();
  const current = objects.find((o) => o.metadata.id === object.metadata.id) || object;
  const v = current.metadata;
  const [versions, setVersions] = useState<ObjectMetadata[]>([]),
    [copied, setCopied] = useState(false),
    [replace, setReplace] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    api<ObjectMetadata[]>(`/objects/${v.id}/versions`)
      .then(setVersions)
      .catch((e) => setError(e.message));
  }, [v.id, v.version]);
  if (replace) return <UploadDialog replace={current} onClose={() => setReplace(false)} />;
  return (
    <Modal title={v.name} onClose={onClose} wide>
      <div className="object-details-summary">
        <span className="large-file-icon">
          <Database size={30} />
        </span>
        <div>
          <Badge state={current.health} />
          <p>
            {bytes(v.size)} · {v.contentType}
          </p>
        </div>
        <button
          className="button primary small"
          onClick={() => run(() => downloadObject(v.id, v.name), 'Object downloaded')}
        >
          <Download size={15} /> Download
        </button>
      </div>
      <div className="detail-grid">
        <div>
          <label>Object identifier</label>
          <code>{v.id}</code>
        </div>
        <div>
          <label>Current version</label>
          <b>v{v.version}</b>
        </div>
        <div>
          <label>Created</label>
          <b>{new Date(v.createdAt).toLocaleString()}</b>
        </div>
        <div>
          <label>Verified replicas</label>
          <b>{current.healthyReplicas} physical nodes</b>
        </div>
      </div>
      <div className="checksum-box">
        <span>SHA-256 CHECKSUM</span>
        <div>
          <code>{v.checksum}</code>
          <button
            className="icon-button"
            aria-label="Copy checksum"
            onClick={() => {
              navigator.clipboard.writeText(v.checksum).then(() => setCopied(true));
            }}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
          </button>
        </div>
      </div>
      <h3 className="detail-section-title">
        <GitBranch size={16} /> Replica placement
      </h3>
      <div className="replica-location-list">
        {current.replicas.map((r) => (
          <div key={r.nodeId}>
            <span className="node-mini">{r.nodeId}</span>
            <Badge state={r.state} />
            <span>
              {r.hintTarget
                ? `Hint for ${r.hintTarget}`
                : current.owners.includes(r.nodeId)
                  ? 'Ring owner'
                  : 'Previous owner'}
            </span>
            <small>{r.verifiedAt ? `Verified ${ago(r.verifiedAt)}` : 'Not yet verified'}</small>
          </div>
        ))}
      </div>
      <h3 className="detail-section-title">
        <History size={16} /> Version history
      </h3>
      {error && <p className="form-error">{error}</p>}
      <div className="version-list">
        {versions.map((version) => (
          <div key={version.version}>
            <b>v{version.version}</b>
            <span>
              {bytes(version.size)} · {ago(version.createdAt)}
            </span>
            <small>{version.version === v.version ? 'Current' : 'Retained'}</small>
            <button
              className="icon-button"
              aria-label={`Download version ${version.version}`}
              onClick={() => run(() => downloadObject(v.id, version.name, version.version))}
            >
              <Download size={15} />
            </button>
          </div>
        ))}
      </div>
      <div className="modal-actions">
        <button className="button secondary" onClick={onClose}>
          Close
        </button>
        {session.role === 'ADMIN' && (
          <button className="button primary" onClick={() => setReplace(true)}>
            <Upload size={15} /> Upload new version
          </button>
        )}
      </div>
    </Modal>
  );
}
