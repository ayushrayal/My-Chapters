import { useEffect, useMemo, useState } from 'react';
import { BottomSheetModal } from '../common/BottomSheetModal.jsx';
import { ChevronLeftIcon, ChevronRightIcon } from '../../../../components/common/Icons.jsx';
import { getMeasurementLabel, isBodyweightType } from '../../utils/measurement.js';
import {
  formatDay,
  formatNumber,
  formatRecorded,
  groupExerciseSessions,
  sortByDate,
  summarizeExercise
} from '../../utils/analytics.js';
import { ScopeTags } from './ScopeTags.jsx';
import { SessionSortControl } from './SessionSortControl.jsx';

const PAGE_SIZE = 20;

/** Columns depend on how the exercise is measured; nothing is shown that was not recorded. */
function columnsFor(session) {
  const reps = { label: 'Reps', render: (s) => formatNumber(s.reps) };
  if (session.measurementType === 'DURATION') {
    return [{ label: 'Duration', render: (s) => formatRecorded(s.durationMinutes, 'mins', 2) }];
  }
  if (isBodyweightType(session.measurementType)) {
    const hasLoad =
      session.measurementType === 'BODYWEIGHT_LOAD' || session.sets.some((s) => Number(s.extraWeightKg) > 0);
    return hasLoad
      ? [
          reps,
          {
            label: 'Added load',
            render: (s) => (Number(s.extraWeightKg) > 0 ? `+${formatNumber(s.extraWeightKg)} kg` : '–')
          }
        ]
      : [reps];
  }
  return [reps, { label: 'Weight', render: (s) => formatRecorded(s.weightKg, 'kg', 2) }];
}

