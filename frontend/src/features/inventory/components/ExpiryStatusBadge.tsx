import type { ExpiryStatus } from '../types/inventory'
import {
  formatRemainingDays,
  getExpiryPresentation,
} from '../utils/expiryPresentation'

export function ExpiryStatusBadge({
  expiry_status,
  remaining_days,
}: {
  expiry_status: ExpiryStatus
  remaining_days: number
}) {
  const presentation = getExpiryPresentation(expiry_status, remaining_days)
  return (
    <span className="expiry-status">
      <span
        className="expiry-badge"
        style={{
          backgroundColor: presentation.rowBackground,
          color: presentation.textColor,
        }}
      >
        <span aria-hidden="true">{presentation.icon}</span>
        {presentation.label}
      </span>
      <span className="expiry-days">{formatRemainingDays(remaining_days)}</span>
    </span>
  )
}
