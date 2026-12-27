import { useState, useRef } from 'react';
import { UploadCloud, File, Trash2, ShieldCheck } from 'lucide-react';
import { Modal, Spinner } from './UI';
import { useCluster } from '../ClusterContext';
import { api } from '../api';
import { bytes } from '../utils';
import type { StorageObject } from '../types';
export default function UploadDialog({
  onClose,
  replace,
}: {
  onClose: () => void;
  replace?: StorageObject;
}) {
  const { run, busy, overview } = useCluster();
  const [files, setFiles] = useState<File[]>([]),
    [drag, setDrag] = useState(false),
    [done, setDone] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  function choose(items: FileList | null) {
    if (!items) return;
    setFiles(replace ? Array.from(items).slice(0, 1) : Array.from(items));
    setDone(0);
  }
  async function submit() {
    await run(
      async () => {
        for (let i = 0; i < files.length; i++) {
          if (files[i].size > 268435456) throw new Error(`${files[i].name} exceeds 256 MiB`);
          const body = new FormData();
          body.append('file', files[i]);
          await api(replace ? `/objects/${replace.metadata.id}` : '/objects', {
            method: replace ? 'PUT' : 'POST',
            body,
            headers: replace ? { 'If-Match': `"${replace.metadata.version}"` } : undefined,
          });
          setDone(i + 1);
        }
        onClose();
      },
      replace ? 'New object version committed' : 'Objects uploaded and quorum acknowledged',
    );
  }
  return (
    <Modal
      title={replace ? 'Upload a new version' : 'Give your data a home.'}
      onClose={busy ? () => {} : onClose}
    >
      <p className="modal-description">
        {replace
          ? `Replace ${replace.metadata.name}. The current version is preserved.`
          : 'Files are stored on real nodes and verified before acknowledgement.'}
      </p>
      <div
        className={`upload-dropzone ${drag ? 'dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          choose(e.dataTransfer.files);
        }}
      >
        <UploadCloud size={35} strokeWidth={1.3} />
        <h3>Drop {replace ? 'a file' : 'files'} here</h3>
        <p>
          or{' '}
          <button className="link-button" onClick={() => input.current?.click()} disabled={busy}>
            browse your computer
          </button>
        </p>
        <small>Any file type · up to 256 MiB per object</small>
        <input
          ref={input}
          type="file"
          multiple={!replace}
          onChange={(e) => choose(e.target.files)}
          className="sr-only"
          aria-label="Choose files to upload"
          disabled={busy}
        />
      </div>
      <div className="upload-file-list">
        {files.map((f, i) => (
          <div key={i}>
            <File size={18} />
            <span>
              <b>{f.name}</b>
              <small>{bytes(f.size)}</small>
            </span>
            {i < done ? (
              <ShieldCheck size={16} />
            ) : (
              <button
                className="icon-button"
                aria-label={`Remove ${f.name}`}
                disabled={busy}
                onClick={() => setFiles(files.filter((_, j) => i !== j))}
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="upload-policy">
        <ShieldCheck size={17} />
        <span>
          N={overview?.policy.n} replicas · W={overview?.policy.w} acknowledgements · SHA-256
          verified
        </span>
      </div>
      <div className="modal-actions">
        <button className="button secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button className="button primary" disabled={!files.length || busy} onClick={submit}>
          {busy ? (
            <>
              <Spinner /> Committing {done}/{files.length}…
            </>
          ) : (
            <>
              Upload {files.length || ''} {files.length === 1 ? 'object' : 'objects'}
            </>
          )}
        </button>
      </div>
    </Modal>
  );
}
