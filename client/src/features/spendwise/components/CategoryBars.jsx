import { formatMoney } from '../utils/format.js';

/** Category totals as bars. With `onSelect`, each row filters the history by that category. */
export function CategoryBars({ rows, selectedId, onSelect }) {
  const largest = rows[0]?.total || 1;
  const sum = rows.reduce((total, row) => total + row.total, 0) || 1;
  const RowTag = onSelect ? 'button' : 'div';

  return (
    <ul className="spend-bars">
      {rows.map((row) => {
        const isSelected = row.id === selectedId;
        return (
          <li key={row.id}>
            <RowTag
              className={`spend-bars__row ${isSelected ? 'spend-bars__row--selected' : ''}`}
              {...(onSelect && { type: 'button', 'aria-pressed': isSelected, onClick: () => onSelect(isSelected ? 'ALL' : row.id) })}
            >
              <span className="spend-bars__name">{row.name}</span>
              <span className="spend-bars__value">
                {formatMoney(row.total)} <small>{Math.round((row.total / sum) * 100)}%</small>
              </span>
              <span className="spend-bars__track" aria-hidden="true">
                <span className="spend-bars__fill" style={{ width: `${Math.max(2, (row.total / largest) * 100)}%` }} />
              </span>
            </RowTag>
          </li>
        );
      })}
    </ul>
  );
}
