import { useRef, useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { Modal } from '../../../components/common/Modal.jsx';
import { Textarea } from '../../../components/common/Textarea.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { parseApiError } from '../../../utils/error-handler.js';
import { AUDIO_ACCEPT, getAudioFileError } from '../utils/files.js';
import { AudioIcon } from './MemoIcons.jsx';

const MAX_NOTE_LENGTH = 2000;

/**
 * Note and audio of one photo or video. Audio is saved as soon as it is chosen; the note is saved
 * with the button. `manage` adds the options of the edit page: { isCover, onUseAsCover, onRemove }.
 */
export function MediaDetailsModal({ media, title, limits, actions, manage, onClose }) {
  const { toast } = useToast();
  const audioInputRef = useRef(null);
  const [note, setNote] = useState(media.note);
  const [audioError, setAudioError] = useState(null);
  const [busy, setBusy] = useState(null); // 'note' | 'audio' | 'remove-audio' | 'cover'
  const [progress, setProgress] = useState(0);

  /** Runs one change at a time and reports a failure. Returns whether it worked. */
  const run = async (name, change) => {
    setBusy(name);
    try {
      await change();
      return true;
    } catch (error) {
      toast.error(parseApiError(error).message);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const handleSave = async () => {
    if (note.trim() === media.note) onClose();
    else if (await run('note', () => actions.saveNote(media.id, note.trim()))) onClose();
  };

  const handleAudio = async (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    const error = getAudioFileError(file, limits);
    setAudioError(error);
    setProgress(0);
    if (!error) await run('audio', () => actions.saveAudio(media.id, file, { onProgress: setProgress }));
  };

  return (
    <Modal
      isOpen
      title={title}
      className="media-details"
      closeOnBackdrop={false}
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={Boolean(busy)}>
            Cancel
          </Button>
          <Button onClick={handleSave} isLoading={busy === 'note'} disabled={Boolean(busy)}>
            Save
          </Button>
        </>
      }
    >
      <div className="media-details__content">
        {manage && <img className="media-details__preview" src={media.urls.thumb} alt="" />}

        <Textarea
          label="Note (optional)"
          name="note"
          rows={3}
          value={note}
          maxLength={MAX_NOTE_LENGTH}
          placeholder="What do you remember about this moment?"
          onChange={(event) => setNote(event.target.value)}
        />

        <section className="media-details__audio" aria-label="Audio">
          <p className="form-label">Audio (optional)</p>
          {media.audio && (
            <>
              <p className="media-viewer__audio-name">
                <AudioIcon size={16} />
                <span>{media.audio.originalFileName || 'Audio'}</span>
              </p>
              <audio src={media.audio.url} controls preload="none" />
            </>
          )}
          <input ref={audioInputRef} type="file" hidden accept={AUDIO_ACCEPT} onChange={handleAudio} data-testid="audio-input" />
          <div className="memo-actions">
            <Button variant="secondary" onClick={() => audioInputRef.current.click()} disabled={Boolean(busy)}>
              {media.audio ? 'Replace audio' : 'Add audio'}
            </Button>
            {media.audio && (
              <Button
                variant="ghost"
                disabled={Boolean(busy)}
                onClick={() => run('remove-audio', () => actions.removeAudio(media.id))}
              >
                Remove audio
              </Button>
            )}
          </div>
          {busy === 'audio' && <progress className="upload-tile__progress" value={progress} max="1" aria-label="Audio upload" />}
          {audioError ? (
            <p className="form-error" role="alert">
              {audioError}
            </p>
          ) : (
            <p className="form-hint">MP3, M4A or AAC. Saved as soon as you choose it.</p>
          )}
        </section>

        {manage && (
          <section className="memo-actions media-details__manage" aria-label="Manage">
            {media.mediaType === 'image' && (
              <Button
                variant="secondary"
                disabled={manage.isCover || Boolean(busy)}
                onClick={() => run('cover', manage.onUseAsCover)}
              >
                {manage.isCover ? 'This is the cover' : 'Use as cover'}
              </Button>
            )}
            <Button variant="danger" onClick={manage.onRemove} disabled={Boolean(busy)}>
              Remove from memory
            </Button>
          </section>
        )}
      </div>
    </Modal>
  );
}
