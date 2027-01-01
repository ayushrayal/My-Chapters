import { useState } from 'react';
import {
  PlusIcon,
  CheckIcon,
  LockIcon,
  MoreHorizontalIcon
} from '../../../components/common/Icons.jsx';
import { FolderCard } from '../../../components/common/WindowCard.jsx';
import { FilterChips } from '../../../components/common/FilterControl/FilterChips.jsx';

export function DailyTimeline({
  schedule,
  onOpenTaskModal,
  onOpenSkipModal,
  onCompleteTask,
  onRevertTaskToPending,
  onDeleteTask,
  onCreateTaskQuick
}) {
  const [filterBlockId, setFilterBlockId] = useState('ALL');
  const [inlineBlockId, setInlineBlockId] = useState(null);
  const [inlineTaskTitle, setInlineTaskTitle] = useState('');
  const [activeMenuTaskId, setActiveMenuTaskId] = useState(null);

  if (!schedule || (!schedule.blocks?.length && !schedule.tasks?.length)) {
    return (
      <div className="empty-state" style={{ padding: '36px 20px' }}>
        <div className="empty-state__icon">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--color-ink)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
            <path d="M12 14v4" />
            <path d="M10 16h4" />
          </svg>
        </div>
        <h3 className="empty-state__title">Plan Your Day with Dayflow</h3>
        <p className="empty-state__subtitle">
          Apply a template to get started, or add your first routine block to begin tracking your day.
        </p>
      </div>
    );
  }

  const blocks = schedule.blocks || [];
  const tasks = schedule.tasks || [];
  const isFinished = schedule.isFinished;

  const filteredBlocks =
    filterBlockId === 'ALL'
      ? blocks
      : blocks.filter((b) => (b._id || b.id) === filterBlockId);

  const handleStartInline = (bId) => {
    setInlineBlockId(bId);
    setInlineTaskTitle('');
  };

  const handleCancelInline = () => {
    setInlineBlockId(null);
    setInlineTaskTitle('');
  };

  const handleSaveInline = async (bId) => {
    if (!inlineTaskTitle.trim()) {
      handleCancelInline();
      return;
    }
    if (onCreateTaskQuick) {
      await onCreateTaskQuick({
        blockId: bId,
        title: inlineTaskTitle.trim()
      });
    } else {
      onOpenTaskModal(null, bId);
    }
    handleCancelInline();
  };

  const handleKeyDownInline = (e, bId) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSaveInline(bId);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      handleCancelInline();
    }
  };

  return (
    <div className="daily-timeline-redesign" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* 1. BLOCK FILTER BAR: FilterChips in single-line scroll */}
      {blocks.length > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', overflowX: 'auto', padding: '2px 0 6px' }}>
          <FilterChips
            options={[
              { value: 'ALL', label: 'All Blocks', badge: tasks.length },
              ...blocks.map((block) => {
                const bId = block._id || block.id;
                const count = tasks.filter((t) => t.blockId === bId).length;
                return {
                  value: bId,
                  label: block.name,
                  badge: count
                };
              })
            ]}
            value={filterBlockId}
            onChange={setFilterBlockId}
          />
        </div>
      )}

      {/* 2. TIMELINE BLOCKS AS FOLDER CARDS */}
      <div className="timeline-stream" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {filteredBlocks.map((block) => {
          const bId = block._id || block.id;
          const bIdStr = (block.id || block._id)?.toString();
          const blockTasks = tasks.filter((t) => {
            const tBlockId = (t.blockId?._id || t.blockId?.id || t.blockId)?.toString();
            return tBlockId === bIdStr;
          });
          const hasMandatoryRequirement = block.tasksRequired;
          const isEmpty = blockTasks.length === 0;
          const isCurrent = block.status === 'CURRENT';

          return (
            <FolderCard
              key={bId}
              tabLabel={`${block.startTime} – ${block.endTime}`}
              tabColor={isCurrent ? 'lime' : 'blue'}
              style={isCurrent ? { borderLeft: '6px solid var(--color-primary)' } : undefined}
            >
              <div className="dayflow-block">
                <div className="dayflow-block__header">
                  <div className="dayflow-block__heading">
                    <h3 className="dayflow-block__name">{block.name}</h3>

                    {hasMandatoryRequirement && (
                      <span className="neo-tag neo-tag--canvas">
                        <LockIcon size={12} />
                        <span>Mandatory</span>
                      </span>
                    )}

                    {isCurrent && <span className="neo-tag neo-tag--lime">NOW</span>}
                  </div>

                  {!isFinished && inlineBlockId !== bId && (
                    <button
                      type="button"
                      className="btn btn--sm btn--secondary dayflow-block__add-btn"
                      onClick={() => handleStartInline(bId)}
                      aria-label={`+ Add task to ${block.name}`}
                    >
                      <PlusIcon size={14} />
                      <span>Add task</span>
                    </button>
                  )}
                </div>

                {block.description && <p className="dayflow-block__description">{block.description}</p>}

                {/* Inline task input form */}
                {!isFinished && inlineBlockId === bId && (
                  <div className="dayflow-inline-form">
                    <div className="input-wrapper">
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Task name..."
                        aria-label={`New task in ${block.name}`}
                        value={inlineTaskTitle}
                        onChange={(e) => setInlineTaskTitle(e.target.value)}
                        onKeyDown={(e) => handleKeyDownInline(e, bId)}
                        autoFocus
                      />
                    </div>
                    <button type="button" className="btn btn--primary" onClick={() => handleSaveInline(bId)}>
                      Save
                    </button>
                    <button type="button" className="btn btn--secondary" onClick={handleCancelInline}>
                      Cancel
                    </button>
                  </div>
                )}

                {isEmpty ? (
                  <div className="dayflow-block__empty">
                    {hasMandatoryRequirement ? '⚠️ Requires task' : 'No tasks scheduled'}
                  </div>
                ) : (
                  <div className="dayflow-block__tasks">
                    {blockTasks.map((task, taskIndex) => {
                      const taskId = task._id || task.id;
                      const isCompleted = task.status === 'COMPLETED';
                      const isSkipped = task.status === 'SKIPPED';
                      const isPending = !isCompleted && !isSkipped;
                      const isMenuOpen = activeMenuTaskId === taskId;
                      const isMandatory = task.isMandatory || task.mandatory || (hasMandatoryRequirement && taskIndex === 0);
                      const cardio = task.treadmill || task.treadmillDetails;
                      const revertTask = () => onRevertTaskToPending && onRevertTaskToPending(taskId);

                      return (
                        <div
                          key={taskId}
                          className={`dayflow-task ${isCompleted ? 'dayflow-task--completed' : ''} ${isSkipped ? 'dayflow-task--skipped' : ''}`}
                        >
                          <button
                            type="button"
                            className="dayflow-task__check"
                            onClick={() => {
                              if (isCompleted && onRevertTaskToPending) {
                                onRevertTaskToPending(taskId);
                              } else {
                                onCompleteTask(taskId);
                              }
                            }}
                            disabled={isFinished}
                            aria-label={isCompleted ? `Uncheck "${task.title}"` : `Toggle "${task.title}" complete`}
                          >
                            {isCompleted && <CheckIcon size={16} />}
                          </button>

                          <div className="dayflow-task__body">
                            <div className="dayflow-task__title-row">
                              <span className="dayflow-task__title">{task.title}</span>
                              {isMandatory && <span className="neo-tag neo-tag--lime">Mandatory</span>}
                            </div>

                            {task.description && <p className="dayflow-task__description">{task.description}</p>}

                            {cardio && (
                              <span className="dayflow-task__cardio">
                                🏃 Cardio: {cardio.actualMinutes || 0} mins · {cardio.caloriesBurned || 0} kcal
                              </span>
                            )}

                            <div className="dayflow-task__status">
                              {isCompleted && <span className="neo-tag neo-tag--success">Completed</span>}
                              {isSkipped && <span className="neo-tag neo-tag--error">Skipped</span>}
                              {isPending && <span className="neo-tag neo-tag--secondary">Pending</span>}
                              {isCompleted && task.completedAt && (
                                <span className="dayflow-task__time">
                                  Completed at {new Date(task.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              )}
                            </div>

                            {isSkipped && (
                              <p className="dayflow-task__reason">
                                Reason: {task.skippedReason || 'No reason provided'}
                              </p>
                            )}
                          </div>

                          {!isFinished && (
                            <div className="dayflow-task__menu">
                              <button
                                type="button"
                                className="btn btn--sm btn--secondary dayflow-task__menu-btn"
                                onClick={() => setActiveMenuTaskId(isMenuOpen ? null : taskId)}
                                aria-label="More task actions"
                                aria-expanded={isMenuOpen}
                              >
                                <MoreHorizontalIcon size={16} />
                              </button>

                              {isMenuOpen && (
                                <div className="dayflow-task__dropdown">
                                  {!isPending && (
                                    <button
                                      type="button"
                                      className="dayflow-task-menu-item"
                                      onClick={() => {
                                        setActiveMenuTaskId(null);
                                        revertTask();
                                      }}
                                    >
                                      Revert to Pending
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="dayflow-task-menu-item"
                                    onClick={() => {
                                      setActiveMenuTaskId(null);
                                      onOpenTaskModal(task, bId);
                                    }}
                                  >
                                    Edit Task
                                  </button>
                                  <button
                                    type="button"
                                    className="dayflow-task-menu-item dayflow-task-menu-item--danger"
                                    onClick={() => {
                                      setActiveMenuTaskId(null);
                                      onDeleteTask(taskId);
                                    }}
                                  >
                                    Delete Task
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          {!isFinished && (
                            <div className="dayflow-task__actions">
                              {isCompleted ? (
                                <button
                                  type="button"
                                  className="btn btn--secondary"
                                  onClick={revertTask}
                                  aria-label={`Undo complete and revert "${task.title}" to pending`}
                                >
                                  Revert
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn--primary"
                                  onClick={() => onCompleteTask(taskId)}
                                  aria-label={`Mark "${task.title}" complete`}
                                >
                                  <CheckIcon size={16} />
                                  <span>Complete</span>
                                </button>
                              )}

                              {isSkipped ? (
                                <button
                                  type="button"
                                  className="btn btn--secondary"
                                  onClick={revertTask}
                                  aria-label={`Revert skipped "${task.title}" to pending`}
                                >
                                  Revert
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn--secondary"
                                  onClick={() => onOpenSkipModal(task)}
                                  aria-label={isCompleted ? `Change "${task.title}" to skipped` : `Skip "${task.title}" with reason`}
                                >
                                  Skip
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </FolderCard>
          );
        })}
      </div>
    </div>
  );
}
