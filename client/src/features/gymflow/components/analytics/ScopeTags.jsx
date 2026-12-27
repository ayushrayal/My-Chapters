import { describeScope } from '../../utils/analytics.js';

/** The filters behind the numbers in a pop-up, so they are never read out of context. */
export function ScopeTags({ scope, count, noun = 'session' }) {
  const { period, sessions, filters } = describeScope(scope);
  return (
    <div className="gymflow-scope-tags" aria-label="Applied analytics filters">
      <span className="neo-tag neo-tag--lime">
        {count} {count === 1 ? noun : `${noun}s`}
      </span>
      {[period, sessions, ...filters].map((text) => (
        <span key={text} className="neo-tag neo-tag--canvas">
          {text}
        </span>
      ))}
    </div>
  );
}
