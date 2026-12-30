import { useRef, useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { formatFileSize, MEDIA_ACCEPT } from '../utils/files.js';
import { UploadIcon } from './MemoIcons.jsx';

/** Chooses photos and videos, several at once, from a dialog or by dropping them. */
export function MediaDropZone({ limits, onFiles, isFast, onFastChange, isCompact = false, error, disabled = false }) {
  const inputRef = useRef(null);
  const [isOver, setIsOver] = useState(false);

  const give = (fileList) => {
    const files = [...fileList];
    if (files.length > 0) onFiles(files);
  };

  return (
    <div
      className={`media-drop ${isCompact ? 'media-drop--compact' : ''} ${isOver ? 'media-drop--over' : ''} ${error ? 'media-drop--error' : ''}`}
      onDragOver={(event) => {
        event.preventDefault();
        setIsOver(!disabled);
      }}
      onDragLeave={() => setIsOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setIsOver(false);
        if (!disabled) give(event.dataTransfer.files);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        accept={MEDIA_ACCEPT}
        data-testid="media-input"
        onChange={(event) => {
          give(event.target.files);
          event.target.value = ''; // so the same file can be chosen again
        }}
      />
      {!isCompact && <UploadIcon size={28} />}
      <Button variant={isCompact ? 'secondary' : 'lime'} onClick={() => inputRef.current.click()} disabled={disabled}>
        {isCompact ? 'Add photos and videos' : 'Choose photos and videos'}
      </Button>
      <p className="media-drop__hint">
        Photos up to {formatFileSize(limits?.image ?? 25 * 1024 * 1024)}, videos up to {formatFileSize(limits?.video ?? 100 * 1024 * 1024)}.
      </p>
      <label className="upload-quality">
        <input type="checkbox" checked={!isFast} onChange={(event) => onFastChange(!event.target.checked)} disabled={disabled} />
        <span>Keep photos in original quality (slower upload)</span>
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
