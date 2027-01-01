import { useSearchParams } from 'react-router-dom';
import { CheckIcon, LockIcon } from '../../../components/common/Icons.jsx';
import { SectionHeader } from '../../../components/common/SectionHeader.jsx';
import { StatCard } from '../../../components/common/StatCard.jsx';
import { WindowCard } from '../../../components/common/WindowCard.jsx';
import { formatDisplayDate, getLocalDateString } from '../../../utils/date-utils.js';
import { YearSwitcher } from '../../habitflow/components/YearSwitcher.jsx';
import { useChallenge } from '../hooks/useSpendwise.js';
import { formatMoney, formatPercent } from '../utils/format.js';
import { SectionState } from './SectionState.jsx';
import { SpendStat } from './SpendStat.jsx';

const BOXES = Array.from({ length: 365 }, (_, index) => index + 1);
const formatDay = (timestamp) => formatDisplayDate(getLocalDateString(new Date(timestamp)), { month: 'short', day: 'numeric' });

function ChallengeSummary({ year, summary }) {
  const { totalSaved, completedCount, remainingCount, remainingAmount, percentage } = summary;
  return (
    <>
      <div className="spend-stats">
        <SpendStat label="Total Saved" amount={totalSaved} subvalue={`In ${year}`} accentColor="lime" className="spend-stat--balance" />
        <StatCard label="Completed Boxes" value={completedCount} subvalue={`of ${BOXES.length}`} accentColor="green" className="spend-stat" />
        <StatCard label="Remaining Boxes" value={remainingCount} subvalue={`of ${BOXES.length}`} className="spend-stat" />
        <SpendStat label="Remaining Possible Savings" amount={remainingAmount} subvalue={`of ${formatMoney(totalSaved + remainingAmount)}`} />
      </div>
      <WindowCard title="Progress">
        <div className="challenge-progress">
          <p className="challenge-progress__value">{formatPercent(percentage)}</p>
          <div
            className="spend-progress"
            role="progressbar"
            aria-label="Completed boxes"
            aria-valuemin={0}
            aria-valuemax={BOXES.length}
            aria-valuenow={completedCount}
            aria-valuetext={`${completedCount} of ${BOXES.length} boxes, ${formatPercent(percentage)}`}
          >
            <span className="spend-progress__fill" style={{ width: `${percentage}%` }} />
          </div>
        </div>
      </WindowCard>
    </>
  );
}

/** Numbered boxes of a yearly savings challenge: box n stands for ₹n, in any order, each one once. */
export function ChallengeSection({ today }) {
  const [params] = useSearchParams();
  const currentYear = Number(today.slice(0, 4));
  const asked = Number(params.get('year'));
  const year = Number.isInteger(asked) && asked >= 2000 && asked < currentYear ? asked : currentYear;
  const { query, savingBoxes, completeBox } = useChallenge(year, currentYear);

  const data = query.data;
  const completed = new Map(data?.boxes.map((box) => [box.number, box]));

  return (
    <section className="spend-section">
      <SectionHeader
        title="365-Day Savings Challenge"
        subtitle="Put ₹1 to ₹365 aside in any order, each amount once a year. Kept apart from your SpendWise balance."
        actions={
          data && (
            <YearSwitcher
              year={year}
              first={Math.min(data.firstYear, year)}
              last={currentYear}
              toPath={(target) => `/spendwise/challenge${target === currentYear ? '' : `?year=${target}`}`}
            />
          )
        }
      />
      <SectionState query={query}>
        {data && (
          <>
            {!data.canComplete && (
              <div className="goals-notice" role="status">
                <LockIcon size={18} />
                <p>
                  <strong>{year} is read-only.</strong> The year has ended, so its boxes stay as they are.
                </p>
              </div>
            )}
            <ChallengeSummary year={year} summary={data.summary} />
            <WindowCard title="Boxes 1 to 365">
              {data.canComplete && <p className="challenge-hint">Choose a number once you have put that many rupees aside. A completed box cannot be undone.</p>}
              <ul className="challenge-grid" aria-label={`Boxes of ${year}`}>
                {BOXES.map((number) => {
                  const box = completed.get(number);
                  const isOpen = data.canComplete && !box && !savingBoxes.has(number);
                  return (
                    <li key={number}>
                      {/* aria-disabled, not disabled: the focus stays on a box that was just completed */}
                      <button
                        type="button"
                        className={`challenge-box ${box ? 'challenge-box--done' : ''} ${savingBoxes.has(number) ? 'challenge-box--saving' : ''}`}
                        aria-disabled={!isOpen}
                        aria-label={box ? `${formatMoney(number)} saved on ${formatDay(box.completedAt)}` : `Save ${formatMoney(number)}`}
                        title={box && `Saved on ${formatDay(box.completedAt)}`}
                        onClick={() => isOpen && completeBox(number)}
                      >
                        {number}
                        {box && <CheckIcon size={14} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </WindowCard>
          </>
        )}
      </SectionState>
    </section>
  );
}
