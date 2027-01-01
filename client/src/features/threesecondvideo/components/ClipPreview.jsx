import { useEffect, useRef, useState } from 'react';
import { PauseIcon, PlayIcon } from './VideoIcons.jsx';

/**
 * Shows the chosen part of a video over and over, in the frame it will have in the film. While the
 * part is changed, it shows the picture at `focus` instead.
 * @param {{ url: string, part: { start: number, end: number }, frame: string, focus?: number | null, playheadRef?: React.RefObject,
 *   toPosition?: (time: number) => string }} props
 */
export function ClipPreview({ url, part, frame, focus = null, playheadRef, toPosition }) {
  const videoRef = useRef(null);
  const partRef = useRef(part);
  partRef.current = part;
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    if (focus === null) return;
    videoRef.current.pause();
    videoRef.current.currentTime = focus;
  }, [focus]);

  useEffect(() => {
    if (!isPlaying) return undefined;
    let request;
    const follow = () => {
      const video = videoRef.current;
      const { start, end } = partRef.current;
      if (video.currentTime >= end || video.currentTime < start - 0.1) video.currentTime = start;
      if (playheadRef?.current) playheadRef.current.style.left = toPosition(video.currentTime);
      request = requestAnimationFrame(follow);
    };
    request = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(request);
  }, [isPlaying, playheadRef, toPosition]);

  const toggle = () => {
    const video = videoRef.current;
    if (!video.paused) return video.pause();
    video.currentTime = partRef.current.start;
    return video.play()?.catch(() => {});
  };

  return (
    <div className={`tsv-screen ${frame === 'PORTRAIT' ? 'tsv-screen--portrait' : ''}`}>
      <video
        ref={videoRef}
        src={url}
        playsInline
        preload="auto"
        aria-label="Your video"
        onLoadedMetadata={(event) => (event.currentTarget.currentTime = partRef.current.start)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        // A video that ends with its part is started again
        onEnded={toggle}
      />
      <button type="button" className="tsv-screen__play" onClick={toggle} aria-label={isPlaying ? 'Pause' : 'Play the chosen part'}>
        {isPlaying ? <PauseIcon size={22} /> : <PlayIcon size={22} />}
      </button>
    </div>
  );
}
