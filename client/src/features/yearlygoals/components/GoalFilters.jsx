import { DateField } from '../../../components/common/DatePicker.jsx';
import { FilterSelect, SegmentedFilter } from '../../../components/common/FilterControl/index.js';

const GOALS = [
  { id: 'ALL', label: 'All goals' },
  { id: 'ACTIVE', label: 'Active' },
  { id: 'COMPLETED', label: 'Completed' }
];
const TASKS = [
  { value: 'ALL', label: 'All' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'INCOMPLETE', label: 'Incomplete' }
];
const DATES = [
  { value: 'ANY', label: 'Any' },
  { value: 'CREATED_MONTH', label: 'Created this month', isCurrentOnly: true },
  { value: 'COMPLETED_MONTH', label: 'Completed this month', isCurrentOnly: true },
  { value: 'CUSTOM', label: 'Custom range' }
];
const BASIS = [
  { id: 'CREATED', label: 'Created' },
  { id: 'COMPLETED', label: 'Completed' }
];

export function GoalFilters({ filters, onChange, year, isCurrentYear }) {
  const set = (change) => onChange({ ...filters, ...change });
  const [yearStart, yearEnd] = [`${year}-01-01`, `${year}-12-31`];

  return (
    <section className={`goals-filters ${filters.dates === 'ANY' ? '' : 'goals-filters--dated'}`} aria-label="Filters">
      <SegmentedFilter ariaLabel="Goals" options={GOALS} value={filters.goals} onChange={(goals) => set({ goals })} />
      <FilterSelect label="Tasks" ariaLabel="Tasks" options={TASKS} value={filters.tasks} onChange={(tasks) => set({ tasks })} />
      <FilterSelect
        label="Date"
        ariaLabel="Date"
        options={DATES.filter((option) => isCurrentYear || !option.isCurrentOnly)}
        value={filters.dates}
        onChange={(dates) => set({ dates })}
      />
      {filters.dates === 'CUSTOM' && (
        <div className="goals-filters__range">
          <SegmentedFilter ariaLabel="Which date" options={BASIS} value={filters.basis} onChange={(basis) => set({ basis })} />
          <DateField label="From" value={filters.from} min={yearStart} max={filters.to || yearEnd} onChange={(from) => set({ from })} />
          <DateField label="To" value={filters.to} min={filters.from || yearStart} max={yearEnd} onChange={(to) => set({ to })} />
        </div>
      )}
    </section>
  );
}
