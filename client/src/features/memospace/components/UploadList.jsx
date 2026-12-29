import { useEffect, useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { CheckIcon, CloseIcon } from '../../../components/common/Icons.jsx';
import { useIsOnline } from '../hooks/useUploadQueue.js';
import { getPhotoPreview } from '../utils/files.js';
import { PhotosIcon, PlayIcon } from './MemoIcons.jsx';

function Preview({ item }) {
  const [url, setUrl] = useState(null);
  const { file, kind } = item;

  useEffect(() => {
    let isCurrent = true;
    let objectUrl;
    if (kind === 'video') {
      objectUrl = URL.createObjectURL(file);
      setUrl(`${objectUrl}#t=0.1`); // the fragment makes phones show a frame instead of nothing
    } else {
      getPhotoPreview(file).then((preview) => {
        if (isCurrent) setUrl(preview);
        else if (preview) URL.revokeObjectURL(preview);
        objectUrl = preview;
      });
    }
    return () => {
      isCurrent = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file, kind]);

  if (!url) return <PhotosIcon size={26} />;
  return kind === 'video' ? <video src={url} muted playsInline preload="metadata" aria-hidden="true" /> : <img src={url} alt="" />;
}

const STATUS_TEXT = { saving: 'Saving', done: 'Uploaded', failed: 'Failed' };

/**
 * Chosen files with their own progress.
 * `cover` is optional: { id, onChange } lets a photo be marked as the cover before the upload.
 */
export function UploadList({ items, isStarted, cover, onRemove, onRetry }) {
  const isOnline = useIsOnline();
  if (items.length === 0) return null;
  const failed = items.filter((item) => item.status === 'failed').length;
  const done = items.filter((item) => item.status === 'done').length;
  const firstPhotoId = items.find((item) => item.kind === 'image')?.id;
  const coverId = cover && (cover.id ?? firstPhotoId);

  return (
    <div className="upload-list">
      {isStarted && (
        <p className="upload-list__summary" role="status">
          {done} of {items.length} uploaded{failed > 0 && `, ${failed} failed`}
        </p>
      )}
      {!isOnline && (
        <div className="alert alert--warning" role="alert">
          <p>You are offline. Uploads can be retried when the connection is back.</p>
        </div>
      )}
      {isStarted && failed > 0 && (
        <div className="alert alert--error upload-list__failed" role="alert">
          <p>
            {failed === 1 ? 'One file was not uploaded.' : `${failed} files were not uploaded.`} Finished files are saved and will not be sent
            again.
          </p>
          <Button size="sm" variant="secondary" onClick={onRetry} disabled={!isOnline}>
            Retry failed
          </Button>
        </div>
      )}
      <ul className="upload-grid">
        {items.map((item) => (
          <li key={item.id} className={`upload-tile upload-tile--${item.status}`}>
            <div className="upload-tile__preview">
              <Preview item={item} />
              {item.kind === 'video' && (
                <span className="media-badge media-badge--corner">
                  <PlayIcon size={14} />
                </span>
              )}
              {item.id === coverId && <span className="media-badge media-badge--cover">Cover</span>}
              {item.status === 'done' ? (
                <span className="media-badge media-badge--done">
                  <CheckIcon size={16} />
                </span>
              ) : (
                <button type="button" className="upload-tile__remove" onClick={() => onRemove(item.id)} aria-label={`Remove ${item.file.name}`}>
                  <CloseIcon size={16} />
                </button>
              )}
            </div>
            {isStarted && item.status !== 'queued' && (
              <progress className="upload-tile__progress" value={item.progress} max="1" aria-label={`Upload of ${item.file.name}`} />
            )}
            <p className="upload-tile__name" title={item.file.name}>
              {item.file.name}
            </p>
            {isStarted && (
              <p className="upload-tile__status">
                {STATUS_TEXT[item.status] || (item.status === 'uploading' ? `${Math.round(item.progress * 100)}%` : 'Waiting')}
              </p>
            )}
            {item.error && <p className="upload-tile__error">{item.error}</p>}
            {cover && !isStarted && item.kind === 'image' && item.id !== coverId && (
              <button type="button" className="upload-tile__cover" onClick={() => cover.onChange(item.id)}>
                Use as cover
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Files that were refused before the upload, with the reason. */
export function RejectedFiles({ files, onDismiss }) {
  if (files.length === 0) return null;
  return (
    <div className="alert alert--error rejected-files" role="alert">
      <ul>
        {files.map((file, index) => (
          <li key={`${file.name}-${index}`}>
            <strong>{file.name}</strong>: {file.error}
          </li>
        ))}
      </ul>
      <Button size="sm" variant="secondary" onClick={onDismiss}>
        Dismiss
      </Button>
    </div>
  );
}
