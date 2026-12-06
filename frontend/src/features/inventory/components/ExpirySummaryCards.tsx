import { Link } from 'react-router-dom'
import { Icon } from '../../../components/ui/Icon'
import type { ExpirySummary } from '../types/inventory'
import { getExpiryPresentation } from '../utils/expiryPresentation'
export function ExpirySummaryCards({ summary }: { summary: ExpirySummary }) {
  const cards = [
    {
      label: 'Total Items',
      count: summary.total_items,
      to: '/items',
      tone: 'neutral',
      icon: 'items' as const,
    },
    {
      label: 'Normal Items',
      count: summary.normal_items,
      to: '/items?expiry_status=normal',
      tone: 'green',
      icon: 'shield' as const,
    },
    {
      label: 'Expiring Soon',
      count: summary.expiring_soon_items,
      to: '/expiry-alerts?view=soon',
      tone: 'warning',
      icon: 'alerts' as const,
    },
    {
      label: 'Expired Items',
      count: summary.expired_items,
      to: '/expiry-alerts?view=expired',
      tone: 'expired',
      icon: 'archive' as const,
    },
  ]
  return (
    <div className="summary-grid" aria-label="Active inventory summary">
      {cards.map((card) => {
        const presentation =
          card.tone === 'warning'
            ? getExpiryPresentation('expiring_soon', 1)
            : card.tone === 'expired'
              ? getExpiryPresentation('expired', -1)
              : undefined
        return (
          <Link
            key={card.label}
            to={card.to}
            className={`summary-card summary-card--${card.tone}`}
            style={
              presentation
                ? {
                    backgroundColor: presentation.rowBackground,
                    color: presentation.textColor,
                  }
                : undefined
            }
            aria-label={`${card.label}: ${card.count} ${card.count === 1 ? 'record' : 'records'}`}
          >
            <div>
              <span>{card.label}</span>
              <Icon name={card.icon} />
            </div>
            <strong>{card.count}</strong>
            <span className="summary-unit">
              pharmaceutical {card.count === 1 ? 'record' : 'records'}
            </span>
          </Link>
        )
      })}
    </div>
  )
}
