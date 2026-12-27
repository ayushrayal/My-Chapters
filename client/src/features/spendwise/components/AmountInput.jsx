import { Input } from '../../../components/common/Input.jsx';

/** Rupee amount field. Text, not number, so commas are accepted and scrolling never changes it. */
export function AmountInput({ label = 'Amount', name = 'amount', ...props }) {
  return (
    <Input
      label={label}
      name={name}
      inputMode="decimal"
      autoComplete="off"
      placeholder="0"
      icon={<span className="spend-rupee">₹</span>}
      required
      {...props}
    />
  );
}
