import { useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { Modal } from '../../../components/common/Modal.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { threeSecondVideoApi } from '../services/threeSecondVideo.api.js';
import { formatLength, formatSize, shortDate } from '../utils/clips.js';
import { DownloadIcon, PlayIcon } from './VideoIcons.jsx';

const FIRST_DATES = 14;

/** What is still missing before the film can be made. Each date opens its day. */
function MissingDays({ year, dates, onOpen }) {
  const [showsAll, setShowsAll] = useState(false);
  const shown = showsAll ? dates : dates.slice(0, FIRST_DATES);
  return (
    <section className="tsv-film tsv-film--missing" aria-labelledby="tsv-film-title">
      <h2 id="tsv-film-title">{dates.length === 1 ? 'One day still needs a video' : `${dates.length} days still need a video`}</h2>
      <p>Your {year} film can be made once every day has one.</p>
      <ul className="tsv-film__dates">
        {shown.map((date) => (
          <li key={date}>
            <button type="button" onClick={() => onOpen(date)}>{shortDate(date)}</button>
          </li>
        ))}
        {shown.length < dates.length && (
          <li>
            <button type="button" className="tsv-film__more" onClick={() => setShowsAll(true)}>Show all {dates.length}</button>
          </li>
        )}
      </ul>
    </section>
  );
}

/** The film of a year that is over: what it needs, its making, and then the film itself. */
export function FilmPanel({ data, onRequest, onOpenDay }) {
  const { toast } = useToast();
  const { year, film, missingDates, frame } = data;
  const [isAsking, setIsAsking] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  const start = async () => {
    setIsStarting(true);
    try {
      await onRequest();
    } catch (failure) {
      toast.error(failure.message);
    }
    setIsStarting(false);
    setIsAsking(false);
  };

  if (film?.status === 'READY') {
    return (
      <section className="tsv-film" aria-labelledby="tsv-film-title">
        <div>
          <h2 id="tsv-film-title">Your {year} in one film</h2>
          <p>
            {film.clipCount} days, {formatLength(film.duration)} long, {formatSize(film.size)}
          </p>
        </div>
        <div className="tsv-film__actions">
          <Button variant="secondary" onClick={() => setIsPlaying(true)}>
            <PlayIcon />
            Play Yearly Video
          </Button>
          <a className="btn btn--secondary btn--md" href={threeSecondVideoApi.filmUrl(year, { isDownload: true })} download>
            <DownloadIcon />
            Download Yearly Video
          </a>
        </div>
        {isPlaying && (
          <Modal isOpen onClose={() => setIsPlaying(false)} title={`${year} in 3 seconds a day`} size="lg">
            <div className={`tsv-screen ${frame === 'PORTRAIT' ? 'tsv-screen--portrait' : ''}`}>
              <video src={threeSecondVideoApi.filmUrl(year)} controls autoPlay playsInline aria-label={`The film of ${year}`} />
            </div>
          </Modal>
        )}
      </section>
    );
  }

  if (film?.status === 'GENERATING') {
    return (
      <section className="tsv-film" aria-labelledby="tsv-film-title">
        <div>
          <h2 id="tsv-film-title">Your {year} film is being made</h2>
          <p>This can take a few minutes. You can use the rest of the app meanwhile.</p>
        </div>
        <div className="tsv-bar" role="progressbar" aria-label="Progress of the film" aria-valuemin={0} aria-valuemax={100} aria-valuenow={film.progress}>
          <span style={{ width: `${film.progress}%` }} />
        </div>
      </section>
    );
  }

  if (missingDates.length > 0) return <MissingDays year={year} dates={missingDates} onOpen={onOpenDay} />;

  const hasFailed = film?.status === 'FAILED';
  return (
    <section className="tsv-film" aria-labelledby="tsv-film-title">
      <div>
        <h2 id="tsv-film-title">{hasFailed ? `Your ${year} film is not ready yet` : `Every day of ${year} is here`}</h2>
        <p>{hasFailed ? film.error : 'All of them together make one film, from January 1 to December 31.'}</p>
      </div>
      <div className="tsv-film__actions">
        <Button variant="secondary" onClick={() => (hasFailed ? start() : setIsAsking(true))} isLoading={isStarting && !isAsking}>
          {hasFailed ? 'Try again' : 'Generate Final Video'}
        </Button>
      </div>
      <ConfirmDialog
        isOpen={isAsking}
        title={`Make your ${year} film?`}
        message={`${year} becomes read-only, so its videos can no longer be replaced.`}
        confirmLabel="Generate"
        cancelLabel="Not yet"
        isLoading={isStarting}
        onConfirm={start}
        onClose={() => setIsAsking(false)}
      />
    </section>
  );
}
