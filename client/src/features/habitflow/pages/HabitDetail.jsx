import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../../components/common/Button.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { ChevronLeftIcon, EditIcon, TrashIcon } from '../../../components/common/Icons.jsx';
import { PageContainer } from '../../../components/common/PageContainer.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { formatDate } from '../../spendwise/utils/format.js';
import { SectionState } from '../../spendwise/components/SectionState.jsx';
import { useToday } from '../../spendwise/hooks/useSpendwise.js';
import { CheckInControl } from '../components/CheckInControl.jsx';
import { DayModal } from '../components/DayModal.jsx';
import { DeleteHabitDialog } from '../components/DeleteHabitDialog.jsx';
import { HabitFormModal } from '../components/HabitFormModal.jsx';
import { HabitStats } from '../components/HabitStats.jsx';
import { MonthlyBreakdown } from '../components/MonthlyBreakdown.jsx';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice.jsx';
import { TypeTag } from '../components/TypeTag.jsx';
import { HeatmapLegend, YearHeatmap } from '../components/YearHeatmap.jsx';
import { YearSwitcher } from '../components/YearSwitcher.jsx';
import { useHabitActions, useHabitYear } from '../hooks/useHabitflow.js';
import { describeWeekdays, isOpen, stateOn, yearOf } from '../utils/habits.js';

/** One habit in one year: today's check-in, its figures, its heatmap and its months. */
function Habit({ habit, today }) {
  const { id, year } = habit;
  const navigate = useNavigate();
  const { toast } = useToast();
  const actions = useHabitActions(today);
  const [dialog, setDialog] = useState(null); // 'edit' | 'delete'
  const [openDate, setOpenDate] = useState(null);

  const currentYear = yearOf(today);
  const isCurrent = year === currentYear;
  const hasEnded = habit.lastYear !== null;
  const hasStarted = habit.startDate <= today;
  const overview = isCurrent ? '/habitflow' : `/habitflow/${year}`;

  return (
    <>
      <Link to={overview} className="habit-back">
        <ChevronLeftIcon size={16} />
        All habits
      </Link>
      <header className="habit-header">
        <div className="habit-header__titles">
          <h1 className="habit-header__title">{habit.name}</h1>
          <p className="habit-header__meta">
            <TypeTag type={habit.type} />
            {isCurrent && <span>{describeWeekdays(habit.weekdays)}</span>}
            <span>
              {hasStarted ? 'Since' : 'Starts'} {formatDate(habit.startDate)}
            </span>
          </p>
          {habit.description && <p className="habit-header__subtitle">{habit.description}</p>}
        </div>
        <div className="habit-header__actions habit-header__actions--habit">
          <YearSwitcher
            year={year}
            first={Math.min(yearOf(habit.startDate), year)}
            last={habit.lastYear ?? currentYear}
            toPath={(target) => `/habitflow/habits/${id}${target === currentYear ? '' : `/${target}`}`}
          />
          {isCurrent && (
            <Button variant="secondary" onClick={() => setDialog('edit')}>
              <EditIcon size={16} />
              Edit
            </Button>
          )}
          {(isCurrent || hasEnded) && (
            <Button variant="secondary" className="habit-header__delete" onClick={() => setDialog('delete')}>
              <TrashIcon size={16} />
              Delete
            </Button>
          )}
        </div>
      </header>

      {!isCurrent && <ReadOnlyNotice year={year} />}
      {isCurrent && hasStarted && (
        <section className="habit-today" aria-label="Today's check-in">
          <div>
            <h2 className="habit-today__title">Today</h2>
            {!isOpen(stateOn(habit, today)) && <p>Not scheduled. Your streak is safe.</p>}
          </div>
          {isOpen(stateOn(habit, today)) && (
            <CheckInControl key={today} habit={habit} date={today} onSave={(result, reason) => actions.saveCheckIn(id, today, { result, reason })} />
          )}
        </section>
      )}

      <HabitStats habit={habit} isClosed={!isCurrent} />

      <section className="habit-panel" aria-labelledby="habit-year">
        <div className="habit-panel__head">
          <h2 id="habit-year" className="habit-panel__title">
            {year}, day by day
          </h2>
          <HeatmapLegend type={habit.type} />
        </div>
        <YearHeatmap habit={habit} today={today} onSelect={setOpenDate} />
        <p className="habit-panel__hint">{isCurrent ? 'Choose a day to add or correct its check-in.' : 'Choose a day to see what was recorded.'}</p>
      </section>

      {hasStarted && <MonthlyBreakdown habit={habit} today={today} />}

      {openDate && (
        <DayModal
          habit={habit}
          date={openDate}
          canEdit={isCurrent}
          onSave={(values) => actions.saveCheckIn(id, openDate, values)}
          onClear={() => actions.clearCheckIn(id, openDate)}
          onClose={() => setOpenDate(null)}
        />
      )}
      {dialog === 'edit' && (
        <HabitFormModal habit={habit} today={today} onSave={(values) => actions.updateHabit(id, values)} onClose={() => setDialog(null)} />
      )}
      {dialog === 'delete' && (
        <DeleteHabitDialog
          habit={habit}
          today={today}
          onDelete={async (history) => {
            await actions.deleteHabit(id, history);
            toast.success(`“${habit.name}” was deleted`);
            navigate('/habitflow', { replace: true });
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}

export function HabitDetail() {
  const { habitId, year: yearParam } = useParams();
  const today = useToday();
  const currentYear = yearOf(today);
  const year = yearParam === undefined ? currentYear : Number(yearParam);
  const isValid = yearParam === undefined || (/^2\d{3}$/.test(yearParam) && year < currentYear);
  const query = useHabitYear(isValid ? year : currentYear, today);
  if (!isValid) return <Navigate to={`/habitflow/habits/${habitId}`} replace />;
  const habit = query.data?.habits.find((item) => item.id === habitId);

  return (
    <PageContainer>
      <div className="habit-page">
        <SectionState query={query}>
          {habit ? (
            <Habit key={`${habit.id}-${year}`} habit={habit} today={today} />
          ) : (
            <EmptyState
              title={`This habit is not in ${year}`}
              subtitle="It may have been deleted, or tracked in another year."
              action={
                <Link to="/habitflow" className="btn btn--secondary btn--md">
                  All habits
                </Link>
              }
            />
          )}
        </SectionState>
      </div>
    </PageContainer>
  );
}
