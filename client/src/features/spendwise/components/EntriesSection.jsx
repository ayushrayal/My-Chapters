import { useMemo, useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { FilterBar } from '../../../components/common/FilterControl/FilterBar.jsx';
import { FilterSelect } from '../../../components/common/FilterControl/FilterSelect.jsx';
import { Input } from '../../../components/common/Input.jsx';
import { SectionHeader } from '../../../components/common/SectionHeader.jsx';
import { WindowCard } from '../../../components/common/WindowCard.jsx';
import { addDaysToDateString } from '../../../utils/date-utils.js';
import { CategoryManagementModal } from '../../someday/components/CategoryManagementModal.jsx';
import { useCategories, useEntries, useSpendDashboard, useSpendwiseAction } from '../hooks/useSpendwise.js';
import { spendwiseApi } from '../services/spendwise.api.js';
import { formatDate, monthRange, nextMonth, plural } from '../utils/format.js';
import { CategoryBars } from './CategoryBars.jsx';
import { EntryFormModal } from './EntryFormModal.jsx';
import { EntryList } from './EntryList.jsx';
import { ExpenseCategoriesModal } from './ExpenseCategoriesModal.jsx';
import { SectionState } from './SectionState.jsx';
import { SpendStat } from './SpendStat.jsx';

const TEXT = {
  expense: {
    title: 'Expenses',
    subtitle: 'Everyday spending. Loan payments are recorded under Loans & EMIs.',
    add: 'Add Expense',
    total: 'Total Expenses',
    byCategory: 'Spending by category',
    history: 'Expense history',
    empty: 'No expenses in this period.'
  },
  income: {
    title: 'Additional Income',
    subtitle: 'Money you receive apart from your salary.',
    add: 'Add Income',
    total: 'Total Additional Income',
    byCategory: 'Income by category',
    history: 'Income history',
    empty: 'No additional income in this period.'
  }
};

function periodRange(period, { today, cycle, custom }) {
  const month = today.slice(0, 7);
  switch (period) {
    case 'cycle':
      return { startDate: cycle.startDate };
    case 'month':
      return { startDate: `${month}-01` };
    case 'last-month':
      return monthRange(nextMonth(month, -1));
    case 'custom':
      return { startDate: custom.startDate || undefined, endDate: custom.endDate || undefined };
    default:
      return {};
  }
}

/** Expenses and Additional Income: the same screen with different records. */
export function EntriesSection({ kind, today }) {
  const text = TEXT[kind];
  const runAction = useSpendwiseAction();
  const dashboard = useSpendDashboard(today);
  const { data: categories = [] } = useCategories(kind);
  const cycle = dashboard.data?.salary.currentCycle;

  const [chosenPeriod, setPeriod] = useState(null);
  const [custom, setCustom] = useState(() => ({ startDate: addDaysToDateString(today, -30), endDate: today }));
  const [categoryId, setCategoryId] = useState('ALL');
  const [isAdding, setIsAdding] = useState(false);
  const [isManaging, setIsManaging] = useState(false);

  // Same period as the dashboard cards by default
  const period = chosenPeriod || (cycle ? 'cycle' : 'all');
  const customError =
    period === 'custom' && custom.startDate && custom.endDate && custom.startDate > custom.endDate
      ? 'End date must be on or after the start date'
      : null;

  const filters = useMemo(() => {
    const range = periodRange(period, { today, cycle, custom });
    return { ...range, ...(categoryId !== 'ALL' && { categoryId }) };
  }, [period, today, cycle, custom, categoryId]);
  const isReady = !dashboard.isPending && !customError;
  const entries = useEntries(kind, filters, isReady);

  const periods = [
    ...(cycle ? [{ value: 'cycle', label: `This salary cycle (from ${formatDate(cycle.startDate)})` }] : []),
    { value: 'month', label: 'This month' },
    { value: 'last-month', label: 'Last month' },
    { value: 'all', label: 'All time' },
    { value: 'custom', label: 'Custom dates' }
  ];
  const categoryName = categories.find((category) => category.id === categoryId)?.name;

  return (
    <section className="spend-section">
      <SectionHeader
        title={text.title}
        subtitle={text.subtitle}
        actions={
          <>
            <Button variant="secondary" onClick={() => setIsManaging(true)}>
              {kind === 'expense' ? 'Categories & Budgets' : 'Categories'}
            </Button>
            <Button variant="accent" onClick={() => setIsAdding(true)}>
              + {text.add}
            </Button>
          </>
        }
      />

      <FilterBar>
        <FilterSelect label="Period" value={period} onChange={setPeriod} options={periods} />
        <FilterSelect
          label="Category"
          value={categoryId}
          onChange={setCategoryId}
          options={[{ value: 'ALL', label: 'All categories' }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
        />
      </FilterBar>
      {period === 'custom' && (
        <div className="spend-dates">
          <Input
            label="From"
            name="startDate"
            type="date"
            max={today}
            value={custom.startDate}
            onChange={(event) => setCustom({ ...custom, startDate: event.target.value })}
          />
          <Input
            label="To"
            name="endDate"
            type="date"
            max={today}
            value={custom.endDate}
            onChange={(event) => setCustom({ ...custom, endDate: event.target.value })}
            error={customError}
          />
        </div>
      )}

      <SectionState query={entries}>
        <div className="spend-split">
          <div className="spend-stack">
            <SpendStat
              label={categoryName ? `${text.total} · ${categoryName}` : text.total}
              amount={entries.total}
              subvalue={plural(entries.count, 'record')}
              accentColor={kind === 'expense' ? 'navy' : 'green'}
            />
            {entries.byCategory.length > 0 && (
              <WindowCard title={text.byCategory}>
                <CategoryBars rows={entries.byCategory} selectedId={categoryId} onSelect={setCategoryId} />
              </WindowCard>
            )}
          </div>
          <WindowCard title={text.history}>
            <EntryList kind={kind} query={entries} today={today} emptyText={text.empty} />
          </WindowCard>
        </div>
      </SectionState>

      {isAdding && <EntryFormModal kind={kind} today={today} onClose={() => setIsAdding(false)} />}
      {isManaging && kind === 'expense' && (
        <ExpenseCategoriesModal
          onClose={() => setIsManaging(false)}
          onDeleted={(id) => {
            if (id === categoryId) setCategoryId('ALL');
          }}
        />
      )}
      <CategoryManagementModal
        isOpen={isManaging && kind === 'income'}
        onClose={() => setIsManaging(false)}
        categories={categories}
        onCreateCategory={(name) => runAction(() => spendwiseApi.createCategory(kind, { name }), 'Category added.')}
        onUpdateCategory={(id, name) => runAction(() => spendwiseApi.updateCategory(kind, id, { name }), 'Category renamed.')}
        onDeleteCategory={async (id) => {
          await runAction(() => spendwiseApi.deleteCategory(kind, id), 'Category deleted. Its records moved to Other.');
          if (id === categoryId) setCategoryId('ALL');
        }}
      />
    </section>
  );
}
