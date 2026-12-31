import { useState } from 'react';
import { DateField, TimeField } from '../../../components/common/DatePicker.jsx';
import { formatDisplayDate, getLocalDateString } from '../../../utils/date-utils.js';
import { FormModal } from '../../spendwise/components/FormModal.jsx';
import { currentTime, formatTime } from '../../spendwise/utils/format.js';

const OPTIONS = [
  { id: 'today', label: 'Today' },
  { id: 'custom', label: 'Choose date' }
];

/**
 * Asks when an item was completed. In the first days of January last year's items can still be
 * recorded, but only on a day of that year, so "Today" is not offered then.
 */
export function CompletionModal({ node, year, today, onSave, onClose }) {
  const isThisYear = today.startsWith(`${year}-`);
  const lastDay = isThisYear ? today : `${year}-12-31`;
  const [choice, setChoice] = useState(isThisYear ? 'today' : 'custom');
  const [date, setDate] = useState(lastDay);
  const [time, setTime] = useState(() => currentTime());

  const validate = () => {
    const now = currentTime();
    if (choice === 'today') return { values: { date: getLocalDateString(), time: now } };
    return {
      errors: {
        date: date ? undefined : 'Choose the date it was completed',
        time: date === getLocalDateString() && time > now ? 'This time has not come yet' : undefined
      },
      values: { date, time }
    };
  };

  return (
    <FormModal title="When was it done?" subtitle={node.title} submitLabel="Mark as completed" validate={validate} onSave={onSave} onClose={onClose}>
      {(errors) => (
        <>
          {isThisYear ? (
            <div className="goal-when" role="radiogroup" aria-label="Completion date">
              {OPTIONS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={choice === id}
                  className={`goal-when__option ${choice === id ? 'goal-when__option--active' : ''}`}
                  onClick={() => setChoice(id)}
                >
                  <strong>{label}</strong>
                  <span>
                    {id === 'today'
                      ? `${formatDisplayDate(today, { month: 'short', day: 'numeric' })}, ${formatTime(currentTime())}`
                      : 'An earlier day or time'}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="goal-when__note">{year} has ended. Choose the day in {year} when this was really finished.</p>
          )}
          {choice === 'custom' && (
            <>
              <DateField
                label="Completed on"
                value={date}
                min={`${year}-01-01`}
                max={lastDay}
                onChange={setDate}
                error={errors.date}
                isClearable={false}
                isInline
              />
              <TimeField label="At" value={time} onChange={setTime} error={errors.time} />
            </>
          )}
        </>
      )}
    </FormModal>
  );
}
