import { useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../../components/common/Button.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { CheckCircleIcon, ChevronLeftIcon, ChevronRightIcon, LockIcon, PlusIcon } from '../../../components/common/Icons.jsx';
import { PageContainer } from '../../../components/common/PageContainer.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { formatDisplayDate } from '../../../utils/date-utils.js';
import { SectionState } from '../../spendwise/components/SectionState.jsx';
import { useToday } from '../../spendwise/hooks/useSpendwise.js';
import { newRequestId } from '../../spendwise/utils/format.js';
import { CompletionModal } from '../components/CompletionModal.jsx';
import { DeleteGoalDialog } from '../components/DeleteGoalDialog.jsx';
import { GoalActionsProvider } from '../components/GoalActions.js';
import { GoalCard } from '../components/GoalCard.jsx';
import { GoalFilters } from '../components/GoalFilters.jsx';
import { PlanFormModal } from '../components/PlanFormModal.jsx';
import { ReflectionModal } from '../components/ReflectionModal.jsx';
import { YearOverview } from '../components/YearOverview.jsx';
import { useGoalAction, useGoalYears, useWorkspace } from '../hooks/useYearlyGoals.js';
import { yearlyGoalsApi } from '../services/yearlygoals.api.js';
import { expandableIds, filterGoals, isNarrowed, levelOf, NO_FILTERS } from '../utils/goals.js';

function YearSwitcher({ year, today }) {
  const navigate = useNavigate();
  const { data } = useGoalYears(today);
  const currentYear = Number(today.slice(0, 4));
  const years = data?.years || [currentYear]; // newest first
  const older = years.find((item) => item < year);
  const newer = years.findLast((item) => item > year) ?? (year < currentYear ? currentYear : undefined);
  const go = (target) => navigate(target === currentYear ? '/goals' : `/goals/${target}`);

  return (
    <div className="goals-year" role="group" aria-label="Year">
      <button type="button" className="goal-icon-btn" aria-label={older ? `Open ${older}` : 'No earlier year'} disabled={!older} onClick={() => go(older)}>
        <ChevronLeftIcon size={18} />
      </button>
      <span className="goals-year__value" aria-live="polite">
        {year}
      </span>
      <button type="button" className="goal-icon-btn" aria-label={newer ? `Open ${newer}` : 'No later year'} disabled={!newer} onClick={() => go(newer)}>
        <ChevronRightIcon size={18} />
      </button>
    </div>
  );
}

/** One year's goals. Remounted for every year, so filters and open rows never carry over. */
function Workspace({ data, today }) {
  const { year, canEdit, canComplete, completionDeadline, goals } = data;
  const { toast } = useToast();
  const runAction = useGoalAction(year, today);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [opened, setOpened] = useState(() => new Set());
  const [closed, setClosed] = useState(() => new Set()); // while filtering, matches start open
  const [addingTo, setAddingTo] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [dialog, setDialog] = useState(null); // { type, goalId, node, parent, title }

  const isFiltering = isNarrowed(filters, today);
  const visibleGoals = useMemo(() => filterGoals(goals, filters, today), [goals, filters, today]);
  const isOpen = (id) => (isFiltering ? !closed.has(id) : opened.has(id));
  const open = (id) => setOpened((ids) => new Set(ids).add(id));
  const toggle = (id) => {
    if (addingTo === id) {
      setAddingTo(null); // the row was held open by its add form
      if (!isOpen(id)) return;
    }
    const flip = (ids) => {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    };
    (isFiltering ? setClosed : setOpened)(flip);
  };
  const changeFilters = (next) => {
    setFilters(next);
    setClosed(new Set());
  };

  const allIds = visibleGoals.flatMap((goal) => [goal.id, ...expandableIds(goal.children)]);
  const isAllOpen = allIds.length > 0 && allIds.every(isOpen);
  const toggleAll = () => {
    if (isFiltering) setClosed(new Set(isAllOpen ? allIds : []));
    else setOpened(new Set(isAllOpen ? [] : allIds));
  };

  const closeDialog = () => setDialog(null);
  /** Runs a change that can finish a goal, and celebrates if it just did. */
  const runAndCelebrate = async (goalId, change) => {
    const wasCompleted = goals.find((goal) => goal.id === goalId)?.isCompleted;
    const goal = await runAction(change);
    return !wasCompleted && goal.isCompleted ? goal : null;
  };

  const add = async (parent, values) => {
    await runAction(() => (parent.level ? yearlyGoalsApi.addChild(parent.id, values) : yearlyGoalsApi.addTask(parent.id, values)));
    open(parent.id); // keep showing the new item after the add form is closed
  };

  const actions = {
    today,
    canEdit,
    canComplete,
    isOpen,
    toggle,
    addingTo,
    setAddingTo,
    busyId,
    onAdd: add,
    onAddWithDetails: (parent, title) => setDialog({ type: 'add', parent, title, requestId: newRequestId() }),
    onEdit: (node, goalId) => setDialog({ type: 'edit', node, goalId }),
    onDelete: (node, goalId) => setDialog({ type: 'delete', node, goalId }),
    onComplete: (node, goalId) => setDialog({ type: 'complete', node, goalId }),
    onReflect: (goal) => setDialog({ type: 'reflect', node: goal }),
    onReopen: async (node) => {
      setBusyId(node.id);
      try {
        await runAction(() => yearlyGoalsApi.reopenItem(node.id));
      } catch (error) {
        toast.error(error.message);
      } finally {
        setBusyId(null);
      }
    }
  };

  const [celebration, setCelebration] = useState(null);

  const handleDelete = async () => {
    const { node, goalId } = dialog;
    try {
      if (node.level) setCelebration(await runAndCelebrate(goalId, () => yearlyGoalsApi.deleteItem(node.id)));
      else await runAction(() => yearlyGoalsApi.deleteGoal(node.id));
    } catch (error) {
      toast.error(error.message);
    }
    closeDialog();
  };

  return (
    <>
      {!canEdit && (
        <div className="goals-notice" role="status">
          <LockIcon size={18} />
          <p>
            <strong>{year} is read-only.</strong>{' '}
            {canComplete
              ? `Until ${formatDisplayDate(completionDeadline, { month: 'long', day: 'numeric' })} you can still mark work as completed if you finished it in ${year}.`
              : 'You can look through its goals, but not change them.'}
          </p>
        </div>
      )}

      <YearOverview year={year} overview={data.overview} />

      {goals.length > 0 && <GoalFilters filters={filters} onChange={changeFilters} year={year} isCurrentYear={canEdit} />}

      <div className="goals-toolbar">
        {goals.length > 0 && (
          <p className="goals-toolbar__count" role="status">
            {visibleGoals.length === goals.length ? `${goals.length} ${goals.length === 1 ? 'goal' : 'goals'}` : `${visibleGoals.length} of ${goals.length} goals`}
          </p>
        )}
        {allIds.length > 0 && (
          <button type="button" className="goal-link" onClick={toggleAll}>
            {isAllOpen ? 'Collapse all' : 'Expand all'}
          </button>
        )}
        {canEdit && goals.length > 0 && (
          <Button className="goals-toolbar__add" onClick={() => setDialog({ type: 'goal', requestId: newRequestId() })}>
            <PlusIcon size={18} />
            Add goal
          </Button>
        )}
      </div>

      {goals.length === 0 && (
        <EmptyState
          icon={<CheckCircleIcon size={28} />}
          title={canEdit ? `What do you want to achieve in ${year}?` : `No goals in ${year}`}
          subtitle={canEdit ? 'Add a goal, then break it into smaller steps.' : undefined}
          action={
            canEdit && (
              <Button onClick={() => setDialog({ type: 'goal', requestId: newRequestId() })}>
                <PlusIcon size={18} />
                Add your first goal
              </Button>
            )
          }
        />
      )}
      {goals.length > 0 && visibleGoals.length === 0 && (
        <EmptyState
          title="Nothing matches these filters"
          action={
            <Button variant="secondary" onClick={() => changeFilters(NO_FILTERS)}>
              Clear filters
            </Button>
          }
        />
      )}

      <GoalActionsProvider value={actions}>
        <div className="goals-list">
          {visibleGoals.map((goal) => (
            <GoalCard key={goal.id} goal={goal} />
          ))}
        </div>
      </GoalActionsProvider>

      {dialog?.type === 'goal' && (
        <PlanFormModal
          name="goal"
          year={year}
          onSave={async (values) => {
            const goal = await runAction(() => yearlyGoalsApi.createGoal({ ...values, requestId: dialog.requestId }));
            open(goal.id);
            setAddingTo(goal.id); // tasks usually follow
          }}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === 'add' && (
        <PlanFormModal
          name={levelOf(dialog.parent).child}
          initialTitle={dialog.title}
          year={year}
          onSave={async (values) => {
            await add(dialog.parent, { ...values, requestId: dialog.requestId });
            setAddingTo(null);
          }}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === 'edit' && (
        <PlanFormModal
          name={levelOf(dialog.node).name}
          node={dialog.node}
          year={year}
          onSave={(values) =>
            runAction(() => (dialog.node.level ? yearlyGoalsApi.updateItem(dialog.node.id, values) : yearlyGoalsApi.updateGoal(dialog.node.id, values)))
          }
          onClose={closeDialog}
        />
      )}
      {dialog?.type === 'complete' && (
        <CompletionModal
          node={dialog.node}
          year={year}
          today={today}
          onSave={async (when) => setCelebration(await runAndCelebrate(dialog.goalId, () => yearlyGoalsApi.completeItem(dialog.node.id, when)))}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === 'delete' && (
        <DeleteGoalDialog
          goal={goals.find((goal) => goal.id === dialog.goalId) || dialog.node}
          node={dialog.node}
          onConfirm={handleDelete}
          onClose={closeDialog}
        />
      )}
      {(celebration || dialog?.type === 'reflect') && (
        <ReflectionModal
          key={(celebration || dialog.node).id}
          goal={celebration || dialog.node}
          isCelebration={Boolean(celebration)}
          canEdit={canEdit}
          onSave={(text) => runAction(() => yearlyGoalsApi.saveReflection((celebration || dialog.node).id, text))}
          onClose={() => {
            setCelebration(null);
            closeDialog();
          }}
        />
      )}
    </>
  );
}

export function YearlyGoals() {
  const { year: yearParam } = useParams();
  const today = useToday();
  const currentYear = Number(today.slice(0, 4));
  const year = yearParam === undefined ? currentYear : Number(yearParam);
  const isValid = yearParam === undefined || (/^2\d{3}$/.test(yearParam) && year < currentYear);
  const query = useWorkspace(isValid ? year : currentYear, today);
  // The current year lives at /goals, and a year that has not started has nothing to show
  if (!isValid) return <Navigate to="/goals" replace />;

  return (
    <PageContainer>
      <div className="goals-page">
        <header className="goals-header">
          <div>
            <h1 className="goals-header__title">Yearly Goals & Tasks</h1>
            <p className="goals-header__subtitle">One year, one list. Every step counts towards the goal.</p>
          </div>
          <YearSwitcher year={year} today={today} />
        </header>
        <SectionState query={query}>{query.data && <Workspace key={query.data.year} data={query.data} today={today} />}</SectionState>
      </div>
    </PageContainer>
  );
}
