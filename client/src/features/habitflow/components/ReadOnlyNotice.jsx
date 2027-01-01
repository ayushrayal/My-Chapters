import { LockIcon } from '../../../components/common/Icons.jsx';

export function ReadOnlyNotice({ year }) {
  return (
    <div className="goals-notice" role="status">
      <LockIcon size={18} />
      <p>
        <strong>{year} is read-only.</strong> The year has ended, so its check-ins stay as they are.
      </p>
    </div>
  );
}
