import { formatPercent } from '../utils/goals.js';

const FIGURES = [
  ['totalGoals', 'Total goals'],
  ['completedGoals', 'Completed goals'],
  ['activeGoals', 'Active goals'],
  ['totalTasks', 'Total tasks'],
  ['completedTasks', 'Completed tasks']
];

export function YearOverview({ year, overview }) {
  return (
    <section className="goals-overview" aria-label={`${year} overview`}>
      <div className="goals-overview__progress">
        <p className="goals-overview__label">Yearly goal completion</p>
        <p className="goals-overview__percent">{formatPercent(overview)}</p>
        <div className="goal-bar" aria-hidden="true">
          <span className="goal-bar__fill" style={{ width: `${overview.progress}%` }} />
        </div>
      </div>
      <dl className="goals-overview__figures">
        {FIGURES.map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>{overview[key]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
