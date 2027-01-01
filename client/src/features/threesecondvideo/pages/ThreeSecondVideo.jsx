import { useCallback, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { Button } from '../../../components/common/Button.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { PlusIcon } from '../../../components/common/Icons.jsx';
import { PageContainer } from '../../../components/common/PageContainer.jsx';
import { YearSwitcher } from '../../habitflow/components/YearSwitcher.jsx';
import { SectionState } from '../../spendwise/components/SectionState.jsx';
import { useToday } from '../../spendwise/hooks/useSpendwise.js';
import { DayModal } from '../components/DayModal.jsx';
import { FilmPanel } from '../components/FilmPanel.jsx';
import { CameraIcon, PlayIcon } from '../components/VideoIcons.jsx';
import { YearCalendar } from '../components/YearCalendar.jsx';
import { useNow, useVideoActions, useVideoYear } from '../hooks/useThreeSecondVideo.js';
import { daysIn, longDate } from '../utils/clips.js';

const PATH = '/three-second-video';

/** Today, and how far the year has come. */
function TodayPanel({ data, today, onOpen }) {
  const isSaved = data.clips.some((clip) => clip.date === today);
  const days = daysIn(data.year);
  return (
    <section className="tsv-today" aria-labelledby="tsv-today-title">
      <div className="tsv-today__text">
        <p className="tsv-today__date">{longDate(today)}</p>
        <h2 id="tsv-today-title">{isSaved ? 'Today is saved' : 'What are your 3 seconds today?'}</h2>
      </div>
      <Button variant={isSaved ? 'secondary' : 'primary'} size="lg" onClick={() => onOpen(today)}>
        {isSaved ? <PlayIcon /> : <PlusIcon size={18} />}
        {isSaved ? 'Watch it' : 'Add today’s video'}
      </Button>
      <div className="tsv-today__year">
        <div className="tsv-bar" aria-hidden="true">
          <span style={{ width: `${(data.clips.length / days) * 100}%` }} />
        </div>
        <p>
          <strong>{data.clips.length}</strong> of {days} days. Your film can be made from January 1, {data.year + 1}.
        </p>
      </div>
    </section>
  );
}

export function ThreeSecondVideo() {
  const { year: yearParam } = useParams();
  const today = useToday();
  const now = useNow();
  const currentYear = Number(today.slice(0, 4));
  const year = yearParam === undefined ? currentYear : Number(yearParam);
  const isValid = yearParam === undefined || (/^2\d{3}$/.test(yearParam) && year < currentYear);
  const shownYear = isValid ? year : currentYear;
  const query = useVideoYear(shownYear, today);
  const actions = useVideoActions(shownYear, today);
  const [openDate, setOpenDate] = useState(null);
  const close = useCallback(() => setOpenDate(null), []);
  // The current year lives at /three-second-video, and a year that has not started has nothing to show
  if (!isValid) return <Navigate to={PATH} replace />;

  const data = query.data;
  const isEmptyYear = data?.hasEnded && !data.canAdd && !data.film;

  return (
    <PageContainer>
      <div className="tsv-page">
        <header className="tsv-header">
          <div>
            <h1>Three Second Video</h1>
            <p>Three seconds a day. One film a year.</p>
          </div>
          {data && (
            <YearSwitcher
              year={year}
              first={Math.min(data.firstYear, year)}
              last={currentYear}
              toPath={(target) => (target === currentYear ? PATH : `${PATH}/${target}`)}
            />
          )}
        </header>

        <SectionState query={query}>
          {data && !data.isStorageReady && (
            <p className="tsv-error" role="alert">Videos cannot be saved yet. The server needs its ImageKit key (IMAGEKIT_PRIVATE_KEY).</p>
          )}
          {isEmptyYear ? (
            <EmptyState icon={<CameraIcon size={28} />} title={`No videos were saved in ${year}`} />
          ) : (
            data && (
              <>
                {data.hasEnded ? (
                  <FilmPanel key={year} data={data} onRequest={actions.requestFilm} onOpenDay={setOpenDate} />
                ) : (
                  <TodayPanel data={data} today={today} onOpen={setOpenDate} />
                )}
                <YearCalendar data={data} today={today} now={now} onOpen={setOpenDate} />
              </>
            )
          )}
        </SectionState>
        {data && openDate?.startsWith(`${year}-`) && (
          <DayModal key={openDate} date={openDate} data={data} now={now} onSave={actions.saveClip} onClose={close} />
        )}
      </div>
    </PageContainer>
  );
}
