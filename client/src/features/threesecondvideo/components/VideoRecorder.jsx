import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { MAX_CLIP_SECONDS } from '../utils/clips.js';
import { openCamera, recordStream } from '../utils/media.js';
import { ReplaceIcon } from './VideoIcons.jsx';

const stopStream = (stream) => stream?.getTracks().forEach((track) => track.stop());

/** The camera, with one button. The recording ends by itself after three seconds. */
export function VideoRecorder({ frame, onRecorded, onBack }) {
  const isPortrait = frame === 'PORTRAIT';
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const recordingRef = useRef(null);
  const [facingMode, setFacingMode] = useState('environment');
  const [status, setStatus] = useState('opening'); // opening, ready, recording, failed
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    setStatus('opening');
    openCamera({ facingMode, isPortrait })
      .then((stream) => {
        if (!isCurrent) return stopStream(stream);
        streamRef.current = stream;
        videoRef.current.srcObject = stream;
        return setStatus('ready');
      })
      .catch((failure) => {
        if (!isCurrent) return;
        setError(failure.message);
        setStatus('failed');
      });
    return () => {
      isCurrent = false;
      recordingRef.current = null; // a recording that is still running is not wanted any more
      stopStream(streamRef.current);
      streamRef.current = null;
    };
  }, [facingMode, isPortrait, attempt]);

  const record = useCallback(async () => {
    try {
      const recording = recordStream(streamRef.current, MAX_CLIP_SECONDS + 0.1); // the server cuts the rest
      recordingRef.current = recording;
      setStatus('recording');
      const file = await recording.done;
      if (recordingRef.current === recording) onRecorded(file);
    } catch (failure) {
      setError(failure.message);
      setStatus('failed');
    }
  }, [onRecorded]);

  if (status === 'failed') {
    return (
      <div className="tsv-step">
        <p className="tsv-error" role="alert">{error}</p>
        <div className="tsv-actions">
          <Button variant="ghost" onClick={onBack}>Back</Button>
          <Button onClick={() => setAttempt((count) => count + 1)}>Try again</Button>
        </div>
      </div>
    );
  }

  const isRecording = status === 'recording';
  return (
    <div className="tsv-step">
      <div className={`tsv-screen ${isPortrait ? 'tsv-screen--portrait' : ''}`}>
        <video ref={videoRef} className={facingMode === 'user' ? 'is-mirrored' : undefined} autoPlay muted playsInline aria-label="Camera" />
        {status === 'opening' && <p className="tsv-screen__note">Opening the camera…</p>}
        {isRecording && <span className="tsv-screen__progress" aria-hidden="true" />}
        {!isRecording && (
          <button
            type="button"
            className="tsv-screen__switch"
            aria-label="Use the other camera"
            disabled={status !== 'ready'}
            onClick={() => setFacingMode((mode) => (mode === 'user' ? 'environment' : 'user'))}
          >
            <ReplaceIcon />
          </button>
        )}
      </div>
      <p className="tsv-hint" role="status">
        {isRecording ? 'Recording…' : `It stops by itself after ${MAX_CLIP_SECONDS} seconds. ${isPortrait ? 'Hold your phone upright.' : 'Hold your phone sideways to fill the frame.'}`}
      </p>
      <div className="tsv-actions">
        <Button variant="ghost" onClick={onBack} disabled={isRecording}>Back</Button>
        <button
          type="button"
          className={`tsv-record ${isRecording ? 'tsv-record--on' : ''}`}
          onClick={isRecording ? () => recordingRef.current?.stop() : record}
          disabled={status === 'opening'}
        >
          <span aria-hidden="true" />
          {isRecording ? 'Stop' : 'Record'}
        </button>
      </div>
    </div>
  );
}
