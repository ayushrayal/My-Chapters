import { LockIcon } from '../../../components/common/Icons.jsx';
import { describeState, isRecorded, stateOn } from '../utils/habits.js';

/** What a day is for a habit, in words, with the reason if one was saved. For reading only. */
export function DayState({ habit, date, isLockShown = true }) {
  const state = stateOn(habit, date);
  const reason = habit.reasons[date];
  return (
    <div className="habit-state">
      <p className="habit-state__result">
        <span className={`habit-cell habit-cell--${state}`} aria-hidden="true" />
        <strong>{describeState(habit.type, state)}</strong>
        {isLockShown && isRecorded(state) && (
          <span className="habit-state__lock">
            <LockIcon size={13} />
            Saved
          </span>
        )}
      </p>
      {reason && (
        <p className="habit-state__reason">
          <span>Reason</span>
          {reason}
        </p>
      )}
    </div>
  );
}
