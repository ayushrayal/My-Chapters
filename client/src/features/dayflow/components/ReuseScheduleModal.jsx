import { useState } from 'react';
import { CloseIcon } from '../../../components/common/Icons.jsx';
import { addDaysToDateString, formatDisplayDate, getDateRangeArray, getLocalDateString } from '../../../utils/date-utils.js';
import { dayflowApi } from '../services/dayflow.api.js';
import { CalendarView } from './CalendarView.jsx';

const NAMED_DATES = 5;
const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;
const shortDate = (date) => formatDisplayDate(date, { month: 'short', day: 'numeric' });

/** "Jan 2, Jan 3, Jan 4, Jan 5, Jan 6 and 24 more" */
function nameDates(dates) {
  const rest = dates.length - NAMED_DATES;
  const named = dates.slice(0, NAMED_DATES).map(shortDate).join(', ');
  return rest > 0 ? `${named} and ${rest} more` : named;
}

// Outside the component, so the calendar loads a month only when it is opened
const fetchOverview = async (startDate, endDate) => ({ data: { days: await dayflowApi.getCalendarOverview(startDate, endDate) } });

/**
 * Assigns the blocks and tasks of one day to any number of other days.
 * @param {(payload: { sourceDate: string, targetDates: string[], overwrite: boolean }) => Promise<void>} onReuse
 */
export function ReuseScheduleModal({ sourceDate, taskCount, onReuse, onClose }) {
  const today = getLocalDateString();
  const firstDate = addDaysToDateString(sourceDate > today ? sourceDate : today, 1);
  const [selected, setSelected] = useState([]); // sorted
  const [conflict, setConflict] = useState(null); // { taken: string[], locked: string[] }
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const select = (dates) => {
    setSelected([...new Set(dates)].sort());
    setConflict(null);
    setError('');
  };
  const toggle = (date) => select(selected.includes(date) ? selected.filter((item) => item !== date) : [...selected, date]);
  const shortcuts = [
    [firstDate === addDaysToDateString(today, 1) ? 'Tomorrow' : shortDate(firstDate), 1],
    ['Next 7 days', 7],
    ['Next 30 days', 30]
  ];

  const run = async (action) => {
    setError('');
    setIsSaving(true);
    try {
      await action();
    } catch (failure) {
      setError(failure.response?.data?.message || failure.message || 'Could not assign the schedule. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };
  const assign = async (targetDates, overwrite) => {
    await onReuse({ sourceDate, targetDates, overwrite });
    onClose();
  };

  // Days that are in use are found first, so nothing is replaced without asking
  const handleSubmit = (event) => {
    event.preventDefault();
    if (selected.length === 0) {
      setError('Choose at least one day.');
      return;
    }
    run(async () => {
      const inUse = (await dayflowApi.getCalendarOverview(selected[0], selected.at(-1))).filter((day) => selected.includes(day.date));
      if (inUse.length === 0) {
        await assign(selected, false);
        return;
      }
      const datesOf = (days) => days.map((day) => day.date).sort();
      setConflict({ taken: datesOf(inUse.filter((day) => !day.isFinished)), locked: datesOf(inUse.filter((day) => day.isFinished)) });
    });
  };

  const unlocked = conflict ? selected.filter((date) => !conflict.locked.includes(date)) : [];
  const free = unlocked.filter((date) => !conflict.taken.includes(date));

  return (
    <div className="dayflow-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="reuse-schedule-title">
      <div className="dayflow-modal-card">
        <div className="dayflow-modal-card__header">
          <h2 id="reuse-schedule-title" className="dayflow-modal-card__title">
            Reuse Schedule
          </h2>
          <button type="button" className="dayflow-modal-card__close-btn" onClick={onClose} disabled={isSaving} aria-label="Close modal">
            <CloseIcon size={18} />
          </button>
        </div>

        <p className="dayflow-modal-card__subtitle">
          Every day you choose gets the time blocks and {count(taskCount, 'task')} of <strong>{formatDisplayDate(sourceDate)}</strong>, all incomplete. That day and its
          progress stay as they are.
        </p>

        <form className="dayflow-modal-form" onSubmit={handleSubmit}>
          <div className="dayflow-reuse__shortcuts" role="group" aria-label="Add days">
            {shortcuts.map(([label, days]) => (
              <button
                key={label}
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={isSaving}
                onClick={() => select([...selected, ...getDateRangeArray(firstDate, addDaysToDateString(firstDate, days - 1))])}
              >
                + {label}
              </button>
            ))}
          </div>

          <CalendarView
            selectedDate={firstDate}
            selectedDates={selected}
            onSelectDate={toggle}
            isDateDisabled={(date, status) => isSaving || date < today || date === sourceDate || status === 'FINISHED'}
            fetchOverview={fetchOverview}
          />

          <div className="dayflow-reuse__selection">
            <p role="status">
              <strong>{selected.length === 0 ? 'No days chosen yet' : `${count(selected.length, 'day')} chosen`}</strong>
              {selected.length > 0 && <span>{nameDates(selected)}</span>}
            </p>
            {selected.length > 0 && (
              <button type="button" className="btn btn--ghost btn--sm" disabled={isSaving} onClick={() => select([])}>
                Clear
              </button>
            )}
          </div>

          {conflict && (
            <div className="dayflow-modal-card__warning-note dayflow-reuse__conflict" role="alert">
              {conflict.taken.length > 0 && (
                <p>
                  <strong>{count(conflict.taken.length, 'day')} already in use:</strong> {nameDates(conflict.taken)}. Replacing removes the tasks and progress saved there.
                </p>
              )}
              {conflict.locked.length > 0 && (
                <p>
                  <strong>Finished and locked:</strong> {nameDates(conflict.locked)}. These stay as they are.
                </p>
              )}
              <div className="dayflow-reuse__choices">
                {free.length > 0 && (
                  <button type="button" className="btn btn--primary btn--sm" disabled={isSaving} onClick={() => run(() => assign(free, false))}>
                    Assign only the {count(free.length, 'free day')}
                  </button>
                )}
                {conflict.taken.length > 0 && (
                  <button type="button" className="btn btn--danger btn--sm" disabled={isSaving} onClick={() => run(() => assign(unlocked, true))}>
                    Replace {count(conflict.taken.length, 'day')}
                  </button>
                )}
              </div>
            </div>
          )}
          {error && (
            <div className="dayflow-banner dayflow-banner--error" role="alert">
              {error}
            </div>
          )}

          <div className="dayflow-modal-card__actions">
            <button type="button" className="btn btn--secondary" onClick={onClose} disabled={isSaving}>
              Cancel
            </button>
            {!conflict && (
              <button type="submit" className="btn btn--primary" disabled={isSaving}>
                {isSaving ? 'Assigning...' : selected.length > 0 ? `Assign to ${count(selected.length, 'Day')}` : 'Assign'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
