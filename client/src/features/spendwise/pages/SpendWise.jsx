import { Navigate, useParams } from 'react-router-dom';
import { PageContainer } from '../../../components/common/PageContainer.jsx';
import { ChallengeSection } from '../components/ChallengeSection.jsx';
import { DashboardSection } from '../components/DashboardSection.jsx';
import { EntriesSection } from '../components/EntriesSection.jsx';
import { LoansSection } from '../components/LoansSection.jsx';
import { SalarySection } from '../components/SalarySection.jsx';
import { SavingsSection } from '../components/SavingsSection.jsx';
import { SpendTabs } from '../components/SpendTabs.jsx';
import { useToday } from '../hooks/useSpendwise.js';

const SECTIONS = {
  dashboard: (today) => <DashboardSection today={today} />,
  salary: (today) => <SalarySection today={today} />,
  // Separate keys, so filters are not carried from one to the other
  expenses: (today) => <EntriesSection key="expense" kind="expense" today={today} />,
  savings: (today) => <SavingsSection today={today} />,
  income: (today) => <EntriesSection key="income" kind="income" today={today} />,
  loans: (today) => <LoansSection today={today} />,
  challenge: (today) => <ChallengeSection today={today} />
};

export function SpendWise() {
  const { section = 'dashboard' } = useParams();
  const today = useToday();
  const renderSection = Object.hasOwn(SECTIONS, section) ? SECTIONS[section] : null;
  if (!renderSection) return <Navigate to="/spendwise" replace />;

  return (
    <PageContainer>
      <div className="spend-page">
        <header className="spend-header">
          <h1 className="spend-header__title">SpendWise</h1>
          <p className="spend-header__subtitle">Your salary, spending, savings and loans in one place.</p>
        </header>
        <SpendTabs />
        {renderSection(today)}
      </div>
    </PageContainer>
  );
}
