import { useState } from 'react';
import { BottomSheetModal } from '../common/BottomSheetModal.jsx';
import { formatDay, formatRecorded, sortByDate } from '../../utils/analytics.js';
import { ScopeTags } from './ScopeTags.jsx';
import { SessionSortControl } from './SessionSortControl.jsx';

const PAGE_SIZE = 30;

const STATUS = {
  COMPLETED: { label: 'Completed', tone: 'success' },
  PARTIAL: { label: 'Partial', tone: 'secondary' },
  SKIPPED: { label: 'Skipped', tone: 'error' }
};

/** Every cardio record in the dashboard's current scope; sessions arrive oldest first. */
export function CardioHistoryModal({ isOpen, sessions = [], scope, onClose }) {
  const [order, setOrder] = useState('newest');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sorted = sortByDate(sessions, order);

  return (
    <BottomSheetModal
      isOpen={isOpen}
      onClose={onClose}
      title="Treadmill & Cardio"
      subtitle="Every recorded session"
      maxWidth="860px"
      className="gymflow-detail-modal"
    >
      <ScopeTags scope={scope} count={sessions.length} />
      <div className="gymflow-detail-bar">
        <h3 className="gymflow-detail-bar__title">Sessions</h3>
        <SessionSortControl
          value={order}
          onChange={(next) => {
            setOrder(next);
            setVisibleCount(PAGE_SIZE);
          }}
        />
      </div>

      <div className="gymflow-table-frame">
      <table className="gymflow-set-table gymflow-set-table--cardio">
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Time</th>
            <th scope="col">Calories</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, visibleCount).map((s) => {
            const status = STATUS[s.status] || { label: s.status, tone: 'canvas' };
            return (
              <tr key={s.date}>
                <th scope="row">
                  {formatDay(s.date, { year: true })}
                  <span className="gymflow-set-table__meta">{s.templateName}</span>
                  {s.status === 'SKIPPED' && s.skippedReason && (
                    <span className="gymflow-set-table__meta">Reason: {s.skippedReason}</span>
                  )}
                </th>
                <td>
                  {formatRecorded(s.minutes, 'mins')}
                  {s.status !== 'SKIPPED' && s.targetMinutes > 0 && (
                    <span className="gymflow-set-table__meta">Target {s.targetMinutes}</span>
                  )}
                </td>
                <td>{formatRecorded(s.calories, 'kcal', 0)}</td>
                <td>
                  <span className={`neo-tag neo-tag--${status.tone}`}>{status.label}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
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
      <p className="gymflow-detail-note">“–” means the value was not recorded.</p>
    </BottomSheetModal>
  );
}
