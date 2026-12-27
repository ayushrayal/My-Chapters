import { SegmentedFilter } from '../../../../components/common/FilterControl/index.js';

const OPTIONS = [
  { id: 'oldest', label: 'Oldest first' },
  { id: 'newest', label: 'Newest first' }
];

export function SessionSortControl({ value, onChange }) {
  return <SegmentedFilter options={OPTIONS} value={value} onChange={onChange} ariaLabel="Sort sessions by date" />;
}
