import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { SegmentedFilter } from '../../../components/common/FilterControl/index.js';
import { useToast } from '../../../context/ToastContext.jsx';
import { firstPart, formatSeconds, formatSize, FRAMES, MAX_CLIP_SECONDS, needsTrimming, shortDate } from '../utils/clips.js';
import { canRecord, readDuration } from '../utils/media.js';
import { ClipPreview } from './ClipPreview.jsx';
import { CameraIcon, GalleryIcon } from './VideoIcons.jsx';
import { VideoRecorder } from './VideoRecorder.jsx';
import { VideoTrimmer } from './VideoTrimmer.jsx';

/**
 * From nothing to a saved clip: record or choose a video, pick its three seconds, look at it, save.
 * @param {{ date: string, data: object, isReplacing: boolean, onSave: Function, onSaved: () => void, onCancel?: () => void,
 *   onBusyChange: (isBusy: boolean) => void }} props
 */
export function ClipEditor({ date, data, isReplacing, onSave, onSaved, onCancel, onBusyChange }) {
  const { toast } = useToast();
  const [step, setStep] = useState('source'); // source, recorder, reading, review
  const [frame, setFrame] = useState(data.frame || 'LANDSCAPE');
  const [video, setVideo] = useState(null); // { file, url, duration, isRecording }
  const [part, setPart] = useState(null);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(null); // share of the video that is sent, null when not saving
  const inputRef = useRef(null);
  const uploadRef = useRef(null);
  const selection = useRef(0);

  const url = video?.url;
  useEffect(() => () => url && URL.revokeObjectURL(url), [url]);
  useEffect(() => () => uploadRef.current?.abort(), []);

  const open = async (file, isRecording = false) => {
    setError('');
    if (file.size > data.maxUploadBytes) return setError(`This video has ${formatSize(file.size)}. Up to ${formatSize(data.maxUploadBytes)} can be sent, so shorten it on your device first.`);
    const current = (selection.current += 1);
    setStep('reading');
    const nextUrl = URL.createObjectURL(file);
    const duration = await readDuration(nextUrl);
    if (selection.current !== current) return URL.revokeObjectURL(nextUrl);
    setVideo({ file, url: nextUrl, duration, isRecording });
    setPart(duration === null ? { start: 0, end: MAX_CLIP_SECONDS } : firstPart(duration));
    return setStep('review');
  };

  const startOver = () => {
    selection.current += 1;
    setVideo(null);
    setError('');
    setStep('source');
  };

  const save = async () => {
    setError('');
    setProgress(0);
    onBusyChange(true);
    uploadRef.current = new AbortController();
    try {
      // A clip that is shorter than half a second would be refused, although it is the whole video
      const duration = Math.max(0.5, Number((part.end - part.start).toFixed(2)));
      await onSave(date, { file: video.file, start: part.start, duration, frame, isReplacing }, { onProgress: setProgress, signal: uploadRef.current.signal });
      toast.success(isReplacing ? `The video of ${shortDate(date)} was replaced` : `${shortDate(date)} is saved`);
      onBusyChange(false);
      onSaved();
    } catch (failure) {
      onBusyChange(false);
      setProgress(null);
      if (!failure.isCanceled) setError(failure.message);
    }
  };

  if (step === 'recorder') return <VideoRecorder frame={frame} onRecorded={(file) => open(file, true)} onBack={startOver} />;

  if (step === 'reading') {
    return (
      <div className="tsv-step tsv-step--wait" role="status">
        <span className="spinner spinner--md" aria-hidden="true" />
        <p>Opening your video…</p>
      </div>
    );
  }

  if (step === 'review') {
    const isSaving = progress !== null;
    const isSent = isSaving && progress >= 1;
    const isTrimming = needsTrimming(video.duration);
    return (
      <div className="tsv-step">
        {video.duration === null ? (
          <p className="tsv-hint">This browser cannot show this kind of video, so there is no preview. Its first {MAX_CLIP_SECONDS} seconds will be saved.</p>
        ) : isTrimming && !isSaving && !video.isRecording ? (
          <VideoTrimmer url={video.url} duration={video.duration} part={part} frame={frame} onChange={setPart} />
        ) : (
          <>
            <ClipPreview url={video.url} part={part} frame={frame} />
            {!isSaving && <p className="tsv-hint">{formatSeconds(part.end - part.start)}. This is how it will look in your film.</p>}
          </>
        )}
        {error && <p className="tsv-error" role="alert">{error}</p>}
        {isSaving ? (
          <div className="tsv-saving" role="status">
            <div className="tsv-bar">
              <span style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <p>{isSent ? 'Almost there. Your clip is being made…' : `Sending ${Math.round(progress * 100)}%`}</p>
            {!isSent && (
              <Button variant="ghost" size="sm" onClick={() => uploadRef.current.abort()}>
                Cancel
              </Button>
            )}
          </div>
        ) : (
          <div className="tsv-actions">
            <Button variant="ghost" onClick={video.isRecording ? () => { startOver(); setStep('recorder'); } : startOver}>
              {video.isRecording ? 'Record again' : 'Choose another'}
            </Button>
            <Button onClick={save}>{isReplacing ? 'Replace video' : 'Save video'}</Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="tsv-step">
      {!data.frame && (
        <div className="tsv-shape">
          <p>
            <strong>Shape of your {data.year} film</strong>
            <span>Every clip of the year shares it. It cannot change after your first video.</span>
          </p>
          <SegmentedFilter options={FRAMES} value={frame} onChange={setFrame} ariaLabel="Shape of the film" />
        </div>
      )}
      <div className="tsv-sources">
        {canRecord() && (
          <button type="button" className="tsv-source" onClick={() => { setError(''); setStep('recorder'); }}>
            <CameraIcon size={28} />
            <strong>Record video</strong>
            <span>With your camera</span>
          </button>
        )}
        <button type="button" className="tsv-source" onClick={() => inputRef.current.click()}>
          <GalleryIcon size={28} />
          <strong>Upload from gallery</strong>
          <span>Pick any 3 seconds</span>
        </button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="video/*"
        hidden
        aria-label="Choose a video"
        onChange={(event) => {
          const [file] = event.target.files;
          event.target.value = '';
          if (file) open(file);
        }}
      />
      {error && <p className="tsv-error" role="alert">{error}</p>}
      {onCancel && (
        <div className="tsv-actions">
          <Button variant="ghost" onClick={onCancel}>Keep the current video</Button>
        </div>
      )}
    </div>
  );
}
