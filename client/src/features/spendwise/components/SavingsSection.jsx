import { useMemo, useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { SectionHeader } from '../../../components/common/SectionHeader.jsx';
import { WindowCard } from '../../../components/common/WindowCard.jsx';
import { useEntries, useMonthlySavings } from '../hooks/useSpendwise.js';
import { fillMonths, formatMonth, monthRange } from '../utils/format.js';
import { EntryFormModal } from './EntryFormModal.jsx';
import { EntryList } from './EntryList.jsx';
import { MonthlySavingsChart } from './MonthlySavingsChart.jsx';
import { SectionState } from './SectionState.jsx';
import { SpendStat } from './SpendStat.jsx';

export function SavingsSection({ today }) {
  const monthly = useMonthlySavings();
  const [month, setMonth] = useState(null);
  const [isAdding, setIsAdding] = useState(false);
  const entries = useEntries('saving', useMemo(() => (month ? monthRange(month) : {}), [month]));

  const months = useMemo(() => fillMonths(monthly.data || [], today), [monthly.data, today]);
  const totalSaved = Math.round((monthly.data || []).reduce((sum, row) => sum + row.total, 0) * 100) / 100;

  return (
    <section className="spend-section">
      <SectionHeader
        title="Savings"
        subtitle="Add any amount whenever you like. Savings are taken out of your remaining balance."
        actions={
          <Button variant="accent" onClick={() => setIsAdding(true)}>
            + Add Savings
          </Button>
        }
      />

      <SectionState query={monthly}>
        <div className="spend-stats spend-stats--two">
          <SpendStat label="Total Saved" amount={totalSaved} subvalue="All time" accentColor="lime" />
          <SpendStat label="Saved This Month" amount={months.at(-1).total} subvalue={formatMonth(today.slice(0, 7))} accentColor="green" />
        </div>
        <WindowCard title="Savings by month">
          <MonthlySavingsChart months={months} selectedMonth={month} onSelect={setMonth} />
        </WindowCard>
      </SectionState>

      <SectionState query={entries}>
        <WindowCard
          title={month ? formatMonth(month) : 'All savings entries'}
          action={
            month && (
              <Button variant="secondary" size="sm" onClick={() => setMonth(null)}>
                Show all
              </Button>
            )
          }
        >
          <EntryList
            kind="saving"
            query={entries}
            today={today}
            emptyText={month ? `No savings in ${formatMonth(month)}.` : 'No savings yet. Add your first amount.'}
          />
        </WindowCard>
      </SectionState>

      {isAdding && <EntryFormModal kind="saving" today={today} onClose={() => setIsAdding(false)} />}
    </section>
  );
}
