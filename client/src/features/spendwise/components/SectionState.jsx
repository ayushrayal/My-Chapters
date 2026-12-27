import { Button } from '../../../components/common/Button.jsx';
import { parseApiError } from '../../../utils/error-handler.js';

/** Loading and error states for a section. Shows `children` once `query` has data. */
export function SectionState({ query, children }) {
  if (query.data) return children;
  if (query.isError) {
    return (
      <div className="alert alert--error spend-error" role="alert">
        <div className="alert__content">
          <p className="alert__title">Could not load this section</p>
          <p>{parseApiError(query.error).message}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => query.refetch()}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <div className="spend-skeleton" role="status" aria-label="Loading">
      <div className="card" />
      <div className="card" />
    </div>
  );
}
