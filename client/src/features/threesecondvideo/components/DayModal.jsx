import { useCallback, useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { LockIcon } from '../../../components/common/Icons.jsx';
import { Modal } from '../../../components/common/Modal.jsx';
import { formatMoment, formatSeconds, isReplaceable, longDate } from '../utils/clips.js';
import { ClipEditor } from './ClipEditor.jsx';
import { ReplaceIcon } from './VideoIcons.jsx';

/** One day: its video, or the way to add one. */
export function DayModal({ date, data, now, onSave, onClose }) {
  const clip = data.clips.find((item) => item.date === date);
  const [isReplacing, setIsReplacing] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const canReplace = clip && isReplaceable(clip, now);
  const showsEditor = clip ? isReplacing : data.canAdd;
  // While a video is sent, only its own Cancel button ends it
  const close = useCallback(() => !isBusy && onClose(), [isBusy, onClose]);

  return (
    <Modal isOpen onClose={close} title={longDate(date)} subtitle={String(data.year)} size="md" closeOnBackdrop={!showsEditor} className="tsv-day">
      {showsEditor ? (
        <ClipEditor
          date={date}
          data={data}
          isReplacing={Boolean(clip)}
          onSave={onSave}
          onSaved={() => setIsReplacing(false)}
          onCancel={clip && (() => setIsReplacing(false))}
          onBusyChange={setIsBusy}
        />
      ) : clip ? (
        <div className="tsv-step">
          <div className={`tsv-screen ${data.frame === 'PORTRAIT' ? 'tsv-screen--portrait' : ''}`}>
            <video key={clip.uploadedAt} src={clip.urls.video} poster={clip.urls.thumb} controls loop playsInline autoPlay aria-label={`Video of ${longDate(date)}`} />
          </div>
          <dl className="tsv-facts">
            <div>
              <dt>Uploaded</dt>
              <dd>{formatMoment(clip.uploadedAt)}</dd>
            </div>
            <div>
              <dt>Length</dt>
              <dd>{formatSeconds(clip.duration)}</dd>
            </div>
          </dl>
          {canReplace ? (
            <div className="tsv-replace">
              <p>You can replace it until {formatMoment(clip.replaceableUntil)}. Then it is locked for good.</p>
              <Button variant="secondary" onClick={() => setIsReplacing(true)}>
                <ReplaceIcon />
                Replace Video
              </Button>
            </div>
          ) : (
            <p className="tsv-locked">
              <LockIcon size={16} />
              Locked. This video stays as it is.
            </p>
          )}
        </div>
      ) : (
        <p>There is no video for this day.</p>
      )}
    </Modal>
  );
}
