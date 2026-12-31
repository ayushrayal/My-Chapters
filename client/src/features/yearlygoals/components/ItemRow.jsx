import { CheckIcon, ChevronDownIcon, ChevronRightIcon, EditIcon, PlusIcon, TrashIcon } from '../../../components/common/Icons.jsx';
import { describeDates, formatPercent, levelOf } from '../utils/goals.js';
import { useGoalActions } from './GoalActions.js';
import { InlineAdd } from './InlineAdd.jsx';
import { NoteText } from './NoteText.jsx';
import { RowMenu } from './RowMenu.jsx';

/**
 * A Task, Subtask or Mini-task with everything inside it.
 * An item without children has a checkbox. A parent has an arrow instead: it is completed by
 * what is inside it, so there is nothing to tick.
 */
export function ItemRow({ node, goalId }) {
  const { today, canEdit, canComplete, isOpen, toggle, addingTo, setAddingTo, busyId, onComplete, onReopen, onEdit, onDelete } =
    useGoalActions();
  const { name, child } = levelOf(node);
  const hasChildren = node.children.length > 0;
  const isAdding = addingTo === node.id;
  const isExpanded = isAdding || (hasChildren && isOpen(node.id));
  const children = node.visibleChildren || node.children;
  const doneCount = node.children.filter((item) => item.isCompleted).length;
  const dates = describeDates(node, today);

  const menu = [
    child && { label: `Add ${child}`, icon: PlusIcon, onSelect: () => setAddingTo(node.id) },
    { label: 'Edit', icon: EditIcon, onSelect: () => onEdit(node, goalId) },
    { label: 'Delete', icon: TrashIcon, isDanger: true, onSelect: () => onDelete(node, goalId) }
  ].filter(Boolean);

  return (
    <li className={`goal-item goal-item--${name} ${node.isCompleted ? 'goal-item--done' : ''}`}>
      <div className="goal-item__row">
        {hasChildren ? (
          <button
            type="button"
            className="goal-item__lead"
            aria-expanded={isExpanded}
            aria-label={`${node.title}, ${name}, ${formatPercent(node)}. ${isExpanded ? 'Hide' : 'Show'} what is inside`}
            onClick={() => toggle(node.id)}
          >
            <span className="goal-item__arrow">{isExpanded ? <ChevronDownIcon size={16} /> : <ChevronRightIcon size={16} />}</span>
          </button>
        ) : (
          <button
            type="button"
            role="checkbox"
            className="goal-item__lead"
            aria-checked={node.isCompleted}
            aria-label={`${node.title}, ${name}`}
            disabled={busyId === node.id || (node.isCompleted ? !canEdit : !canComplete)}
            onClick={() => (node.isCompleted ? onReopen(node) : onComplete(node, goalId))}
          >
            <span className="goal-item__box">{node.isCompleted && <CheckIcon size={14} />}</span>
          </button>
        )}

        <div className="goal-item__body">
          {/* The arrow does the same for keyboards and screen readers */}
          <p className="goal-item__title" onClick={hasChildren ? () => toggle(node.id) : undefined}>
            {node.title}
          </p>
          {(hasChildren || dates || node.status === 'INCOMPLETE') && (
            <div className="goal-item__meta">
              {hasChildren && (
                <span className="goal-item__progress">
                  <span className="goal-bar goal-bar--small" aria-hidden="true">
                    <span className="goal-bar__fill" style={{ width: `${node.progress}%` }} />
                  </span>
                  <strong>{formatPercent(node)}</strong>
                  <span>
                    {doneCount} of {node.children.length} done
                  </span>
                </span>
              )}
              {node.status === 'INCOMPLETE' && <span className="goal-tag goal-tag--incomplete">Incomplete</span>}
              {dates && <span className={`goal-date goal-date--${dates.tone}`}>{dates.text}</span>}
            </div>
          )}
          <NoteText text={node.description} />
        </div>

        {canEdit && (
          <div className="goal-item__actions">
            {child && (
              <button
                type="button"
                className="goal-icon-btn goal-item__plus"
                aria-label={`Add ${child} to ${node.title}`}
                title={`Add ${child}`}
                onClick={() => setAddingTo(node.id)}
              >
                <PlusIcon size={18} />
              </button>
            )}
            <RowMenu label={`Options for ${node.title}`} items={menu} />
          </div>
        )}
      </div>

      {isExpanded && (
        <div className="goal-item__inside">
          {children.length > 0 && (
            <ul>
              {children.map((item) => (
                <ItemRow key={item.id} node={item} goalId={goalId} />
              ))}
            </ul>
          )}
          {canEdit && <InlineAdd parent={node} />}
        </div>
      )}
    </li>
  );
}
