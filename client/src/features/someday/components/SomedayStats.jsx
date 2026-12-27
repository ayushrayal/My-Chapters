export function SomedayStats({ stats }) {
  const cards = [
    { label: 'Total Items', value: stats.total, tone: 'total' },
    { label: 'Planned', value: stats.planned, tone: 'planned' },
    { label: 'Purchased', value: stats.purchased, tone: 'purchased' }
  ];

  return (
    <div className="someday-stats" aria-label="Someday summary statistics">
      {cards.map((card) => (
        <div key={card.tone} className={`someday-stats__card someday-stats__card--${card.tone}`}>
          <span className="someday-stats__label">{card.label}</span>
          <span className="someday-stats__value">{card.value}</span>
        </div>
      ))}
    </div>
  );
}
