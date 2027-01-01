import { useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { Button } from '../../../components/common/Button.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { PlusIcon } from '../../../components/common/Icons.jsx';
import { PageContainer } from '../../../components/common/PageContainer.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { SectionState } from '../../spendwise/components/SectionState.jsx';
import { useToday } from '../../spendwise/hooks/useSpendwise.js';
import { DayPanel } from '../components/DayPanel.jsx';
import { HabitCard } from '../components/HabitCard.jsx';
import { HabitFormModal } from '../components/HabitFormModal.jsx';
import { SproutIcon } from '../components/HabitIcons.jsx';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice.jsx';
import { YearSwitcher } from '../components/YearSwitcher.jsx';
import { useHabitActions, useHabitYear } from '../hooks/useHabitflow.js';
import { yearOf } from '../utils/habits.js';

export function HabitFlow() {
  const { year: yearParam } = useParams();
  const { toast } = useToast();
  const today = useToday();
  const currentYear = yearOf(today);
  const year = yearParam === undefined ? currentYear : Number(yearParam);
  const isCurrent = year === currentYear;
  const isValid = yearParam === undefined || (/^2\d{3}$/.test(yearParam) && year < currentYear);
  const query = useHabitYear(isValid ? year : currentYear, today);
  const actions = useHabitActions(today);
  const [isAdding, setIsAdding] = useState(false);
  // The current year lives at /habitflow, and a year that has not started has nothing to show
  if (!isValid) return <Navigate to="/habitflow" replace />;

  const data = query.data;
  const habits = data?.habits || [];
  const addButton = (label) => (
    <Button onClick={() => setIsAdding(true)}>
      <PlusIcon size={18} />
      {label}
    </Button>
  );

  return (
    <PageContainer>
      <div className="habit-page">
        <header className="habit-header">
          <div className="habit-header__titles">
            <h1 className="habit-header__title">HabitFlow</h1>
            <p className="habit-header__subtitle">Build the good ones, quit the others, one day at a time.</p>
          </div>
          <div className="habit-header__actions">
            {data && (
              <YearSwitcher
                year={year}
                first={Math.min(data.firstYear, year)}
                last={currentYear}
                toPath={(target) => (target === currentYear ? '/habitflow' : `/habitflow/${target}`)}
              />
            )}
            {isCurrent && habits.length > 0 && addButton('New habit')}
          </div>
        </header>

        <SectionState query={query}>
          {!isCurrent && <ReadOnlyNotice year={year} />}
          {isCurrent && habits.length > 0 && (
            <DayPanel key={year} habits={habits} year={year} today={today} onSave={actions.saveCheckIn} />
          )}
          {habits.length > 0 && (
            <section className="habit-overview" aria-labelledby="habit-overview-title">
              <h2 id="habit-overview-title" className="habit-overview__title">
                {isCurrent ? `${year} so far` : year}
              </h2>
              <div className="habit-overview__cards">
                {habits.map((habit) => (
                  <HabitCard key={habit.id} habit={habit} today={today} to={`/habitflow/habits/${habit.id}${isCurrent ? '' : `/${year}`}`} />
                ))}
              </div>
            </section>
          )}
          {data && habits.length === 0 && (
            <EmptyState
              icon={<SproutIcon size={28} />}
              title={isCurrent ? 'Which habit do you want to start with?' : `No habits were tracked in ${year}`}
              subtitle={isCurrent ? 'Add one you want to build or quit. Checking in takes one tap a day.' : undefined}
              action={isCurrent && addButton('Add your first habit')}
            />
          )}
        </SectionState>

        {isAdding && (
          <HabitFormModal
            today={today}
            onSave={async (values) => {
              const habit = await actions.createHabit(values);
              toast.success(`“${habit.name}” is ready to track`);
            }}
            onClose={() => setIsAdding(false)}
          />
        )}
      </div>
    </PageContainer>
  );
}
