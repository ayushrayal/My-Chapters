import { describeDue } from '../utils/format.js';

export function DueTag({ loan }) {
  const { tag, tone } = describeDue(loan);
  return <span className={`neo-tag spend-tag spend-tag--${tone}`}>{tag}</span>;
}
