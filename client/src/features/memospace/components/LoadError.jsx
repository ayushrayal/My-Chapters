import { Link } from 'react-router-dom';
import { Button } from '../../../components/common/Button.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { AlertCircleIcon } from '../../../components/common/Icons.jsx';
import { parseApiError } from '../../../utils/error-handler.js';

const MESSAGES = {
  401: { title: 'Your session has ended', subtitle: 'Sign in again to open your memories.' },
  403: { title: 'You cannot open this', subtitle: 'This memory does not belong to your Space.' },
  404: { title: 'Memory not found', subtitle: 'It may have been deleted, or the link is not right.' }
};

/** Says why something could not be loaded and offers the step that can help. */
export function LoadError({ error, onRetry, showBackLink = false }) {
  const { status, isNetworkError, message } = parseApiError(error);
  // The server also answers 400 when the ID in the address is malformed
  const known = MESSAGES[status === 400 && showBackLink ? 404 : status];
  const { title, subtitle } = known || {
    title: isNetworkError ? 'No connection' : 'Something went wrong',
    subtitle: message
  };
  return (
    <EmptyState
      role="alert"
      icon={<AlertCircleIcon size={24} />}
      title={title}
      subtitle={subtitle}
      action={
        <div className="memo-actions">
          {!known && <Button onClick={onRetry}>Try again</Button>}
          {status === 401 ? (
            <Link to="/signin" className="btn btn--primary btn--md">
              Sign in
            </Link>
          ) : (
            showBackLink && (
              <Link to="/memospace" className="btn btn--secondary btn--md">
                Back to MemoSpace
              </Link>
            )
          )}
        </div>
      }
    />
  );
}
