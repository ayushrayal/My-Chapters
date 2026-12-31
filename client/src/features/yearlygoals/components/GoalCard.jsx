import { ChevronDownIcon, ChevronRightIcon, EditIcon, PlusIcon, TrashIcon } from '../../../components/common/Icons.jsx';
import { describeDates, formatPercent } from '../utils/goals.js';
import { useGoalActions } from './GoalActions.js';
import { InlineAdd } from './InlineAdd.jsx';
import { ItemRow } from './ItemRow.jsx';
import { NoteText } from './NoteText.jsx';
import { RowMenu } from './RowMenu.jsx';

const STATUS_LABELS = { ACTIVE: 'Active', PENDING: 'Pending', INCOMPLETE: 'Incomplete', COMPLETED: 'Completed' };

/** A Main Goal: always shows its progress, and its tasks when opened. */
export function GoalCard({ goal }) {
  const { today, canEdit, isOpen, toggle, addingTo, setAddingTo, onEdit, onDelete, onReflect } = useGoalActions();
  const isExpanded = addingTo === goal.id || isOpen(goal.id);
  const tasks = goal.visibleChildren || goal.children;
  const doneCount = goal.children.filter((task) => task.isCompleted).length;
  const dates = describeDates(goal, today);
  const titleId = `goal-${goal.id}`;

  return (
    <article className={`goal-card ${goal.isCompleted ? 'goal-card--done' : ''}`} aria-labelledby={titleId}>
      <div className="goal-card__head">
        <button
          type="button"
          className="goal-card__toggle"
          aria-expanded={isExpanded}
          aria-label={`${isExpanded ? 'Hide' : 'Show'} tasks of ${goal.title}`}
          onClick={() => toggle(goal.id)}
        >
          {isExpanded ? <ChevronDownIcon size={20} /> : <ChevronRightIcon size={20} />}
        </button>
        <div className="goal-card__main" onClick={() => toggle(goal.id)}>
          <h2 id={titleId} className="goal-card__title">
            {goal.title}
          </h2>
          <div className="goal-card__meta">
            <span className={`goal-tag goal-tag--${goal.status.toLowerCase()}`}>{STATUS_LABELS[goal.status]}</span>
            <span>{goal.children.length === 0 ? 'No tasks yet' : `${doneCount} of ${goal.children.length} tasks`}</span>
            {dates && <span className={`goal-date goal-date--${dates.tone}`}>{dates.text}</span>}
          </div>
        </div>
        <span className="goal-card__percent">{formatPercent(goal)}</span>
        {canEdit && (
          <RowMenu
            label={`Options for ${goal.title}`}
            items={[
              { label: 'Add task', icon: PlusIcon, onSelect: () => setAddingTo(goal.id) },
              { label: 'Edit', icon: EditIcon, onSelect: () => onEdit(goal, goal.id) },
              { label: 'Delete', icon: TrashIcon, isDanger: true, onSelect: () => onDelete(goal, goal.id) }
            ]}
          />
        )}
      </div>
      <div
        className="goal-bar"
        role="progressbar"
        aria-label={`Progress of ${goal.title}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.floor(goal.progress)}
      >
        <span className="goal-bar__fill" style={{ width: `${goal.progress}%` }} />
      </div>

      {isExpanded && (
        <div className="goal-card__inside">
          <NoteText text={goal.description} />
          {tasks.length > 0 && (
            <ul>
              {tasks.map((task) => (
                <ItemRow key={task.id} node={task} goalId={goal.id} />
              ))}
            </ul>
          )}
          {tasks.length === 0 && !canEdit && <p className="goal-card__empty">This goal has no tasks.</p>}
          {canEdit && <InlineAdd parent={goal} />}
          {(goal.reflection || (goal.isCompleted && canEdit)) && (
            <section className="goal-reflection" aria-label={`Reflection on ${goal.title}`}>
              {goal.reflection && (
                <>
                  <h3 className="goal-reflection__title">Reflection</h3>
                  <p className="goal-reflection__text">{goal.reflection}</p>
                </>
              )}
              {goal.isCompleted && canEdit && (
                <button type="button" className="goal-link" onClick={() => onReflect(goal)}>
                  {goal.reflection ? 'Edit reflection' : 'Write a reflection'}
                </button>
              )}
            </section>
          )}
        </div>
      )}
    </article>
  );
}
