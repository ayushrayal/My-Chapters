import { NavLink } from 'react-router-dom';
import { BarChartIcon } from '../../../components/common/Icons.jsx';
import { BanknoteIcon, ChallengeIcon, IncomeIcon, LoanIcon, ReceiptIcon, SavingsIcon } from './SpendIcons.jsx';

const TABS = [
  { to: '/spendwise', label: 'Dashboard', icon: BarChartIcon },
  { to: '/spendwise/salary', label: 'Salary', icon: BanknoteIcon },
  { to: '/spendwise/expenses', label: 'Expenses', icon: ReceiptIcon },
  { to: '/spendwise/savings', label: 'Savings', icon: SavingsIcon },
  { to: '/spendwise/income', label: 'Additional Income', shortLabel: 'Income', icon: IncomeIcon },
  { to: '/spendwise/loans', label: 'Loans & EMIs', shortLabel: 'Loans', icon: LoanIcon },
  { to: '/spendwise/challenge', label: '365-Day Challenge', shortLabel: '365 Days', icon: ChallengeIcon }
];

export function SpendTabs() {
  return (
    <nav className="spend-tabs" aria-label="SpendWise sections">
      {TABS.map(({ to, label, shortLabel, icon: TabIcon }) => (
        <NavLink
          key={to}
          to={to}
          end
          aria-label={label}
          className={({ isActive }) => `spend-tabs__tab ${isActive ? 'spend-tabs__tab--active' : ''}`}
        >
          <TabIcon size={16} />
          <span className="spend-tabs__full">{label}</span>
          <span className="spend-tabs__short">{shortLabel || label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
