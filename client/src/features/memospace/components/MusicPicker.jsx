import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { Loader } from '../../../components/common/Loader.jsx';
import { Modal } from '../../../components/common/Modal.jsx';
import { parseApiError } from '../../../utils/error-handler.js';
import { useSongs } from '../hooks/useMemospace.js';
import { useMusicPlayer } from '../hooks/useMusicPlayer.js';
import { AUDIO_ACCEPT, formatFileSize, getAudioFileError } from '../utils/files.js';
import { formatTime } from '../utils/format.js';
import { DEFAULT_MUSIC_VOLUME, firstPart, readSong } from '../utils/music.js';
import { PauseIcon, PlayIcon, UploadIcon } from './MemoIcons.jsx';
import { SongTrimmer } from './SongTrimmer.jsx';

/** The chosen song: which part of it plays, how loud, and what that sounds like with its fades. */
function ChosenPart({ music, onChange }) {
  const { song, startTime, endTime, volume } = music;
  const { player, isOn, hasFailed } = useMusicPlayer(music, 'preview');
  const playheadRef = useRef(null);
  const isPlaying = isOn && !hasFailed;

  useEffect(() => {
    if (!isPlaying) return undefined;
    let frame;
    const follow = () => {
      playheadRef.current.style.left = `${Math.min(1, player.time / song.duration) * 100}%`;
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [isPlaying, player, song.duration]);

  return (
    <section className="music-picker__part" aria-label="Part of the song">
      <SongTrimmer
        song={song}
        startTime={startTime}
        endTime={endTime}
        playheadRef={isPlaying ? playheadRef : null}
        onChange={(part) => onChange({ ...music, ...part })}
      />
      <div className="music-picker__sound">
        <Button variant="secondary" onClick={() => player?.toggle()}>
          {isPlaying ? <PauseIcon size={18} /> : <PlayIcon size={16} />}
          {isPlaying ? 'Pause' : 'Listen'}
        </Button>
        <label className="music-picker__volume">
          <span>Volume</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={volume}
            aria-valuetext={`${Math.round(volume * 100)}%`}
            onChange={(event) => onChange({ ...music, volume: Number(event.target.value) })}
          />
        </label>
      </div>
      {hasFailed && (
        <p className="form-error" role="alert">
          This song could not be played. Press Listen to try again.
        </p>
      )}
    </section>
  );
}

/** Chooses background music: upload a song or take one from before, then choose up to a minute of it. */
export function MusicPicker({ value, limits, onSelect, onClose }) {
  const { query, songs, uploadSong } = useSongs();
  const inputRef = useRef(null);
  const [music, setMusic] = useState(value);
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);

  const choose = (song) => {
    if (song.id !== music?.song.id) setMusic({ song, ...firstPart(song.duration), volume: music?.volume ?? DEFAULT_MUSIC_VOLUME });
  };

  const handleFile = async (event) => {
    const [file] = event.target.files;
    event.target.value = ''; // so the same file can be chosen again
    if (!file) return;
    const problem = getAudioFileError(file, limits);
    setError(problem);
    if (problem) return;
    setProgress(0);
    setIsUploading(true);
    try {
      choose(await uploadSong(file, await readSong(file), { onProgress: setProgress }));
    } catch (failure) {
      setError(parseApiError(failure).message);
    }
    setIsUploading(false);
  };

  return (
    <Modal
      isOpen
      title="Background music"
      className="music-picker"
      closeOnBackdrop={false}
      onClose={isUploading ? undefined : onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isUploading}>
            Cancel
          </Button>
          <Button onClick={() => onSelect(music)} disabled={!music || isUploading}>
            Use this music
          </Button>
        </>
      }
    >
      <div className="music-picker__content">
        <div className="music-picker__upload">
          <input ref={inputRef} type="file" hidden accept={AUDIO_ACCEPT} onChange={handleFile} data-testid="song-input" />
          <Button variant="lime" onClick={() => inputRef.current.click()} disabled={isUploading}>
            <UploadIcon size={18} />
            Upload song
          </Button>
          <p className="form-hint">MP3, M4A or AAC, up to {formatFileSize(limits?.audio ?? 25 * 1024 * 1024)}.</p>
        </div>
        {isUploading && <progress className="upload-tile__progress" value={progress} max="1" aria-label="Song upload" />}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        {query.isPending && <Loader size="sm" text="Loading your songs..." />}
        {query.isError && (
          <div className="memo-actions">
            <p className="form-error" role="alert">
              Your songs could not be loaded.
            </p>
            <Button size="sm" variant="secondary" onClick={() => query.refetch()}>
              Try again
            </Button>
          </div>
        )}
        {songs.length > 0 && (
          <fieldset className="song-list">
            <legend className="form-label">Your songs</legend>
            <div className="song-list__items">
              {songs.map((song) => (
                <label key={song.id} className={`song-list__item ${song.id === music?.song.id ? 'song-list__item--selected' : ''}`}>
                  <input type="radio" name="song" checked={song.id === music?.song.id} onChange={() => choose(song)} />
                  <span className="song-list__name">{song.name}</span>
                  <span className="song-list__time">{formatTime(song.duration)}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {query.isSuccess && songs.length === 0 && !isUploading && <p className="form-hint">Songs you upload are kept here for your other memories.</p>}

        {music && <ChosenPart key={music.song.id} music={music} onChange={setMusic} />}
      </div>
    </Modal>
  );
}
