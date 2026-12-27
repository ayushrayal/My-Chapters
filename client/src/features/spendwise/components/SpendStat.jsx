import { StatCard } from '../../../components/common/StatCard.jsx';
import { formatMoney } from '../utils/format.js';

/** StatCard for a money value. Long amounts use a smaller size so they always fit. */
export function SpendStat({ amount, className = '', ...props }) {
  const value = formatMoney(amount);
  const classes = [
    'spend-stat',
    value.length > 9 ? 'spend-stat--long' : '',
    amount < 0 ? 'spend-stat--negative' : '',
    className
  ];
  return <StatCard value={value} className={classes.filter(Boolean).join(' ')} {...props} />;
}
