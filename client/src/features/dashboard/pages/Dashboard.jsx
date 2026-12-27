import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useInRouterContext } from 'react-router-dom';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { dashboardApi } from '../services/dashboard.api.js';
import { queryClient } from '../../../lib/queryClient.js';
import { queryKeys } from '../../../lib/queryKeys.js';
import { WindowCard } from '../../../components/common/WindowCard.jsx';
import { Ticker } from '../../../components/common/Ticker.jsx';
import { CheckIcon } from '../../../components/common/Icons.jsx';

const PERIODS = [
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'month', label: 'This month' },
  { id: '90d', label: 'Last 90 days' },
  { id: 'custom', label: 'Custom range' }
];

const NO_VALUE = '–';

function SafeLink({ to, children, ...props }) {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return <Link to={to} {...props}>{children}</Link>;
  }
  return <a href={to} {...props}>{children}</a>;
}

function SectionLink({ to, name }) {
  return (
    <SafeLink to={to} className="btn btn--sm btn--secondary dashboard-section-link" aria-label={`Open ${name}`}>
      <span>
        Open<span className="dashboard-section-link__name"> {name}</span> &rarr;
      </span>
    </SafeLink>
  );
}

function MetricTile({ label, value, tone = 'white' }) {
  return (
    <div className={`metric-tile metric-tile--${tone}`}>
      <span className="metric-tile__label">{label}</span>
      <span className="metric-tile__value">{value ?? NO_VALUE}</span>
    </div>
  );
}

