import { formatMonth } from '../../spendwise/utils/format.js';
import { padZero } from '../../../utils/date-utils.js';
import { formatRate, HABIT_TYPES } from '../utils/habits.js';

const LONGEST_MONTH = 31;

/** Months from the start of the habit until now. Bars share one scale, so months compare by length. */
export function MonthlyBreakdown({ habit, today }) {
  const { year, months, type } = habit;
  const { results } = HABIT_TYPES[type];
  const key = (month) => `${year}-${padZero(month)}`;
  const shown = months.filter(({ month }) => key(month) >= habit.startDate.slice(0, 7) && key(month) <= today.slice(0, 7));
  const columns = [
    ['successful', 'S', results.SUCCESSFUL],
    ['unsuccessful', 'F', results.UNSUCCESSFUL],
    ['unrecorded', 'U', 'Unrecorded']
  ];

  return (
    <section className="habit-panel" aria-labelledby="habit-months">
      <h2 id="habit-months" className="habit-panel__title">
        Month by month
      </h2>
      <table className="habit-months">
        <thead>
          <tr>
            <th scope="col">Month</th>
            <td className="habit-months__bar" aria-hidden="true" />
            {columns.map(([name, state, label]) => (
              <th key={name} scope="col">
                <span className={`habit-cell habit-cell--${state}`} aria-hidden="true" />
                <span className="habit-months__label">{label}</span>
              </th>
            ))}
            <th scope="col">Success</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => (
            <tr key={row.month}>
              <th scope="row">{formatMonth(key(row.month), { month: 'short' })}</th>
              <td className="habit-months__bar" aria-hidden="true">
                <span>
                  {columns.map(
                    ([name, state]) =>
                      row[name] > 0 && <span key={name} className={`habit-cell--${state}`} style={{ width: `${(row[name] / LONGEST_MONTH) * 100}%` }} />
                  )}
                </span>
              </td>
              {columns.map(([name]) => (
                <td key={name}>{row[name]}</td>
              ))}
              <td>{formatRate(row.successRate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