function SessionCard({ session, showBodyPart }) {
  const columns = columnsFor(session);
  const title = formatDay(session.date, { year: true, weekday: true });
  return (
    <article className="gymflow-session-card" aria-label={`Workout on ${title}`}>
      <header className="gymflow-session-card__header">
        <div className="gymflow-session-card__heading">
          <h4 className="gymflow-session-card__date">{title}</h4>
          <span className="gymflow-session-card__routine">
            {session.routine}
            {showBodyPart && ` · ${session.bodyPart}`}
          </span>
        </div>
        {!session.isFinished && <span className="neo-tag neo-tag--secondary">Not finished</span>}
      </header>
      <table className="gymflow-set-table">
        <thead>
          <tr>
            <th scope="col">Set</th>
            {columns.map((col) => (
              <th key={col.label} scope="col">
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {session.sets.map((set, index) => (
            <tr key={index}>
              <th scope="row">Set {set.setNumber ?? index + 1}</th>
              {columns.map((col) => (
                <td key={col.label}>{col.render(set)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

function SummaryTiles({ tiles }) {
  return (
    <div className={`gymflow-detail-tiles gymflow-detail-tiles--${tiles.length}`}>
      {tiles.map((tile) => (
        <div key={tile.label} className="gymflow-detail-tiles__tile">
          <span className="gymflow-detail-tiles__label">{tile.label}</span>
          <span className="gymflow-detail-tiles__value">{tile.value}</span>
        </div>
      ))}
    </div>
  );
}

function ExerciseSessions({ sessions, scope }) {
  const [order, setOrder] = useState('oldest');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const { tiles, progress } = useMemo(() => summarizeExercise(sessions), [sessions]);

  const sorted = sortByDate(sessions, order);
  const workoutCount = new Set(sessions.map((s) => s.date)).size;
  const showBodyPart = new Set(sessions.map((s) => s.bodyPart)).size > 1;
  const change = progress ? progress.latest.value - progress.first.value : 0;

  return (
    <>
      <ScopeTags scope={scope} count={workoutCount} />
      <SummaryTiles tiles={tiles} />

      {progress && (
        <p className="gymflow-detail-progress">
          {progress.label}: <strong>{formatRecorded(progress.first.value, progress.unit, 2)}</strong> on{' '}
          {formatDay(progress.first.date)} → <strong>{formatRecorded(progress.latest.value, progress.unit, 2)}</strong>{' '}
          on {formatDay(progress.latest.date)}
          <span className={`neo-tag ${change > 0 ? 'neo-tag--success' : 'neo-tag--canvas'}`}>
            {change === 0 ? 'No change' : `${change > 0 ? '+' : '−'}${formatNumber(Math.abs(change), 2)} ${progress.unit}`}
          </span>
        </p>
      )}

      <div className="gymflow-detail-bar">
        <h3 className="gymflow-detail-bar__title">Session by session</h3>
        <SessionSortControl
          value={order}
          onChange={(next) => {
            setOrder(next);
            setVisibleCount(PAGE_SIZE);
          }}
        />
      </div>

      <div className="gymflow-session-grid">
        {sorted.slice(0, visibleCount).map((session) => (
          <SessionCard key={session.key} session={session} showBodyPart={showBodyPart} />
        ))}
      </div>

      {sorted.length > visibleCount && (
        <button
          type="button"
          className="btn btn--secondary gymflow-detail-more"
          onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
        >
          Show {Math.min(PAGE_SIZE, sorted.length - visibleCount)} more ({sorted.length - visibleCount} left)
        </button>
      )}
      <p className="gymflow-detail-note">Completed sets only. “–” means the value was not recorded.</p>
    </>
  );
}

function BodyPartExercises({ bodyPart, exercises, onSelect, scope, sessionCount }) {
  return (
    <>
      <ScopeTags scope={scope} count={sessionCount} />
      <SummaryTiles
        tiles={[
          { label: 'Volume', value: formatRecorded(bodyPart.totalVolume, 'kg', 0) },
          { label: 'Completed sets', value: formatNumber(bodyPart.setsCount) },
          { label: 'Total reps', value: formatRecorded(bodyPart.totalReps) }
        ]}
      />
      <h3 className="gymflow-detail-bar__title">Exercises</h3>
      <ul className="gymflow-drill-list">
        {exercises.map((ex) => (
          <li key={ex.name}>
            <button type="button" className="gymflow-drill-list__item" onClick={() => onSelect(ex.name)}>
              <span className="gymflow-drill-list__text">
                <span className="gymflow-drill-list__name">{ex.name}</span>
                <span className="gymflow-drill-list__meta">
                  {getMeasurementLabel(ex.type, 'Weight & Reps')} · {ex.sessions} {ex.sessions === 1 ? 'session' : 'sessions'}
                </span>
              </span>
              <span className="gymflow-drill-list__best">
                <span className="gymflow-drill-list__best-label">{ex.best.label}</span>
                {ex.best.value}
              </span>
              <ChevronRightIcon size={18} />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * Drill-down for an exercise, or for a body part and then one of its exercises.
 * It only rearranges rows the dashboard already loaded, so its scope is always the dashboard's scope.
 * target: { exerciseName } | { bodyPart: <bodyPartsBreakdown entry> } | null
 */
export function PerformanceDetailModal({ target, rows, scope, onClose }) {
  const bodyPart = target?.bodyPart || null;
  const [pickedExercise, setPickedExercise] = useState(null);
  useEffect(() => setPickedExercise(null), [target]);

  const exerciseName = target?.exerciseName || pickedExercise;

  const sessions = useMemo(
    () => (exerciseName ? groupExerciseSessions(rows, { exerciseName, bodyPart: bodyPart?.name }) : []),
    [rows, exerciseName, bodyPart]
  );

  const { exercises, bodyPartSessions } = useMemo(() => {
    if (!bodyPart) return { exercises: [], bodyPartSessions: 0 };
    const own = rows.filter((row) => row.bodyPart === bodyPart.name);
    return {
      bodyPartSessions: new Set(own.map((row) => row.date)).size,
      exercises: [...new Set(own.map((row) => row.exerciseName))].map((name) => {
        const grouped = groupExerciseSessions(own, { exerciseName: name });
        return {
          name,
          type: grouped.at(-1).measurementType,
          sessions: new Set(grouped.map((s) => s.date)).size,
          best: summarizeExercise(grouped).tiles[0]
        };
      })
    };
  }, [rows, bodyPart]);

  if (!target) return null;

  const latest = sessions.at(-1);
  const bodyParts = [...new Set(sessions.map((s) => s.bodyPart).filter(Boolean))].join(', ');

  return (
    <BottomSheetModal
      isOpen
      onClose={onClose}
      title={exerciseName || bodyPart.name}
      subtitle={
        exerciseName
          ? [bodyParts, getMeasurementLabel(latest?.measurementType, 'Weight & Reps')].filter(Boolean).join(' · ')
          : 'Pick an exercise to see every set'
      }
      maxWidth="860px"
      className="gymflow-detail-modal"
    >
      {bodyPart && pickedExercise && (
        <button
          type="button"
          className="btn btn--sm btn--secondary gymflow-detail-back"
          onClick={() => setPickedExercise(null)}
        >
          <ChevronLeftIcon size={16} />
          <span>All {bodyPart.name} exercises</span>
        </button>
      )}

      {exerciseName ? (
        sessions.length > 0 ? (
          <ExerciseSessions key={exerciseName} sessions={sessions} scope={scope} />
        ) : (
          <p className="gymflow-detail-empty">No completed sets of this exercise match the current filters.</p>
        )
      ) : (
        <BodyPartExercises
          bodyPart={bodyPart}
          exercises={exercises}
          onSelect={setPickedExercise}
          scope={scope}
          sessionCount={bodyPartSessions}
        />
      )}
    </BottomSheetModal>
  );
}
