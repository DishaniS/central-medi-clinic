import { Link } from 'react-router-dom'
import { Icon } from '../../../components/ui/Icon'
import { getExpiryPresentation } from '../utils/expiryPresentation'
export function ExpiryTodayNotice({ count }: { count: number }) {
  if (count <= 0) return null
  const presentation = getExpiryPresentation('expiring_soon', 0)
  return (
    <aside
      className="expiry-today-notice"
      aria-label="Expiry today warning"
      style={{
        backgroundColor: presentation.rowBackground,
        color: presentation.textColor,
      }}
    >
      <Icon name="alerts" />
      <div>
        <h2>
          {count === 1
            ? '1 item expires today.'
            : `${count} items expire today.`}
        </h2>
        <p>
          Review these records with the other near-expiry items. Expiring today
          does not confirm suitability for dispensing.
        </p>
        <Link to="/expiry-alerts?view=soon">
          Review near-expiry items, earliest expiry first
        </Link>
      </div>
    </aside>
  )
}