export function Dashboard() {
  const { user, space } = useAuth();
  const spaceId = space?.id;

  // Date range filter state
  const [selectedRange, setSelectedRange] = useState('30d'); // '7d' | '30d' | '90d' | 'month' | 'custom'
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  const queryParams = useMemo(() => {
    if (selectedRange === 'custom' && customStartDate && customEndDate) {
      return { range: 'custom', startDate: customStartDate, endDate: customEndDate };
    }
    return { range: selectedRange };
  }, [selectedRange, customStartDate, customEndDate]);

  // Consolidated dashboard query
  const { data, isLoading, isFetching, isError, refetch } = useQuery(
    {
      queryKey: queryKeys.dashboard.overview(spaceId, queryParams),
      queryFn: () => dashboardApi.getOverview(queryParams),
      staleTime: 60 * 1000,
      enabled: Boolean(spaceId)
    },
    queryClient
  );

  // Until real numbers arrive the tiles show a dash, never a made-up zero
  const dayflow = data?.dayflow || {};
  const gymflow = data?.gymflow || {};
  const someday = data?.someday || {};

  const taskRate = data?.overall?.dayflowCompletionRate;

  // Consistency = finished workouts / workouts recorded in GymFlow for the period (rest days excluded).
  // With no recorded workouts there is nothing to measure, so no percentage is shown.
  const hasWorkouts = gymflow.totalWorkoutSessions > 0;

  return (
    <div className="dashboard-page">
      {/* 1. Welcome and Space identity */}
      <section className="dashboard-hero" aria-labelledby="welcome-heading">
        <div className="dashboard-hero__content">
          <div className="neo-sticker dashboard-hero__space">
            <span>SPACE • {space?.name || 'My Space'}</span>
          </div>

          <h1 id="welcome-heading" className="dashboard-hero__greeting">
            Hello, Welcome {user?.username}!
          </h1>

          <p className="dashboard-hero__subtitle">
            Your progress across Dayflow, GymFlow and Someday at a glance.
          </p>
        </div>
      </section>

      <Ticker items={['DAYFLOW • ROUTINES & HABITS', 'GYMFLOW • LIFT & TRACK', 'SOMEDAY • WISHLIST & GOALS', 'CONSISTENCY OVER INTENSITY']} />

      {/* 2. Period filter: applies to every Dayflow and GymFlow number below */}
      <section className="dashboard-filter-bar" aria-label="Dashboard Date Range Selector">
        <span className="dashboard-filter-bar__label">Period:</span>
        <div className="filter-chips dashboard-filter-bar__chips">
          {PERIODS.map((period) => (
            <button
              key={period.id}
              type="button"
              className={`filter-chip ${selectedRange === period.id ? 'filter-chip--active' : ''}`}
              aria-pressed={selectedRange === period.id}
              onClick={() => setSelectedRange(period.id)}
            >
              <span className="filter-chip__label">{period.label}</span>
            </button>
          ))}
        </div>

        {selectedRange === 'custom' && (
          <div className="dashboard-filter-bar__custom">
            <input
              type="date"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value)}
              className="dashboard-filter-bar__date"
              aria-label="Start Date"
            />
            <span className="dashboard-filter-bar__to">TO</span>
            <input
              type="date"
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              className="dashboard-filter-bar__date"
              aria-label="End Date"
            />
          </div>
        )}

        {isFetching && !isLoading && (
          <span className="neo-tag neo-tag--lime">UPDATING...</span>
        )}
      </section>

      {isError && !data && (
        <div className="dashboard-load-error" role="alert">
          <span>Your overview could not be loaded.</span>
          <button type="button" className="btn btn--sm btn--secondary" onClick={() => refetch()}>
            Retry
          </button>
        </div>
      )}

      {/* 3. Primary metric: Dayflow task completion */}
      <SafeLink to="/dayflow" className="completion-card" aria-label={`Dayflow task completion ${taskRate ?? NO_VALUE}%`}>
        <span className="completion-card__icon" aria-hidden="true">
          <CheckIcon size={20} />
        </span>
        <span className="completion-card__label">Dayflow Task Completion</span>
        <span className="completion-card__value">{taskRate === undefined ? NO_VALUE : `${taskRate}%`}</span>
        <span className="progress-track completion-card__track" aria-hidden="true">
          <span className="progress-track__fill" style={{ width: `${taskRate || 0}%` }} />
        </span>
      </SafeLink>

      {/* 4. Dayflow execution */}
      <WindowCard title="Dayflow Execution" headerBg="canvas" action={<SectionLink to="/dayflow" name="Dayflow" />}>
        <div className="metric-grid metric-grid--4">
          <MetricTile label="Scheduled Days" value={dayflow.totalScheduledDays} />
          <MetricTile label="Completed Days" value={dayflow.completedDays} tone="success" />
          <MetricTile label="Rest Days" value={dayflow.restDays} tone="muted" />
          <MetricTile
            label="Task Rate"
            value={dayflow.taskCompletionRate === undefined ? undefined : `${dayflow.taskCompletionRate}%`}
            tone="lime"
          />
        </div>

        <div className="dashboard-task-counts">
          <span className="neo-tag neo-tag--success">✓ {dayflow.completedTasks ?? NO_VALUE} Completed Tasks</span>
          <span className="neo-tag neo-tag--error">✕ {dayflow.skippedTasks ?? NO_VALUE} Skipped Tasks</span>
          <span className="neo-tag neo-tag--secondary">{dayflow.pendingTasks ?? NO_VALUE} Pending Tasks</span>
        </div>

        <p className="dashboard-note">Rest days are not counted in completion percentages.</p>
      </WindowCard>

      {/* 5. GymFlow consistency and Someday counts, side by side on wide screens */}
      <div className="dashboard-split">
        <WindowCard title="GymFlow Consistency" headerBg="canvas" action={<SectionLink to="/gymflow" name="GymFlow" />}>
          <div className="metric-grid metric-grid--4">
            <MetricTile label="Completed" value={gymflow.completedWorkouts} tone="success" />
            <MetricTile label="Recorded" value={gymflow.totalWorkoutSessions} />
            <MetricTile label="Rest Days" value={gymflow.restDays} tone="muted" />
            <MetricTile
              label="Consistency"
              value={hasWorkouts ? `${gymflow.workoutConsistency}%` : undefined}
              tone="lime"
            />
          </div>
          <p className="dashboard-note">
            {data && !hasWorkouts
              ? 'No workouts recorded in this period.'
              : 'Completed out of recorded workouts. Rest days are not counted.'}
          </p>
        </WindowCard>

        <WindowCard title="Someday" headerBg="canvas" action={<SectionLink to="/someday" name="Someday" />}>
          <div className="metric-grid metric-grid--3">
            <MetricTile label="Total Items" value={someday.totalItems} />
            <MetricTile label="Planned" value={someday.plannedItems} tone="secondary" />
            <MetricTile label="Purchased" value={someday.purchasedItems} tone="green" />
          </div>
          <p className="dashboard-note">All items in your Space, whatever the period.</p>
        </WindowCard>
      </div>
    </div>
  );
}
